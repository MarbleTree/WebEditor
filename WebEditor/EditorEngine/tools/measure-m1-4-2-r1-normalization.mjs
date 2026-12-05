// WE-M1.4.2-R1 targeted measurements: bounded normalization window and empty-edit short circuit.
//
// WE-M1.4.2's baseline tool prices whole transactions across document shapes. This tool answers the
// two questions raised by the R1 findings, which that sweep cannot isolate:
//
//   F02  Does the local normalization window stay local when a long chain of metadata-equivalent
//        text runs is edited in the middle? The row count and the affected-occurrence charge decide
//        that, not the wall clock alone, so both are reported.
//   F03  Does a logically empty edit avoid working-copy acquisition? Latency and the identity of the
//        returned snapshot decide that.
//
// It measures the published bundle (dist/webeditor-engine.esm.js), because that artifact is what the
// Blazor host loads. Nothing here fails on a threshold: the numbers are evidence, not a target.
//
// Run after building:  npm run build && node tools/measure-m1-4-2-r1-normalization.mjs

const fs = (await import('node:fs')).default;
const engine = await import('../dist/webeditor-engine.esm.js');

const BUNDLE_BYTES = fs.readFileSync(new URL('../dist/webeditor-engine.esm.js', import.meta.url), 'utf8').length;

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

function document(sections) {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],' +
        '"sections":[' + sections.join(',') + ']}';
}

function section(id, blocks) {
    return '{"id":"' + id + '","blocks":[' + blocks + ']}';
}

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

// A chain of metadata-equivalent runs: every neighbour passes runMetadataEqual, so an edit in the
// middle exercises the merge fold to its widest authorized extent.
function equivalentRuns(count) {
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push('{"type":"text","text":"ab","marks":["bold"]}');
    }

    return runs.join(',');
}

// The same run count, but no two neighbours share metadata, so no merge is possible. The pair of
// shapes separates the merge work from the plain slice work.
function distinctRuns(count) {
    const runs = [];

    for (let index = 0; index < count; index += 1) {
        runs.push(index % 2 === 0 ? '{"type":"text","text":"ab","marks":["bold"]}' : '{"type":"text","text":"ab","marks":["italic"]}');
    }

    return runs.join(',');
}

const CHAIN_RUNS = 4000;

const SHAPES = [
    { name: 'equivalent run chain', source: document([section('s1', paragraph('p1', '[' + equivalentRuns(CHAIN_RUNS) + ']'))]) },
    { name: 'distinct run chain', source: document([section('s1', paragraph('p1', '[' + distinctRuns(CHAIN_RUNS) + ']'))]) },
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

function deleteSelection(container, startOffset, endOffset) {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: startOffset, affinity: 'downstream' },
            focus: { container, offset: endOffset, affinity: 'upstream' },
        },
    };
}

function replaceSelection(container, startOffset, endOffset, text) {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: startOffset, affinity: 'downstream' },
            focus: { container, offset: endOffset, affinity: 'upstream' },
        },
        text,
    };
}

