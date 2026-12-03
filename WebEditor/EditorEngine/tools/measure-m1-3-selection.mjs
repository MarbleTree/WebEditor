// WE-M1.3 performance and resource baseline (directive section 7).
//
// It measures the published bundle (dist/webeditor-engine.esm.js) rather than the TypeScript
// sources, because the published artifact is what the Blazor host actually loads. Nothing in this
// file fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-3-selection.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

const SNAPSHOT_OPTIONS = { limits: null, wire: null, maxDiagnostics: 64, revision: 1 };
const TEXT_BEARING = ['paragraph', 'heading', 'code'];

// ---------------------------------------------------------------------------
// Synthetic documents, one per shape the directive asks us to benchmark
// ---------------------------------------------------------------------------

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function section(id, blocks) {
    return '{"id":"' + id + '","blocks":[' + blocks.join(',') + ']}';
}

function document(sections) {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],' +
        '"sections":[' + sections.join(',') + ']}';
}

function textRun(codePoints) {
    // A single long run is the worst case for caret-offset construction: the whole run has to be
    // segmented before the first caret position is known.
    return 'a'.repeat(codePoints);
}

function formattedRuns(count) {
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"text":"run' + index + '","marks":["bold"]}');
        runs.push('{"text":"plain' + index + '"}');
    }

    return runs.join(',');
}

function graphemeRuns(count) {
    // ZWJ sequences, regional indicators, combining sequences and variation selectors: every
    // cluster is several code points, so caret offsets and code-point offsets diverge.
    const clusters = [
        '\u{1F468}\u200D\u{1F469}\u200D\u{1F469}',
        '\u{1F1E6}\u{1F1E7} \u{1F1FA}\u{1F1F8}',
        '\u0915\u094D\u0937\u094D\u0935',
        '\u1100\uAC53',
        'a\u{1F44C}\u{1F3FF}b',
        '\u{1F3EA}\u{1F3FB}\u200D\u2642',
    ];
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"text":"' + clusters[index % clusters.length] + '"}');
        runs.push('{"text":"' + clusters[index % clusters.length] + '","marks":["bold"]}');
    }

    return runs.join(',');
}

function wideBlocks(prefix, count) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph(prefix + index, '[{"text":"Wide paragraph ' + index + '"}]'));
    }

    return blocks;
}

function nestedBlocks(depth) {
    // A chain of blockquotes is the deepest structure the flow profile gives a text-bearing
    // container, so it also measures the cost of a structural ancestor walk.
    let current = paragraph('leaf', '[{"text":"leaf"}]');

    for (let level = 0; level < depth; level += 1) {
        current = '{"id":"q' + level + '","type":"blockquote","blocks":[' + current + ']}';
    }

    return [current];
}

function ruleBlocks(count) {
    // WE-M1.3-R1 (M13-F03): a range whose cost is structural boundary records rather than text
    // fragments. The enumeration budget has to account for these records, so the shape isolates
    // them: two text-bearing containers separated by count non-text-bearing occurrences.
    const blocks = [paragraph('p1', '[{"text":"first"}]')];

    for (let index = 0; index < count; index += 1) {
        blocks.push('{"id":"hr' + index + '","type":"horizontalRule"}');
    }

    blocks.push(paragraph('p2', '[{"text":"last"}]'));

    return blocks;
}

function singleParagraphRuns(count) {
    // WE-M1.3-R1 (M13-F03): every inline occurrence in one paragraph becomes its own story span,
    // so this shape isolates the span budget inside a single container. A second container keeps
    // the measured range non-collapsed.
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"text":"r' + index + '","marks":["bold"]}');
    }

    return [
        paragraph('p1', '[' + runs.join(',') + ']'),
        paragraph('p2', '[{"text":"last"}]'),
    ];
}

function longRunBlocks(count, runLength) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph('p' + index, '[{"text":"' + textRun(runLength) + '"}]'));
    }

    return blocks;
}

function formattedBlocks(count, runs) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph('p' + index, '[' + formattedRuns(runs) + ']'));
    }

    return blocks;
}

function graphemeBlocks(count, runs) {
    const blocks = [];

    for (let index = 0; index < count; index += 1) {
        blocks.push(paragraph('p' + index, '[' + graphemeRuns(runs) + ']'));
    }

    return blocks;
}

// ---------------------------------------------------------------------------
// Measurement helpers
// ---------------------------------------------------------------------------

function heapMb() {
    return process.memoryUsage().heapUsed / 1024 / 1024;
}

function timed(label, reps, work) {
    const started = process.hrtime.bigint();

    for (let index = 0; index < reps; index += 1) {
        work(index);
    }

    const elapsedNs = Number(process.hrtime.bigint() - started);

    return { label, reps, totalMs: elapsedNs / 1e6, nsPerOp: elapsedNs / reps };
}

