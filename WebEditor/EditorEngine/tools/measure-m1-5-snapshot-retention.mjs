// WE-M1.5-A-R1 (WP5): the retention cost of the bounded snapshot history over the agreed primary workload.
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
//   * A snapshot is charged when a retained history entry or open group refers to it, which includes the snapshot
//     the session currently holds whenever the newest group's after boundary is that snapshot. A document with no
//     retained history reference is not charged at all, so the allowances never become an artificial document
//     size limit.
//   * Undo and redo publish a fresh active snapshot and charge nothing for it: the states a history keeps are the
//     states its groups name. The restoration rows below show that the charge does not move while restorations run.
//   * Heap deltas are reported as corroboration only. They are not allocation evidence and nothing here fails on
//     a threshold: the numbers are evidence, not a target.
//   * Undo and redo rows prove the retained states are the right states, by canonical byte equality, before any
//     cost row is worth reading.
//
// Run after building:  npm run build && node tools/measure-m1-5-snapshot-retention.mjs
// Add --expose-gc to get the heap corroboration rows; without it those rows say "not measured" rather than guess.
// The run writes its evidence to verification/WE-M1.5-A-R1/snapshot-retention-r1.json and the matching
// .md rendering next to it; set SNAPSHOT_RETENTION_OUT to redirect the JSON.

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

// WE-M1.5-A-R1 (C01): recording, undo and redo each require the activation the caller believes is current, so the
// measurement names the activation its history publishes at the moment of the call.
function guardOf(history) {
    const activation = history.currentActivation();
    if (activation === null) {
        throw new Error('the history must hold a state before an operation can name it');
    }
    return activation.identity;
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
        expectedActivation: guardOf(history),
    });
    if (!recorded.recorded) {
        throw new Error('the entry must be retainable at this size: ' + recorded.reason);
    }
    return transaction.snapshot;
}

// Every row the run prints is also recorded, so the same figures can be published as a machine-readable artifact.
const RECORDS = [];
let CURRENT = null;

function scenario(name) {
    CURRENT = { name, rows: [] };
    RECORDS.push(CURRENT);
    console.log('  ' + name);
}

function row(label, value) {
    console.log('    ' + label.padEnd(26) + ' | ' + value);
    CURRENT.rows.push({ label, value });
}

/**
 * Heap corroboration needs a synchronous collection point. Without `--expose-gc` the engine collects whenever it
 * likes, which makes a before/after delta meaningless rather than merely imprecise, so the run declines to report
 * one instead of publishing noise.
 */
