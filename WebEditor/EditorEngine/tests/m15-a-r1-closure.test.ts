// WE-M1.5-A-R1 (final targeted closure): the four corrections C01-C04, pinned at engine level.
//
// C01 makes the activation guard mandatory for `recordTransaction`, `undo` and `redo`: a caller that cannot name
// the state it believes is current is refused rather than being served a state it may have moved past. C02 closes
// selection ownership one level deeper than the endpoint record - a caller-built address is not frozen, so its path
// array and its steps are reachable through whatever history stored. C03 keeps the model, wire and diagnostic
// allowances a historical state was published under when the engine re-publishes it for a restoration. C04 removes
// a zero-net group at every boundary that closes, not only where a caller asked for the boundary.
//
// The oracle stays the engine's own canonical writer and its own constraint accessor. Nothing here asserts a wall-clock
// duration, a heap size or any other machine-dependent figure, so the suite stays CI-safe.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, effectiveConstraintsOf } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentSelection } from '../src/selection/types';
import {
    HISTORY_STATUS,
    HISTORY_CODE,
    SELECTION_RESOLUTION,
    History,
} from '../src/history/types';
import { TRANSACTION_STATUS, InsertTextCommand, DeleteSelectionCommand } from '../src/transactions/types';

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

    return modelSnapshot(loaded.document as DocumentModel, null, null, null);
}

