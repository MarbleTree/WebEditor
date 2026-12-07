// WE-M1.4.5: no-change and content-restoring transaction semantics.
//
// A command list that performed no canonical change keeps the origin snapshot's own identity and publishes the
// identity mapping, so an empty list, a list of individually no-change commands, and a list mixing applied and
// no-change commands are all distinguishable from a transaction that actually ran.
//
// The opposite case is deliberately not collapsed: a transaction whose actual transformations happen to restore
// byte-identical canonical content is still treated as applied. The mapping is derived from what executed, so
// publishing it is required even though a before/after comparison would have found nothing to report. This is
// documented as the milestone's position, and it is what a later history layer would need in order to record the
// operations that really occurred.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TRANSACTION_STATUS, TransactionMapping, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const plainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

// A paragraph whose run already carries `bold`, so clearing a mark it does not carry is a genuine no-change.
const boldSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const bolded = own(boldSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function positionAt(container: SnapshotAddress, offset: number, affinity: string): unknown {
    return { container, offset, affinity };
}

function selectionBetween(container: SnapshotAddress, first: number, second: number): unknown {
    return { anchor: positionAt(container, first, 'downstream'), focus: positionAt(container, second, 'downstream') };
}

function insertText(snapshotToRead: Snapshot, id: string, offset: number, text: string, affinity: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshotToRead, id), offset, affinity, text };
}

function deleteRange(snapshotToRead: Snapshot, id: string, first: number, second: number): unknown {
    return { kind: 'deleteSelection', selection: selectionBetween(addressIn(snapshotToRead, id), first, second) };
}

function clearMark(snapshotToRead: Snapshot, id: string, first: number, second: number, type: string): unknown {
    return { kind: 'clearMarks', selection: selectionBetween(addressIn(snapshotToRead, id), first, second), marks: [{ type }] };
}

function setMark(snapshotToRead: Snapshot, id: string, first: number, second: number, type: string): unknown {
    return { kind: 'setMarks', selection: selectionBetween(addressIn(snapshotToRead, id), first, second), marks: [{ type }] };
}

function mappingOf(result: TransactionResult): TransactionMapping {
    if (result.mapping === null || !isOwnedMapping(result.mapping)) {
        throw new Error('an applied or no-change outcome must publish an engine-owned mapping');
    }

    return result.mapping;
}

function stepsOf(mapping: TransactionMapping): unknown[] {
    return mapping.steps;
}