function heapDelta(closure) {
    if (typeof globalThis.gc !== 'function') {
        return null;
    }
    globalThis.gc();
    const before = process.memoryUsage().heapUsed;
    closure();
    globalThis.gc();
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

    scenario(shape.name + ' — default allowances, one undo group per transaction');
    row('undo groups', retention.undoGroups);
    row('entries', retention.entries);
    row('unique snapshots', retention.uniqueSnapshots);
    row('retained nodes', retention.retainedNodes);
    row('retained payload', retention.retainedPayloadBytes + ' bytes');
    row('payload / document', ratio.toFixed(2) + ' x');
    row('nodes / document', (retention.retainedNodes / shape.nodes).toFixed(2) + ' x');
    row('retired groups', retention.retiredGroups);
    row('truncated', retention.truncated);
    row('unmeasurable snapshots', retention.unmeasurableSnapshots);
    row('zero-net groups removed', retention.zeroNetGroupsRemoved);
    row('allowance headroom', (8 * 1024 * 1024 - retention.retainedPayloadBytes) + ' bytes of the 8 MiB budget');

    // The retained states have to be the right states before any of the above is worth reading.
    const expectedBefore = previous.canonicalText().text;
    const expectedAfter = current.canonicalText().text;
    const undone = history.undo({ expectedActivation: guardOf(history) });
    const restored = undone.status === 'restored' ? undone.snapshot.canonicalText().text : '';
    const redone = history.redo({ expectedActivation: guardOf(history) });
    const returned = redone.status === 'restored' ? redone.snapshot.canonicalText().text : '';
    row('undo restores byte-exact', restored === expectedBefore);
    row('redo restores byte-exact', returned === expectedAfter);
    row('undo of a 50-group chain', (() => {
        let steps = 0;
        let walk = history.undo({ expectedActivation: guardOf(history) });
        while (walk.status === 'restored') {
            steps += 1;
            walk = history.undo({ expectedActivation: guardOf(history) });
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
    scenario(shape.name + ' — the same workload coalesced into one typing group');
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
console.log('[Restoration: undo and redo publish a fresh active snapshot and charge nothing for it]');

for (const shape of measured) {
    const snapshot = shape.snapshot;
    const history = opened(null);
    history.activate(snapshot, null);

    let current = snapshot;
    for (let index = 0; index < 20; index += 1) {
        current = typeOnce(history, current, 'single', null);
    }

    const before = history.retention();
    const startedAt = performance.now();
    let restored = 0;
    for (let index = 0; index < 10; index += 1) {
        if (history.undo({ expectedActivation: guardOf(history) }).status === 'restored') {
            restored += 1;
        }
        if (history.redo({ expectedActivation: guardOf(history) }).status === 'restored') {
            restored += 1;
        }
    }
    const elapsedMs = performance.now() - startedAt;
    const after = history.retention();

    scenario(shape.name + ' — 10 undo and 10 redo steps over a 20-group chain');
    row('restorations', restored + ' of 20 attempted');
    row('elapsed', elapsedMs.toFixed(1) + ' ms (evidence only, no threshold)');
    row('charge before', before.uniqueSnapshots + ' snapshots, ' + before.retainedPayloadBytes + ' bytes');
    row('charge after', after.uniqueSnapshots + ' snapshots, ' + after.retainedPayloadBytes + ' bytes');
    row('charge unchanged', after.uniqueSnapshots === before.uniqueSnapshots && after.retainedPayloadBytes === before.retainedPayloadBytes);
    const activation = history.currentActivation();
    row('activation sequence', activation === null ? 'none' : activation.sequence + ' history operations since activation');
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
    scenario(shape.name + ' — eviction against a node allowance of six documents');
    row('undo groups kept', retention.undoGroups);
    row('retired groups', retention.retiredGroups);
    row('truncated', retention.truncated);
    row('records that truncated', refused + ' of 50');
    row('oversized entries', retention.oversizedEntries);
    row('forward edits all applied', retention.entries + retention.retiredGroups === 50);
    row('undo still available', history.undo({ expectedActivation: guardOf(history) }).status);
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
    scenario(shape.name + ' — heap corroboration over 50 published snapshots');
    row('heapUsed delta', delta === null
        ? 'not measured (re-run with --expose-gc for a synchronous collection point)'
        : delta + ' bytes over 50 published snapshots plus their history records');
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

// --------------------------------------------------------------------- evidence artifacts

const repoRoot = new URL('../../../', import.meta.url);
const OUT_DIR = new URL('verification/WE-M1.5-A-R1/', repoRoot);
const OUT = process.env.SNAPSHOT_RETENTION_OUT
    ? new URL(process.env.SNAPSHOT_RETENTION_OUT)
    : new URL('snapshot-retention-r1.json', OUT_DIR);
const OUT_MD = new URL('snapshot-retention-r1.md', OUT_DIR);

const report = {
    tool: 'tools/measure-m1-5-snapshot-retention.mjs',
    checkpoint: 'WE-M1.5-A-R1',
    workPackage: 'WP5 — reproducible retention measurement at 30 000 and 60 000 characters',
    runAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    allowances: {
        defaults: { groups: 50, retainedNodes: 32_768, retainedPayloadBytes: 8 * 1024 * 1024 },
        ceilings: { groups: 200, retainedNodes: 131_072, retainedPayloadBytes: 32 * 1024 * 1024 },
        note: 'deterministic limits on the published accounting, not a guarantee of JavaScript heap consumption',
    },
    chargingRule: 'a snapshot is charged once when a retained group or an open group refers to it, including the '
        + 'snapshot the session currently holds when the newest group names it; a document with no retained '
        + 'reference is not charged at all',
    bundle: {
        path: 'WebEditor/EditorEngine/dist/webeditor-engine.esm.js',
        bytes: BUNDLE_BYTES.length,
        sha256: crypto.createHash('sha256').update(BUNDLE_BYTES).digest('hex'),
    },
    shapes: measured.map((shape) => ({ name: shape.name, canonicalBytes: shape.bytes, structuralNodes: shape.nodes })),
    scenarios: RECORDS,
    limitations: [
        'every figure is the history layer\'s own published accounting, not a measurement of the JavaScript heap',
        'the retained payload is the canonical text length of each unique snapshot, not the engine\'s internal object graph',
        'no row is a phase decomposition of another row',
        'heap deltas are corroboration only and no row is compared against a machine-dependent threshold',
        'TD-73 (a whole new snapshot per transaction) is not resolved by this run',
    ],
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');

const markdown = [];
markdown.push('# WE-M1.5-A-R1 — bounded snapshot retention evidence');
markdown.push('');
markdown.push('Produced by `node tools/measure-m1-5-snapshot-retention.mjs` against the built engine bundle.');
markdown.push('');
markdown.push('| Field | Value |');
markdown.push('| --- | --- |');
markdown.push('| Run (UTC) | ' + report.runAt + ' |');
markdown.push('| Node | ' + report.node + ' |');
markdown.push('| Platform | ' + report.platform + ' ' + report.arch + ' |');
markdown.push('| Bundle bytes | ' + report.bundle.bytes + ' |');
markdown.push('| Bundle SHA-256 | `' + report.bundle.sha256 + '` |');
markdown.push('');
markdown.push('Allowances under which the run was taken: '
    + '50 groups / 32 768 nodes / 8 MiB payload by default, '
    + '200 groups / 131 072 nodes / 32 MiB payload at the ceiling. '
    + 'Charging rule: ' + report.chargingRule + '.');
markdown.push('');
markdown.push('## Document shapes');
markdown.push('');
markdown.push('| Shape | Canonical bytes | Structural nodes |');
markdown.push('| --- | ---: | ---: |');
for (const shape of report.shapes) {
    markdown.push('| ' + shape.name + ' | ' + shape.canonicalBytes + ' | ' + shape.structuralNodes + ' |');
}
markdown.push('');
markdown.push('## Scenarios');
for (const record of RECORDS) {
    markdown.push('');
    markdown.push('### ' + record.name);
    markdown.push('');
    markdown.push('| Measure | Value |');
    markdown.push('| --- | ---: |');
    for (const entry of record.rows) {
        markdown.push('| ' + entry.label + ' | ' + entry.value + ' |');
    }
}
markdown.push('');
markdown.push('## Limitations these rows do not remove');
markdown.push('');
for (const limitation of report.limitations) {
    markdown.push('- ' + limitation);
}
markdown.push('');

fs.writeFileSync(OUT_MD, markdown.join('\n') + '\n', 'utf8');

console.log('');
console.log('[Evidence written]');
console.log('  ' + OUT.href);
console.log('  ' + OUT_MD.href);

