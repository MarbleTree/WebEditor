// WE-M1.5-A-R1 (WP5): regression coverage for the invariant and ownership closure.
//
// The findings this checkpoint answers are architectural rather than cosmetic. A retained budget that left the
// active document out of its own accounting under-charged every history by a whole document; a restoration that
// adopted a historical snapshot directly made one object both a historical state and the live document; a selection
// that was stored unproved could desynchronise the chain from a forward edit the user had already made; and a
// group that changed nothing net could be reported as a successful undo. Each of those is pinned here.
//
// The oracle stays the engine's own canonical writer. Nothing in this file asserts a wall-clock duration, a heap
// size or any other machine-dependent figure, so the suite stays CI-safe (WP5 delivery requirement).
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory, isOwnedHistory } from '../src/history/index';
import { isOwnedMapping } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, isOwnedSnapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentSelection } from '../src/selection/types';
import {
    HISTORY_STATUS,
    HISTORY_CODE,
    SELECTION_ADMISSION,
    SELECTION_RESOLUTION,
    History,
    HistoryLimitOverrides,
} from '../src/history/types';
import {
    TRANSACTION_STATUS,
    TransactionResult,
    DeleteSelectionCommand,
    InsertTextCommand,
} from '../src/transactions/types';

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

const smallSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"ef"}]}',
);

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

function insertText(snapshot: Snapshot, id: string, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container: addressIn(snapshot, id), offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
}

function deleteSelection(snapshot: Snapshot, id: string, first: number, second: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container: addressIn(snapshot, id), offset: first, affinity: 'downstream' },
            focus: { container: addressIn(snapshot, id), offset: second, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function caretIn(snapshot: Snapshot, id: string, offset: number): DocumentSelection {
    const container = addressIn(snapshot, id);
    return {
        anchor: { container, offset, affinity: 'downstream' },
        focus: { container, offset, affinity: 'downstream' },
    } as unknown as DocumentSelection;
}

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

function costOf(snapshot: Snapshot): number {
    return Buffer.byteLength(canonicalOf(snapshot), 'utf8');
}

function opened(overrides: HistoryLimitOverrides | null): History {
    const made = createHistory(overrides === null ? null : { limits: overrides, maxDiagnostics: 16 });

    if (!made.ok || made.history === null) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }

    return made.history;
}

/** Apply one transaction against the state this history holds and record the result it published. */
function step(history: History, origin: Snapshot, text: string): { transaction: TransactionResult; recorded: boolean; reason: string } {
    const activated = history.activate(origin, null);
    expect(activated.status).toBe(HISTORY_STATUS.restored);

    const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, text)], null);
    const recorded = rec(history, transaction, {
        beforeSelection: null,
        afterSelection: null,
        group: null,
        elapsedMs: null,
        expectedActivation: null,
    });

    return { transaction, recorded: recorded.recorded, reason: recorded.reason };
}

/** A document whose single paragraph carries exactly `chars` characters of prose. */
function singleParagraph(chars: number): Snapshot {
    const words = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'kilo', 'lima', 'mike'];
    let text = '';
    let word = 0;
    while (text.length < chars) {
        text += words[word % words.length] + ' ';
        word += 1;
    }
    text = text.slice(0, chars);

    return snapshotOf(wrap('{"id":"p1","type":"paragraph","content":[{"text":' + JSON.stringify(text) + '}]}'));
}

// --------------------------------------------------------------------------- large and small transitions

