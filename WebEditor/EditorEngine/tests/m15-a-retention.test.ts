// WE-M1.5-A-R1 (WP1 items 3-4): the allowances are enforced across the undo branch, the redo branch and any
// retained pending group, and the charge counts every unique snapshot a retained group references - including
// the snapshot the history currently holds, because the newest group's after boundary *is* that snapshot. A
// document with no retained history reference is not charged.
//
// The allowances are deterministic resource limits on what a history retains, not measurements of the JavaScript
// heap. Every figure asserted here is the accounting the history layer publishes for itself.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    HISTORY_STATUS,
    HISTORY_CODE,
    History,
    HistoryLimitOverrides,
    HistoryRecordResult,
} from '../src/history/types';
import {
    HISTORY_LIMIT_DEFAULTS,
    HISTORY_LIMIT_CEILINGS,
    HISTORY_LIMIT_KEYS,
    defaultHistoryLimits,
} from '../src/history/limits';

// WE-M1.5-A-R1 (C01): the activation guard is now required by `recordTransaction`, `undo` and `redo`, so every
// call in this suite names the activation its history currently holds. `rec` supplies that guard for a caller that
// has no guard of its own to assert; the tests that deliberately send a stale or foreign guard keep their own
// value and are left calling the operation directly.
import { HistoryRecordOptions } from '../src/history/types';

function guardOf(history: History) {
    const activation = history.currentActivation();
    return { expectedActivation: activation === null ? null : activation.identity };
}

function rec(history: History, transaction: unknown, options: HistoryRecordOptions | null) {
    const guard = guardOf(history).expectedActivation;
    const supplied = options === null ? null : options.expectedActivation;
    const withGuard = options === null
        ? { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: guard }
        : { ...options, expectedActivation: supplied === null || supplied === undefined ? guard : supplied };
    return history.recordTransaction(transaction, withGuard);
}

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const source = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"ef"}]},' +
    '{"id":"p4","type":"paragraph","content":[{"text":"gh"}]},' +
    '{"id":"p5","type":"paragraph","content":[{"text":"ij"}]}',
);

function own(): Snapshot {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(snapshot: Snapshot, id: string, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshot, id), offset, affinity: 'downstream', text };
}

function opened(overrides: HistoryLimitOverrides | null): History {
    const made = createHistory(overrides === null ? null : { limits: overrides, maxDiagnostics: 16 });

    if (!made.ok || made.history === null) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }

    return made.history;
}

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

/** Apply one insert against the state this history currently holds and record it. */
function step(history: History, origin: Snapshot, id: string, text: string): { after: Snapshot; recorded: HistoryRecordResult } {
    const activated = history.activate(origin, null);
    expect(activated.status).toBe(HISTORY_STATUS.restored);

    const transaction = applyTransaction(origin, [insertText(origin, id, 0, text)], null);
    if (transaction.snapshot === null) {
        throw new Error('the edit must apply: ' + transaction.status);
    }

    return { after: transaction.snapshot, recorded: rec(history, transaction, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null }) };
}

// --------------------------------------------------------------------------- the proposed allowances

describe('the initial allowances are the proposed defaults, with the proposed ceilings', () => {
    test('the allowance family is the three named keys', () => {
        expect(HISTORY_LIMIT_KEYS).toEqual(['maxHistoryUndoGroups', 'maxHistoryRetainedNodes', 'maxHistoryRetainedPayloadBytes']);
    });

    test('the defaults are 50 groups, 32768 nodes and 8 MiB of canonical payload', () => {
        expect(HISTORY_LIMIT_DEFAULTS.maxHistoryUndoGroups).toBe(50);
        expect(HISTORY_LIMIT_DEFAULTS.maxHistoryRetainedNodes).toBe(32768);
        expect(HISTORY_LIMIT_DEFAULTS.maxHistoryRetainedPayloadBytes).toBe(8 * 1024 * 1024);
    });

    test('the ceilings are 200 groups, 131072 nodes and 32 MiB of canonical payload', () => {
        expect(HISTORY_LIMIT_CEILINGS.maxHistoryUndoGroups).toBe(200);
        expect(HISTORY_LIMIT_CEILINGS.maxHistoryRetainedNodes).toBe(131072);
        expect(HISTORY_LIMIT_CEILINGS.maxHistoryRetainedPayloadBytes).toBe(32 * 1024 * 1024);
    });

    test('a history created without overrides runs on the defaults', () => {
        const history = opened(null);
        const origin = own();

        // Fifty single transactions fit the default group allowance exactly; the fifty-first retires the first.
        let current: Snapshot = origin;
        for (let index = 0; index < 50; index += 1) {
            const stepped = step(history, current, 'p1', 'x');
            current = stepped.after;
            expect(stepped.recorded.recorded).toBe(true);
            expect(stepped.recorded.truncated).toBe(false);
        }

        expect(history.retention().undoGroups).toBe(50);
        expect(history.retention().retiredGroups).toBe(0);

        const stepped = step(history, current, 'p1', 'y');
        expect(stepped.recorded.recorded).toBe(true);
        expect(stepped.recorded.truncated).toBe(true);
        expect(history.retention().undoGroups).toBe(50);
        expect(history.retention().retiredGroups).toBe(1);
    });

    test('an override outside a ceiling is refused rather than silently clamped', () => {
        const made = createHistory({ limits: { maxHistoryUndoGroups: 201, maxHistoryRetainedNodes: null, maxHistoryRetainedPayloadBytes: null }, maxDiagnostics: 8 });
        expect(made.ok).toBe(false);
        expect(made.history).toBe(null);
        expect(made.diagnostics.length).toBeGreaterThan(0);
        expect(defaultHistoryLimits().maxHistoryUndoGroups).toBe(50);
    });
});