/** Publish a snapshot under explicit allowances, the way a tightened session would. */
function modelSnapshot(model: DocumentModel, limits: Record<string, number> | null, wire: Record<string, number> | null, maxDiagnostics: number | null): Snapshot {
    const made = createSnapshot(model, {
        limits: limits as unknown as Record<string, number>,
        wire: wire as unknown as Record<string, number>,
        maxDiagnostics: maxDiagnostics === null ? 64 : maxDiagnostics,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + made.diagnostics.map((finding) => finding.code + ' ' + finding.message).join('; '));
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

/** A caller-built address: the same qualifier and path, but a plain array of plain steps. */
function mutableAddressIn(snapshotToQuery: Snapshot, id: string): { address: SnapshotAddress; steps: { container: string; index: number }[] } {
    const genuine = addressIn(snapshotToQuery, id);
    const steps: { container: string; index: number }[] = [];
    for (let index = 0; index < genuine.path.length; index += 1) {
        steps.push({ container: genuine.path[index].container, index: genuine.path[index].index });
    }

    return { address: { snapshotId: genuine.snapshotId, path: steps } as unknown as SnapshotAddress, steps };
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

function caretAt(container: SnapshotAddress, offset: number): DocumentSelection {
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

function opened(): History {
    const made = createHistory(null);

    if (!made.ok || made.history === null) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }

    return made.history;
}

function guardOf(history: History): string {
    const activation = history.currentActivation();
    return activation === null ? '' : activation.identity;
}

/** Record one accepted transaction with the guard this history currently publishes. */
function rec(history: History, transaction: unknown, group: string | null, elapsedMs: number | null) {
    return history.recordTransaction(transaction, {
        beforeSelection: null,
        afterSelection: null,
        group,
        elapsedMs,
        expectedActivation: guardOf(history),
    });
}

/** The path a restored selection's anchor is qualified with, as the engine's own writer would print it. */
function anchorPathOf(selection: DocumentSelection | null): string {
    if (selection === null) {
        return '';
    }

    const anchor = (selection as unknown as { anchor: { container: SnapshotAddress } }).anchor;

    return JSON.stringify(anchor.container.path);
}

// --------------------------------------------------------------------------- C01: the activation guard is required

describe('an operation cannot run on a guard its caller cannot prove', () => {
    test('recording with no guard at all is refused before the transaction is read', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        expect(transaction.status).toBe(TRANSACTION_STATUS.applied);

        const refused = history.recordTransaction(transaction, null);
        expect(refused.recorded).toBe(false);
        expect(refused.reason).toBe(HISTORY_CODE.historyInvalid);
        expect(refused.diagnostics[0].code).toBe(HISTORY_CODE.historyInvalid);
        expect(history.retention().undoGroups).toBe(0);
    });

    test('a guard sent as no activation is refused by record, undo and redo alike', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        const recorded = history.recordTransaction(transaction, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: guardOf(history),
        });
        expect(recorded.recorded).toBe(true);

        expect(history.recordTransaction(transaction, { beforeSelection: null, afterSelection: null, group: null, elapsedMs: null, expectedActivation: null }).reason).toBe(HISTORY_CODE.historyInvalid);

        const undone = history.undo({ expectedActivation: null });
        expect(undone.status).toBe(HISTORY_STATUS.invalid);
        expect(undone.diagnostics[0].code).toBe(HISTORY_CODE.historyInvalid);

        const redone = history.redo({ expectedActivation: null });
        expect(redone.status).toBe(HISTORY_STATUS.invalid);
        expect(redone.diagnostics[0].code).toBe(HISTORY_CODE.historyInvalid);

        // The refusals changed nothing: the branch is exactly as the successful record left it.
        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().redoGroups).toBe(0);
    });

    test('a guard this engine never publishes the shape of is refused as malformed', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
        rec(history, applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), null, null);

        for (const malformed of ['', 'not-an-activation', 'activation', 42, {}, []]) {
            const guard = { expectedActivation: malformed as unknown as string };
            expect(history.undo(guard).status).toBe(HISTORY_STATUS.invalid);
            expect(history.undo(guard).diagnostics[0].code).toBe(HISTORY_CODE.historyInvalid);
            expect(history.redo(guard).status).toBe(HISTORY_STATUS.invalid);
            expect(history.recordTransaction(applyTransaction(origin, [insertText(origin, 'p1', 0, 'y')], null), {
                beforeSelection: null,
                afterSelection: null,
                group: null,
                elapsedMs: null,
                expectedActivation: malformed as unknown as string,
            }).reason).toBe(HISTORY_CODE.historyInvalid);
        }

        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().redoGroups).toBe(0);
    });

    test('a guard this history published but no longer holds is refused as stale', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        const first = history.activate(origin, null);
        expect(first.status).toBe(HISTORY_STATUS.restored);

        // Recording adopts the state the transaction published, so the activation the caller loaded is now stale.
        rec(history, applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), null, null);
        expect(history.currentActivation()?.identity).not.toBe(first.activation?.identity);

        const undone = history.undo({ expectedActivation: first.activation?.identity as string });
        expect(undone.status).toBe(HISTORY_STATUS.refused);
        expect(undone.diagnostics[0].code).toBe(HISTORY_CODE.activationStale);

        // The current guard still works, so the refusal is about the caller's view rather than the branch.
        expect(history.undo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.restored);
    });

    test('a guard another session published is refused as a cross-session mix-up', () => {
        const left = opened();
        const right = opened();
        expect(left.identity).not.toBe(right.identity);

        expect(left.activate(snapshotOf(smallSource), null).status).toBe(HISTORY_STATUS.restored);
        expect(right.activate(snapshotOf(smallSource), null).status).toBe(HISTORY_STATUS.restored);

        const foreign = right.currentActivation()?.identity as string;

        const undone = left.undo({ expectedActivation: foreign });
        expect(undone.status).toBe(HISTORY_STATUS.refused);
        expect(undone.diagnostics[0].code).toBe(HISTORY_CODE.sessionMismatch);

        const recorded = left.recordTransaction(applyTransaction(snapshotOf(smallSource), [insertText(snapshotOf(smallSource), 'p1', 0, 'x')], null), {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: foreign,
        });
        expect(recorded.reason).toBe(HISTORY_CODE.sessionMismatch);
        expect(left.retention().undoGroups).toBe(0);
        expect(right.retention().undoGroups).toBe(0);
    });

    test('a history that has never activated has no current activation any guard could name', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);

        expect(history.undo({ expectedActivation: 'activation:any:thing' }).status).toBe(HISTORY_STATUS.refused);
        expect(history.undo({ expectedActivation: 'activation:any:thing' }).diagnostics[0].code).toBe(HISTORY_CODE.originStale);
        expect(history.recordTransaction(transaction, {
            beforeSelection: null,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: 'activation:any:thing',
        }).reason).toBe(HISTORY_CODE.originStale);

        // `activate` stays the seam that establishes the first activation, and it needs no guard to do it.
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
        expect(history.currentActivation()).not.toBe(null);
    });
});

// --------------------------------------------------------------------------- C02: a caller-built address cannot corrupt history