describe('a transition between a large and a small document is charged on the states it actually spans', () => {
    test('a large document shrunk to a small one fits an allowance sized for that pair', () => {
        const big = singleParagraph(4000);
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: null, maxHistoryRetainedPayloadBytes: costOf(big) + 4000 });

        const activated = history.activate(big, null);
        expect(activated.status).toBe(HISTORY_STATUS.restored);
        // An active-only document is not charged, however large it is (WP1: no artificial document limit).
        expect(history.retention().uniqueSnapshots).toBe(0);
        expect(history.retention().retainedPayloadBytes).toBe(0);

        const transaction = applyTransaction(big, [deleteSelection(big, 'p1', 0, 4000)], null);
        expect(transaction.status).toBe(TRANSACTION_STATUS.applied);
        const after = transaction.snapshot as Snapshot;
        expect(costOf(after)).toBeLessThan(costOf(big));

        const recorded = rec(history, transaction, {
            beforeSelection: caretIn(big, 'p1', 0),
            afterSelection: caretIn(after, 'p1', 0),
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        expect(recorded.recorded).toBe(true);
        expect(recorded.truncated).toBe(false);
        expect(recorded.retention.uniqueSnapshots).toBe(2);
        expect(recorded.retention.retainedPayloadBytes).toBe(costOf(big) + costOf(after));

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.snapshot === null ? '' : canonicalOf(undone.snapshot)).toBe(canonicalOf(big));
        expect(undone.selectionStatus).toBe(SELECTION_RESOLUTION.restored);
    });

    test('a small document grown into a large one is charged the same way', () => {
        const small = snapshotOf(smallSource);
        const transaction = applyTransaction(small, [insertText(small, 'p1', 0, 'x'.repeat(4000))], null);
        expect(transaction.status).toBe(TRANSACTION_STATUS.applied);
        const after = transaction.snapshot as Snapshot;
        expect(costOf(after)).toBeGreaterThan(costOf(small));

        // The allowance is sized for exactly the pair the transition spans.
        const allowance = costOf(small) + costOf(after);
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: null, maxHistoryRetainedPayloadBytes: allowance });

        expect(history.activate(small, null).status).toBe(HISTORY_STATUS.restored);

        const recorded = rec(history, transaction, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.recorded).toBe(true);
        expect(recorded.retention.retainedPayloadBytes).toBe(costOf(small) + costOf(after));

        // The budgets describe the final state of the operation, so undoing back into the small state cannot
        // leave the accounting above the allowance it was given.
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        expect(history.retention().retainedPayloadBytes).toBe(costOf(small) + costOf(after));
        expect(history.retention().retainedPayloadBytes).toBeLessThanOrEqual(allowance);
    });

    test('a transition that cannot fit is reported, and the document still advanced', () => {
        const big = singleParagraph(4000);
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: null, maxHistoryRetainedPayloadBytes: 2000 });

        expect(history.activate(big, null).status).toBe(HISTORY_STATUS.restored);
        const transaction = applyTransaction(big, [deleteSelection(big, 'p1', 0, 4000)], null);
        const after = transaction.snapshot as Snapshot;

        const recorded = rec(history, transaction, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe(HISTORY_CODE.entryOversized);
        expect(recorded.truncated).toBe(true);
        expect(recorded.retention.oversizedEntries).toBe(1);
        expect(recorded.retention.undoGroups).toBe(0);

        // The refusal is about retention, never about the edit: the history now describes the shrunken document.
        const activation = history.currentActivation();
        expect(activation === null ? '' : activation.snapshotId).toBe(after.identity);
        expect(activation === null ? '' : activation.stateId).toBe(after.identity);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.unavailable);
    });
});

// --------------------------------------------------------------------------- budgets after every operation

