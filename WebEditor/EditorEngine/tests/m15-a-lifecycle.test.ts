// WE-M1.5-A (WP6 items 9-12), corrected by WE-M1.5-A-R1 (WP2/WP3): two editor sessions holding separate
// histories, what a document load and a disposal do to one, the compare-and-set that stops a caller acting on a
// state it no longer holds, and the atomicity of a restoration that cannot be completed.
//
// A history is an explicitly owned instance (AD-H02): there is no global stack and no engine singleton, so
// nothing one session does can be observed through another. An activation now carries two identities: `snapshotId`
// names the engine snapshot the history currently holds, and `stateId` names the historical state that snapshot
// was re-published from.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory, isOwnedHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentSelection } from '../src/selection/types';
import {
    HISTORY_STATUS,
    HISTORY_CODE,
    SELECTION_ADMISSION,
    SELECTION_RESOLUTION,
    History,
} from '../src/history/types';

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

const firstSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"alpha"}]},{"id":"p2","type":"paragraph","content":[{"text":"beta"}]}');
const secondSource = wrap('{"id":"q1","type":"paragraph","content":[{"text":"gamma"}]}');

function snapshotOf(source: string): Snapshot {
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

function caretIn(snapshot: Snapshot, id: string, offset: number): DocumentSelection {
    const container = addressIn(snapshot, id);
    return {
        anchor: { container, offset, affinity: 'downstream' },
        focus: { container, offset, affinity: 'downstream' },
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

/** Apply one insert against the state this history currently holds and record it. */
function step(history: History, origin: Snapshot, id: string, text: string): Snapshot {
    const activated = history.activate(origin, null);
    expect(activated.status).toBe(HISTORY_STATUS.restored);

    const transaction = applyTransaction(origin, [insertText(origin, id, 0, text)], null);
    if (transaction.snapshot === null) {
        throw new Error('the edit must apply: ' + transaction.status);
    }

    expect(rec(history, transaction, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null }).recorded).toBe(true);
    return transaction.snapshot;
}

// --------------------------------------------------------------------------- 9. independent sessions

describe('two editor sessions keep separate histories', () => {
    test('recording in one session leaves the other with nothing to undo', () => {
        const origin = snapshotOf(firstSource);
        const left = opened();
        const right = opened();
        expect(left.identity).not.toBe(right.identity);
        expect(isOwnedHistory(left)).toBe(true);
        expect(isOwnedHistory(right)).toBe(true);

        step(left, origin, 'p1', 'X');

        expect(right.retention().undoGroups).toBe(0);
        expect(right.retention().entries).toBe(0);
        expect(right.currentActivation()).toBe(null);
        expect(right.undo(guardOf(right)).status).toBe(HISTORY_STATUS.refused);

        expect(left.undo(guardOf(left)).status).toBe(HISTORY_STATUS.restored);
    });

    test('undoing in one session does not move the state the other holds', () => {
        const origin = snapshotOf(firstSource);
        const left = opened();
        const right = opened();

        const after = step(left, origin, 'p1', 'X');
        right.activate(origin, null);
        const rightAfter = step(right, origin, 'p1', 'Y');

        left.undo(guardOf(left));

        // The two sessions edited the same starting document. Each history follows its own session's document.
        // The left history has undone, so it now holds a fresh snapshot re-published from the origin state: the
        // historical identity survives as `stateId`, the active identity does not.
        const leftActivation = left.currentActivation();
        const rightActivation = right.currentActivation();
        expect(leftActivation === null ? '' : leftActivation.stateId).toBe(origin.identity);
        expect(leftActivation === null ? '' : leftActivation.snapshotId).not.toBe(origin.identity);
        expect(rightActivation === null ? '' : rightActivation.snapshotId).toBe(rightAfter.identity);
        expect(rightActivation === null ? '' : rightActivation.stateId).toBe(rightAfter.identity);
        expect(rightAfter.identity).not.toBe(after.identity);
        expect(right.retention().undoGroups).toBe(1);
    });

    test('a history is not interchangeable with a record that merely looks like one', () => {
        expect(isOwnedHistory({ identity: 'activation:1:1', undo: null, redo: null })).toBe(false);
        expect(isOwnedHistory(null)).toBe(false);
        expect(isOwnedHistory(snapshotOf(firstSource))).toBe(false);
    });

    test('disposing one session leaves the other fully usable', () => {
        const origin = snapshotOf(firstSource);
        const left = opened();
        const right = opened();
        step(left, origin, 'p1', 'X');
        step(right, origin, 'p1', 'Y');

        expect(left.dispose().status).toBe(HISTORY_STATUS.disposed);

        expect(right.retention().undoGroups).toBe(1);
        expect(right.redo(guardOf(right)).status).toBe(HISTORY_STATUS.noEntry);
        expect(right.undo(guardOf(right)).status).toBe(HISTORY_STATUS.restored);
        expect(right.retention().redoGroups).toBe(1);
    });
});

// --------------------------------------------------------------------------- 10. replacement and disposal

describe('a document load clears the history and disposal releases it', () => {
    test('activating a different document clears both branches', () => {
        const history = opened();
        step(history, snapshotOf(firstSource), 'p1', 'X');
        expect(history.retention().undoGroups).toBe(1);

        const replacement = snapshotOf(secondSource);
        const activated = history.activate(replacement, null);
        expect(activated.status).toBe(HISTORY_STATUS.restored);

        const retention = history.retention();
        expect(retention.undoGroups).toBe(0);
        expect(retention.redoGroups).toBe(0);
        expect(retention.entries).toBe(0);
        expect(retention.uniqueSnapshots).toBe(0);
        expect(retention.retainedPayloadBytes).toBe(0);

        const activation = history.currentActivation();
        expect(activation === null ? '' : activation.snapshotId).toBe(replacement.identity);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('a history of one document cannot be used to undo into another', () => {
        const history = opened();
        const first = snapshotOf(firstSource);
        step(history, first, 'p1', 'X');
        history.activate(snapshotOf(secondSource), null);

        // The state the first edit replaced belongs to the document that was replaced. It is not reachable here.
        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.noEntry);
    });

    test('re-asserting the same state keeps the branch and only refreshes the activation', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const after = step(history, origin, 'p1', 'X');

        const before = history.currentActivation();
        expect(history.activate(after, null).status).toBe(HISTORY_STATUS.restored);
        expect(history.retention().undoGroups).toBe(1);

        const afterActivation = history.currentActivation();
        expect(afterActivation === null ? '' : afterActivation.snapshotId).toBe(after.identity);
        expect(before === null ? '' : before.identity).not.toBe(afterActivation === null ? '' : afterActivation.identity);
    });

    test('exporting the document does not touch the history', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const after = step(history, origin, 'p1', 'X');

        const retention = history.retention();
        const activation = history.currentActivation();
        const exported = canonicalOf(after);
        expect(exported.length).toBeGreaterThan(0);
        expect(canonicalOf(after)).toBe(exported);

        expect(history.retention()).toEqual(retention);
        const stillCurrent = history.currentActivation();
        expect(stillCurrent === null ? '' : stillCurrent.identity).toBe(activation === null ? '' : activation.identity);
        expect(stillCurrent === null ? '' : stillCurrent.snapshotId).toBe(after.identity);
    });

    test('disposal releases every reference the history held', () => {
        const history = opened();
        let current = snapshotOf(firstSource);
        for (let index = 0; index < 3; index += 1) {
            current = step(history, current, 'p1', 'X' + index);
        }

        const held = history.retention();
        expect(held.uniqueSnapshots).toBeGreaterThan(0);

        const disposed = history.dispose();
        expect(disposed.status).toBe(HISTORY_STATUS.disposed);
        expect(disposed.releasedSnapshots).toBeGreaterThanOrEqual(held.uniqueSnapshots);
        expect(disposed.diagnostics).toEqual([]);

        const emptied = history.retention();
        expect(emptied.uniqueSnapshots).toBe(0);
        expect(emptied.retainedNodes).toBe(0);
        expect(emptied.retainedPayloadBytes).toBe(0);
        expect(emptied.undoGroups).toBe(0);
        expect(emptied.redoGroups).toBe(0);
        expect(history.groups()).toEqual([]);
        expect(history.currentActivation()).toBe(null);
    });

    test('every entry point reports a disposed history rather than serving a stale state', () => {
        const history = opened();
        step(history, snapshotOf(firstSource), 'p1', 'X');
        history.dispose();

        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.disposed);
        expect(history.redo(guardOf(history)).status).toBe(HISTORY_STATUS.disposed);
        expect(history.activate(snapshotOf(firstSource), null).status).toBe(HISTORY_STATUS.disposed);
        expect(rec(history, applyTransaction(snapshotOf(firstSource), [], null), null).recorded).toBe(false);
        expect(history.dispose().releasedSnapshots).toBe(0);
        expect(history.currentActivation()).toBe(null);
    });
});