function withAffectedAllowance(allowance) {
    return { limits: { maxAffectedOccurrences: allowance } };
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

function outcomeOf(transaction) {
    return transaction.status + ' / ' + transaction.commandsApplied + ' applied';
}

// The published snapshot's canonical text is the authoritative view of the container's run array.
function resultRunCount(snapshot) {
    const document = JSON.parse(snapshot.canonicalText().text);

    for (const section of document.sections) {
        const blocks = (section.blocks === undefined ? [] : section.blocks);

        for (const block of blocks) {
            if (block.id === 'p1' && Array.isArray(block.content)) {
                return block.content.length;
            }
        }
    }

    return -1;
}

console.log('WE-M1.4.2-R1 normalization and empty-edit measurements');
console.log('node ' + process.version + ' · bundle ' + BUNDLE_BYTES + ' bytes');

for (const shape of SHAPES) {
    const source = shape.source;
    const snapshot = load(source);
    const container = addressOf(snapshot, 'p1');
    const nodes = snapshot.structuralNodeCount();
    const originRuns = resultRunCount(snapshot);

    console.log('');
    console.log('shape: ' + shape.name + ' · ' + source.length + ' bytes · ' + nodes + ' structural nodes · ' +
        originRuns + ' text runs');

    // Edit the middle run so the fold has an equivalent neighbour on both sides.
    const middleRun = Math.floor(originRuns / 2);
    const caret = middleRun * 2 + 1;

    const coldRows = [
        measure('cold insertText in the middle run', 1,
            () => engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], null).commandsApplied),
    ];

    // A short discarded pass lets the JIT reach its steady state before the warm rows are priced.
    for (let index = 0; index < 20; index += 1) {
        engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], null);
        engine.applyTransaction(snapshot, [deleteSelection(container, caret, caret + 1)], null);
        engine.applyTransaction(snapshot, [replaceSelection(container, caret, caret + 1, 'XY')], null);
    }

    const warmRows = [
        measure('insertText in the middle run', 100,
            () => engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], null).commandsApplied),
        measure('deleteSelection inside one run', 100,
            () => engine.applyTransaction(snapshot, [deleteSelection(container, caret, caret + 1)], null).commandsApplied),
        measure('replaceSelection inside one run', 100,
            () => engine.applyTransaction(snapshot, [replaceSelection(container, caret, caret + 1, 'XY')], null).commandsApplied),
    ];

    report(coldRows);
    console.log('');
    report(warmRows);

    const applied = engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], null);

    console.log('');
    console.log('normalization window | outcome: ' + outcomeOf(applied) +
        ' | result runs: ' + resultRunCount(applied.snapshot) +
        ' | origin runs: ' + originRuns +
        ' | absorbed: ' + (originRuns - resultRunCount(applied.snapshot)) + ' runs');

    // Charge probe: the smallest allowance that still applies is the charge, so scan upward.
    let charge = 0;

    for (let probe = 1; probe <= 64; probe += 1) {
        const attempt = engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], withAffectedAllowance(probe));

        if (attempt.status === 'applied') {
            charge = probe;
            break;
        }
    }

    const atBudget = engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], withAffectedAllowance(charge));
    const beyondBudget = charge === 1 ? null : engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], withAffectedAllowance(charge - 1));

    console.log('affected-occurrence charge | exact: ' + charge + ' (' + outcomeOf(atBudget) +
        ') | one beyond: ' + (charge - 1) + ' (' + (beyondBudget === null ? 'allowance floor' : outcomeOf(beyondBudget)) + ')');

    const budgetRows = [
        measure('budget refusal one occurrence beyond the charge', 100,
            () => engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], withAffectedAllowance(charge - 1)).commandsApplied),
    ];

    console.log('');
    report(budgetRows);

    // Empty edits: the short circuit must return the origin snapshot itself, so the identity check
    // below proves no working copy and no result snapshot were built.
    const emptyEdits = [
        ['empty insertText at container start', insertText(container, 0, '')],
        ['empty insertText inside a run', insertText(container, caret, '')],
        ['empty insertText at container end', insertText(container, originRuns * 2, '')],
        ['collapsed deleteSelection', deleteSelection(container, caret, caret)],
        ['collapsed replaceSelection with empty text', replaceSelection(container, caret, caret, '')],
    ];

    console.log('');

    for (const [label, command] of emptyEdits) {
        const cold = engine.applyTransaction(snapshot, [command], null);
        const identity = cold.snapshot === snapshot;

        console.log(label + ' | outcome: ' + outcomeOf(cold) + ' | snapshot identity preserved: ' + (identity ? 'yes' : 'no'));

        report([
            measure(label, 500,
                () => engine.applyTransaction(snapshot, [command], null).commandsApplied),
        ]);
    }

    console.log('');

    // A changed transaction on the same shape prices the cost the empty edits avoid.
    const changedRows = [
        measure('changed insertText (same shape, for contrast)', 100,
            () => engine.applyTransaction(snapshot, [insertText(container, caret, 'X')], null).commandsApplied),
    ];

    report(changedRows);
}