describe('the allowances hold after recording, undoing, redoing and replacing a branch', () => {
    test('the node allowance still bounds the branch after an undo', () => {
        const origin = snapshotOf(smallSource);
        const allowance = 2 * origin.structuralNodeCount();
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: allowance, maxHistoryRetainedPayloadBytes: null });

        let current = origin;
        for (let index = 0; index < 2; index += 1) {
            const stepped = step(history, current, 'x' + index);
            expect(stepped.recorded).toBe(true);
            current = stepped.transaction.snapshot as Snapshot;
        }

        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().retiredGroups).toBe(1);
        expect(history.retention().retainedNodes).toBeLessThanOrEqual(allowance);

        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        const afterUndo = history.retention();
        expect(afterUndo.undoGroups).toBe(0);
        expect(afterUndo.redoGroups).toBe(1);
        expect(afterUndo.retainedNodes).toBeLessThanOrEqual(allowance);
        expect(afterUndo.truncated).toBe(true);
    });

    test('the node allowance still bounds the branch after a redo', () => {
        const origin = snapshotOf(smallSource);
        const allowance = 2 * origin.structuralNodeCount();
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: allowance, maxHistoryRetainedPayloadBytes: null });

        let current = origin;
        for (let index = 0; index < 2; index += 1) {
            const stepped = step(history, current, 'x' + index);
            current = stepped.transaction.snapshot as Snapshot;
        }

        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        expect(history.redo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);

        const afterRedo = history.retention();
        expect(afterRedo.undoGroups).toBe(1);
        expect(afterRedo.redoGroups).toBe(0);
        expect(afterRedo.retainedNodes).toBeLessThanOrEqual(allowance);
    });

    test('a forward edit after an undo releases the discarded redo branch before the new group is charged', () => {
        const origin = snapshotOf(smallSource);
        const allowance = 2 * origin.structuralNodeCount();
        const history = opened({ maxHistoryUndoGroups: null, maxHistoryRetainedNodes: allowance, maxHistoryRetainedPayloadBytes: null });

        let current = origin;
        for (let index = 0; index < 2; index += 1) {
            const stepped = step(history, current, 'x' + index);
            current = stepped.transaction.snapshot as Snapshot;
        }

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(history.retention().redoGroups).toBe(1);

        // The session types something new instead of redoing. The redo branch is discarded first, so the new
        // group's two states are all the budgets have to hold.
        const replacement = rec(history, 
            applyTransaction(undone.snapshot as Snapshot, [insertText(undone.snapshot as Snapshot, 'p1', 0, 'z')], null),
            { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null },
        );
        expect(replacement.recorded).toBe(true);
        expect(replacement.retention.undoGroups).toBe(1);
        expect(replacement.retention.redoGroups).toBe(0);
        expect(replacement.retention.uniqueSnapshots).toBe(2);
        expect(replacement.retention.retiredGroups).toBe(1);
        expect(replacement.retention.retainedNodes).toBeLessThanOrEqual(allowance);
    });

    test('a retained snapshot this engine cannot measure is reported rather than charged as free', () => {
        const history = opened(null);
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const stepped = step(history, origin, 'x');
        expect(stepped.recorded).toBe(true);
        // Every snapshot this engine publishes prints canonically, so the honest expectation is that nothing is
        // unmeasurable; the point is that the accounting names the condition instead of silently reporting zero.
        expect(history.retention().unmeasurableSnapshots).toBe(0);
        expect(history.retention().retainedPayloadBytes).toBeGreaterThan(0);
    });
});

// --------------------------------------------------------------------------- shared snapshot accounting

describe('a snapshot referenced by more than one retained boundary is charged once', () => {
    test('the active snapshot is charged when the newest group refers to it', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'x');
        const after = stepped.transaction.snapshot as Snapshot;

        const retention = history.retention();
        expect(retention.uniqueSnapshots).toBe(2);
        expect(retention.retainedNodes).toBe(origin.structuralNodeCount() + after.structuralNodeCount());
    });

    test('an active-only document is not charged at all', () => {
        const history = opened(null);
        const big = singleParagraph(4000);
        expect(history.activate(big, null).status).toBe(HISTORY_STATUS.restored);

        const retention = history.retention();
        expect(retention.uniqueSnapshots).toBe(0);
        expect(retention.retainedNodes).toBe(0);
        expect(retention.retainedPayloadBytes).toBe(0);
    });

    test('a restored active snapshot is not charged until a group refers to it', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'x');
        const after = stepped.transaction.snapshot as Snapshot;

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        const fresh = undone.snapshot as Snapshot;

        // The fresh snapshot is active but referenced by no group: the redo group still names the historical
        // pair. So the charge stays on the historical states, and the fresh one costs nothing extra.
        const retention = history.retention();
        expect(retention.uniqueSnapshots).toBe(2);
        expect(retention.retainedNodes).toBe(origin.structuralNodeCount() + after.structuralNodeCount());
        expect(fresh.identity).not.toBe(origin.identity);
    });

    test('a coalesced group charges only the pair it can reach, however many entries it holds', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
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
        expect(retention.entries).toBe(5);
        expect(retention.uniqueSnapshots).toBe(2);
        expect(retention.retainedPayloadBytes).toBe(costOf(origin) + costOf(current));
    });
});

