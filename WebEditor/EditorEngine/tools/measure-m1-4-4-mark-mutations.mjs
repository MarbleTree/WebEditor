// WE-M1.4.4 targeted measurements: `setMarks` and `clearMarks` across document shapes.
//
// WE-M1.4.2's text-mutation tool prices text edits, which change the logical text, and WE-M1.4.3's tool prices
// structural edits, which change the address space. Neither prices a formatting edit, whose whole point is that
// neither the text nor the addresses move. The questions this tool answers:
//
//   M01  Does a mark command's cost track the occurrences it walks and rebuilds, and stay independent of run
//        length? A 1,200-code-point run must cost the same occurrences as a 6-code-point one.
//   M02  Does a many-run selection stay bounded by the affected-occurrence allowance rather than by the document
//        size? The refusal at the default allowance next to the applying row at a widened one decides that.
//   M03  Does the result-node prediction charge a nested mark-value record? The result-node boundary for a `color`
//        mark must sit exactly two above the boundary for a bare mark over the same selection.
//   M04  Is local normalization bounded, so that clearing a mark costs a bounded merge rather than a document
//        sweep? The normalization rows price a chain of equivalent runs.
//   M05  Does a budget refusal return before any result structure exists? The refusal latency next to the applying
//        latency separates the preflight from the execution it protects.
//
// Total transaction latency and isolated phases are reported separately, so the total can be attributed to phases
// with evidence rather than assertion.
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the Blazor host
// loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-4-mark-mutations.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const HEAD = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[';
const TAIL = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}]}]}';

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function runs(count, marker) {
    const list = [];

    for (let index = 0; index < count; index += 1) {
        list.push('{"type":"text","text":"' + marker + index + '"}');
    }

    return list.join(',');
}

const SHAPES = [
    {
        name: 'small document (one 6-code-point run)',
        container: 'p1',
        source: HEAD + paragraph('p1', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL,
        set: { first: 2, second: 4, marks: [{ type: 'bold' }] },
        clear: { first: 2, second: 4, marks: [{ type: 'bold' }] },
    },
    {
        name: 'long run (1,200 code points, one run)',
        container: 'pL',
        source: HEAD + paragraph('pL', '[{"type":"text","text":"' + 'a'.repeat(1200) + '"}]') + ',' + TAIL,
        set: { first: 2, second: 4, marks: [{ type: 'bold' }] },
        clear: { first: 2, second: 4, marks: [{ type: 'bold' }] },
    },
    {
        name: 'many-run paragraph (1,200 runs)',
        container: 'pM',
        source: HEAD + paragraph('pM', '[' + runs(1200, 'r') + ']') + ',' + TAIL,
        set: { first: 1, second: 3599, marks: [{ type: 'bold' }] },
        clear: { first: 1, second: 3599, marks: [{ type: 'bold' }] },
    },
    {
        name: 'run-heavy partial formatting (200 runs, interior selection)',
        container: 'pR',
        source: HEAD + paragraph('pR', '[' + runs(200, 'q') + ']') + ',' + TAIL,
        set: { first: 101, second: 399, marks: [{ type: 'bold' }] },
        clear: { first: 101, second: 399, marks: [{ type: 'bold' }] },
    },
    {
        name: 'nested mark value (color with a ColorValue record)',
        container: 'pC',
        source: HEAD + paragraph('pC', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL,
        set: { first: 0, second: 6, marks: [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }] },
        clear: { first: 0, second: 6, marks: [{ type: 'color' }] },
    },
    {
        name: 'bounded normalization chain (600 equivalent runs, one marked)',
        container: 'pN',
        source: HEAD + paragraph('pN', '[' + runs(300, 'a') + ',{"type":"text","text":"mk","marks":[{"type":"bold"}]},' + runs(300, 'b') + ']') + ',' + TAIL,
        set: { first: 600, second: 602, marks: [{ type: 'bold' }] },
        clear: { first: 600, second: 602, marks: [{ type: 'bold' }] },
    },
];

function load(source) {
    const loaded = engine.loadDocument(source, null);

    if (!loaded.accepted) {
        const blocking = loaded.diagnostics.filter((finding) => finding.severity === 'error').map((finding) => finding.code);

        throw new Error('the shape must be accepted: ' + blocking.join(', '));
    }

    const made = engine.createSnapshot(loaded.document, null);

    if (!made.ok) {
        throw new Error('the shape must publish as a snapshot: ' + JSON.stringify(made.diagnostics).slice(0, 200));
    }

    return made.snapshot;
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the container must resolve: ' + found.status);
    }

    return found.address;
}