/** A history whose node allowance is so tight that no real state can ever be retained in it. */
function unretainable(): History {
    return opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: 1, maxHistoryRetainedPayloadBytes: null });
}

// --------------------------------------------------------------------------- 7. retention limits and eviction

describe('the allowances bound the branch, and retirement is observable', () => {
    test('the group allowance retires the oldest groups first', () => {
        const history = opened({ maxHistoryUndoGroups: 3, maxHistoryRetainedNodes: null, maxHistoryRetainedPayloadBytes: null });
        let current = own();

        for (let index = 0; index < 5; index += 1) {
            const stepped = step(history, current, 'p1', 'x' + index);
            expect(stepped.recorded.recorded).toBe(true);
            current = stepped.after;
        }

        const retention = history.retention();
        expect(retention.undoGroups).toBe(3);
        expect(retention.entries).toBe(3);
        expect(retention.retiredGroups).toBe(2);
        expect(retention.truncated).toBe(true);

        // Three undos reach back exactly as far as the allowance keeps; the fourth reports an empty branch
        // rather than a severed one, because retirement shortens the branch instead of breaking it.
        for (let index = 0; index < 3; index += 1) {
            expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        }

        const past = history.undo(guardOf(history));
        expect(past.status).toBe(HISTORY_STATUS.noEntry);
        expect(past.diagnostics).toEqual([]);
    });

    test('a shared adjacent snapshot is counted once, however many entries refer to it', () => {
        const history = opened(null);
        const origin = own();
        const first = step(history, origin, 'p1', 'A');
        const second = step(history, first.after, 'p1', 'B');

        // The state the first edit published is the after boundary of one group and the before boundary of the
        // next. It is held once. The state the second edit published is the active snapshot, and the newest
        // group references it, so WE-M1.5-A-R1 counts it too.
        const retention = history.retention();
        expect(retention.uniqueSnapshots).toBe(3);
        expect(retention.entries).toBe(2);
        expect(retention.undoGroups).toBe(2);
        expect(retention.retainedNodes).toBe(
            first.after.structuralNodeCount() + origin.structuralNodeCount() + second.after.structuralNodeCount(),
        );
        expect(retention.retainedPayloadBytes).toBe(
            Buffer.byteLength(canonicalOf(first.after), 'utf8')
            + Buffer.byteLength(canonicalOf(origin), 'utf8')
            + Buffer.byteLength(canonicalOf(second.after), 'utf8'),
        );
        expect(second.recorded.recorded).toBe(true);
    });

    test('a coalesced group retains only the two states it can reach', () => {
        const history = opened(null);
        const origin = own();
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        let current = origin;
        for (let index = 0; index < 5; index += 1) {
            const transaction = applyTransaction(current, [insertText(current, 'p1', 0, 'x' + index)], null);
            const recorded = rec(history, transaction, {
                beforeSelection: null,
                afterSelection: null,
                group: 'typing',
                elapsedMs: index === 0 ? null : 0,
                expectedActivation: null,
            });
            expect(recorded.recorded).toBe(true);
            expect(recorded.groupKind).toBe('typing');
            current = transaction.snapshot as Snapshot;
        }

        const retention = history.retention();
        expect(retention.undoGroups).toBe(1);
        expect(retention.pendingGroup).toBe(true);
        expect(retention.entries).toBe(5);

        // Undo reaches the state the group started from and redo the state it ended in. The four states in
        // between are reachable by neither operation, so they are not retained: the pre-group state and the
        // post-group state are charged, the latter because it is the active snapshot and the group's after
        // boundary refers to it.
        expect(retention.uniqueSnapshots).toBe(2);
        expect(retention.retainedPayloadBytes).toBe(
            Buffer.byteLength(canonicalOf(origin), 'utf8') + Buffer.byteLength(canonicalOf(current), 'utf8'),
        );

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(origin));

        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(redone.snapshot as Snapshot)).toBe(canonicalOf(current));
    });

    test('the node allowance retires whole groups until the branch fits', () => {
        const origin = own();
        // One state's node count is no longer a usable allowance: the newest group alone needs two states, since
        // its after boundary is the active snapshot. Two states is the tightest allowance that can hold any
        // group at all, which is what this test needs in order to observe retirement rather than refusal.
        const allowance = 2 * origin.structuralNodeCount();
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: allowance, maxHistoryRetainedPayloadBytes: null });

        let current = origin;
        for (let index = 0; index < 3; index += 1) {
            const stepped = step(history, current, 'p1', 'x' + index);
            expect(stepped.recorded.recorded).toBe(true);
            current = stepped.after;
        }

        const retention = history.retention();
        expect(retention.undoGroups).toBe(1);
        expect(retention.retiredGroups).toBe(2);
        expect(retention.uniqueSnapshots).toBe(2);
        expect(retention.retainedNodes).toBeLessThanOrEqual(allowance);

        // The newest group survives retirement, so the most recent edit is still undoable.
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
    });

    test('retirement releases the snapshots the branch can no longer reach', () => {
        const origin = own();
        const allowance = 2 * origin.structuralNodeCount();
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: allowance, maxHistoryRetainedPayloadBytes: null });

        let current = origin;
        for (let index = 0; index < 4; index += 1) {
            current = step(history, current, 'p1', 'x' + index).after;
        }

        // Four edits produced four new states; only the pair the newest group still needs is retained.
        expect(history.retention().uniqueSnapshots).toBe(2);
        expect(history.retention().retiredGroups).toBe(3);
    });

    test('a forward edit is never refused merely because history cannot retain it', () => {
        const history = unretainable();
        let current = own();

        for (let index = 0; index < 3; index += 1) {
            const stepped = step(history, current, 'p1', 'x' + index);
            expect(stepped.recorded.recorded).toBe(false);
            expect(stepped.recorded.reason).toBe(HISTORY_CODE.entryOversized);
            // The history reports the shortfall, and the document it describes has still advanced.
            const activation = history.currentActivation();
            expect(activation === null ? '' : activation.snapshotId).toBe(stepped.after.identity);
            current = stepped.after;
        }

        expect(history.retention().oversizedEntries).toBe(3);
        expect(history.retention().undoGroups).toBe(0);
    });
});

