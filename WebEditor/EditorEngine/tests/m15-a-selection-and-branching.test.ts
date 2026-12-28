// WE-M1.5-A (WP6 items 4-6): the ownership of a stored selection, the invalidation of the redo branch by a
// new edit, and the way refused and no-change transactions leave both branches exactly as they were.
//
// A selection is stored in the coordinate space of the snapshot it belongs to and is proved against the state
// it is being restored into. Nothing here maps a position: an entry that carries a caret the restored state
// cannot place is refused outright, which is what keeps a restoration atomic.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById, getSelectionRange } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentSelection, SELECTION_STATUS } from '../src/selection/types';
import {
    HISTORY_STATUS,
    HISTORY_CODE,
    History,
    HistoryRecordResult,
} from '../src/history/types';
import { TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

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
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":["bold"]}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"efgh"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"ij"}]}',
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

/** A caret range inside one container, expressed in that snapshot's own coordinates. */
function caretOn(snapshot: Snapshot, id: string, first: number, second: number): DocumentSelection {
    return {
        anchor: { container: addressIn(snapshot, id), offset: first, affinity: 'downstream' },
        focus: { container: addressIn(snapshot, id), offset: second, affinity: 'downstream' },
    } as unknown as DocumentSelection;
}

function opened(): History {
    const made = createHistory(null);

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

function insertAt(snapshot: Snapshot, id: string, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshot, id), offset, affinity: 'downstream', text };
}

/** Activate, apply one insert and record it. The transaction result is handed back for the branch assertions. */
function applyAndRecord(
    history: History,
    origin: Snapshot,
    id: string,
    offset: number,
    text: string,
    beforeSelection: DocumentSelection | null,
    afterSelection: DocumentSelection | null,
): { transaction: TransactionResult; recorded: HistoryRecordResult } {
    const activated = history.activate(origin, null);
    expect(activated.status).toBe(HISTORY_STATUS.restored);
    const transaction = applyTransaction(origin, [insertAt(origin, id, offset, text)], null);
    const recorded = rec(history, transaction, {
        beforeSelection,
        afterSelection,
        group: null,
        elapsedMs: null,
        expectedActivation: null,
    });
    return { transaction, recorded };
}

function published(transaction: TransactionResult): Snapshot {
    if (transaction.snapshot === null) {
        throw new Error('an applied transaction must publish a snapshot');
    }

    return transaction.snapshot;
}

// --------------------------------------------------------------------------- 4. selection ownership

