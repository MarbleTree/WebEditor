// WE-M1.5-A (WP6 items 1-3): undo and redo over the engine's own snapshots, for every authorized command
// kind, for an atomic multi-command transaction, and with exact canonical restoration.
//
// The oracle is the canonical text the engine's own writer prints for the state the history is expected to
// return to. WE-M1.5-A-R1 (WP2) separates two identities that WE-M1.5-A had conflated: the *historical state*
// the entry remembers, whose identity is published as the entry's before/after snapshot id, and the *active
// engine snapshot* the restoration hands back, which is a fresh owned snapshot carrying that historical
// document. Reuse is still required of the history layer - recording never copies a snapshot - but a
// restoration is a re-publication, so the returned object is fresh while its document is byte-identical.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { createHistory, isOwnedHistory } from '../src/history/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, isOwnedSnapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    DeleteSelectionCommand,
    InsertTextCommand,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';
import {
    HISTORY_STATUS,
    History,
    HistoryRecordResult,
    HistoryRestoreResult,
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

// One paragraph carrying a marked run, two plain neighbours, so every kind has a supported target: text in
// p2, a selection in p1, a split of p2, a merge of p2 into p3, and marks over p1's runs.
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

function insertText(container: SnapshotAddress, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
}

function deleteSelection(container: SnapshotAddress, first: number, second: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function replaceSelection(container: SnapshotAddress, first: number, second: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        text,
    } as unknown as ReplaceSelectionCommand;
}

function splitBlock(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SplitBlockCommand;
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function markRecord(type: string): Record<string, unknown> {
    return { type };
}

function setMarks(container: SnapshotAddress, first: number, second: number): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks: [markRecord('italic')],
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks: [markRecord('bold')],
    } as unknown as ClearMarksCommand;
}

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

function opened(options: unknown): History {
    const made = createHistory(options === undefined ? null : options);

    if (!made.ok || made.history === null) {
        throw new Error('the history must be constructible: ' + JSON.stringify(made.diagnostics));
    }

    return made.history;
}

function canonicalOfResult(result: HistoryRestoreResult): string {
    if (result.snapshot === null) {
        throw new Error('a restored outcome must publish a snapshot: ' + JSON.stringify(result.diagnostics));
    }

    return canonicalOf(result.snapshot);
}

/**
 * Apply one transaction to the state a history holds and record the result it published. The selections handed
 * to the record are the ones the session would have held: the first in the origin snapshot's coordinates, the
 * second in the result snapshot's.
 */
function step(
    history: History,
    origin: Snapshot,
    commands: unknown[],
    beforeContainerId: string,
    afterContainerId: string,
): { result: TransactionResult; recorded: HistoryRecordResult } {
    const activated = history.activate(origin, null);

    if (activated.status !== HISTORY_STATUS.restored) {
        throw new Error('the origin state must activate: ' + JSON.stringify(activated.diagnostics));
    }

    const result = applyTransaction(origin, commands, null);

    if (result.status !== TRANSACTION_STATUS.applied || result.snapshot === null) {
        throw new Error('the transaction must apply: ' + result.status + ' ' + JSON.stringify(result.diagnostics));
    }

    const recorded = rec(history, result, {
        beforeSelection: selectionOn(origin, beforeContainerId),
        afterSelection: selectionOn(result.snapshot, afterContainerId),
        group: null,
        elapsedMs: null,
        expectedActivation: null,
    });

    return { result, recorded };
}

function selectionOn(snapshot: Snapshot, containerId: string): DocumentSelection {
    return {
        anchor: { container: addressIn(snapshot, containerId), offset: 0, affinity: 'downstream' },
        focus: { container: addressIn(snapshot, containerId), offset: 1, affinity: 'downstream' },
    } as unknown as DocumentSelection;
}

// --------------------------------------------------------------------------- 1. every authorized kind