describe('a retained selection survives every mutation of the address its caller built', () => {
    test('redirecting the caller\'s steps after the record cannot move the caret history holds', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const caller = mutableAddressIn(origin, 'p2');
        const recorded = history.recordTransaction(applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), {
            beforeSelection: caretAt(caller.address, 1),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: guardOf(history),
        });
        expect(recorded.beforeSelectionStatus).toBe('stored');

        // The caller now points its own address at another block. History holds the engine's copy of the path, so
        // the caret it restores is still the one that was supplied.
        caller.steps[caller.steps.length - 1].index = 0;

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe(SELECTION_RESOLUTION.restored);
        expect(anchorPathOf(undone.selection)).toBe(JSON.stringify(addressIn(undone.snapshot as Snapshot, 'p2').path));
        expect(anchorPathOf(undone.selection)).not.toBe(JSON.stringify(caller.steps));
    });

    test('a caller path that is later truncated or made unresolvable cannot break the restoration', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const caller = mutableAddressIn(origin, 'p3');
        const recorded = history.recordTransaction(applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), {
            beforeSelection: caretAt(caller.address, 2),
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: guardOf(history),
        });
        expect(recorded.beforeSelectionStatus).toBe('stored');

        // Had history stored the caller's array, this would leave it describing a container that cannot hold the
        // caret, and the restoration would be refused. It does not, so the restoration proceeds.
        caller.steps.length = 1;
        caller.steps.push({ container: 'blocks', index: 99 });

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(undone.selectionStatus).toBe(SELECTION_RESOLUTION.restored);
        expect(anchorPathOf(undone.selection)).toBe(JSON.stringify(addressIn(undone.snapshot as Snapshot, 'p3').path));
    });

    test('the offset and affinity the caller supplied are the ones restored, not a re-derived guess', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const caller = mutableAddressIn(origin, 'p1');
        const selection = caretAt(caller.address, 1);
        history.recordTransaction(applyTransaction(origin, [insertText(origin, 'p2', 0, 'x')], null), {
            beforeSelection: selection,
            afterSelection: null,
            group: null,
            elapsedMs: null,
            expectedActivation: guardOf(history),
        });

        const endpoint = (selection as unknown as { anchor: { offset: number; affinity: string } }).anchor;
        endpoint.offset = 0;
        endpoint.affinity = 'upstream';

        const undone = history.undo({ expectedActivation: guardOf(history) });
        const restored = (undone.selection as unknown as { anchor: { offset: number; affinity: string } }).anchor;
        expect(restored.offset).toBe(1);
        expect(restored.affinity).toBe('downstream');
    });
});

// --------------------------------------------------------------------------- C03: restoration keeps the effective constraints

