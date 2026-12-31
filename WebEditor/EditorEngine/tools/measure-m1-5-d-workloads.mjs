// WE-M1.5-D (WP4, WP5): the reproducible workload matrix over the accepted snapshot history.
//
// This is the engine half of the D measurement. It measures the work the canonical engine and the history layer do
// for the workloads the review named, and it deliberately measures nothing about the browser: end-to-end projection
// presentation belongs to `measure-m1-5-d-browser.mjs`, and no row below may be read as a projection cost. Where the
// instrumentation does permit a split, the split is made: the transaction row is the engine's own work, the recording
// row is the history layer's work on the transaction that row produced, and the restoration rows are the history
// layer's work returning a state the engine then publishes.
//
// The five workloads are the established reproducible shapes, reused from the accepted measurement tools rather
// than re-invented:
//
//   1. sparse prose, roughly 30 000 characters          (sparseDocument, as in the accepted retention tool)
//   2. sparse prose, roughly 60 000 characters
//   3. run/mark-heavy prose, roughly 30 000 characters   (formattedDocument)
//   4. run/mark-heavy prose, roughly 60 000 characters
//   5. the established roughly 6 003-node formatted stress shape (formattedRuns(2000), as in measure-m1-4-2)
//
// The product-owner practical target is ten to twenty letter-size pages. These fixtures are described by their
// measured character, paragraph, run, mark, canonical-byte and structural-node counts, which is what was actually
// produced. None of them is represented as an exact physical page count, and no row converts a character count into
// one.
//
// Methodology, stated so the rows can be read honestly:
//   * Timings are wall-clock `performance.now()` deltas in the Node process running this tool. They are evidence,
//     never thresholds: no row is compared against a duration and nothing here fails because a measurement was slow
//     (PF-4, F08). No machine-dependent performance threshold is introduced, in this tool or in CI.
//   * Percentiles use the accepted nearest-rank convention, `ceil(p / 100 * n)`; the sample count is printed beside
//     every distribution so a reader can discount a thin one.
//   * A stage that was never reached is reported as `not measured`, never as zero.
//   * Load rows are independent repetitions of the same stage. The editing rows are consecutive operations inside
//     one live session, which is the condition being measured: the retained branch grows as the session types, and a
//     fresh session per sample would measure a different thing.
//   * Retention figures are the history layer's own published accounting (`history.retention()`), not a measurement
//     of the JavaScript heap. Heap deltas are reported separately, and only when `--expose-gc` gives a synchronous
//     collection point; without that row says `not measured` rather than infer heap use from payload size.
//   * The allowances are the reviewed ones and this run never changes them. They are read back into the evidence so
//     the figures below are visibly bounded by the reviewed numbers.
//
// Run after building:  npm run build && node tools/measure-m1-5-d-workloads.mjs
// Add --expose-gc for the heap corroboration rows. M15D_WARMUP / M15D_MEASURED change the sample counts, M15D_GROUPS
// changes the extended-editing length, and M15D_D_OUT redirects the JSON. The evidence goes to
// verification/WE-M1.5-D/workloads.json with the matching .md rendering beside it, outside WebEditor/ so the project
// compilation and production-isolation boundaries are untouched.

const engine = await import('../dist/webeditor-engine.esm.js');

const fs = (await import('node:fs')).default;
const crypto = (await import('node:crypto')).default;

const BUNDLE_URL = new URL('../dist/webeditor-engine.esm.js', import.meta.url);
const BUNDLE_BYTES = fs.readFileSync(BUNDLE_URL);

// --------------------------------------------------------------------- fixtures, shared with the browser measurement tool

// The generators, the fixture description and the five-workload list live in one module so the two D tools measure the
// same bytes and can prove it from the digests each records. See `m1-5-d-fixtures.mjs`.
const {
    WORKLOADS,
    describeFixture,
} = await import('./m1-5-d-fixtures.mjs');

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

function canonicalText(snapshot) {
    const printed = snapshot.canonicalText();
    if (!printed.ok) {
        throw new Error('the snapshot must print: ' + JSON.stringify(printed.diagnostics));
    }
    return printed.text;
}

function addressOf(snapshot, id) {
    const found = engine.findById(snapshot, id, null);
    if (found.status !== 'found') {
        throw new Error('the block must resolve: ' + found.status);
    }
    return found.address;
}

// --------------------------------------------------------------------- commands

function typed(snapshot, offset, text) {
    return { kind: 'insertText', container: addressOf(snapshot, 'p0'), offset, affinity: 'downstream', text };
}

function marked(snapshot, first, second) {
    const container = addressOf(snapshot, 'p0');
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        // italic, not bold: the run/mark-heavy and stress fixtures are already bold over that range, and a mark the
        // document already carries produces a byte-identical result the history correctly reports as no-change. The
        // formatting row must measure a formatting operation that changes the document.
        marks: [{ type: 'italic' }],
    };
}

function split(snapshot, offset, newId) {
    return { kind: 'splitBlock', container: addressOf(snapshot, 'p0'), offset, affinity: 'downstream', newId };
}

function merged(snapshot, firstId, secondId) {
    return { kind: 'mergeBlocks', first: addressOf(snapshot, firstId), second: addressOf(snapshot, secondId) };
}

// --------------------------------------------------------------------- history

const ALLOWANCES = {
    defaults: { maxHistoryUndoGroups: 50, maxHistoryRetainedNodes: 32_768, maxHistoryRetainedPayloadBytes: 8 * 1024 * 1024 },
    ceilings: { maxHistoryUndoGroups: 200, maxHistoryRetainedNodes: 131_072, maxHistoryRetainedPayloadBytes: 32 * 1024 * 1024 },
};

function opened(overrides) {
    const made = engine.createHistory(overrides === null ? null : { limits: overrides, grouping: null, maxDiagnostics: 8 });
    if (!made.ok) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }
    return made.history;
}

function guardOf(history) {
    const activation = history.currentActivation();
    if (activation === null) {
        throw new Error('the history must hold a state before an operation can name it');
    }
    return activation.identity;
}