describe('undo and redo restore the engine state for each of the seven authorized command kinds', () => {
    const cases: { label: string; build: (origin: Snapshot) => unknown[]; beforeId: string; afterId: string }[] = [
        { label: 'insertText', build: (o) => [insertText(addressIn(o, 'p2'), 1, 'X')], beforeId: 'p2', afterId: 'p2' },
        { label: 'deleteSelection', build: (o) => [deleteSelection(addressIn(o, 'p1'), 1, 3)], beforeId: 'p1', afterId: 'p1' },
        { label: 'replaceSelection', build: (o) => [replaceSelection(addressIn(o, 'p2'), 0, 2, 'XY')], beforeId: 'p2', afterId: 'p2' },
        { label: 'splitBlock', build: (o) => [splitBlock(addressIn(o, 'p2'), 2, 'pT1')], beforeId: 'p2', afterId: 'p2' },
        { label: 'mergeBlocks', build: (o) => [mergeBlocks(addressIn(o, 'p2'), addressIn(o, 'p3'))], beforeId: 'p2', afterId: 'p2' },
        { label: 'setMarks', build: (o) => [setMarks(addressIn(o, 'p1'), 0, 2)], beforeId: 'p1', afterId: 'p1' },
        { label: 'clearMarks', build: (o) => [clearMarks(addressIn(o, 'p1'), 2, 3)], beforeId: 'p1', afterId: 'p1' },
    ];

    for (const one of cases) {
        test(one.label + ' is undone and redone over the engine\'s own snapshots', () => {
            const origin = own();
            const before = canonicalOf(origin);
            const history = opened(null);
            const stepped = step(history, origin, one.build(origin), one.beforeId, one.afterId);
            const after = canonicalOf(stepped.result.snapshot as Snapshot);

            expect(before).not.toBe(after);
            expect(stepped.recorded.recorded).toBe(true);
            expect(stepped.recorded.groupKind).toBe('single');

            const undone = history.undo(guardOf(history));
            expect(undone.status).toBe(HISTORY_STATUS.restored);
            expect(undone.selectionStatus).toBe('restored');
            expect(canonicalOfResult(undone)).toBe(before);

            // WE-M1.5-A-R1 (WP2): the restored state is a fresh engine-owned snapshot whose document is the
            // historical document, not the object the engine published for the before state. The historical
            // identity survives in the entry; the active identity does not.
            expect(undone.snapshot === null ? false : isOwnedSnapshot(undone.snapshot)).toBe(true);
            expect(undone.snapshot === null ? '' : undone.snapshot.identity).not.toBe(origin.identity);
            expect(undone.snapshot === null ? '' : undone.snapshot.identity).not.toBe((stepped.result.snapshot as Snapshot).identity);
            expect(history.groups()[0].entries[0].beforeSnapshotId).toBe(origin.identity);

            const redone = history.redo(guardOf(history));
            expect(redone.status).toBe(HISTORY_STATUS.restored);
            expect(redone.selectionStatus).toBe('restored');
            expect(canonicalOfResult(redone)).toBe(after);
            expect(redone.snapshot === null ? false : isOwnedSnapshot(redone.snapshot)).toBe(true);
            expect(redone.snapshot === null ? '' : redone.snapshot.identity).not.toBe((stepped.result.snapshot as Snapshot).identity);
            expect(redone.snapshot === null ? '' : redone.snapshot.identity).not.toBe(undone.snapshot === null ? '' : undone.snapshot.identity);
        });
    }
});

// --------------------------------------------------------------------------- 2. atomic transactions