describe('a restoration is published under the allowances the historical state carried', () => {
    const tightened = { maxTextRunCodePoints: 8 };
    const tightenedWire = { maxDiagnostics: 12 };

    test('undo re-publishes the state under the tightened model, wire and diagnostic allowances', () => {
        const history = opened();
        const origin = modelSnapshot(loadDocument(smallSource, null).document as DocumentModel, tightened, tightenedWire, 5);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        expect(transaction.status).toBe(TRANSACTION_STATUS.applied);
        expect(rec(history, transaction, null, null).recorded).toBe(true);

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);

        const restored = undone.snapshot as Snapshot;
        const constraints = effectiveConstraintsOf(restored);
        expect(constraints).not.toBe(null);
        expect(constraints?.model.maxTextRunCodePoints).toBe(8);
        expect(constraints?.wire.maxDiagnostics).toBe(12);
        expect(constraints?.maxDiagnostics).toBe(5);

        // The document is the one that was asked for, and it is a fresh engine object rather than the historical
        // state itself (H-09).
        expect(canonicalOf(restored)).toBe(canonicalOf(origin));
        expect(restored.identity).not.toBe(origin.identity);
    });

    test('a transaction the tightened allowance refuses is still refused after the restoration', () => {
        const history = opened();
        const origin = modelSnapshot(loadDocument(smallSource, null).document as DocumentModel, tightened, tightenedWire, 5);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
        expect(rec(history, applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), null, null).recorded).toBe(true);

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);

        // A 20-code-point run would fit the approved default allowance of 1_000_000 but not the allowance this
        // session published its state under, so the restored document must still bound it.
        const restored = undone.snapshot as Snapshot;
        const tooLong = applyTransaction(restored, [insertText(restored, 'p1', 0, 'x'.repeat(20))], null);
        expect(tooLong.status).toBe(TRANSACTION_STATUS.refused);
        expect(tooLong.diagnostics.some((finding) => finding.code === 'validation.limit-exceeded')).toBe(true);
    });

    test('redo carries the same allowances and the same canonical document', () => {
        const history = opened();
        const origin = modelSnapshot(loadDocument(smallSource, null).document as DocumentModel, tightened, tightenedWire, 5);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const transaction = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        expect(rec(history, transaction, null, null).recorded).toBe(true);
        const edited = transaction.snapshot as Snapshot;

        expect(history.undo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.restored);
        const redone = history.redo({ expectedActivation: guardOf(history) });
        expect(redone.status).toBe(HISTORY_STATUS.restored);

        const restored = redone.snapshot as Snapshot;
        const constraints = effectiveConstraintsOf(restored);
        expect(constraints?.model.maxTextRunCodePoints).toBe(8);
        expect(constraints?.wire.maxDiagnostics).toBe(12);
        expect(constraints?.maxDiagnostics).toBe(5);
        expect(canonicalOf(restored)).toBe(canonicalOf(edited));
        expect(restored.identity).not.toBe(edited.identity);

        // The allowance still travels through the next transaction of the restored session.
        const tooLong = applyTransaction(restored, [insertText(restored, 'p1', 0, 'y'.repeat(20))], null);
        expect(tooLong.status).toBe(TRANSACTION_STATUS.refused);
    });

    test('a session under the approved defaults is restored under the approved defaults', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);
        expect(rec(history, applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null), null, null).recorded).toBe(true);

        const undone = history.undo({ expectedActivation: guardOf(history) });
        const constraints = effectiveConstraintsOf(undone.snapshot as Snapshot);
        expect(constraints?.model.maxTextRunCodePoints).toBe(1000000);
        expect(constraints?.wire.maxDiagnostics).toBe(64);
        expect(constraints?.maxDiagnostics).toBe(64);
    });
});

// --------------------------------------------------------------------------- C04: zero-net groups are removed at every boundary