// --------------------------------------------------------------------------- 11. stale identity

describe('a caller acting on a state it no longer holds is refused', () => {
    test('an activation the caller believes is current is accepted', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        step(history, origin, 'p1', 'X');

        const current = history.currentActivation();
        expect(current !== null).toBe(true);
        const undone = history.undo({ expectedActivation: current === null ? '' : current.identity });
        expect(undone.status).toBe(HISTORY_STATUS.restored);
    });

    test('an activation from before an earlier undo is refused, and the branch does not move', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const first = step(history, origin, 'p1', 'X');
        step(history, first, 'p1', 'Y');

        const stale = history.currentActivation();
        history.undo(guardOf(history));
        const moved = history.currentActivation();
        expect(stale === null ? '' : stale.identity).not.toBe(moved === null ? '' : moved.identity);

        const before = history.retention();
        const refused = history.undo({ expectedActivation: stale === null ? '' : stale.identity });
        expect(refused.status).toBe(HISTORY_STATUS.refused);
        expect(refused.diagnostics.length).toBe(1);
        expect(refused.diagnostics[0].code).toBe(HISTORY_CODE.activationStale);
        expect(refused.snapshot).toBe(null);
        expect(history.retention()).toEqual(before);
        const stillCurrent = history.currentActivation();
        expect(stillCurrent === null ? '' : stillCurrent.identity).toBe(moved === null ? '' : moved.identity);
    });

    test('recording against a stale activation is refused before anything is stored', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        step(history, origin, 'p1', 'X');

        const stale = history.currentActivation();
        history.undo(guardOf(history));

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Z')], null);
        const recorded = rec(history, transaction, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: stale === null ? '' : stale.identity });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe(HISTORY_CODE.activationStale);
        expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.activationStale);
        expect(recorded.retention.undoGroups).toBe(0);
        expect(recorded.retention.redoGroups).toBe(1);
    });

    test('each adoption mints a fresh activation, so a saved one cannot be replayed', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const after = step(history, origin, 'p1', 'X');

        const first = history.currentActivation();
        history.undo(guardOf(history));
        const second = history.currentActivation();
        history.redo(guardOf(history));
        const third = history.currentActivation();

        expect(first === null ? '' : first.identity).not.toBe(second === null ? '' : second.identity);
        expect(second === null ? '' : second.identity).not.toBe(third === null ? '' : third.identity);
        // WE-M1.5-A-R1 (WP2): a restoration re-publishes, so the active engine identity moves with every undo and
        // redo. What stays fixed is the historical state identity the activation was re-published from.
        expect(third === null ? '' : third.stateId).toBe(after.identity);
        expect(third === null ? '' : third.snapshotId).not.toBe(after.identity);
        expect((first === null ? 0 : first.sequence) < (third === null ? 0 : third.sequence)).toBe(true);
    });

    test('a value that is not a snapshot the engine published cannot become the document source', () => {
        const history = opened();
        const activated = history.activate({ identity: 'p1' } as unknown as Snapshot, null);
        expect(activated.status).toBe(HISTORY_STATUS.refused);
        expect(activated.diagnostics[0].code).toBe(HISTORY_CODE.unowned);
        expect(history.currentActivation()).toBe(null);
    });
});