function setMarks(container, first, second, marks) {
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    };
}

function clearMarks(container, first, second, marks) {
    return {
        kind: 'clearMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    };
}

// Every other allowance is widened well above any shape below, so a probe prices the one allowance under test.
function withAllowances(overrides) {
    return { limits: Object.assign({ maxAffectedOccurrences: 65536, maxStructuralChanges: 65536, maxMappingSteps: 65536, maxWorkingCopyNodes: 65536, maxResultNodes: 65536 }, overrides) };
}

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

function outcomeOf(transaction) {
    return transaction.status + ' / ' + transaction.commandsApplied + ' applied' +
        (transaction.diagnostics.length > 0 ? ' · ' + transaction.diagnostics[0].code : '');
}

function reasonOf(transaction) {
    return transaction.diagnostics.length === 0 ? '' : transaction.diagnostics[0].message;
}

function stepsOf(transaction) {
    return transaction.mapping === null ? -1 : transaction.mapping.steps.length;
}

// The smallest allowance at which the command applies is the charge the engine made. Probing the boundary through
// the public allowance prices the charge without restating the counting rule, and the refusal one below names the
// figure the engine itself used.
function smallestAllowance(snapshot, command, key) {
    for (let allowance = 0; allowance <= 8192; allowance += 1) {
        const overrides = {};
        overrides[key] = allowance;

        if (engine.applyTransaction(snapshot, [command], withAllowances(overrides)).status === 'applied') {
            return allowance;
        }
    }

    return -1;
}

console.log('WE-M1.4.4 mark mutation measurements');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

// ---------------------------------------------------------------------------
// M01/M02/M04/M05: total transaction latency next to isolated phases
// ---------------------------------------------------------------------------

for (const shape of SHAPES) {
    const snapshot = load(shape.source);
    const container = addressOf(snapshot, shape.container);
    const setCommand = setMarks(container, shape.set.first, shape.set.second, shape.set.marks);
    const clearCommand = clearMarks(container, shape.clear.first, shape.clear.second, shape.clear.marks);

    const coldSet = engine.applyTransaction(snapshot, [setCommand], null);
    const widenedSet = engine.applyTransaction(snapshot, [setCommand], withAllowances({}));
    const widenedClear = engine.applyTransaction(snapshot, [clearCommand], withAllowances({}));

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + snapshot.structuralNodeCount() + ' structural nodes');
    console.log('default allowances | set: ' + outcomeOf(coldSet));
    console.log('widened allowances | set: ' + outcomeOf(widenedSet) + ' | clear: ' + outcomeOf(widenedClear) + ' | mapping steps: ' + stepsOf(widenedSet));

    const rows = [
        // Total transaction latency, end to end through the public entry point.
        measure('setMarks total (widened allowances)', 50, () => engine.applyTransaction(snapshot, [setCommand], withAllowances({})).commandsApplied),
        measure('clearMarks total (widened allowances)', 50, () => engine.applyTransaction(snapshot, [clearCommand], withAllowances({})).commandsApplied),
        // Isolated phase: the working copy the primitive plans against. The difference between this row and the
        // totals above is planning, prediction, reconstruction and canonical validation.
        measure('working-copy acquisition alone (canonical print + accepted re-read)', 50, () => engine.loadDocument(snapshot.canonicalText().text, null).nodeCount),
        // Isolated phase: the refusal path. A collapsed selection stops before a working copy exists, so this row
        // prices the preflight alone; a budget refusal stops after the copy and before any result node exists.
        measure('collapsed selection refused before any working copy', 200, () => engine.applyTransaction(snapshot, [setMarks(container, shape.set.first, shape.set.first, shape.set.marks)], null).commandsApplied),
        measure('affected-occurrence budget refusal (allowance 1)', 200, () => engine.applyTransaction(snapshot, [setCommand], withAllowances({ maxAffectedOccurrences: 1 })).commandsApplied),
        measure('result-node budget refusal (allowance 1)', 200, () => engine.applyTransaction(snapshot, [setCommand], withAllowances({ maxResultNodes: 1 })).commandsApplied),
        // A command with no canonical effect must return the origin snapshot without building a result.
        measure('no-change clearMarks of an absent mark', 200, () => engine.applyTransaction(snapshot, [clearMarks(container, shape.set.first, shape.set.second, [{ type: 'sparkles' }])], withAllowances({})).commandsApplied),
    ];

    console.log('');
    report(rows);
}