describe('a stored selection belongs to the snapshot it was recorded against', () => {
    test('undo hands back the before selection and it resolves against the restored state', () => {
        const origin = own();
        const history = opened();
        applyAndRecord(history, origin, 'p2', 0, 'Q', caretOn(origin, 'p1', 1, 3), caretOn(origin, 'p2', 1, 2));

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe('restored');
        expect(undone.selection !== null).toBe(true);

        // The proof is the accepted selection contract's own: the endpoints resolve, and they resolve in range.
        const range = getSelectionRange(undone.snapshot as Snapshot, undone.selection as DocumentSelection);
        expect(range.status).toBe(SELECTION_STATUS.ok);
        expect(range.start !== null && range.start.offset).toBe(1);
        expect(range.end !== null && range.end.offset).toBe(3);
    });

    test('redo hands back the after selection and it resolves against the state redo returns to', () => {
        const origin = own();
        const history = opened();
        history.activate(origin, null);

        const transaction = applyTransaction(origin, [insertAt(origin, 'p2', 0, 'Q')], null);
        const after = published(transaction);

        // The after selection is expressed in the after state's own coordinates, exactly as the before selection
        // is expressed in the before state's. Addresses are snapshot-qualified, so this is not interchangeable.
        const recorded = rec(history, transaction, {
            beforeSelection: caretOn(origin, 'p2', 0, 0),
            afterSelection: caretOn(after, 'p2', 1, 1),
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.recorded).toBe(true);

        history.undo(guardOf(history));
        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(redone.selectionStatus).toBe('restored');

        const range = getSelectionRange(redone.snapshot as Snapshot, redone.selection as DocumentSelection);
        expect(range.status).toBe(SELECTION_STATUS.ok);
        expect(range.start !== null && range.start.offset).toBe(1);
        expect(range.end !== null && range.end.offset).toBe(1);
        expect(canonicalOf(redone.snapshot as Snapshot)).toBe(canonicalOf(after));
    });

    test('a selection the session never supplied restores as absent, not as a fabricated caret', () => {
        const origin = own();
        const history = opened();
        applyAndRecord(history, origin, 'p2', 0, 'Q', null, null);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selection).toBe(null);
        expect(undone.selectionStatus).toBe('absent');
    });

    test('a malformed selection is dropped and reported rather than stored and failing later', () => {
        const origin = own();
        const history = opened();
        const stepped = applyAndRecord(history, origin, 'p2', 0, 'Q', { anchor: null, focus: null } as unknown as DocumentSelection, null);

        expect(stepped.recorded.recorded).toBe(true);
        // WE-M1.5-A-R1 (WP3): one finding per rejected side of the transaction, naming the first endpoint that
        // failed, so a caller sees the cause of a rejected caret once rather than twice.
        expect(stepped.recorded.diagnostics.length).toBe(1);
        expect(stepped.recorded.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
        expect(stepped.recorded.diagnostics[0].severity).toBe('warning');

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe('absent');
    });

    test('a caller mutating its own selection object cannot rewrite what history holds', () => {
        const origin = own();
        const history = opened();
        const supplied = caretOn(origin, 'p1', 1, 3);
        applyAndRecord(history, origin, 'p2', 0, 'Q', supplied, null);

        // The session reuses one selection object across its own state management. History copied the endpoints
        // into frozen records, so this mutation cannot reach the stored selection.
        (supplied as unknown as { anchor: { offset: number } }).anchor.offset = 99;

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe('restored');
        const range = getSelectionRange(undone.snapshot as Snapshot, undone.selection as DocumentSelection);
        expect(range.status).toBe(SELECTION_STATUS.ok);
        expect(range.start !== null && range.start.offset).toBe(1);
    });

    test('the published group summary exposes the stored selections as frozen records', () => {
        const origin = own();
        const history = opened();
        applyAndRecord(history, origin, 'p2', 0, 'Q', caretOn(origin, 'p1', 0, 1), caretOn(origin, 'p2', 1, 1));

        const entry = history.groups()[0].entries[0];
        expect(Object.isFrozen(entry)).toBe(true);
        expect(Object.isFrozen(entry.beforeSelection)).toBe(true);
        expect(Object.isFrozen(entry.beforeSelection!.anchor)).toBe(true);
        expect(entry.beforeSnapshotId).toBe(origin.identity);
    });
});

// --------------------------------------------------------------------------- 5. redo invalidation

describe('a new edit discards the redo branch', () => {
    test('recording an applied transaction after an undo empties redo and keeps the document', () => {
        const origin = own();
        const history = opened();
        const first = applyAndRecord(history, origin, 'p2', 0, 'A', null, null);
        const afterFirst = canonicalOf(published(first.transaction));

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(origin));
        expect(history.retention().redoGroups).toBe(1);

        // The session types something new instead of redoing. The forward edit is never refused because of
        // branching: it is recorded, and the state it replaced becomes unreachable by redo.
        const second = applyAndRecord(history, undone.snapshot as Snapshot, 'p2', 0, 'B', null, null);
        expect(second.recorded.recorded).toBe(true);
        expect(history.retention().redoGroups).toBe(0);
        expect(history.retention().undoGroups).toBe(1);

        const refusedRedo = history.redo(guardOf(history));
        expect(refusedRedo.status).toBe(HISTORY_STATUS.noEntry);
        expect(refusedRedo.snapshot).toBe(null);
        expect(canonicalOf(published(second.transaction))).not.toBe(afterFirst);
        const undoneAgain = history.undo(guardOf(history));
        expect(undoneAgain.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undoneAgain.snapshot as Snapshot)).toBe(canonicalOf(origin));
        expect(afterFirst).not.toBe(canonicalOf(published(second.transaction)));
    });

    test('the discarded branch released its snapshots rather than keeping them reachable', () => {
        const origin = own();
        const history = opened();
        const first = applyAndRecord(history, origin, 'p2', 0, 'A', null, null);
        history.undo(guardOf(history));
        const second = applyAndRecord(history, origin, 'p2', 0, 'B', null, null);

        // The first result is no longer reachable from either branch, so history holds no reference to it. The
        // pair that survives is the origin state and the active snapshot the remaining group's after boundary
        // refers to (WE-M1.5-A-R1 WP1).
        const retention = history.retention();
        expect(retention.entries).toBe(1);
        expect(retention.uniqueSnapshots).toBe(2);
        expect(history.groups().length).toBe(1);
        expect(history.groups()[0].entries[0].afterSnapshotId).toBe(published(second.transaction).identity);
        expect(history.groups()[0].entries[0].afterSnapshotId).not.toBe(published(first.transaction).identity);
    });
});