// --------------------------------------------------------------------------- restoration identity

describe('every restoration publishes a fresh engine-owned snapshot', () => {
    test('three undos and three redos each hand back a distinct owned snapshot', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const generations: string[] = [canonicalOf(origin)];

        let current: Snapshot = origin;
        for (let index = 0; index < 3; index += 1) {
            const stepped = step(history, current, 'x' + index);
            current = stepped.transaction.snapshot as Snapshot;
            generations.push(canonicalOf(current));
        }

        const identities: string[] = [];
        for (let index = generations.length - 1; index >= 1; index -= 1) {
            const undone = history.undo(guardOf(history));
            expect(undone.status).toBe(HISTORY_STATUS.restored);
            const snapshot = undone.snapshot as Snapshot;
            expect(isOwnedSnapshot(snapshot)).toBe(true);
            expect(canonicalOf(snapshot)).toBe(generations[index - 1]);
            identities.push(snapshot.identity);
        }

        for (let index = 1; index < generations.length; index += 1) {
            const redone = history.redo(guardOf(history));
            expect(redone.status).toBe(HISTORY_STATUS.restored);
            const snapshot = redone.snapshot as Snapshot;
            expect(isOwnedSnapshot(snapshot)).toBe(true);
            expect(canonicalOf(snapshot)).toBe(generations[index]);
            identities.push(snapshot.identity);
        }

        // Six restorations, six distinct active identities, and none of them is a historical state's own object.
        expect(new Set(identities).size).toBe(6);
        expect(history.retention().uniqueSnapshots).toBe(4);
    });

    test('a restored state keeps the authored identifiers and the canonical bytes of the state it names', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'Q');

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        const snapshot = undone.snapshot as Snapshot;
        expect(canonicalOf(snapshot)).toBe(canonicalOf(origin));
        expect(snapshot.identity).not.toBe(origin.identity);

        // The document's own authored ids survive the re-publication, even though the snapshot identity did not.
        for (const id of ['p1', 'p2', 'p3']) {
            expect(findById(snapshot, id, null).status).toBe('found');
        }
        expect((stepped.transaction.snapshot as Snapshot).identity).not.toBe(snapshot.identity);
    });

    test('a historical snapshot is never adopted, and never modified, by a restoration', () => {
        const origin = snapshotOf(smallSource);
        const before = canonicalOf(origin);
        const history = opened(null);
        const stepped = step(history, origin, 'Q');
        const after = stepped.transaction.snapshot as Snapshot;

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.snapshot === null ? '' : undone.snapshot.identity).not.toBe(origin.identity);
        expect(undone.snapshot === null ? '' : undone.snapshot.identity).not.toBe(after.identity);

        // The historical objects are untouched: their identities and their canonical text are exactly what they
        // were before the restoration ran.
        expect(canonicalOf(origin)).toBe(before);
        expect(canonicalOf(after)).not.toBe(before);
    });

    test('the activation names the historical state separately from the active snapshot', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'Q');
        const after = stepped.transaction.snapshot as Snapshot;

        const undone = history.undo(guardOf(history));
        const activation = undone.activation;
        expect(activation === null ? '' : activation.stateId).toBe(origin.identity);
        expect(activation === null ? '' : activation.snapshotId).toBe((undone.snapshot as Snapshot).identity);
        expect(activation === null ? '' : activation.snapshotId).not.toBe(activation === null ? '' : activation.stateId);

        const redone = history.redo(guardOf(history));
        expect(redone.activation === null ? '' : redone.activation.stateId).toBe(after.identity);
    });

    test('published activation and group records are frozen', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        expect(rec(history, transaction, {
            beforeSelection: caretIn(origin, 'p1', 0),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        }).recorded).toBe(true);

        const activation = history.currentActivation();
        expect(activation !== null && Object.isFrozen(activation)).toBe(true);

        const groups = history.groups();
        expect(Object.isFrozen(groups[0])).toBe(true);
        expect(Object.isFrozen(groups[0].entries[0])).toBe(true);
        const stored = groups[0].entries[0].beforeSelection as DocumentSelection;
        expect(stored).not.toBeNull();
        expect(Object.isFrozen(stored)).toBe(true);
        expect(Object.isFrozen(stored.anchor)).toBe(true);
        expect(isOwnedHistory(history)).toBe(true);
    });
});