function row(name, measurement, unit) {
    const perUnit = measurement.nsPerOp / unit;

    return '| ' + name + ' | ' + measurement.totalMs.toFixed(1) + ' | ' + measurement.reps +
        ' | ' + Math.round(measurement.nsPerOp) + ' | ' + perUnit.toFixed(2) + ' |';
}

function storyAddresses(snapshot) {
    const walked = snapshot.walk(null);
    const addresses = [];

    for (const node of walked.nodes) {
        if (node.kind !== 'block') {
            continue;
        }

        const read = snapshot.inlineContentOf(node.address);

        if (read.status === 'found' && TEXT_BEARING.indexOf(read.blockType) >= 0) {
            addresses.push(node.address);
        }
    }

    return addresses;
}

function refusalText(findings) {
    return findings.map((finding) => finding.code + '@' + finding.path).join(',');
}

// ---------------------------------------------------------------------------
// The shapes under test
// ---------------------------------------------------------------------------

const SHAPES = [
    {
        name: 'long text runs',
        text: document([section('s1', longRunBlocks(8, 4096))]),
        unit: 4096,
    },
    {
        name: 'many adjacent formatted runs',
        text: document([section('s1', formattedBlocks(8, 256))]),
        unit: 256,
    },
    {
        name: 'grapheme-heavy unicode text',
        text: document([section('s1', graphemeBlocks(8, 128))]),
        unit: 128,
    },
    {
        name: 'wide document',
        text: document([section('s1', wideBlocks('a', 2000)), section('s2', wideBlocks('b', 2000))]),
        unit: 4000,
    },
    {
        name: 'deeply nested containers',
        text: document([section('s1', nestedBlocks(16))]),
        unit: 16,
    },
    {
        name: 'many non-text-bearing blocks',
        text: document([section('s1', ruleBlocks(2000))]),
        unit: 2000,
    },
    {
        name: 'many inline runs in one paragraph',
        text: document([section('s1', singleParagraphRuns(2000))]),
        unit: 2000,
    },
];

const results = [];