describe('a transaction that changes nothing keeps the origin snapshot', () => {
    test('an empty command list returns the origin snapshot and the identity mapping', () => {
        const result = applyTransaction(plain, [], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(plain);
        expect(result.commandsApplied).toBe(0);
        expect(result.diagnostics).toEqual([]);

        const mapping = mappingOf(result);

        expect(mapping.originSnapshotId).toBe(plain.identity);
        expect(mapping.resultSnapshotId).toBe(plain.identity);
        expect(stepsOf(mapping)).toEqual([]);
        expect(mapping.addressCorrections).toEqual([]);
    });

    test('a sequence of individually no-change commands keeps the origin identity', () => {
        // Clearing a mark the run does not carry, clearing one it does not carry again, and deleting an empty
        // range are each no-change; together they still change nothing.
        const result = applyTransaction(bolded, [
            clearMark(bolded, 'p1', 1, 3, 'italic'),
            clearMark(bolded, 'p1', 1, 3, 'color'),
            deleteRange(bolded, 'p1', 2, 2),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(bolded);
        expect(result.commandsApplied).toBe(0);
        expect(stepsOf(mappingOf(result))).toEqual([]);
        expect(bolded.canonicalText().text).toContain('"bold"');
    });

    test('a mapping the no-change outcome publishes still maps positions to themselves', () => {
        const result = applyTransaction(plain, [], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(plain, 'p1'), 3, 'downstream'), null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(outcome.status).toBe('ok');
        expect(outcome.changed).toBe(false);
        expect(outcome.position !== null).toBe(true);
        expect((outcome.position as { offset: number }).offset).toBe(3);
    });

    test('a mixed list applies the commands that change and counts only those', () => {
        const result = applyTransaction(plain, [
            clearMark(plain, 'p1', 1, 3, 'bold'),
            insertText(plain, 'p2', 2, 'X', 'downstream'),
            clearMark(plain, 'p1', 1, 3, 'italic'),
            insertText(plain, 'p3', 2, 'Y', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(stepsOf(mappingOf(result)).map((step) => (step as { kind: string }).kind)).toEqual(['insert', 'insert']);
        expect(result.snapshot !== plain).toBe(true);
    });
});

describe('a transaction whose content is restored is still applied', () => {
    // The two commands below restore p1 exactly: the second re-inserts what the first removed. A before/after
    // comparison would report no change, and the accepted contract refuses that shortcut - the mapping must
    // describe the operations that actually ran.
    const restoring = [deleteRange(plain, 'p1', 1, 4), insertText(plain, 'p1', 1, 'bcd', 'downstream')];

    test('the outcome is applied, not no-change, and publishes an owned result snapshot', () => {
        const result = applyTransaction(plain, restoring, null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(result.snapshot !== null).toBe(true);
        expect(result.snapshot).not.toBe(plain);
        expect((result.snapshot as Snapshot).identity).not.toBe(plain.identity);
    });

    test('the final canonical bytes equal the origin while the mapping is not the identity', () => {
        const result = applyTransaction(plain, restoring, null);
        const mapping = mappingOf(result);

        expect((result.snapshot as Snapshot).canonicalText().text).toBe(plain.canonicalText().text);
        expect(stepsOf(mapping).map((step) => (step as { kind: string }).kind)).toEqual(['delete', 'insert']);
        expect(mapping.originSnapshotId).toBe(plain.identity);
        expect(mapping.resultSnapshotId).toBe((result.snapshot as Snapshot).identity);
    });

    test('the actual mapping is preserved, so a caret inside the restored range does not map to itself', () => {
        const result = applyTransaction(plain, restoring, null);
        const mapping = mappingOf(result);

        // Origin offset 2 sits inside the range the first command removed, so it collapses to that range's start
        // and is then carried past the text the second command inserted. An identity mapping would have answered
        // 2; the real answer is 4, which is only reachable through the steps that ran.
        const inside = mapPosition(mapping, positionAt(addressIn(plain, 'p1'), 2, 'downstream'), null);
        expect(inside.status).toBe('ok');
        expect(inside.changed).toBe(true);
        expect((inside.position as { offset: number }).offset).toBe(4);

        // A caret past the restored range moves down by the deletion and back up by the insertion, which is the
        // composition of the two actual transformations rather than a rebasing of the result onto the origin.
        const after = mapPosition(mapping, positionAt(addressIn(plain, 'p1'), 5, 'downstream'), null);
        expect(after.status).toBe('ok');
        expect((after.position as { offset: number }).offset).toBe(5);
    });

    test('a content-restoring transaction still pays for its mapping steps', () => {
        const withoutRoom = applyTransaction(plain, restoring, { limits: { maxMappingSteps: 1 } } as unknown);
        const withRoom = applyTransaction(plain, restoring, { limits: { maxMappingSteps: 2 } } as unknown);

        expect(withoutRoom.status).toBe(TRANSACTION_STATUS.refused);
        expect(withoutRoom.snapshot).toBe(null);
        expect(withoutRoom.mapping).toBe(null);
        expect(withRoom.status).toBe(TRANSACTION_STATUS.applied);
        expect(stepsOf(mappingOf(withRoom)).length).toBe(2);
    });

    test('a split cannot be undone in the same transaction, because its tail has no origin address', () => {
        // The accepted origin-coordinate contract forbids fabricating an address for a container this transaction
        // created, so the inverse merge is not expressible here. This is the documented limitation: a caller reaches
        // newly created content through a subsequent transaction instead.
        const invented = { snapshotId: plain.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 9 }] } as unknown as SnapshotAddress;
        const result = applyTransaction(plain, [
            { kind: 'splitBlock', container: addressIn(plain, 'p1'), offset: 2, affinity: 'downstream', newId: 'pT' } as unknown,
            { kind: 'mergeBlocks', first: addressIn(plain, 'p1'), second: invented },
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('the same input and options produce the same bytes', () => {
    test('two identical multi-command transactions print the same canonical document', () => {
        const commands = [
            insertText(plain, 'p1', 2, 'X', 'downstream'),
            setMark(plain, 'p2', 1, 3, 'bold'),
            { kind: 'splitBlock', container: addressIn(plain, 'p1'), offset: 4, affinity: 'downstream', newId: 'pT' } as unknown,
            deleteRange(plain, 'p3', 1, 3),
        ];

        const first = applyTransaction(plain, commands, null);
        const second = applyTransaction(plain, commands, null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((first.snapshot as Snapshot).canonicalText().text).toBe((second.snapshot as Snapshot).canonicalText().text);
    });

    test('the same options, including an explicit revision, produce the same bytes and revision', () => {
        const commands = [insertText(plain, 'p1', 2, 'X', 'downstream'), setMark(plain, 'p2', 1, 3, 'bold')];
        const options = { limits: { maxCommands: 8 }, revision: 7 } as unknown;

        const first = applyTransaction(plain, commands, options);
        const second = applyTransaction(plain, commands, options);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((first.snapshot as Snapshot).canonicalText().text).toBe((second.snapshot as Snapshot).canonicalText().text);
        expect((first.snapshot as Snapshot).revision).toBe(7);
        expect((second.snapshot as Snapshot).revision).toBe(7);
    });

    test('a no-change transaction repeats as the same origin snapshot', () => {
        const first = applyTransaction(bolded, [clearMark(bolded, 'p1', 1, 3, 'italic')], null);
        const second = applyTransaction(bolded, [clearMark(bolded, 'p1', 1, 3, 'italic')], null);

        expect(first.status).toBe(TRANSACTION_STATUS.noChange);
        expect(second.status).toBe(TRANSACTION_STATUS.noChange);
        expect(first.snapshot).toBe(bolded);
        expect(second.snapshot).toBe(bolded);
        expect((first.snapshot as Snapshot).canonicalText().text).toBe((second.snapshot as Snapshot).canonicalText().text);
    });
});