// --------------------------------------------------------------------------- admission of supplied metadata

describe('supplied selections and transaction results are proved before anything is stored', () => {
    test('a before selection qualified with the result snapshot is rejected at record time', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const after = transaction.snapshot as Snapshot;

        const recorded = rec(history, transaction, {
            beforeSelection: caretIn(after, 'p1', 1),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        expect(recorded.recorded).toBe(true);
        expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
        expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
        expect(history.groups()[0].entries[0].beforeSelection).toBe(null);
    });

    test('an after selection qualified with the origin snapshot is rejected at record time', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const recorded = rec(history, transaction, {
            beforeSelection: caretIn(origin, 'p1', 0),
            afterSelection: caretIn(origin, 'p1', 1),
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        expect(recorded.recorded).toBe(true);
        expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.stored);
        expect(recorded.afterSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
        expect(recorded.diagnostics.length).toBe(1);

        // The valid half of the pair survives: the chain is not desynchronised from the edit the user made.
        expect(history.groups()[0].entries[0].beforeSelection).not.toBe(null);
        expect(history.groups()[0].entries[0].afterSelection).toBe(null);
    });

    test('a selection qualified with an unrelated third snapshot is rejected', () => {
        const origin = snapshotOf(smallSource);
        const other = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const recorded = rec(history, transaction, {
            beforeSelection: caretIn(other, 'p1', 0),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });

        expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
        expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
    });

    test('a malformed selection is rejected rather than stored, and is reported once', () => {
        const origin = snapshotOf(smallSource);
        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);

        for (const malformed of [
            'a string',
            [],
            { anchor: null, focus: null },
            { anchor: { container: null, offset: 0, affinity: 'downstream' }, focus: null },
        ]) {
            const fresh = opened(null);
            expect(fresh.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
            const recorded = rec(fresh, transaction, {
                beforeSelection: malformed as unknown as DocumentSelection,
                afterSelection: null,
                group: null,
                elapsedMs: null,
                expectedActivation: null,
            });
            expect(recorded.recorded).toBe(true);
            expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.rejected);
            expect(recorded.diagnostics.length).toBe(1);
            expect(recorded.diagnostics[0].code).toBe(HISTORY_CODE.selectionInvalid);
        }
    });

    test('a caller mutating its own selection object cannot rewrite what history holds', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const supplied = caretIn(origin, 'p1', 1);
        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const recorded = rec(history, transaction, {
            beforeSelection: supplied,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.beforeSelectionStatus).toBe(SELECTION_ADMISSION.stored);

        (supplied as unknown as { anchor: { offset: number } }).anchor.offset = 99;

        const entry = history.groups()[0].entries[0];
        expect((entry.beforeSelection as unknown as { anchor: { offset: number } }).anchor.offset).toBe(1);
        expect(Object.isFrozen(entry.beforeSelection)).toBe(true);
        expect(Object.isFrozen((entry.beforeSelection as unknown as { anchor: unknown }).anchor)).toBe(true);
    });

    test('a fabricated transaction result is refused, and nothing is recorded', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const genuine = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const after = genuine.snapshot as Snapshot;
        expect(isOwnedMapping(genuine.mapping)).toBe(true);

        const fabricated = {
            status: TRANSACTION_STATUS.applied,
            snapshot: after,
            mapping: {
                identity: 'mapping:fabricated',
                originSnapshotId: origin.identity,
                resultSnapshotId: after.identity,
            },
            commandsApplied: 1,
            diagnostics: [],
            truncated: false,
        } as unknown as TransactionResult;

        const recorded = rec(history, fabricated, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe(HISTORY_CODE.transactionInvalid);
        expect(history.retention().entries).toBe(0);
        expect(history.retention().undoGroups).toBe(0);
    });

    test('a genuine result with its published snapshot swapped out is refused', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const genuine = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);
        const other = applyTransaction(origin, [insertText(origin, 'p2', 0, 'R')], null).snapshot as Snapshot;

        const swapped = {
            status: genuine.status,
            snapshot: other,
            mapping: genuine.mapping,
            commandsApplied: genuine.commandsApplied,
            diagnostics: [],
            truncated: false,
        } as unknown as TransactionResult;

        const recorded = rec(history, swapped, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe(HISTORY_CODE.transactionInvalid);
        expect(history.retention().entries).toBe(0);
    });

    test('an applied result with a fabricated count, an unknown status or an unowned snapshot is refused', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const genuine = applyTransaction(origin, [insertText(origin, 'p1', 0, 'Q')], null);

        const zeroCount = { ...genuine, commandsApplied: 0 } as unknown as TransactionResult;
        const unknownStatus = { ...genuine, status: 'applied-maybe' } as unknown as TransactionResult;
        const unowned = { ...genuine, snapshot: { identity: origin.identity } } as unknown as TransactionResult;

        for (const candidate of [zeroCount, unknownStatus, unowned]) {
            const recorded = rec(history, candidate, {
                beforeSelection: null,
                afterSelection: null,
                group: null,
                elapsedMs: null,
                expectedActivation: null,
            });
            expect(recorded.recorded).toBe(false);
            expect(recorded.reason).toBe(HISTORY_CODE.transactionInvalid);
        }

        expect(history.retention().entries).toBe(0);
    });

    test('a no-change transaction still leaves both branches exactly as they were', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'Q');
        const before = history.retention();

        const unchanged = applyTransaction(origin, [], null);
        expect(unchanged.status).toBe(TRANSACTION_STATUS.noChange);

        const recorded = rec(history, unchanged, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: null,
        });
        expect(recorded.recorded).toBe(false);
        expect(recorded.reason).toBe('no-change');
        expect(recorded.diagnostics).toEqual([]);
        expect(recorded.retention).toEqual(before);
        expect(stepped.recorded).toBe(true);
    });
});