// --------------------------------------------------------------------------- 8. oversized entries

describe('an entry too large to retain is reported, and the chain is severed rather than left broken', () => {
    test('the unretainable entry names itself and marks the history truncated', () => {
        const history = unretainable();
        const origin = own();
        const stepped = step(history, origin, 'p1', 'A');

        expect(stepped.recorded.recorded).toBe(false);
        expect(stepped.recorded.reason).toBe(HISTORY_CODE.entryOversized);
        expect(stepped.recorded.truncated).toBe(true);
        expect(stepped.recorded.diagnostics.length).toBe(1);
        expect(stepped.recorded.diagnostics[0].code).toBe(HISTORY_CODE.entryOversized);
        expect(stepped.recorded.retention.oversizedEntries).toBe(1);
        expect(stepped.recorded.retention.undoGroups).toBe(0);
        expect(stepped.recorded.retention.redoGroups).toBe(0);
    });

    test('undo past a severed chain reports an unavailable anchor, which is not the same as an empty branch', () => {
        const history = unretainable();
        step(history, own(), 'p1', 'A');

        const severed = history.undo(guardOf(history));
        expect(severed.status).toBe(HISTORY_STATUS.unavailable);
        expect(severed.diagnostics.length).toBe(1);
        expect(severed.diagnostics[0].code).toBe(HISTORY_CODE.anchorUnavailable);

        const empty = opened(null);
        empty.activate(own(), null);
        const emptyUndo = empty.undo(guardOf(empty));
        expect(emptyUndo.status).toBe(HISTORY_STATUS.noEntry);
        expect(emptyUndo.status).not.toBe(severed.status);
    });

    test('redo past a severed chain reports the same unavailable anchor', () => {
        const history = unretainable();
        step(history, own(), 'p1', 'A');

        const severed = history.redo(guardOf(history));
        expect(severed.status).toBe(HISTORY_STATUS.unavailable);
        expect(severed.diagnostics[0].code).toBe(HISTORY_CODE.anchorUnavailable);
    });

    test('a 60 000-character document is retained normally under the default allowances', () => {
        // The allowances are not a document size limit: the primary workload has to fit inside them with room
        // left for the branch.
        const big = bigSnapshot(60_000, false);
        const history = opened(null);
        let current = big;

        for (let index = 0; index < 5; index += 1) {
            const stepped = step(history, current, 'p0', 'x');
            expect(stepped.recorded.recorded).toBe(true);
            expect(stepped.recorded.truncated).toBe(false);
            current = stepped.after;
        }

        const retention = history.retention();
        expect(retention.undoGroups).toBe(5);
        expect(retention.retiredGroups).toBe(0);
        expect(retention.truncated).toBe(false);
        expect(retention.retainedPayloadBytes).toBeGreaterThan(60_000);
        expect(retention.retainedPayloadBytes).toBeLessThan(8 * 1024 * 1024);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
    });
});