// --------------------------------------------------------------------------- 6. refused and no-change

describe('refused and no-change transactions leave both branches exactly as they were', () => {
    test('a no-change transaction records nothing and keeps the undo branch', () => {
        const origin = own();
        const history = opened();
        applyAndRecord(history, origin, 'p2', 0, 'A', null, null);
        const before = history.retention();

        const unchanged = applyTransaction(origin, [], null);
        expect(unchanged.status).toBe(TRANSACTION_STATUS.noChange);
        expect(Object.is(unchanged.snapshot, origin)).toBe(true);

        const recorded = rec(history, unchanged, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe('no-change');
        expect(recorded.diagnostics).toEqual([]);
        expect(recorded.retention.entries).toBe(before.entries);
        expect(recorded.retention.undoGroups).toBe(before.undoGroups);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(origin));
    });

    test('a no-change transaction after an undo keeps the redo branch available', () => {
        const origin = own();
        const history = opened();
        const first = applyAndRecord(history, origin, 'p2', 0, 'A', null, null);
        history.undo(guardOf(history));
        expect(history.retention().redoGroups).toBe(1);

        rec(history, applyTransaction(origin, [], null), { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null });

        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(redone.snapshot as Snapshot)).toBe(canonicalOf(published(first.transaction)));
    });

    test('a refused transaction records nothing and leaves both branches intact', () => {
        const origin = own();
        const history = opened();
        const first = applyAndRecord(history, origin, 'p2', 0, 'A', null, null);

        // An offset past the end of the container is rejected by the accepted transaction contract, and either
        // rejection publishes no snapshot at all.
        const refused = applyTransaction(origin, [insertAt(origin, 'p3', 999, 'Z')], null);
        expect([TRANSACTION_STATUS.refused, TRANSACTION_STATUS.invalid]).toContain(refused.status);
        expect(refused.snapshot).toBe(null);

        const recorded = rec(history, refused, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe('not-applied');
        expect(recorded.diagnostics).toEqual([]);
        expect(history.retention().entries).toBe(1);
        expect(history.retention().undoGroups).toBe(1);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(redone.snapshot as Snapshot)).toBe(canonicalOf(published(first.transaction)));
    });

    test('a refusal publishes nothing for history to record, so recording it is refused by name', () => {
        const history = opened();
        const origin = own();
        history.activate(origin, null);

        const recorded = rec(history, { status: 'applied', snapshot: null, mapping: null, commandsApplied: 0, diagnostics: [], truncated: false }, null);
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe(HISTORY_CODE.transactionInvalid);
        expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.transactionInvalid);
    });
});