describe('a group that changed nothing net is removed wherever a boundary closes', () => {
    test('an automatic boundary removes the zero-net group before the next group opens', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        // A typing pair that nets nothing, followed by a transaction of another kind: the kind change closes the
        // group, and closing it is where the zero-net decision runs (C04), not only inside `closeGroup`.
        const typed = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        expect(rec(history, typed, 'typing', null).recorded).toBe(true);
        const deleted = applyTransaction(typed.snapshot as Snapshot, [deleteSelection(typed.snapshot as Snapshot, 'p1', 0, 1)], null);
        expect(rec(history, deleted, 'typing', 0).recorded).toBe(true);
        expect(history.retention().zeroNetGroupsRemoved).toBe(0);

        const formatted = applyTransaction(deleted.snapshot as Snapshot, [insertText(deleted.snapshot as Snapshot, 'p1', 0, 'y')], null);
        const boundary = rec(history, formatted, 'formatting', null);
        expect(boundary.recorded).toBe(true);
        expect(boundary.retention.zeroNetGroupsRemoved).toBe(1);
        expect(boundary.retention.undoGroups).toBe(1);
        expect(boundary.retention.entries).toBe(1);
        expect(boundary.retention.pendingGroup).toBe(true);
    });

    test('undo cannot park a zero-net group in the redo branch, and it costs the user no step', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const typed = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        rec(history, typed, 'typing', null);
        const deleted = applyTransaction(typed.snapshot as Snapshot, [deleteSelection(typed.snapshot as Snapshot, 'p1', 0, 1)], null);
        rec(history, deleted, 'typing', 0);

        // The zero-net group is still open when undo runs, so undo has to decide before it spends the call.
        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.noEntry);
        expect(undone.snapshot).toBe(null);
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().redoGroups).toBe(0);
        expect(history.retention().zeroNetGroupsRemoved).toBe(1);

        // Nothing was parked, so there is nothing to redo either.
        expect(history.redo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('undo steps past a zero-net group to the real edit underneath it', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        // A real group, then a typing pair that nets nothing inside a second group. One undo call must return the
        // document to the state before the real edit, having spent no step on the zero-net group.
        const real = applyTransaction(origin, [insertText(origin, 'p1', 0, 'q')], null);
        expect(rec(history, real, 'single', null).recorded).toBe(true);
        const typed = applyTransaction(real.snapshot as Snapshot, [insertText(real.snapshot as Snapshot, 'p1', 0, 'x')], null);
        expect(rec(history, typed, 'typing', null).recorded).toBe(true);
        const deleted = applyTransaction(typed.snapshot as Snapshot, [deleteSelection(typed.snapshot as Snapshot, 'p1', 0, 1)], null);
        expect(rec(history, deleted, 'typing', 0).recorded).toBe(true);
        expect(history.retention().undoGroups).toBe(2);

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOf(undone.snapshot as Snapshot)).toBe(canonicalOf(origin));
        expect(history.retention().undoGroups).toBe(0);
        expect(history.retention().redoGroups).toBe(1);
        expect(history.retention().zeroNetGroupsRemoved).toBe(1);

        // The references the zero-net group held were released: only the two states the real group spans remain.
        expect(history.retention().uniqueSnapshots).toBe(2);

        // A second undo finds an empty undo branch rather than the group that was dropped.
        expect(history.undo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('the references a zero-net group held are released, shared ones included', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const typed = applyTransaction(origin, [insertText(origin, 'p1', 0, 'x')], null);
        rec(history, typed, 'typing', null);
        const deleted = applyTransaction(typed.snapshot as Snapshot, [deleteSelection(typed.snapshot as Snapshot, 'p1', 0, 1)], null);
        rec(history, deleted, 'typing', 0);

        const before = history.retention();
        expect(before.uniqueSnapshots).toBe(2);
        expect(before.retainedPayloadBytes).toBeGreaterThan(0);

        expect(history.closeGroup().zeroNetGroupRemoved).toBe(true);

        const after = history.retention();
        expect(after.zeroNetGroupsRemoved).toBe(1);
        expect(after.undoGroups).toBe(0);
        expect(after.uniqueSnapshots).toBe(0);
        expect(after.retainedPayloadBytes).toBe(0);
        expect(after.retainedNodes).toBe(0);
    });

    test('a group that represents a real edit is kept when its boundary closes', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const real = applyTransaction(origin, [insertText(origin, 'p1', 0, 'q')], null);
        expect(rec(history, real, 'typing', null).recorded).toBe(true);

        const closed = history.closeGroup();
        expect(closed.status).toBe(HISTORY_STATUS.closed);
        expect(closed.closed).toBe(true);
        expect(closed.zeroNetGroupRemoved).toBe(false);
        expect(closed.entries).toBe(1);
        expect(history.retention().undoGroups).toBe(1);
        expect(history.retention().zeroNetGroupsRemoved).toBe(0);
        expect(history.undo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.restored);
    });

    test('a real forward edit still invalidates the redo branch after a zero-net removal', () => {
        const history = opened();
        const origin = snapshotOf(smallSource);
        expect(history.activate(origin, null).status).toBe(HISTORY_STATUS.restored);

        const real = applyTransaction(origin, [insertText(origin, 'p1', 0, 'q')], null);
        rec(history, real, 'single', null);
        const typed = applyTransaction(real.snapshot as Snapshot, [insertText(real.snapshot as Snapshot, 'p1', 0, 'x')], null);
        rec(history, typed, 'typing', null);
        const deleted = applyTransaction(typed.snapshot as Snapshot, [deleteSelection(typed.snapshot as Snapshot, 'p1', 0, 1)], null);
        rec(history, deleted, 'typing', 0);

        const undone = history.undo({ expectedActivation: guardOf(history) });
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(history.retention().redoGroups).toBe(1);

        const current = undone.snapshot as Snapshot;
        const forward = applyTransaction(current, [insertText(current, 'p2', 0, 'z')], null);
        expect(rec(history, forward, 'typing', null).recorded).toBe(true);
        expect(history.retention().redoGroups).toBe(0);
        expect(history.redo({ expectedActivation: guardOf(history) }).status).toBe(HISTORY_STATUS.noEntry);
    });
});