// --------------------------------------------------------------------------- group boundaries

describe('a group boundary is explicit, and a group that changed nothing net is removed', () => {
    test('closing a group mutates no document, records no entry and moves no branch', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const stepped = step(history, origin, 'Q');
        const before = history.retention();
        const activation = history.currentActivation();

        const closed = history.closeGroup();
        expect(closed.status).toBe(HISTORY_STATUS.closed);
        expect(closed.closed).toBe(true);
        expect(closed.zeroNetGroupRemoved).toBe(false);
        expect(closed.entries).toBe(1);
        // Closing ends the open group, so `pendingGroup` is the only figure that moves: no entry is recorded, no
        // group is retired, and the retained pair is charged exactly as it was.
        expect(closed.retention.pendingGroup).toBe(false);
        expect(closed.retention.entries).toBe(before.entries);
        expect(closed.retention.undoGroups).toBe(before.undoGroups);
        expect(closed.retention.uniqueSnapshots).toBe(before.uniqueSnapshots);
        expect(closed.retention.retainedNodes).toBe(before.retainedNodes);
        expect(closed.retention.retainedPayloadBytes).toBe(before.retainedPayloadBytes);
        expect(closed.retention.retiredGroups).toBe(before.retiredGroups);
        expect(closed.retention.truncated).toBe(false);
        expect(history.currentActivation() === null ? '' : history.currentActivation()!.identity).toBe(activation === null ? '' : activation.identity);
        expect(stepped.recorded).toBe(true);
    });

    test('the next accepted transaction starts a new undo group after a close', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        const first = step(history, origin, 'Q');
        const afterFirst = first.transaction.snapshot as Snapshot;

        expect(history.closeGroup().status).toBe(HISTORY_STATUS.closed);

        const activated = history.activate(afterFirst, null);
        expect(activated.status).toBe(HISTORY_STATUS.restored);
        const second = rec(history, 
            applyTransaction(afterFirst, [insertText(afterFirst, 'p1', 0, 'R')], null),
            { beforeSelection: null, afterSelection: null, group: 'typing', elapsedMs: 0, expectedActivation: null },
        );

        // The elapsed time would have coalesced this with the previous group; the explicit boundary says otherwise.
        expect(second.recorded).toBe(true);
        expect(second.groupKind).toBe('typing');
        expect(history.retention().undoGroups).toBe(2);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('closing twice reports that there is no open group', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        step(history, origin, 'Q');

        expect(history.closeGroup().status).toBe(HISTORY_STATUS.closed);
        const second = history.closeGroup();
        expect(second.status).toBe(HISTORY_STATUS.noGroup);
        expect(second.closed).toBe(false);
        expect(second.diagnostics).toEqual([]);
        expect(history.retention().undoGroups).toBe(1);
    });

    test('a group whose two boundaries hold the same document is removed rather than kept', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        // The session typed a character and then deleted it inside one typing group. Net, nothing happened.
        const typed = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        expect(typed.status).toBe(TRANSACTION_STATUS.applied);
        expect(rec(history, typed, {
            beforeSelection: null, afterSelection: null, group: 'typing', elapsedMs: null, expectedActivation: null,
        }).recorded).toBe(true);

        const current = typed.snapshot as Snapshot;
        const deleted = applyTransaction(current, [deleteSelection(current, 'p1', 0, 1)], null);
        expect(deleted.status).toBe(TRANSACTION_STATUS.applied);
        expect(rec(history, deleted, {
            beforeSelection: null, afterSelection: null, group: 'typing', elapsedMs: 0, expectedActivation: null,
        }).recorded).toBe(true);

        expect(canonicalOf(deleted.snapshot as Snapshot)).toBe(canonicalOf(origin));
        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().entries).toBe(2);

        const closed = history.closeGroup();
        expect(closed.status).toBe(HISTORY_STATUS.closed);
        expect(closed.zeroNetGroupRemoved).toBe(true);
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().entries).toBe(0);
        expect(history.retention().zeroNetGroupsRemoved).toBe(1);
        expect(history.retention().retiredGroups).toBe(0);
        expect(history.retention().truncated).toBe(false);

        // Undoing a group that changed nothing would report a success the user could not observe, so the group
        // is gone rather than waiting to be undone.
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('a close with a redo branch parked leaves that branch alone', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        step(history, origin, 'Q');
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
        const before = history.retention();
        expect(before.redoGroups).toBe(1);

        const closed = history.closeGroup();
        expect(closed.status).toBe(HISTORY_STATUS.noGroup);
        expect(history.retention()).toEqual(before);
        expect(history.redo(guardOf(history)).status).toBe(HISTORY_STATUS.restored);
    });

    test('a no-change undo is never reported as a restoration', () => {
        const origin = snapshotOf(smallSource);
        const history = opened(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        // WE-M1.5-A-R1 (C04): a group kept open across a net-zero pair is dropped when the boundary closes, so
        // undo has nothing to park in the redo branch and the user never spends a step on it. The no-change status
        // survives only as a backstop for a group that somehow slips past finalisation.
        const typed = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        rec(history, typed, { beforeSelection: null, afterSelection: null, group: 'typing', elapsedMs: null, expectedActivation: null });
        const current = typed.snapshot as Snapshot;
        const deleted = applyTransaction(current, [deleteSelection(current, 'p1', 0, 1)], null);
        rec(history, deleted, { beforeSelection: null, afterSelection: null, group: 'typing', elapsedMs: 0, expectedActivation: null });

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.noEntry);
        expect(undone.snapshot).toBe(null);
        expect(undone.activation).toBe(null);
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().redoGroups).toBe(0);
        expect(history.retention().zeroNetGroupsRemoved).toBe(1);
    });
});

