// WE-M1.5-A (WP4, WP6): the retention cost of the bounded snapshot history over the agreed primary workload.
//
// The primary workload is a document of roughly 30 000 to 60 000 characters. This run measures what one history
// actually retains for that workload under the initial proposed allowances, in both shapes the review named:
// sparse prose (few structural nodes, long runs) and heavily formatted prose (many runs, many structural nodes).
//
// Methodology, stated so the rows can be read honestly:
//   * Every figure is the accounting the history layer publishes for itself (`history.retention()`), not a
//     measurement of the JavaScript heap. The allowances are deterministic resource limits on that accounting.
//   * "retained payload" is the UTF-8 length of each retained snapshot's canonical text, summed over UNIQUE
//     snapshots. A snapshot shared by two group boundaries is measured once.
//   * The currently active snapshot is excluded from the charge, so the rows describe what a history adds to the
//     document a session already holds rather than double-counting the document itself.
//   * Heap deltas are reported as corroboration only. They are not allocation evidence and nothing here fails on
//     a threshold: the numbers are evidence, not a target.
//   * Undo and redo rows prove the retained states are the right states, by canonical byte equality, before any
//     cost row is worth reading.
//
// Run after building:  npm run build && node tools/measure-m1-5-snapshot-retention.mjs

const engine = await import('../dist/webeditor-engine.esm.js');

const fs = (await import('node:fs')).default;
const crypto = (await import('node:crypto')).default;

const BUNDLE_URL = new URL('../dist/webeditor-engine.esm.js', import.meta.url);
const BUNDLE_BYTES = fs.readFileSync(BUNDLE_URL);

const HEAD = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[';
const TAIL = ']}]}';

const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'kilo', 'lima', 'mike'];

function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

function wordRun(target) {
    let text = '';
    let word = 0;
    while (text.length < target) {
        text += WORDS[word % WORDS.length] + ' ';
        word += 1;
    }
    return text.trim();
}

// Sparse prose: one long run per paragraph, so the node count stays low and the payload carries the text.
function sparseDocument(targetChars) {
    const blocks = [];
    let total = 0;
    while (total < targetChars) {
        const text = wordRun(180);
        blocks.push(paragraph('p' + blocks.length, '[{"text":' + JSON.stringify(text) + '}]'));
        total += text.length;
    }
    return HEAD + blocks.join(',') + TAIL;
}

// Heavily formatted prose: four marked runs per paragraph, so the same text costs several times the nodes.
function formattedDocument(targetChars) {
    const blocks = [];
    let total = 0;
    while (total < targetChars) {
        const runs = [];
        for (let run = 0; run < 4; run += 1) {
            const text = wordRun(45);
            runs.push('{"text":' + JSON.stringify(text) + ',"marks":["bold"]}');
            total += text.length;
        }
        blocks.push(paragraph('p' + blocks.length, '[' + runs.join(',') + ']'));
    }
    return HEAD + blocks.join(',') + TAIL;
}

function snapshotOf(source) {
    const loaded = engine.loadDocument(source, null);
    if (!loaded.accepted) {
        throw new Error('the workload must load: ' + JSON.stringify(loaded.diagnostics));
    }
    const made = engine.createSnapshot(loaded.document, null);
    if (!made.ok) {
        throw new Error('the workload must be accepted: ' + JSON.stringify(made.diagnostics));
    }
    return made.snapshot;
}

function canonicalBytes(snapshot) {
    const printed = snapshot.canonicalText();
    if (!printed.ok) {
        throw new Error('the snapshot must print: ' + JSON.stringify(printed.diagnostics));
    }
    return Buffer.byteLength(printed.text, 'utf8');
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);
    if (found.status !== 'found') {
        throw new Error('the block must resolve: ' + found.status);
    }
    return found.address;
}

function typed(snapshot, offset, text) {
    return { kind: 'insertText', container: addressOf(snapshot, 'p0'), offset, affinity: 'downstream', text };
}

function opened(overrides) {
    const made = engine.createHistory(overrides === null ? null : { limits: overrides, grouping: null, maxDiagnostics: 8 });
    if (!made.ok) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }
    return made.history;
}

/** Apply one accepted typing transaction against the state the history holds and record it. */
function typeOnce(history, origin, group, elapsedMs) {
    const transaction = engine.applyTransaction(origin, [typed(origin, 0, 'x')], null);
    if (transaction.snapshot === null) {
        throw new Error('the edit must apply: ' + transaction.status);
    }
    const recorded = history.recordTransaction(transaction, {
        beforeSelection: null,
        afterSelection: null,
        group,
        elapsedMs,
        expectedActivation: null,
    });
    if (!recorded.recorded) {
        throw new Error('the entry must be retainable at this size: ' + recorded.reason);
    }
    return transaction.snapshot;
}

function row(label, value) {
    console.log('    ' + label.padEnd(26) + ' | ' + value);
}

function heapDelta(closure) {
    global.gc === undefined ? 0 : global.gc();
    const before = process.memoryUsage().heapUsed;
    closure();
    const after = process.memoryUsage().heapUsed;
    return after - before;
}

const shapes = [
    { name: '30 000 sparse prose', source: sparseDocument(30_000) },
    { name: '30 000 formatted prose', source: formattedDocument(30_000) },
    { name: '60 000 sparse prose', source: sparseDocument(60_000) },
    { name: '60 000 formatted prose', source: formattedDocument(60_000) },
];

const measured = shapes.map((shape) => {
    const snapshot = snapshotOf(shape.source);
    return {
        name: shape.name,
        snapshot,
        bytes: canonicalBytes(snapshot),
        nodes: snapshot.structuralNodeCount(),
    };
});