/** Apply one transaction and record it, naming the activation the history publishes for itself.
 * Two different refusals are possible and they are reported apart. The canonical engine may refuse a forward edit for
 * its own reasons (its occurrence budget on a very wide paragraph is one way); that is the engine's bound, not the
 * history's, and it is recorded as such. A history that cannot retain an entry never refuses the edit: the transaction
 * still applies, the entry is dropped, the undo branch may be severed, and the reason is returned rather than thrown
 * (WP2: a limit must never refuse an otherwise valid forward edit). */
function editOnce(history, origin, command, group, elapsedMs) {
    const transaction = engine.applyTransaction(origin, [command], null);
    if (transaction.snapshot === null) {
        const code = (transaction.diagnostics ?? [])[0]?.code ?? transaction.status;
        return { snapshot: origin, recorded: false, reason: code, truncated: false, refused: true };
    }
    const recorded = history.recordTransaction(transaction, {
        beforeSelection: null,
        afterSelection: null,
        group,
        elapsedMs,
        expectedActivation: guardOf(history),
    });
    return {
        snapshot: transaction.snapshot,
        recorded: recorded.recorded,
        reason: recorded.reason,
        truncated: recorded.truncated,
        refused: false,
    };
}

// --------------------------------------------------------------------- measurement

const WARMUP = Number(process.env.M15D_WARMUP ?? 3);
const SAMPLES = Number(process.env.M15D_MEASURED ?? 25);
const GROUPS = Number(process.env.M15D_GROUPS ?? 60);

