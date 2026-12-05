// WE-M1.4.2 text mutation performance baseline (directive section 7).
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the
// Blazor host loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-2-text-mutations.mjs
//
// WE-M1.4.2 executes insertText, deleteSelection and replaceSelection, so the phases that WE-M1.4.1
// could only stub are now measured directly. Where a phase is not separately callable through the
// public surface, the workload is labelled as a proxy and the phases it isolates are named: a refusal
// that happens after a phase measures everything up to that phase, and a no-change transaction stops
// just before the phases that follow it.

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function heading(id, contentJson) {
    return '{"id":"' + id + '","type":"heading","level":1,"content":' + contentJson + '}';
}

function section(id, blocks) {
    return '{"id":"' + id + '","blocks":[' + blocks + ']}';
}

function document(sections) {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],' +
        '"sections":[' + sections.join(',') + ']}';
}

function textRun(codePoints) {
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

function nestedParagraph(depth) {
    let inner = paragraph('p1', '[{"text":"' + 'x'.repeat(32) + '"}]');

    for (let level = 0; level < depth; level += 1) {
        inner = '{"id":"g' + level + '","type":"group","name":"group ' + level + '","blocks":[' + inner + ']}';
    }

    return inner;
}

const SHAPES = [
    { name: 'small ordinary', source: document([section('s1', [paragraph('p1', '[{"text":"' + textRun(120) + '"}]'), paragraph('p2', '[{"text":"' + textRun(240) + '"}]')].join(','))]) },
    { name: 'long paragraph', source: document([section('s1', paragraph('p1', '[{"text":"' + textRun(20000) + '"}]'))]) },
    { name: 'many runs', source: document([section('s1', paragraph('p1', '[' + formattedRuns(2000) + ']'))]) },
    { name: 'grapheme heavy', source: document([section('s1', paragraph('p1', '[' + graphemeRuns(600) + ']'))]) },
    { name: 'wide', source: document([section('s1', Array.from({ length: 400 }, (unused, index) => paragraph('p' + index, '[{"text":"' + textRun(64) + '"}]')).join(','))]) },
    { name: 'deep', source: document([section('s1', nestedParagraph(60))]) },
    { name: 'heading', source: document([section('s1', [heading('h1', '[{"text":"' + textRun(200) + '"}]'), paragraph('p1', '[{"text":"' + textRun(200) + '"}]')].join(','))]) },
];

function load(source) {
    const loaded = engine.loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the shape must be accepted');
    }

    const made = engine.createSnapshot(loaded.document, null);

    if (!made.ok) {
        throw new Error('the shape must publish as a snapshot');
    }

    return made.snapshot;
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the container must resolve');
    }

    return found.address;
}

function insertText(container, offset, text) {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text };
}

function bogusCommand(container) {
    return { kind: 'insertText', container, offset: 1, affinity: 'downstream', text: 'x', unexpected: true };
}

// A group container is not text-bearing, so the transaction refuses after the private working copy
// exists and before any mutation planning allocates. The row therefore prices normalization,
// validation and working-copy construction together.
function unsupportedContainerCommand(snapshot) {
    const found = engine.findById(snapshot, 'g0', null);

    if (found.status !== 'found' || found.address === null) {
        return null;
    }

    return { kind: 'insertText', container: found.address, offset: 0, affinity: 'downstream', text: 'x' };
}

function caretPosition(snapshot, container, offset) {
    const normalized = engine.normalizePosition(snapshot, { container, offset, affinity: 'downstream' }, { direction: 'downstream' });

    if (normalized.status !== 'ok' || normalized.position === null) {
        return null;
    }

    return normalized.position;
}

function selection(snapshot, container, startOffset, endOffset) {
    const start = caretPosition(snapshot, container, startOffset);
    const end = caretPosition(snapshot, container, endOffset);

    if (start === null || end === null) {
        return null;
    }

    return {
        anchor: { container, offset: start.offset, affinity: 'downstream' },
        focus: { container, offset: end.offset, affinity: 'upstream' },
    };
}

// The deep shape nests past the accepted structural path bound, so caret resolution itself refuses
// there. The row records that fact instead of hiding it behind a thrown measurement.
function caretResolution(label, snapshot, container) {
    const start = caretPosition(snapshot, container, 1);
    const end = caretPosition(snapshot, container, 24);

    console.log(label + ' | resolved: ' + (start !== null && end !== null ? 'yes' : 'no'));
}

// ---------------------------------------------------------------------------
// Measurement helper
// ---------------------------------------------------------------------------

function measure(label, iterations, work) {
    const heapBefore = process.memoryUsage().heapUsed;
    const startedAt = process.hrtime.bigint();
    let sink = 0;

    for (let index = 0; index < iterations; index += 1) {
        sink += work(index);
    }

    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const heapAfter = process.memoryUsage().heapUsed;

    return {
        label,
        iterations,
        totalMs: Math.round(elapsedMs * 100) / 100,
        perOperationMs: Math.round((elapsedMs / iterations) * 10000) / 10000,
        heapDeltaKb: Math.round((heapAfter - heapBefore) / 1024),
        sink,
    };
}