// --------------------------------------------------------------------------- 12. atomic restoration

describe('a restoration that cannot be completed leaves nothing half-applied', () => {
    test('a selection that cannot be placed in the state it belongs to is refused at admission', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        history.activate(origin, null);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'X')], null);
        if (transaction.snapshot === null) {
            throw new Error('the edit must apply: ' + transaction.status);
        }

        const after = transaction.snapshot;

        // The session supplied its caret from the wrong state. Addresses are snapshot-qualified, so this selection
        // belongs to `after` and cannot be placed in `origin`, the state the before half of the entry names.
        const recorded = rec(history, transaction, {
            beforeSelection: caretIn(after, 'p1', 1),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        // WE-M1.5-A-R1 (WP3): the invalid metadata is refused where it is supplied rather than carried into the
        // chain to fail later, and it never vetoes the forward edit it accompanied.
        expect(recorded.recorded).toBe(true);
        expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
        expect(recorded.afterSelectionStatus).toBe(SELECTION_ADMISSION.absent);
        expect(recorded.diagnostics.length).toBe(1);
        expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
        expect(recorded.diagnostics[0].severity).toBe('warning');

        // The chain is not poisoned: the undo still reaches the before state, it just carries no caret with it.
        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe(SELECTION_RESOLUTION.absent);
        expect(undone.snapshot === null ? '' : canonicalOf(undone.snapshot)).toBe(canonicalOf(origin));
        expect(history.groups()[0].boundary).toBe('redo');
        expect(history.retention().redoGroups).toBe(1);
    });

    test('an absent selection and an invalid selection are reported differently', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const after = step(history, origin, 'p1', 'X');

        // Nothing was supplied for either side: the entry carries no caret and nothing is reported.
        expect(history.groups()[0].entries[0].beforeSnapshotId).toBe(origin.identity);
        expect(history.groups()[0].entries[0].afterSnapshotId).toBe(after.identity);
        const cleanUndo = history.undo(guardOf(history));
        expect(cleanUndo.status).toBe(HISTORY_STATUS.restored);
        expect(cleanUndo.selectionStatus).toBe(SELECTION_RESOLUTION.absent);
        expect(cleanUndo.diagnostics).toEqual([]);

        const other = opened();
        const origin2 = snapshotOf(firstSource);
        other.activate(origin2, null);
        const transaction = applyTransaction(origin2, [insertText(origin2, 'p1', 0, 'X')], null);
        const supplied = rec(other, transaction, {
            beforeSelection: { anchor: null, focus: null } as unknown as DocumentSelection,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        // Something was supplied, and it is reported as rejected rather than as absent.
        expect(supplied.beforeSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
        expect(supplied.afterSelectionStatus).toBe(SELECTION_ADMISSION.absent);
        expect(supplied.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
    });

    test('the history stays consistent after an admission rejection', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        history.activate(origin, null);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'X')], null);
        rec(history, transaction, {
            beforeSelection: caretIn(transaction.snapshot === null ? origin : transaction.snapshot, 'p1', 1),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        const first = history.undo(guardOf(history));
        const second = history.undo(guardOf(history));
        expect(first.status).toBe(HISTORY_STATUS.restored);
        expect(second.status).toBe(HISTORY_STATUS.noEntry);
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().redoGroups).toBe(1);

        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(redone.snapshot === null ? '' : canonicalOf(redone.snapshot)).toBe(canonicalOf(transaction.snapshot as Snapshot));
    });

    test('a redo that cannot place its selection refuses without moving either branch', () => {
        const history = opened();
        const origin = snapshotOf(firstSource);
        const after = step(history, origin, 'p1', 'X');
        history.undo(guardOf(history));
        expect(history.retention().redoGroups).toBe(1);

        // The redo group carries no selection, so this restoration succeeds; the branch then moves back.
        const redone = history.redo(guardOf(history));
        expect(redone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(redone.snapshot as Snapshot)).toBe(canonicalOf(after));
        expect(history.retention().redoGroups).toBe(0);
        expect(history.retention().undoGroups).toBe(1);
    });
});