function percentile(sorted, p) {
    // The accepted nearest-rank convention: the sample at ceil(p / 100 * n), 1-based.
    const rank = Math.ceil((p / 100) * sorted.length);
    return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

function aggregate(samples) {
    if (samples.length === 0) {
        return null;
    }
    const sorted = [...samples].sort((a, b) => a - b);
    let sum = 0;
    for (const value of sorted) sum += value;
    return {
        samples: sorted.length,
        minMs: sorted[0],
        medianMs: percentile(sorted, 50),
        p95Ms: percentile(sorted, 95),
        maxMs: sorted[sorted.length - 1],
        sumMs: sum,
    };
}

function describeTiming(value) {
    if (value === null) {
        return 'not measured';
    }
    return value.samples + ' samples | median ' + value.medianMs.toFixed(2)
        + ' ms | p95 ' + value.p95Ms.toFixed(2)
        + ' ms | min ' + value.minMs.toFixed(2)
        + ' ms | max ' + value.maxMs.toFixed(2)
        + ' ms (evidence only, no threshold)';
}

function timed(work, warmup, count) {
    for (let index = 0; index < warmup; index += 1) {
        work();
    }
    const samples = [];
    for (let index = 0; index < count; index += 1) {
        const startedAt = performance.now();
        work();
        samples.push(performance.now() - startedAt);
    }
    return aggregate(samples);
}

/**
 * Time a stage whose samples may legitimately stop being retained. The distribution is built from the samples in which
 * the forward edit the stage names actually applied: a sample the canonical engine refused never did that work, and
 * averaging it in would report the cost of a refusal as the cost of the operation (R1 F-D01). What the history did with
 * the transaction the engine produced is counted beside it rather than folded into the same figure, because a history
 * that declines to retain an entry and an engine that refuses an edit are different answers (R1 F-D02).
 */
function timedEdit(work, warmup, count) {
    for (let index = 0; index < warmup; index += 1) {
        work();
    }
    const samples = [];
    const notRetained = new Map();
    const refused = new Map();
    for (let index = 0; index < count; index += 1) {
        const startedAt = performance.now();
        const outcome = work();
        const elapsedMs = performance.now() - startedAt;
        if (outcome.refused) {
            refused.set(outcome.reason, (refused.get(outcome.reason) ?? 0) + 1);
            continue;
        }
        samples.push(elapsedMs);
        if (!outcome.recorded) {
            notRetained.set(outcome.reason, (notRetained.get(outcome.reason) ?? 0) + 1);
        }
    }
    return { timing: aggregate(samples), attempted: count, applied: samples.length,
        notRetained: notRetained, refused: refused };
}

/**
 * Time only the history layer's acceptance of a transaction the engine already produced. The transaction is built
 * outside the timed region so the recording row cannot be read as an engine row; the branch advances between samples,
 * which is the condition a typing session is actually in. A record the history declined to keep is counted beside the
 * distribution rather than averaged into it (R1 F-D01): the stage names the history's acceptance, and a declined
 * acceptance is that stage answering "no" rather than doing the work.
 */
function timedRecorded(prepare, record, warmup, count) {
    for (let index = 0; index < warmup; index += 1) {
        record(prepare());
    }
    const samples = [];
    const notRetained = new Map();
    for (let index = 0; index < count; index += 1) {
        const transaction = prepare();
        const startedAt = performance.now();
        const outcome = record(transaction);
        const elapsedMs = performance.now() - startedAt;
        if (!outcome.recorded) {
            notRetained.set(outcome.reason, (notRetained.get(outcome.reason) ?? 0) + 1);
            continue;
        }
        samples.push(elapsedMs);
    }
    return { timing: aggregate(samples), attempted: count, applied: samples.length,
        notRetained: notRetained, refused: new Map() };
}

function tallyLabel(tally) {
    return [...tally].map((entry) => entry[0] + ' x' + entry[1]).join(', ') || 'none';
}

function describeEdit(value) {
    let label = describeTiming(value.timing);
    label += ' | attempted ' + value.attempted + ' | applied ' + value.applied;
    if (value.refused.size > 0) {
        label += ' | forward edit refused by the engine ' + tallyLabel(value.refused);
    }
    if (value.notRetained.size > 0) {
        label += ' | history record declined ' + tallyLabel(value.notRetained);
    }
    return label;
}

/**
 * Time a restoration stage in which every sample has to start from a branch the direction can actually restore.
 *
 * A branch that has run out of groups answers `no-entry` in a fraction of a millisecond, and a distribution that mixes
 * those answers with real restorations reports the cost of the refusal as the median of the restoration: the formatted
 * 60 000-character workload published a zero-millisecond median from seven restorations and eighteen empty-history
 * answers (R1 F-D01). The stage therefore prepares a valid operation for each sample - one separate group where the
 * branch is empty, or one group moved back across the boundary - outside the timed region, and only the samples the
 * history answered `restored` enter the distribution. Every other answer is counted beside it with the status the
 * history gave, so a workload whose branch cannot hold anything is still reported as that rather than as a speed.
 *
 * A restoration adopts a state the history re-publishes, and the caller's own handle on the document has to follow it:
 * a group seeded from the state held *before* the undos is refused by the history as `history.originStale`, which would
 * make the preparation decline and the sample measure an empty-history answer again. `adopt` is how the stage hands the
 * restored snapshot back.
 */
function timedRestore(history, direction, prepare, adopt, warmup, count) {
    const run = () => direction === 'undo'
        ? history.undo({ expectedActivation: guardOf(history) })
        : history.redo({ expectedActivation: guardOf(history) });
    const settle = () => {
        const outcome = run();
        if (outcome.status === 'restored' && outcome.snapshot !== null) adopt(outcome.snapshot);
        return outcome;
    };
    for (let index = 0; index < warmup; index += 1) {
        prepare();
        settle();
    }
    const samples = [];
    const statuses = new Map();
    for (let index = 0; index < count; index += 1) {
        prepare();
        const startedAt = performance.now();
        const outcome = settle();
        const elapsedMs = performance.now() - startedAt;
        statuses.set(outcome.status, (statuses.get(outcome.status) ?? 0) + 1);
        if (outcome.status === 'restored') {
            samples.push(elapsedMs);
        }
    }
    const restored = statuses.get('restored') ?? 0;
    return { value: aggregate(samples), attempted: count, restored: restored, statuses: statuses };
}

function describeRestore(value) {
    const others = [...value.statuses].filter((entry) => entry[0] !== 'restored')
        .map((entry) => entry[0] + ' x' + entry[1]).join(', ') || 'none';
    if (value.restored === 0) {
        return 'not measured (' + value.attempted + ' attempted, ' + others + ')';
    }
    let label = describeTiming(value.value) + ' | attempted ' + value.attempted + ' | restored '
        + value.restored + ' | other outcomes ' + others;
    if (value.restored === 1) {
        label += ' | single successful sample, not a distribution';
    }
    return label;
}

/** Tally the statuses a stage's secondary operation returned, so a stage that stopped doing the intended work says so. */
function statusTally() {
    const tally = new Map();
    return {
        add: (status) => {
            tally.set(status, (tally.get(status) ?? 0) + 1);
        },
        label: () => [...tally].map((entry) => entry[0] + ' x' + entry[1]).join(', ') || 'none',
    };
}

const RECORDS = [];
let CURRENT = null;

function scenario(name) {
    CURRENT = { name, rows: [] };
    RECORDS.push(CURRENT);
    console.log('  ' + name);
}

function row(label, value) {
    console.log('    ' + label.padEnd(30) + ' | ' + value);
    CURRENT.rows.push({ label, value });
}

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

function retentionRow(retention) {
    row('undo groups', retention.undoGroups);
    row('redo groups', retention.redoGroups);
    row('pending group', retention.pendingGroup);
    row('entries', retention.entries);
    row('unique snapshots', retention.uniqueSnapshots);
    row('retained nodes', retention.retainedNodes);
    row('retained payload', retention.retainedPayloadBytes + ' bytes');
    row('retired groups', retention.retiredGroups);
    row('oversized entries', retention.oversizedEntries);
    row('unmeasurable snapshots', retention.unmeasurableSnapshots);
    row('zero-net groups removed', retention.zeroNetGroupsRemoved);
    row('truncated', retention.truncated);
}

function withinAllowances(retention) {
    return retention.undoGroups <= ALLOWANCES.defaults.maxHistoryUndoGroups
        && retention.redoGroups <= ALLOWANCES.defaults.maxHistoryUndoGroups
        && retention.retainedNodes <= ALLOWANCES.defaults.maxHistoryRetainedNodes
        && retention.retainedPayloadBytes <= ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes;
}

/** Which reviewed allowance the branch is nearest to, as a fraction of its own budget. The three allowances are counted
 * in different units, so the comparison is made as headroom relative to each limit rather than as a raw difference. */
function bindingAllowance(retention) {
    const entries = [
        ['50-group', (ALLOWANCES.defaults.maxHistoryUndoGroups - retention.undoGroups)
            / ALLOWANCES.defaults.maxHistoryUndoGroups],
        ['32 768-node', (ALLOWANCES.defaults.maxHistoryRetainedNodes - retention.retainedNodes)
            / ALLOWANCES.defaults.maxHistoryRetainedNodes],
        ['8 MiB payload', (ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes - retention.retainedPayloadBytes)
            / ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes],
    ];
    entries.sort((first, second) => first[1] - second[1]);
    return entries[0][0] + ' allowance, ' + (entries[0][1] * 100).toFixed(1) + '% headroom';
}

// --------------------------------------------------------------------- the workloads

// WORKLOADS comes from the shared fixture module; the enriched records below add the measured canonical byte count and
// structural-node count to each, which is what the rows beside the timings are stated against.
const FIXTURES = WORKLOADS.map((workload) => {
    const snapshot = snapshotOf(workload.source);
    return {
        name: workload.name,
        source: workload.source,
        sourceBytes: Buffer.byteLength(workload.source, 'utf8'),
        digest: crypto.createHash('sha256').update(workload.source).digest('hex'),
        ...describeFixture(workload.source),
        canonicalBytes: Buffer.byteLength(canonicalText(snapshot), 'utf8'),
        structuralNodes: snapshot.structuralNodeCount(),
    };
});

console.log('');
console.log('[Artifact measured] the bundle this run imports, hashed before any figure below is read');
console.log('  path      | ' + BUNDLE_URL.pathname.replace(/^\//, ''));
console.log('  bytes     | ' + BUNDLE_BYTES.length);
console.log('  sha256    | ' + crypto.createHash('sha256').update(BUNDLE_BYTES).digest('hex'));

console.log('');
console.log('[Fixtures] characters | paragraphs | runs | marked runs | canonical bytes | structural nodes');
for (const fixture of FIXTURES) {
    console.log('  ' + fixture.name.padEnd(36) + ' | ' + String(fixture.characters).padStart(7)
        + ' | ' + String(fixture.paragraphs).padStart(5)
        + ' | ' + String(fixture.runs).padStart(6)
        + ' | ' + String(fixture.markedRuns).padStart(6)
        + ' | ' + String(fixture.canonicalBytes).padStart(8)
        + ' | ' + String(fixture.structuralNodes).padStart(5));
}
console.log('  (described by measured counts; none of these is an exact physical page count)');

// --------------------------------------------------------------------- WP4: the stage matrix

for (const fixture of FIXTURES) {
    const name = fixture.name;

    // 1. Document loading and the initial snapshot publication. Independent repetitions of the same stage.
    const load = timed(() => {
        const snapshot = snapshotOf(fixture.source);
        if (canonicalText(snapshot).length === 0) throw new Error('the snapshot must print');
    }, WARMUP, SAMPLES);

    scenario(name + ' — document loading and initial snapshot publication');
    row('load + snapshot', describeTiming(load));
    row('canonical bytes', fixture.canonicalBytes);
    row('structural nodes', fixture.structuralNodes);
    row('browser projection', 'not measured here (the browser tool measures presentation; no engine row is read as it)');

    // 2. Normal typing with history enabled, inside one live session whose retained branch grows as it types. The
    //    samples are consecutive keystrokes of one coalescing typing group, which is what a person holding a key down
    //    actually produces and what the accepted grouping behaviour accepts.
    const history = opened(null);
    const base = snapshotOf(fixture.source);
    history.activate(base, null);
    let current = base;
    let offset = 0;

    const typing = timedEdit(() => {
        const outcome = editOnce(history, current, typed(current, offset, 'x'), 'typing', 40);
        current = outcome.snapshot;
        offset += 1;
        return outcome;
    }, WARMUP, SAMPLES);

    // The engine half and the history half of the same operation, measured apart. The transaction row is the canonical
    // engine's own work on a forward edit; the recording row is the history layer's work on a transaction that row
    // produced. They are separate rows so neither can be read as the other.
    const engineOnly = timed(() => {
        const transaction = engine.applyTransaction(current, [typed(current, offset, 'y')], null);
        if (transaction.snapshot === null) throw new Error('a forward edit must apply: ' + transaction.status);
    }, WARMUP, SAMPLES);

    const recording = timedRecorded(
        () => {
            const transaction = engine.applyTransaction(current, [typed(current, offset, 'z')], null);
            if (transaction.snapshot === null) throw new Error('a forward edit must apply: ' + transaction.status);
            offset += 1;
            return transaction;
        },
        (transaction) => {
            const recorded = history.recordTransaction(transaction, {
                beforeSelection: null,
                afterSelection: null,
                group: 'typing',
                elapsedMs: 40,
                expectedActivation: guardOf(history),
            });
            current = transaction.snapshot;
            return { recorded: recorded.recorded, reason: recorded.reason };
        },
        WARMUP, SAMPLES);

    scenario(name + ' — normal typing with history enabled');
    row('typing, history on', describeEdit(typing));
    row('transaction only', describeTiming(engineOnly));
    row('history recording only', describeEdit(recording));
    row('undo groups', history.retention().undoGroups);
    row('pending group', history.retention().pendingGroup);
    row('within allowances', withinAllowances(history.retention()));

    // 3. Group-boundary creation: record one separate group, then close it. The close status is tallied because a
    //    severed branch has no open group to close, and a stage that stopped doing the intended work has to say so.
    const closes = statusTally();
    const boundary = timedEdit(() => {
        const outcome = editOnce(history, current, typed(current, offset, 'b'), 'single', null);
        current = outcome.snapshot;
        offset += 1;
        const closed = history.closeGroup();
        closes.add(closed.status);
        return outcome;
    }, WARMUP, SAMPLES);

    scenario(name + ' — group-boundary creation');
    row('record + closeGroup', describeEdit(boundary));
    row('closeGroup status', closes.label());
    row('undo groups', history.retention().undoGroups);
    row('pending group', history.retention().pendingGroup);
    row('within allowances', withinAllowances(history.retention()));

    // 4. Formatting operations. The selection advances with each sample: over a range the document already carries the
    //    mark on, the result is byte-identical and the history correctly reports no-change, which would make the row
    //    measure a no-op rather than a formatting operation.
    let markOffset = 0;
    const formatting = timedEdit(() => {
        const outcome = editOnce(history, current, marked(current, 4 + markOffset, 24 + markOffset), 'single', null);
        current = outcome.snapshot;
        markOffset += 1;
        history.closeGroup();
        return outcome;
    }, WARMUP, SAMPLES);

    scenario(name + ' — formatting operation (setMarks over a selection)');
    row('setMarks + record', describeEdit(formatting));
    row('within allowances', withinAllowances(history.retention()));

    // 5. Paragraph splitting and merging. Each split names a fresh id, and the merge puts a paragraph back; the merge
    //    targets the paragraph the split just made, which is where the two are adjacent, so the stage measures the
    //    operation it names rather than a refusal of a pair that is nowhere adjacent.
    let splitIndex = 0;
    const splits = timedEdit(() => {
        const id = 'p-split-' + splitIndex;
        splitIndex += 1;
        const outcome = editOnce(history, current, split(current, 12, id), 'single', null);
        current = outcome.snapshot;
        history.closeGroup();
        return outcome;
    }, WARMUP, SAMPLES);

    // A merge needs a pair that is actually adjacent. Where the split stage above could not split at all - the canonical
    // engine's own occurrence budget refuses a split of a 4 000-run paragraph, which is the engine's bound and not the
    // history's - there is no pair to merge, and the row says so rather than timing a refusal of a pair that is nowhere
    // adjacent.
    const printedNow = JSON.parse(canonicalText(current));
    const adjacent = printedNow.sections[0].blocks.length > 1 ? printedNow.sections[0].blocks[1].id : null;
    let merges = null;
    if (adjacent !== null) {
        merges = timedEdit(() => {
            // The newest split paragraph is the one the split stage just made adjacent to p0, so re-resolve it every sample
            // rather than holding on to an id an earlier sample may already have merged away.
            const blocks = JSON.parse(canonicalText(current)).sections[0].blocks;
            const second = blocks.length > 1 ? blocks[1].id : blocks[0].id;
            const outcome = editOnce(history, current, merged(current, 'p0', second), 'single', null);
            current = outcome.snapshot;
            history.closeGroup();
            return outcome;
        }, WARMUP, SAMPLES);
    }

    scenario(name + ' — paragraph splitting and merging');
    row('splitBlock + record', describeEdit(splits));
    row('mergeBlocks + record', merges === null
        ? 'not measured (no adjacent pair to merge after the split stage above)'
        : describeEdit(merges));
    row('paragraphs after', describeFixture(canonicalText(current)).paragraphs);
    row('within allowances', withinAllowances(history.retention()));

    // 6. Restoration. Undo and redo alternate, and where the branch this workload can hold has run out on the side this
    //    direction reads from, the stage moves a group back across the boundary or creates one first - outside the timed
    //    region - so every sample measures the restoration it names rather than the history's answer that there is nothing
    //    to restore (R1 F-D01). The preparation is counted beside the figures so a reader can see how much of the run was
    //    setup rather than measured work, and a workload whose branch cannot hold anything at all still reports that.
    let preparedGroups = 0;
    let preparedCrossings = 0;
    const preparedDeclines = new Map();
    const adoptRestored = (snapshot) => {
        current = snapshot;
    };
    const seedGroup = () => {
        // The seed inserts at the head of the first paragraph rather than at the editing stage's running offset. A
        // restoration has adopted an earlier state of the document, and an offset counted up through the editing stages
        // can sit past the end of that state's paragraph - the engine would then refuse the preparation for its own
        // reason and the sample would measure an empty-history answer again. The head of a paragraph is valid in every
        // state this stage can be in.
        const outcome = editOnce(history, current, typed(current, 0, 'p'), 'single', null);
        current = outcome.snapshot;
        history.closeGroup();
        // A seed only counts when it actually put a group on the undo side. Where the branch is severed the history
        // declines the record, and no amount of preparation can produce a restoration for that sample - the reason is
        // reported beside the figures rather than hidden behind an empty-history answer being timed as a restoration.
        if (outcome.refused) {
            preparedDeclines.set('engine refused ' + outcome.reason, (preparedDeclines.get('engine refused ' + outcome.reason) ?? 0) + 1);
            return;
        }
        if (!outcome.recorded) {
            preparedDeclines.set('history declined ' + outcome.reason, (preparedDeclines.get('history declined ' + outcome.reason) ?? 0) + 1);
            return;
        }
        preparedGroups += 1;
    };
    const undos = timedRestore(history, 'undo', () => {
        // An undo sample needs a group on the undo side. Where the branch has none, one separate group is created for
        // it; nothing is consumed here, because consuming the only group would leave the sample with nothing to undo.
        if (history.retention().undoGroups > 0) return;
        seedGroup();
    }, adoptRestored, WARMUP, SAMPLES);
    const redos = timedRestore(history, 'redo', () => {
        // A redo sample needs a group on the redo side, which only an undo can put there. Where the branch has neither
        // side, a group is created first so the crossing has something to cross.
        if (history.retention().redoGroups > 0) return;
        if (history.retention().undoGroups === 0) seedGroup();
        const crossed = history.undo({ expectedActivation: guardOf(history) });
        if (crossed.status === 'restored') {
            preparedCrossings += 1;
            if (crossed.snapshot !== null) adoptRestored(crossed.snapshot);
        }
    }, adoptRestored, WARMUP, SAMPLES);

    const restored = history.retention();
    scenario(name + ' — undo and redo restoration');
    row('undo', describeRestore(undos));
    row('redo', describeRestore(redos));
    row('restoration preparation', preparedGroups + ' group(s) created and '
        + preparedCrossings + ' group(s) moved across the boundary outside the timed regions'
        + (preparedDeclines.size === 0 ? '' : '; declined ' + tallyLabel(preparedDeclines)));
    row('undo groups', restored.undoGroups);
    row('redo groups', restored.redoGroups);
    row('retained payload', restored.retainedPayloadBytes + ' bytes');
    row('within allowances', withinAllowances(restored));

    // 7. Retention as the branch approaches its limits for this workload: one separate group per edit, up to the
    //    extended-editing length. Which allowance binds first, and whether the history retires or severs when it does,
    //    is a property of the workload's size rather than of the edit count, and it is recorded here.
    const near = opened(null);
    let walk = snapshotOf(fixture.source);
    near.activate(walk, null);
    let nearNotRetained = 0;
    let nearSeveredAt = -1;
    let nearFirstRetirement = -1;
    for (let index = 0; index < GROUPS; index += 1) {
        const outcome = editOnce(near, walk, typed(walk, index, 'q'), 'single', null);
        walk = outcome.snapshot;
        near.closeGroup();
        if (!outcome.recorded) {
            nearNotRetained += 1;
            if (nearSeveredAt === -1) nearSeveredAt = index + 1;
        }
        const state = near.retention();
        if (state.retiredGroups > 0 && nearFirstRetirement === -1) nearFirstRetirement = index + 1;
    }
    const nearRetention = near.retention();
    scenario(name + ' — retention as the branch approaches its limits (' + GROUPS + ' separate groups)');
    retentionRow(nearRetention);
    row('allowance', ALLOWANCES.defaults.maxHistoryUndoGroups + ' groups / '
        + ALLOWANCES.defaults.maxHistoryRetainedNodes + ' nodes / '
        + ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes + ' payload bytes');
    row('first retirement at', nearFirstRetirement === -1
        ? 'not reached in ' + GROUPS + ' groups'
        : 'edit ' + nearFirstRetirement);
    row('first entry not retained at', nearSeveredAt === -1
        ? 'every entry retained'
        : 'edit ' + nearSeveredAt + ' (' + nearNotRetained + ' of ' + GROUPS + ')');
    row('group headroom', (ALLOWANCES.defaults.maxHistoryUndoGroups - nearRetention.undoGroups) + ' groups');
    row('node headroom', (ALLOWANCES.defaults.maxHistoryRetainedNodes - nearRetention.retainedNodes) + ' nodes');
    row('payload headroom', (ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes - nearRetention.retainedPayloadBytes) + ' bytes');
    row('payload / document', (nearRetention.retainedPayloadBytes / fixture.canonicalBytes).toFixed(2) + ' x');
    row('nodes / document', (nearRetention.retainedNodes / fixture.structuralNodes).toFixed(2) + ' x');
    row('within allowances', withinAllowances(nearRetention));

    history.dispose();
    near.dispose();
}

// --------------------------------------------------------------------- WP5: extended editing and memory behaviour

for (const fixture of FIXTURES) {
    const name = fixture.name;
    const history = opened(null);
    let current = snapshotOf(fixture.source);
    history.activate(current, null);

    // Editing past the first binding allowance with the invariants checked after every operation rather than only at the
    // end of the scenario: a limit that binds must retire, never refuse, and must never let the published accounting
    // exceed the reviewed budget at any intermediate point.
    let refusedEdits = 0;
    let violated = 0;
    let firstBindingAt = -1;
    let firstBindingRetention = null;
    for (let index = 0; index < GROUPS; index += 1) {
        const transaction = engine.applyTransaction(current, [typed(current, index, 'e')], null);
        if (transaction.snapshot === null) {
            throw new Error('a forward edit must apply: ' + transaction.status);
        }
        const recorded = history.recordTransaction(transaction, {
            beforeSelection: null,
            afterSelection: null,
            group: 'single',
            elapsedMs: null,
            expectedActivation: guardOf(history),
        });
        if (!recorded.recorded) {
            refusedEdits += 1;
        }
        current = transaction.snapshot;
        const retention = history.retention();
        if (!withinAllowances(retention)) {
            violated += 1;
        }
        if (retention.retiredGroups > 0 && firstBindingAt === -1) {
            firstBindingAt = index + 1;
            firstBindingRetention = retention;
        }
    }

    const extended = history.retention();
    scenario(name + ' — ' + GROUPS + ' separate editing groups, invariants after every edit');
    row('forward edits refused', refusedEdits + ' of ' + GROUPS);
    row('allowance violations', violated + ' of ' + GROUPS);
    row('first binding allowance at', firstBindingAt === -1
        ? 'not reached in ' + GROUPS + ' groups'
        : 'edit ' + firstBindingAt + ' (' + bindingAllowance(firstBindingRetention) + ')');
    retentionRow(extended);
    row('within allowances', withinAllowances(extended));

    // Repeated restoration over the retained branch. The charge must not accumulate: the states a history keeps are the
    // states its groups name, and a restoration publishes a fresh active snapshot without charging it.
    const chargeBefore = history.retention();
    let restorations = 0;
    for (let cycle = 0; cycle < 5; cycle += 1) {
        let undone = history.undo({ expectedActivation: guardOf(history) });
        while (undone.status === 'restored') {
            restorations += 1;
            undone = history.undo({ expectedActivation: guardOf(history) });
        }
        let redone = history.redo({ expectedActivation: guardOf(history) });
        while (redone.status === 'restored') {
            restorations += 1;
            redone = history.redo({ expectedActivation: guardOf(history) });
        }
    }
    const chargeAfter = history.retention();
    scenario(name + ' — repeated undo and redo cycles over the retained branch');
    row('restorations', restorations);
    row('charge before', chargeBefore.uniqueSnapshots + ' snapshots, ' + chargeBefore.retainedPayloadBytes + ' bytes');
    row('charge after', chargeAfter.uniqueSnapshots + ' snapshots, ' + chargeAfter.retainedPayloadBytes + ' bytes');
    row('charge unchanged', chargeAfter.uniqueSnapshots === chargeBefore.uniqueSnapshots
        && chargeAfter.retainedPayloadBytes === chargeBefore.retainedPayloadBytes
        && chargeAfter.retainedNodes === chargeBefore.retainedNodes);
    row('within allowances', withinAllowances(chargeAfter));

    // Replacement of an edited document: the branches a replaced document owned are cleared, so the replacement starts
    // with its own (empty) branch rather than inheriting one that describes states it never had.
    const replacement = snapshotOf(fixture.source);
    history.activate(replacement, null);
    const afterReplacement = history.retention();
    scenario(name + ' — replacement of an edited document');
    row('undo groups after', afterReplacement.undoGroups);
    row('redo groups after', afterReplacement.redoGroups);
    row('entries after', afterReplacement.entries);
    row('unique snapshots after', afterReplacement.uniqueSnapshots);
    row('retained payload after', afterReplacement.retainedPayloadBytes + ' bytes');
    row('undo on the replacement', history.undo({ expectedActivation: guardOf(history) }).status);
    history.dispose();

    // Disposal of an edited session: the accounting goes to zero and the history refuses rather than resurrecting a
    // branch it no longer holds.
    const disposed = opened(null);
    let edited = snapshotOf(fixture.source);
    disposed.activate(edited, null);
    for (let index = 0; index < 12; index += 1) {
        edited = editOnce(disposed, edited, typed(edited, index, 'd'), 'single', null).snapshot;
    }
    const beforeDispose = disposed.retention();
    disposed.dispose();
    const afterDispose = disposed.retention();
    scenario(name + ' — disposal of an edited session');
    row('charge before dispose', beforeDispose.uniqueSnapshots + ' snapshots, ' + beforeDispose.retainedPayloadBytes + ' bytes');
    row('charge after dispose', afterDispose.uniqueSnapshots + ' snapshots, ' + afterDispose.retainedPayloadBytes + ' bytes');
    row('undo after dispose', disposed.undo({ expectedActivation: null }).status);
    row('retention zeroed', afterDispose.undoGroups === 0 && afterDispose.entries === 0
        && afterDispose.retainedPayloadBytes === 0 && afterDispose.retainedNodes === 0);

    // Multiple independent sessions over the same workload: each holds its own bounded branch, and releasing one
    // changes nothing about the others.
    const sessions = [];
    for (let index = 0; index < 3; index += 1) {
        const session = opened(null);
        let state = snapshotOf(fixture.source);
        session.activate(state, null);
        for (let edit = 0; edit < 24; edit += 1) {
            state = editOnce(session, state, typed(state, edit, 's'), 'single', null).snapshot;
        }
        sessions.push({ session, retention: session.retention() });
    }
    const middle = sessions[1];
    middle.session.dispose();
    const survivors = [sessions[0].session.retention(), sessions[2].session.retention()];
    scenario(name + ' — three independent sessions, one released');
    row('session 1 charge', sessions[0].retention.uniqueSnapshots + ' snapshots, ' + sessions[0].retention.retainedPayloadBytes + ' bytes');
    row('session 2 charge', sessions[1].retention.uniqueSnapshots + ' snapshots, ' + sessions[1].retention.retainedPayloadBytes + ' bytes');
    row('session 3 charge', sessions[2].retention.uniqueSnapshots + ' snapshots, ' + sessions[2].retention.retainedPayloadBytes + ' bytes');
    row('released session', middle.session.retention().uniqueSnapshots + ' snapshots after dispose');
    row('survivors unchanged', survivors[0].uniqueSnapshots === sessions[0].retention.uniqueSnapshots
        && survivors[1].uniqueSnapshots === sessions[2].retention.uniqueSnapshots);
    row('all within allowances', sessions.every((entry) => withinAllowances(entry.retention)));
    sessions[0].session.dispose();
    sessions[2].session.dispose();

    // Heap corroboration, reported as corroboration only, and only where the environment gives a synchronous collection
    // point. The retained payload and node figures above are the history layer's accounting; they are not a measurement
    // of process heap, and this row is the only place heap is claimed.
    const heapHistory = opened(null);
    const heapBase = snapshotOf(fixture.source);
    heapHistory.activate(heapBase, null);
    const publishGroups = () => {
        let state = heapBase;
        for (let index = 0; index < GROUPS; index += 1) {
            state = editOnce(heapHistory, state, typed(state, index, 'h'), 'single', null).snapshot;
        }
    };
    // The publishing loop runs whether or not the environment gives a synchronous collection point. `heapDelta` returns
    // null without invoking its closure when `globalThis.gc` is absent, and skipping the loop that way would leave the
    // accounting row beside it describing an untouched history — a zero read for a session that was never edited.
    let heapUsedDelta = null;
    if (typeof globalThis.gc === 'function') {
        heapUsedDelta = heapDelta(publishGroups);
    } else {
        publishGroups();
    }
    scenario(name + ' — heap corroboration over ' + GROUPS + ' published snapshots');
    row('heapUsed delta', heapUsedDelta === null
        ? 'not measured (re-run with --expose-gc for a synchronous collection point)'
        : heapUsedDelta + ' bytes over ' + GROUPS + ' published snapshots and their history records');
    row('accounting for the same session', heapHistory.retention().retainedPayloadBytes + ' retained payload bytes, '
        + heapHistory.retention().retainedNodes + ' retained nodes (accounting, not heap)');
    heapHistory.dispose();
}

// --------------------------------------------------------------------- evidence artifacts

const repoRoot = new URL('../../../', import.meta.url);
const OUT_DIR = new URL('verification/WE-M1.5-D/', repoRoot);
const OUT = process.env.M15D_D_OUT
    ? new URL(process.env.M15D_D_OUT)
    : new URL('workloads.json', OUT_DIR);
const OUT_MD = new URL('workloads.md', OUT_DIR);

const heapMeasured = RECORDS.some((record) => record.rows.some((entry) => entry.label === 'heapUsed delta'
    && !String(entry.value).startsWith('not measured')));

const report = {
    tool: 'tools/measure-m1-5-d-workloads.mjs',
    checkpoint: 'WE-M1.5-D',
    workPackage: 'WP4 — the workload stage matrix; WP5 — extended editing, retention and memory behaviour',
    runAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    reproduction: [
        'npm run build',
        'node tools/measure-m1-5-d-workloads.mjs',
        'node --expose-gc tools/measure-m1-5-d-workloads.mjs   # adds the heap corroboration rows',
        'M15D_WARMUP / M15D_MEASURED / M15D_GROUPS change the sample counts and the editing length',
        'M15D_D_OUT redirects the JSON',
    ],
    methodology: [
        'timings are wall-clock performance.now() deltas in the Node process running this tool',
        'percentiles use the accepted nearest-rank convention ceil(p / 100 * n); the sample count is printed beside every distribution',
        'a stage that was never reached is reported as not measured, never as zero',
        'every stage counts attempted operations beside the operations that actually performed what the stage names, and a distribution is computed only from those; a refusal, a declined record, an empty-history answer, a no-change or a guard expiry is counted beside the figures and never inside them (R1 F-D01)',
        'where a restoration stage needs a branch to restore from, that branch is created or moved outside the timed region and the preparation is reported beside the figures',
        'load rows are independent repetitions; editing rows are consecutive operations inside one live session, which is the condition being measured',
        'the transaction row is the engine\'s own work, the recording row is the history layer\'s work on that transaction, and the restoration rows are the history layer returning a state the engine then publishes',
        'retention figures are the history layer\'s own published accounting (history.retention()), not a measurement of the JavaScript heap',
        'no row is compared against a duration and nothing here fails because a measurement was slow (PF-4, F08)',
    ],
    samples: { warmup: WARMUP, measured: SAMPLES, editingGroups: GROUPS },
    allowances: ALLOWANCES,
    heapMeasured: heapMeasured,
    heapNote: heapMeasured
        ? 'heap rows are corroboration only, taken with --expose-gc; they are not the retained-payload accounting and are not compared to a threshold'
        : 'not measured: re-run with --expose-gc for a synchronous collection point; the retained payload and node figures are accounting, not heap',
    bundle: {
        path: 'WebEditor/EditorEngine/dist/webeditor-engine.esm.js',
        bytes: BUNDLE_BYTES.length,
        sha256: crypto.createHash('sha256').update(BUNDLE_BYTES).digest('hex'),
    },
    fixtures: FIXTURES,
    scenarios: RECORDS,
    limitations: [
        'these rows measure the canonical engine and the history layer; end-to-end projection presentation is measured by tools/measure-m1-5-d-browser.mjs and no engine row here may be read as a projection cost',
        'the fixtures are described by measured character, paragraph, run, mark, canonical-byte and structural-node counts; none is an exact physical page count and no row converts a character count into one',
        'retention figures are the history layer\'s published accounting, so the allowances bound the accounting rather than guaranteeing a heap size',
        'the retained payload is the canonical text length of each unique snapshot, not the engine\'s internal object graph',
        'heap deltas are corroboration only where --expose-gc is available',
        'TD-72, TD-73 and TD-74 remain open deferred items; this run measures the shape their resolution would have to improve and resolves none of them',
        'performance acceptability is a separate architectural and product-owner judgement, not a conclusion of this file',
    ],
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n', 'utf8');

const markdown = [];
markdown.push('# WE-M1.5-D — engine workload, retention and memory evidence');
markdown.push('');
markdown.push('Produced by `node tools/measure-m1-5-d-workloads.mjs` against the built engine bundle. These rows measure the canonical engine and the history layer only; end-to-end projection presentation belongs to `tools/measure-m1-5-d-browser.mjs`, and no row below may be read as a projection cost.');
markdown.push('');
markdown.push('## Run');
markdown.push('');
markdown.push('| Field | Value |');
markdown.push('| --- | --- |');
markdown.push('| Run (UTC) | ' + report.runAt + ' |');
markdown.push('| Node | ' + report.node + ' |');
markdown.push('| Platform | ' + report.platform + ' ' + report.arch + ' |');
markdown.push('| Samples (warmup / measured) | ' + WARMUP + ' / ' + SAMPLES + ' |');
markdown.push('| Editing groups | ' + GROUPS + ' |');
markdown.push('| Bundle bytes | ' + report.bundle.bytes + ' |');
markdown.push('| Bundle SHA-256 | `' + report.bundle.sha256 + '` |');
markdown.push('| Heap measured | ' + (heapMeasured ? 'yes, with --expose-gc' : 'not measured (no --expose-gc in this run)') + ' |');
markdown.push('');
markdown.push('Reproduction: ' + report.reproduction.join(' · '));
markdown.push('');
markdown.push('Allowances under which the run was taken: '
    + ALLOWANCES.defaults.maxHistoryUndoGroups + ' groups / '
    + ALLOWANCES.defaults.maxHistoryRetainedNodes + ' nodes / '
    + ALLOWANCES.defaults.maxHistoryRetainedPayloadBytes + ' payload bytes by default, '
    + ALLOWANCES.ceilings.maxHistoryUndoGroups + ' groups / '
    + ALLOWANCES.ceilings.maxHistoryRetainedNodes + ' nodes / '
    + ALLOWANCES.ceilings.maxHistoryRetainedPayloadBytes + ' payload bytes at the ceiling. '
    + 'This run changes none of them.');
markdown.push('');
markdown.push('## Methodology');
markdown.push('');
for (const line of report.methodology) {
    markdown.push('- ' + line);
}
markdown.push('');
markdown.push('## Fixtures');
markdown.push('');
markdown.push('| Workload | Characters | Paragraphs | Runs | Marked runs | Source bytes | Canonical bytes | Structural nodes | SHA-256 |');
markdown.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
for (const fixture of FIXTURES) {
    markdown.push('| ' + fixture.name + ' | ' + fixture.characters + ' | ' + fixture.paragraphs + ' | '
        + fixture.runs + ' | ' + fixture.markedRuns + ' | ' + fixture.sourceBytes + ' | '
        + fixture.canonicalBytes + ' | ' + fixture.structuralNodes + ' | `' + fixture.digest + '` |');
}
markdown.push('');
markdown.push('The product-owner practical target is ten to twenty letter-size pages. These are the counts actually produced; none of the rows above is an exact physical page count.');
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

// The digests of the evidence files cannot live inside the files they name, so they are recorded beside them.
function digestOf(url) {
    const bytes = fs.readFileSync(url);
    return { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

const manifest = {
    runAt: report.runAt,
    measured: ['workloads.json', 'workloads.md'],
    engineBundle: report.bundle,
    evidence: {
        'workloads.json': digestOf(OUT),
        'workloads.md': digestOf(OUT_MD),
    },
};
fs.writeFileSync(new URL('workloads-manifest.json', OUT_DIR), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log('');
console.log('[Evidence written]');
console.log('  ' + OUT.href + ' (' + manifest.evidence['workloads.json'].bytes + ' bytes, sha256 ' + manifest.evidence['workloads.json'].sha256 + ')');
console.log('  ' + OUT_MD.href + ' (' + manifest.evidence['workloads.md'].bytes + ' bytes, sha256 ' + manifest.evidence['workloads.md'].sha256 + ')');
console.log('  ' + new URL('workloads-manifest.json', OUT_DIR).href);