console.log('');
console.log('[Artifact measured] the bundle this run imports, hashed before any figure below is read');
console.log('  path      | ' + BUNDLE_URL.pathname.replace(/^\//, ''));
console.log('  bytes     | ' + BUNDLE_BYTES.length);
console.log('  sha256    | ' + crypto.createHash('sha256').update(BUNDLE_BYTES).digest('hex'));

console.log('');
console.log('[Document shapes] canonical bytes | structural nodes');

for (const shape of measured) {
    console.log('  ' + shape.name.padEnd(22) + ' | ' + String(shape.bytes).padStart(9) + ' | ' + String(shape.nodes).padStart(6));
}

console.log('');
console.log('[Retention under the default allowances, every transaction its own undo group]');

for (const shape of measured) {
    const snapshot = shape.snapshot;
    const history = opened(null);
    history.activate(snapshot, null);

    let current = snapshot;
    let previous = snapshot;
    for (let index = 0; index < 50; index += 1) {
        previous = current;
        current = typeOnce(history, current, 'single', null);
    }

    const retention = history.retention();
    const ratio = retention.retainedPayloadBytes / shape.bytes;

    console.log('  ' + shape.name);
    row('undo groups', retention.undoGroups);
    row('entries', retention.entries);
    row('unique snapshots', retention.uniqueSnapshots);
    row('retained nodes', retention.retainedNodes);
    row('retained payload', retention.retainedPayloadBytes + ' bytes');
    row('payload / document', ratio.toFixed(2) + ' x');
    row('nodes / document', (retention.retainedNodes / shape.nodes).toFixed(2) + ' x');
    row('retired groups', retention.retiredGroups);
    row('truncated', retention.truncated);
    row('allowance headroom', (8 * 1024 * 1024 - retention.retainedPayloadBytes) + ' bytes of the 8 MiB budget');

    // The retained states have to be the right states before any of the above is worth reading.
    const expectedBefore = previous.canonicalText().text;
    const expectedAfter = current.canonicalText().text;
    const undone = history.undo(null);
    const restored = undone.status === 'restored' ? undone.snapshot.canonicalText().text : '';
    const redone = history.redo(null);
    const returned = redone.status === 'restored' ? redone.snapshot.canonicalText().text : '';
    row('undo restores byte-exact', restored === expectedBefore);
    row('redo restores byte-exact', returned === expectedAfter);
    row('undo of a 50-group chain', (() => {
        let steps = 0;
        let walk = history.undo(null);
        while (walk.status === 'restored') {
            steps += 1;
            walk = history.undo(null);
        }
        return steps + ' further undos, then ' + walk.status;
    })());
    history.dispose();
}

console.log('');
console.log('[The same workload with the typing coalesced into one group]');

for (const shape of measured) {
    const snapshot = shape.snapshot;
    const history = opened(null);
    history.activate(snapshot, null);

    let current = snapshot;
    for (let index = 0; index < 50; index += 1) {
        current = typeOnce(history, current, 'typing', 40);
    }

    const retention = history.retention();
    console.log('  ' + shape.name);
    row('undo groups', retention.undoGroups);
    row('entries', retention.entries);
    row('unique snapshots', retention.uniqueSnapshots);
    row('retained payload', retention.retainedPayloadBytes + ' bytes');
    row('payload / document', (retention.retainedPayloadBytes / shape.bytes).toFixed(2) + ' x');
    row('retired groups', retention.retiredGroups);
    row('truncated', retention.truncated);
    row('group length bound', history.groups()[0].entries.length + ' entries in one boundary');
    history.dispose();
}

console.log('');
console.log('[Eviction: the same workload against a deliberately tight allowance]');

for (const shape of measured) {
    const snapshot = shape.snapshot;
    const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: shape.nodes * 6, maxHistoryRetainedPayloadBytes: null });
    history.activate(snapshot, null);

    let current = snapshot;
    let refused = 0;
    for (let index = 0; index < 50; index += 1) {
        current = typeOnce(history, current, 'single', null);
        if (history.retention().truncated) {
            refused += 1;
        }
    }

    const retention = history.retention();
    console.log('  ' + shape.name + ' against a node allowance of six documents');
    row('undo groups kept', retention.undoGroups);
    row('retired groups', retention.retiredGroups);
    row('truncated', retention.truncated);
    row('records that truncated', refused + ' of 50');
    row('oversized entries', retention.oversizedEntries);
    row('forward edits all applied', retention.entries + retention.retiredGroups === 50);
    row('undo still available', history.undo(null).status);
    history.dispose();
}

console.log('');
console.log('[Heap corroboration, reported as corroboration only]');

for (const shape of measured) {
    const snapshot = shape.snapshot;
    const history = opened(null);
    history.activate(snapshot, null);
    const delta = heapDelta(() => {
        let current = snapshot;
        for (let index = 0; index < 50; index += 1) {
            current = typeOnce(history, current, 'single', null);
        }
    });
    console.log('  ' + shape.name);
    row('heapUsed delta', delta + ' bytes over 50 published snapshots plus their history records');
    history.dispose();
}

console.log('');
console.log('Limitations these rows do not remove: every figure is the history layer\'s own published accounting, not a');
console.log('measurement of the JavaScript heap, so the allowances bound the accounting rather than guaranteeing a heap');
console.log('size (WP4); the retained payload is the canonical text length of each unique snapshot, which is what the');
console.log('layer measures, not the engine\'s internal object graph; no row is a phase decomposition of another row;');
console.log('TD-73 (the cost of publishing a whole new snapshot per transaction) is not resolved here, and the rows above');
console.log('are exactly the shape that resolution has to improve - a history that stores per-transaction deltas instead');
console.log('of whole states would retain far less payload at the same group count.');