for (const shape of SHAPES) {
    const heapBefore = heapMb();
    const loaded = engine.loadDocument(shape.text, null);

    if (!loaded.accepted) {
        results.push({ name: shape.name, accepted: false, note: 'load refused: ' + refusalText(loaded.diagnostics) });
        continue;
    }

    const made = engine.createSnapshot(loaded.document, SNAPSHOT_OPTIONS);

    if (!made.ok) {
        results.push({ name: shape.name, accepted: false, note: 'snapshot refused: ' + refusalText(made.diagnostics) });
        continue;
    }

    const snapshot = made.snapshot;
    const addresses = storyAddresses(snapshot);
    const containerCount = addresses.length;
    const first = addresses[0];
    const last = addresses[containerCount - 1];

    // Cold path: the first position operation pays for the story index.
    const cold = timed('cold', 1, () => engine.createPosition(snapshot, { container: first, offset: 0, affinity: 'downstream' }));

    // Warm path: the same operation, served from the cached index.
    const warm = timed('createPosition', 2000, (index) => engine.createPosition(snapshot, { container: addresses[index % containerCount], offset: 0, affinity: 'downstream' }));

    const resolve = timed('resolvePosition', 2000, (index) => engine.resolvePosition(snapshot, { container: addresses[index % containerCount], offset: 0, affinity: 'downstream' }));

    const compare = timed('comparePositions', 2000, (index) => engine.comparePositions(
        snapshot,
        { container: first, offset: 0, affinity: 'downstream' },
        { container: addresses[index % containerCount], offset: 0, affinity: 'upstream' },
    ));

    // Repeated cursor movement, one grapheme at a time, across the whole story.
    const walkSteps = Math.min(containerCount, 2000);
    const movement = timed('moveCursor', walkSteps, (index) => engine.moveCursor(
        snapshot,
        { container: addresses[index % containerCount], offset: 1, affinity: 'downstream' },
        'forward',
        { steps: 1 },
    ));

    // A single container crossing, measured on its own.
    const crossing = timed('crossing', 200, (index) => engine.moveCursor(
        snapshot,
        { container: addresses[index % containerCount], offset: 0, affinity: 'upstream' },
        'backward',
        { steps: 1 },
    ));

    const normalize = timed('normalizePosition', 500, () => engine.normalizePosition(
        snapshot,
        { container: first, offset: 1, affinity: 'downstream' },
        { direction: 'upstream' },
    ));

    const selectionMade = engine.createSelection(
        snapshot,
        { container: first, offset: 0, affinity: 'downstream' },
        { container: last, offset: 0, affinity: 'upstream' },
    );

    if (selectionMade.status !== 'ok') {
        results.push({ name: shape.name, accepted: false, note: 'selection refused: ' + selectionMade.status + ' ' + refusalText(selectionMade.diagnostics) });
        continue;
    }

    const selection = selectionMade.selection;
    const range = timed('getSelectionRange', 2000, () => engine.getSelectionRange(snapshot, selection));
    const collapse = timed('collapseSelection', 2000, () => engine.collapseSelection(snapshot, selection, 'start', null));
    const content = timed('selectRange', 20, () => engine.selectRange(snapshot, selection, null));
    const enumerated = engine.selectRange(snapshot, selection, null);

    const spanCount = enumerated.fragments.reduce(
        (total, fragment) => total + fragment.spans.length,
        0,
    );

    // WE-M1.3-R1 (M13-F03): the budget is checked before any result is allocated, so an exhausted
    // enumeration must cost far less than a full one.
    const exhausted = timed('selectRange refusal', 200, () => engine.selectRange(snapshot, selection, { maxFragments: 1, maxSpans: 1, maxBoundaries: 1 }));
    const refusal = engine.selectRange(snapshot, selection, { maxFragments: 1, maxSpans: 1, maxBoundaries: 1 });

    const heapAfter = heapMb();

    results.push({
        name: shape.name,
        accepted: true,
        containerCount,
        heapBefore,
        heapAfter,
        rows: [
            row('cold first query', cold, 1),
            row('createPosition', warm, containerCount),
            row('resolvePosition', resolve, containerCount),
            row('comparePositions', compare, containerCount),
            row('moveCursor step', movement, walkSteps),
            row('container crossing', crossing, 1),
            row('normalizePosition', normalize, 1),
            row('getSelectionRange', range, containerCount),
            row('collapseSelection', collapse, 1),
            row('selectRange fragments', content, enumerated.fragments.length),
            row('selectRange spans', content, spanCount === 0 ? 1 : spanCount),
            row('selectRange refusal', exhausted, 1),
        ],
        fragments: enumerated.fragments.length,
        boundaries: enumerated.boundaries.length,
        spans: spanCount,
        truncated: enumerated.truncated,
        refusalStatus: refusal.status,
        refusalTruncated: refusal.truncated,
        refusalAllocated: refusal.fragments.length + refusal.boundaries.length,
    });
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

console.log('# WE-M1.3 selection performance baseline\n');
console.log('Engine build: ' + engine.engineBuild() + ' | published bundle: ' + BUNDLE_BYTES +
    ' bytes | node ' + process.versions.node + ' | unicode ' + process.versions.unicode +
    ' | Intl.Segmenter: ' + (typeof Intl.Segmenter === 'function') + '\n');

for (const entry of results) {
    console.log('\n## ' + entry.name + '\n');

    if (!entry.accepted) {
        console.log('Refused: ' + entry.note + '\n');
        continue;
    }

    console.log('Text-bearing containers ' + entry.containerCount +
        ' | fragments ' + entry.fragments + ' | spans ' + entry.spans +
        ' | boundaries ' + entry.boundaries + ' | truncated ' + entry.truncated + '\n');
    console.log('Heap before ' + entry.heapBefore.toFixed(1) + ' MB | heap after ' + entry.heapAfter.toFixed(1) + ' MB\n');
    console.log('| operation | total ms | reps | ns/op | ns per unit |\n|---|---|---|---|---|');

    for (const line of entry.rows) {
        console.log(line);
    }

    console.log('\n`ns per unit` divides by text-bearing containers unless the row says otherwise.\n');
}

console.log('\n## Cold versus warm (first query versus cached query)\n');

for (const entry of results) {
    if (!entry.accepted) {
        continue;
    }

    const coldNs = Number(entry.rows[0].split('|')[4].trim());
    const warmNs = Number(entry.rows[1].split('|')[4].trim());

    console.log('| ' + entry.name + ' | ' + coldNs + ' | ' + warmNs + ' | ' + (coldNs / warmNs).toFixed(1) + ' |');
}

console.log('\n| shape | text-bearing containers | fragments | spans | boundaries |\n|---|---|---|---|');

for (const entry of results) {
    if (entry.accepted) {
        console.log('| ' + entry.name + ' | ' + entry.containerCount + ' | ' + entry.fragments + ' | ' + entry.spans + ' | ' + entry.boundaries + ' |');
    }
}

// WE-M1.3-R1 (M13-F03): the budget is counted before allocation, so an exhausted enumeration
// returns nothing and costs far less than the full enumeration it replaces.
console.log('\n## Budget exhaustion (every allowance 1, counted before allocation)\n');
console.log('| shape | full spans | refusal status | truncated | allocated records | full ms | refusal ms | ratio |\n|---|---|---|---|---|---|---|---|');

for (const entry of results) {
    if (!entry.accepted) {
        continue;
    }

    const fullMs = entry.rows[9].split('|')[2].trim();
    const refusalMs = entry.rows[11].split('|')[2].trim();

    console.log('| ' + entry.name + ' | ' + entry.spans + ' | ' + entry.refusalStatus + ' | ' + entry.refusalTruncated + ' | ' + entry.refusalAllocated + ' | ' + fullMs + ' | ' + refusalMs + ' | ' + (Number(fullMs) / Number(refusalMs)).toFixed(1) + ' |');
}