describe('one multi-command transaction is one undo unit', () => {
    test('three commands in one transaction come back in one undo', () => {
        const origin = own();
        const before = canonicalOf(origin);
        const history = opened(null);
        const stepped = step(history, origin, [
            insertText(addressIn(origin, 'p2'), 1, 'X'),
            setMarks(addressIn(origin, 'p1'), 0, 2),
            mergeBlocks(addressIn(origin, 'p2'), addressIn(origin, 'p3')),
        ], 'p2', 'p2');

        expect(stepped.result.commandsApplied).toBe(3);
        expect(stepped.recorded.recorded).toBe(true);
        expect(stepped.recorded.retention.entries).toBe(1);
        expect(stepped.recorded.retention.undoGroups).toBe(1);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);
        expect(canonicalOfResult(undone)).toBe(before);
        expect(undone.group !== null ? undone.group.entries.length : 0).toBe(1);

        // A second undo finds an empty branch: the transaction was one unit, so there is no half-undone state
        // where only the merge or only the marks had been reversed.
        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('the group summary names the transaction the entry was recorded from', () => {
        const history = opened(null);
        const origin = own();
        const stepped = step(history, origin, [insertText(addressIn(origin, 'p2'), 1, 'X')], 'p2', 'p2');
        const groups = history.groups();

        expect(groups.length).toBe(1);
        expect(groups[0].kind).toBe('single');
        expect(groups[0].boundary).toBe('pending');
        expect(groups[0].entries.length).toBe(1);
        expect(groups[0].entries[0].commandsApplied).toBe(1);
        expect(groups[0].entries[0].transactionStatus).toBe(TRANSACTION_STATUS.applied);
        expect(groups[0].entries[0].beforeSnapshotId).toBe(origin.identity);
        expect(groups[0].entries[0].afterSnapshotId).toBe((stepped.result.snapshot as Snapshot).identity);
    });
});

// --------------------------------------------------------------------------- 3. exact canonical restoration

describe('restoration is exact to the canonical byte', () => {
    test('a chain of three edits returns each generation in reverse order', () => {
        const origin = own();
        const history = opened(null);
        const generations: string[] = [canonicalOf(origin)];
        let current: Snapshot = origin;
        // Each edit is expressed in the coordinates of the state it is applied to, which is what the accepted
        // transaction contract requires and what a real session does.
        const applyEdits: ((current: Snapshot) => unknown[])[] = [
            (c) => [insertText(addressIn(c, 'p2'), 0, 'Q')],
            (c) => [setMarks(addressIn(c, 'p1'), 0, 2)],
            (c) => [splitBlock(addressIn(c, 'p2'), 1, 'pT2')],
        ];

        for (let index = 0; index < applyEdits.length; index += 1) {
            const activation = history.activate(current, null);
            expect(activation.status).toBe(HISTORY_STATUS.restored);
            const result = applyTransaction(current, applyEdits[index](current), null);
            expect(result.status).toBe(TRANSACTION_STATUS.applied);
            const recorded = rec(history, result, {
                beforeSelection: selectionOn(current, 'p1'),
                afterSelection: selectionOn(result.snapshot as Snapshot, 'p1'),
                group: null,
                elapsedMs: null,
                expectedActivation: null,
            });
            expect(recorded.recorded).toBe(true);
            current = result.snapshot as Snapshot;
            generations.push(canonicalOf(current));
        }

        expect(history.retention().undoGroups).toBe(3);
        // WE-M1.5-A-R1 (WP1): the active snapshot is the newest group's after state, so it is charged once.
        expect(history.retention().uniqueSnapshots).toBe(4);

        for (let index = generations.length - 1; index >= 1; index -= 1) {
            const undone = history.undo(guardOf(history));
            expect(undone.status).toBe(HISTORY_STATUS.restored);
            expect(canonicalOfResult(undone)).toBe(generations[index - 1]);
        }

        expect(history.undo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);

        for (let index = 1; index < generations.length; index += 1) {
            const redone = history.redo(guardOf(history));
            expect(redone.status).toBe(HISTORY_STATUS.restored);
            expect(canonicalOfResult(redone)).toBe(generations[index]);
        }

        expect(history.redo(guardOf(history)).status).toBe(HISTORY_STATUS.noEntry);
    });

    test('a restored document keeps IDs, marks, run boundaries and opaque content unchanged', () => {
        const origin = own();
        const history = opened(null);
        const stepped = step(history, origin, [clearMarks(addressIn(origin, 'p1'), 2, 3)], 'p1', 'p1');
        const before = canonicalOf(origin);

        expect(canonicalOf(stepped.result.snapshot as Snapshot)).not.toBe(before);

        const undone = history.undo(guardOf(history));
        expect(undone.status).toBe(HISTORY_STATUS.restored);

        // The canonical form carries the authored block IDs, the run partition and the mark records, so an
        // equality on it is an equality on all three at once. The mark is printed in its canonical object form
        // even though the fixture authored it in the shorthand form, which is itself part of what comes back
        // unchanged.
        expect(canonicalOfResult(undone)).toBe(before);
        expect(canonicalOfResult(undone).includes('"marks":[{"type":"bold"}]')).toBe(true);
        expect(canonicalOfResult(undone).includes('"id":"p1"')).toBe(true);
        expect(canonicalOfResult(undone).includes('"text":"cd"')).toBe(true);
    });
});

// APPEND-POINT-2