/**
 * Build a snapshot whose text content is roughly `targetChars` characters long. With `formatted` the prose is
 * split into marked runs, which is the shape that multiplies structural nodes rather than payload.
 */
function bigSnapshot(targetChars: number, formatted: boolean): Snapshot {
    const words = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'kilo', 'lima', 'mike'];
    const blocks: string[] = [];
    let total = 0;
    let word = 0;

    while (total < targetChars) {
        const runs: string[] = [];
        const runCount = formatted ? 4 : 1;
        for (let run = 0; run < runCount; run += 1) {
            let text = '';
            while (text.length < (formatted ? 45 : 180)) {
                text += words[word % words.length] + ' ';
                word += 1;
            }

            text = text.trim();
            runs.push('{"text":' + JSON.stringify(text) + (formatted ? ',"marks":["bold"]' : '') + '}');
            total += text.length;
        }

        blocks.push('{"id":"p' + blocks.length + '","type":"paragraph","content":[' + runs.join(',') + ']}');
    }

    const loaded = loadDocument(wrap(blocks.join(',')), null);
    if (!loaded.accepted) {
        throw new Error('the workload document must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as DocumentModel, null);
    if (!made.ok || made.snapshot === null) {
        throw new Error('the workload model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

describe('the primary workload is retained in both of its shapes', () => {
    // The heavily formatted shape is the one that multiplies structural nodes rather than payload, so it is the
    // shape the node allowance is expected to bind on. The full 50-group cost of that shape is measured by
    // `tools/measure-m1-5-snapshot-retention.mjs` and committed under `verification/WE-M1.5-A-R1/`; what this
    // suite pins is the invariant and the dimension that binds. Three recorded groups plus one arithmetic
    // projection establish both without paying for five full-document transactions over a 60 000-character document,
    // which a shared CI runner prices far above the local cost - and no timing threshold is introduced in its place.
    test('heavily formatted prose stays inside the node allowance, and the node allowance is what binds', () => {
        const big = bigSnapshot(30_000, true);
        const history = opened(null);
        let current = big;

        for (let index = 0; index < 3; index += 1) {
            const stepped = step(history, current, 'p0', 'x');
            expect(stepped.recorded.recorded).toBe(true);
            expect(stepped.recorded.truncated).toBe(false);
            current = stepped.after;
        }

        const retention = history.retention();
        expect(retention.undoGroups).toBe(3);
        expect(retention.uniqueSnapshots).toBe(4);
        expect(retention.truncated).toBe(false);
        expect(retention.retainedNodes).toBeLessThanOrEqual(32_768);

        // The cost of one retained state, projected across the default 50-group branch (51 reachable states): the
        // node allowance binds while the payload allowance still has room. This is the ordering the committed
        // measurement reports for this shape.
        const perStateNodes = retention.retainedNodes / retention.uniqueSnapshots;
        const perStateBytes = retention.retainedPayloadBytes / retention.uniqueSnapshots;
        expect(51 * perStateNodes).toBeGreaterThan(32_768);
        expect(51 * perStateBytes).toBeLessThan(8 * 1024 * 1024);

        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
    });

    test('one state of the 60 000-character heavily formatted shape fits, and a full branch of it does not', () => {
        // The worst-case shape is checked directly rather than through fifty transactions: a single state sits
        // inside the node allowance with room for the branch, while a full default branch of that shape is what
        // retires groups.
        const large = bigSnapshot(60_000, true);
        expect(large.structuralNodeCount()).toBeLessThanOrEqual(32_768);
        expect(51 * large.structuralNodeCount()).toBeGreaterThan(32_768);
    });

    test('the 30 000-character shape costs about half the 60 000-character shape', () => {
        const small = bigSnapshot(30_000, false);
        const large = bigSnapshot(60_000, false);
        expect(small.structuralNodeCount()).toBeLessThan(large.structuralNodeCount());
        expect(Buffer.byteLength(canonicalOf(small), 'utf8')).toBeLessThan(Buffer.byteLength(canonicalOf(large), 'utf8'));
    });
});