function report(rows) {
    for (const row of rows) {
        console.log(row.label + ' | ' + row.iterations + ' ops | ' + row.totalMs + ' ms total | ' +
            row.perOperationMs + ' ms/op | ' + row.heapDeltaKb + ' kB heap');
    }
}

// ---------------------------------------------------------------------------
// Cold and warm measurements per shape
// ---------------------------------------------------------------------------

console.log('WE-M1.4.2 text mutation baseline');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

for (const shape of SHAPES) {
    const source = shape.source;
    const snapshot = load(source);
    const container = addressOf(snapshot, 'p1');
    const nodes = snapshot.structuralNodeCount();

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + source.length + ' bytes · ' + nodes + ' structural nodes');

    caretResolution('caret resolution for p1', snapshot, container);

    // Big shapes pay a full working-copy cost per transaction, so the run count scales down to keep
    // the whole sweep inside a couple of minutes while still pricing each phase many times over.
    const factor = nodes > 1000 ? 0.05 : 1;

    const coldRows = [
        measure('cold insertText (first transaction in process)', 1, () => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], null).commandsApplied),
        measure('cold deleteSelection', 1, () => {
            const range = selection(snapshot, container, 1, 24);

            return range === null ? 0 : engine.applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: range }], null).commandsApplied;
        }),
        measure('cold replaceSelection', 1, () => {
            const range = selection(snapshot, container, 1, 24);

            return range === null ? 0 : engine.applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: range, text: 'xyz' }], null).commandsApplied;
        }),
    ];

    report(coldRows);

    const phaseRows = [
        measure('command normalization and validation (refused record)', 2000, (index) => engine.applyTransaction(snapshot, [bogusCommand(container)], null).diagnostics.length),
        measure('working-copy construction (proxy: unsupported container refusal)', Math.round(200 * factor), (index) => {
            const command = unsupportedContainerCommand(snapshot);

            return command === null ? 0 : engine.applyTransaction(snapshot, [command], null).diagnostics.length;
        }),
        measure('mutation planning and accounting (proxy: affected-occurrence budget refusal)', Math.round(200 * factor), (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], { limits: { maxAffectedOccurrences: 1 } }).diagnostics.length),
        measure('mutation execution to no-change (proxy: empty inserted text)', Math.round(200 * factor), (index) => engine.applyTransaction(snapshot, [insertText(container, 1, '')], null).commandsApplied),
        measure('canonical validation and snapshot construction (proxy: origin model)', Math.round(200 * factor), (index) => engine.createSnapshot(engine.loadDocument(source, null).document, null).ok ? 1 : 0),
        measure('mapping construction (identity mapping, no-change transaction)', 2000, (index) => engine.applyTransaction(snapshot, [], null).commandsApplied),
    ];

    report(phaseRows);

    const totalRows = [
        measure('total insertText latency', Math.round(200 * factor), (index) => engine.applyTransaction(snapshot, [insertText(container, 1 + (index % 1), 'x')], null).commandsApplied),
        measure('total deleteSelection latency', Math.round(200 * factor), (index) => {
            const range = selection(snapshot, container, 1, 24);

            return range === null ? 0 : engine.applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: range }], null).commandsApplied;
        }),
        measure('total replaceSelection latency', Math.round(200 * factor), (index) => {
            const range = selection(snapshot, container, 1, 24);

            return range === null ? 0 : engine.applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: range, text: 'xyz' }], null).commandsApplied;
        }),
    ];

    report(totalRows);

    const mappingRows = [
        measure('repeated position mapping (insertText mapping)', Math.round(2000 * factor), (index) => {
            const result = engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], null);

            if (result.mapping === null) {
                return 0;
            }

            const mapped = engine.mapPosition(result.mapping, { container, offset: 4 + (index % 2), affinity: 'downstream' }, null);

            return mapped.status === 'ok' ? 1 : 0;
        }),
        measure('repeated selection mapping (deleteSelection mapping)', Math.round(1000 * factor), (index) => {
            const range = selection(snapshot, container, 1, 24);

            if (range === null) {
                return 0;
            }

            const result = engine.applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: range }], null);

            if (result.mapping === null) {
                return 0;
            }

            const mapped = engine.mapSelection(result.mapping, selection(snapshot, container, 30, 48) ?? range, null);

            return mapped.status === 'ok' ? 1 : 0;
        }),
    ];

    report(mappingRows);

    const budgetRows = [
        measure('inserted-text budget refusal', 2000, (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x'.repeat(64))], { limits: { maxInsertedCodePoints: 8 } }).diagnostics.length),
        measure('affected-occurrence budget refusal', Math.round(2000 * factor), (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], { limits: { maxAffectedOccurrences: 1 } }).diagnostics.length),
        measure('result-node budget refusal', Math.round(2000 * factor), (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], { limits: { maxResultNodes: 1 } }).diagnostics.length),
    ];

    report(budgetRows);
}