// ---------------------------------------------------------------------------
// M03: the resource charges, including the nested mark-value record
//
// The affected-occurrence charge and the predicted result-node requirement are engine internals, but each has an
// observable boundary. The colour boundary sitting exactly two above the bare-mark boundary is the direct evidence
// that the prediction charges the `ColorValue` record and not only the mark record that carries it.
// ---------------------------------------------------------------------------

const CHARGES = [
    { name: 'bare mark over one run', container: 'p1', source: HEAD + paragraph('p1', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL, set: { first: 2, second: 4, marks: [{ type: 'bold' }] } },
    { name: 'colour mark over one run (nested ColorValue)', container: 'p1', source: HEAD + paragraph('p1', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL, set: { first: 2, second: 4, marks: [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }] } },
    { name: 'theme colour mark (nested ColorValue with a tint)', container: 'p1', source: HEAD + paragraph('p1', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL, set: { first: 2, second: 4, marks: [{ type: 'highlight', value: { kind: 'theme', hex: '', theme: 'accent1', tint: 0.5 } }] } },
    { name: 'link mark with title and target (no nested record)', container: 'p1', source: HEAD + paragraph('p1', '[{"type":"text","text":"abcdef"}]') + ',' + TAIL, set: { first: 2, second: 4, marks: [{ type: 'link', href: 'https://example.test', title: 'T', target: '_blank' }] } },
    { name: 'whole-run colour over a marked run', container: 'pB', source: HEAD + paragraph('pB', '[{"type":"text","text":"abcdef","marks":[{"type":"bold"}]}]') + ',' + TAIL, set: { first: 0, second: 6, marks: [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }] } },
    { name: 'long run partition (1,200 code points)', container: 'pL', source: HEAD + paragraph('pL', '[{"type":"text","text":"' + 'a'.repeat(1200) + '"}]') + ',' + TAIL, set: { first: 2, second: 4, marks: [{ type: 'bold' }] } },
    { name: 'many-run selection (200 runs)', container: 'pR', source: HEAD + paragraph('pR', '[' + runs(200, 'q') + ']') + ',' + TAIL, set: { first: 1, second: 399, marks: [{ type: 'bold' }] } },
];

console.log('');
console.log('M03 resource charges (boundary probed through the public allowances)');

for (const shape of CHARGES) {
    const snapshot = load(shape.source);
    const command = setMarks(addressOf(snapshot, shape.container), shape.set.first, shape.set.second, shape.set.marks);

    const occurrenceCharge = smallestAllowance(snapshot, command, 'maxAffectedOccurrences');
    const resultNodes = smallestAllowance(snapshot, command, 'maxResultNodes');

    const occurrenceRefusal = engine.applyTransaction(snapshot, [command], withAllowances({ maxAffectedOccurrences: occurrenceCharge - 1 }));
    const nodeRefusal = engine.applyTransaction(snapshot, [command], withAllowances({ maxResultNodes: resultNodes - 1 }));

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + shape.source.length + ' source bytes · ' + snapshot.structuralNodeCount() + ' structural nodes');
    console.log('affected-occurrence charge: ' + occurrenceCharge + ' | one below: ' + outcomeOf(occurrenceRefusal));
    console.log('  reason: ' + reasonOf(occurrenceRefusal));
    console.log('result-node requirement: ' + resultNodes + ' | one below: ' + outcomeOf(nodeRefusal));
    console.log('  reason: ' + reasonOf(nodeRefusal));
}