// --------------------------------------------------------------------------- isolation and disposal

describe('histories stay independent, and disposal releases what they held', () => {
    test('closing a group in one session does not move another session boundary', () => {
        const left = opened(null);
        const right = opened(null);
        expect(left.identity).not.toBe(right.identity);

        step(left, snapshotOf(smallSource), 'Q');
        step(right, snapshotOf(smallSource), 'R');

        expect(left.closeGroup().status).toBe(HISTORY_STATUS.closed);
        expect(right.retention().pendingGroup).toBe(true);
        expect(right.groups()[0].boundary).toBe('pending');
        expect(left.groups()[0].boundary).toBe('undo');
    });

    test('a disposed history closes nothing, records nothing and restores nothing', () => {
        const history = opened(null);
        const origin = snapshotOf(smallSource);
        const stepped = step(history, origin, 'Q');
        const held = history.retention();
        expect(held.uniqueSnapshots).toBe(2);

        const disposed = history.dispose();
        expect(disposed.status).toBe(HISTORY_STATUS.disposed);
        expect(disposed.releasedSnapshots).toBeGreaterThanOrEqual(held.uniqueSnapshots);
        expect(history.retention().uniqueSnapshots).toBe(0);
        expect(stepped.recorded).toBe(true);

        expect(history.closeGroup().status).toBe(HISTORY_STATUS.disposed);
        expect(history.closeGroup().diagnostics[0].code).toBe(HISTORY_CODE.disposed);
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.disposed);
        expect(history.redo(guardOf(history)).status).toBe(HISTORY_STATUS.disposed);
        expect(history.currentActivation()).toBe(null);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.disposed);
    });

    test('a restoration in one session cannot reach the snapshots another session holds', () => {
        const left = opened(null);
        const right = opened(null);
        const shared = snapshotOf(smallSource);

        const leftEdit = step(left, shared, 'L');
        const rightEdit = step(right, shared, 'R');
        const rightBefore = right.retention();

        const leftUndo = left.undo(guardOf(left));
        expect(leftUndo.status).toBe(HISTORY_STATUS.restored);
        expect(leftUndo.snapshot === null ? '' : canonicalOf(leftUndo.snapshot)).toBe(canonicalOf(shared));

        // The right session is untouched: its own branch, its own active state and its own accounting.
        expect(right.currentActivation() === null ? '' : right.currentActivation()!.snapshotId).toBe((rightEdit.transaction.snapshot as Snapshot).identity);
        expect(right.retention()).toEqual(rightBefore);
        expect((leftEdit.transaction.snapshot as Snapshot).identity).not.toBe((rightEdit.transaction.snapshot as Snapshot).identity);
        expect(right.undo(guardOf(right)).status).toBe(HISTORY_STATUS.restored);
        expect(right.retention()).not.toEqual(rightBefore);
    });
});
