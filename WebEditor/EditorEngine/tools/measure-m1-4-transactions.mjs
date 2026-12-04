// WE-M1.4 performance and resource baseline (directive section 7), WE-M1.4.1 slice.
//
// It measures the published bundle (dist/webeditor-engine.esm.js) rather than the TypeScript
// sources, because the published artifact is what the Blazor host actually loads. Nothing in this
// file fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-transactions.mjs
//
// WE-M1.4.1 authorizes the contracts, the budgets, the ownership model and identity mapping; the
// mutation primitives arrive in WE-M1.4.2-WE-M1.4.5. So the phases measured here are the ones that
// exist now: command proof, option normalization, budget refusal, working-copy construction,
// mapping construction and repeated position mapping. The mutation and canonical-validation phases
// are added by the checkpoint that introduces each one.

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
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

console.log('WE-M1.4.1 transaction and mapping baseline');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

for (const shape of SHAPES) {
    const source = shape.source;
    const snapshot = load(source);
    const container = addressOf(snapshot, 'p1');
    const nodes = snapshot.structuralNodeCount();

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + source.length + ' bytes · ' + nodes + ' structural nodes');

    // Cold: the first transaction in this process pays the module and shape construction cost.
    const coldRows = [
        measure('cold command proof', 1, () => engine.applyTransaction(snapshot, [bogusCommand(container)], null).diagnostics.length),
        measure('cold working-copy construction', 1, () => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], null).diagnostics.length),
        measure('cold no-change and mapping', 1, () => engine.applyTransaction(snapshot, [], null).commandsApplied),
    ];

    report(coldRows);

    const rows = [
        measure('command validation (refused record)', 2000, (index) => engine.applyTransaction(snapshot, [bogusCommand(container)], null).diagnostics.length),
        measure('option normalization (no-change)', 2000, (index) => engine.applyTransaction(snapshot, [], { limits: { maxCommands: 4096 - (index % 1) }, maxDiagnostics: 64 }).commandsApplied),
        measure('working-copy construction (validated list)', 200, (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], null).diagnostics.length),
        measure('mapping construction (identity)', 2000, (index) => engine.applyTransaction(snapshot, [], null).commandsApplied),
        measure('repeated position mapping', 2000, (index) => {
            const result = engine.applyTransaction(snapshot, [], null);
            const mapped = engine.mapPosition(result.mapping, { container, offset: 1 + (index % 1), affinity: 'downstream' }, null);

            return mapped.status === 'ok' ? 1 : 0;
        }),
        measure('selection mapping', 1000, (index) => {
            const result = engine.applyTransaction(snapshot, [], null);
            const mapped = engine.mapSelection(result.mapping, {
                anchor: { container, offset: 1, affinity: 'downstream' },
                focus: { container, offset: 3, affinity: 'downstream' },
            }, null);

            return mapped.status === 'ok' ? 1 : 0;
        }),
        measure('total transaction latency (refused primitive)', 200, (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], null).diagnostics.length),
    ];

    report(rows);

    // Resource-budget refusal is an expected failure condition, so it is measured separately.
    const budgetRows = [
        measure('command-list budget refusal', 2000, (index) => engine.applyTransaction(snapshot, Array.from({ length: 64 }, (unused, slot) => insertText(container, slot, 'x')), { limits: { maxCommands: 32 } }).diagnostics.length),
        measure('inserted-text budget refusal', 2000, (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x'.repeat(64))], { limits: { maxInsertedCodePoints: 8 } }).diagnostics.length),
        measure('working-copy budget refusal', 2000, (index) => engine.applyTransaction(snapshot, [insertText(container, 1, 'x')], { limits: { maxWorkingCopyNodes: 1 } }).diagnostics.length),
    ];

    report(budgetRows);
}
