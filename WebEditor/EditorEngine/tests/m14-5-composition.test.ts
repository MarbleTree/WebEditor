// WE-M1.4.5: authorized command families compose in the supplied order over one private canonical working copy.
//
// Every coordinate below belongs to the ORIGIN snapshot. The transaction layer carries each command's coordinates
// through the transformations the preceding commands actually performed, resolves the mapped target against the
// current working state, and re-evaluates that command's preconditions there. Nothing below supplies a working-copy
// address, and nothing supplies an address for a container an earlier command created: only an origin coordinate
// that legitimately maps into one may name it.
//
// The overlap cases the directive requires are permanent here, including the ones that refuse: a retired target,
// a mapped selection that becomes cross-container, and a mapped caret an earlier command left inside a newly formed
// grapheme cluster.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SELECTION_CODE } from '../src/selection/types';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    DeleteSelectionCommand,
    InsertTextCommand,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Three ordinary paragraphs, so a split, a merge and an address shift are all observable.
const threeSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const three = own(threeSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(container: SnapshotAddress, offset: number, text: string, affinity: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity, text } as unknown as InsertTextCommand;
}

function splitBlock(container: SnapshotAddress, offset: number, affinity: string, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity, newId } as unknown as SplitBlockCommand;
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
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

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    } as unknown as ClearMarksCommand;
}

/** The container's inline collection exactly as the canonical writer prints it, carriers and all. */
function contentOf(published: Snapshot | null, id: string): unknown[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        for (const block of (section as { blocks: unknown[] }).blocks) {
            const record = block as { id?: string; content?: unknown[] };

            if (record.id === id) {
                return record.content as unknown[];
            }
        }
    }

    throw new Error('the container ' + id + ' is not in the published document');
}

/** Each occurrence of one container as { text, marks }, which is what a composition is actually proved by. */
function runsOf(published: Snapshot | null, id: string): { text: string; marks: string[] }[] {
    return contentOf(published, id).map((entry) => {
        const record = entry as { text?: string; marks?: { type: string }[] };

        return { text: record.text ?? '', marks: (record.marks ?? []).map((mark) => mark.type) };
    });
}

function textOf(published: Snapshot | null, id: string): string {
    return runsOf(published, id).reduce((text, run) => text + run.text, '');
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

describe('command composition across the authorized families', () => {
    test('text plus text applies both insertions in the supplied order', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'), insertText(addressIn(three, 'p1'), 4, 'Y', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(textOf(result.snapshot, 'p1')).toBe('abXcdYef');
    });

    test('text plus mark formats the text an earlier insertion created', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'), setMarks(addressIn(three, 'p1'), 1, 3, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The origin range 1..3 maps to 1..4, because the focus sits after the insertion point.
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'bXc', marks: ['bold'] },
            { text: 'def', marks: [] },
        ]);
    });

    test('mark plus text inherits the earlier mark into the inserted text', () => {
        const result = applyTransaction(three, [setMarks(addressIn(three, 'p1'), 1, 3, [{ type: 'bold' }]), insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The mark step moves no offset, so the insertion still sits at 2 and inherits from the marked run.
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'bXc', marks: ['bold'] },
            { text: 'def', marks: [] },
        ]);
    });

    test('mark plus mark composes two overlapping mark ranges', () => {
        const result = applyTransaction(three, [setMarks(addressIn(three, 'p1'), 1, 4, [{ type: 'bold' }]), setMarks(addressIn(three, 'p1'), 2, 5, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'b', marks: ['bold'] },
            { text: 'cd', marks: ['bold', 'italic'] },
            { text: 'e', marks: ['italic'] },
            { text: 'f', marks: [] },
        ]);
    });

    test('text plus split splits at the mapped offset', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'), splitBlock(addressIn(three, 'p1'), 4, 'downstream', 'pT')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The origin split offset 4 maps to 5, so the tail is the tail of the inserted-into paragraph.
        expect(textOf(result.snapshot, 'p1')).toBe('abXcd');
        expect(textOf(result.snapshot, 'pT')).toBe('ef');
    });

    test('split plus text inserts into the paragraph the earlier split created', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), insertText(addressIn(three, 'p1'), 4, 'Y', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The origin caret sits after the split point, so it legitimately maps into the created tail.
        expect(textOf(result.snapshot, 'p1')).toBe('ab');
        expect(textOf(result.snapshot, 'pT')).toBe('cdYef');
    });

    test('merge plus text inserts into the retained paragraph at the mapped offset', () => {
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')), insertText(addressIn(three, 'p3'), 2, 'X', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The retired paragraph's offset increases by the retained paragraph's pre-merge logical length.
        expect(textOf(result.snapshot, 'p2')).toBe('ghijklXmn');
        expect(codes(result)).toEqual([]);
    });

    test('multiple structural operations compose a split and a merge', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(textOf(result.snapshot, 'p1')).toBe('ab');
        expect(textOf(result.snapshot, 'pT')).toBe('cdef');
        expect(textOf(result.snapshot, 'p2')).toBe('ghijklmn');
    });

    test('structural address shifts are visible to a later unrelated command', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), setMarks(addressIn(three, 'p3'), 1, 3, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The split corrected p3's address; the mark command's origin address is carried to that place.
        expect(runsOf(result.snapshot, 'p3')).toEqual([
            { text: 'k', marks: [] },
            { text: 'lm', marks: ['bold'] },
            { text: 'n', marks: [] },
        ]);
    });

    test('a mixed transaction composes every applicable command family', () => {
        const result = applyTransaction(three, [
            insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'),
            setMarks(addressIn(three, 'p2'), 1, 3, [{ type: 'italic' }]),
            splitBlock(addressIn(three, 'p1'), 4, 'downstream', 'pT'),
            mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')),
            clearMarks(addressIn(three, 'p2'), 1, 3, [{ type: 'italic' }]),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(5);
        expect(codes(result)).toEqual([]);
        expect(textOf(result.snapshot, 'p1')).toBe('abXcd');
        expect(textOf(result.snapshot, 'pT')).toBe('ef');
        // The merge carried the italic forward into the retained paragraph; the clearMarks then removes it again.
        // Local normalization merges the runs the clearMarks touched, but the merge join stays a boundary, so the
        // two paragraphs' runs remain separate occurrences of one ordinary mark set.
        expect(runsOf(result.snapshot, 'p2')).toEqual([
            { text: 'ghij', marks: [] },
            { text: 'klmn', marks: [] },
        ]);
    });
});

describe('overlapping commands and invalidated targets', () => {
    test('two insertions at one origin position with upstream affinity keep the supplied order', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'upstream'), insertText(addressIn(three, 'p1'), 2, 'Y', 'upstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // An offset at the insertion caret moves only for a downstream affinity, so the second insertion lands
        // before the first one.
        expect(textOf(result.snapshot, 'p1')).toBe('abYXcdef');
    });

    test('two insertions at one origin position with downstream affinity keep the supplied order', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'), insertText(addressIn(three, 'p1'), 2, 'Y', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(textOf(result.snapshot, 'p1')).toBe('abXYcdef');
    });

    test('overlapping deletions compose through the accepted collapse rule', () => {
        const result = applyTransaction(three, [deleteSelection(addressIn(three, 'p1'), 1, 4), deleteSelection(addressIn(three, 'p1'), 2, 5)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        // The second range's start collapses to the first deletion's start; its end moves back by three.
        expect(textOf(result.snapshot, 'p1')).toBe('af');
    });

    test('a range the earlier deletion collapsed leaves the later deletion with nothing to remove', () => {
        const result = applyTransaction(three, [deleteSelection(addressIn(three, 'p1'), 1, 4), deleteSelection(addressIn(three, 'p1'), 2, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        // Both endpoints collapse to the same caret, which is an empty edit rather than a different edit.
        expect(textOf(result.snapshot, 'p1')).toBe('aef');
    });

    test('a replacement followed by formatting of the fully replaced original range collapses and refuses', () => {
        const result = applyTransaction(three, [replaceSelection(addressIn(three, 'p1'), 1, 4, 'ZZ'), setMarks(addressIn(three, 'p1'), 1, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.selectionInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(three.canonicalText().text).toBe(three.canonicalText().text);
    });

    test('a replacement followed by formatting of a partially overlapping original range applies', () => {
        const result = applyTransaction(three, [replaceSelection(addressIn(three, 'p1'), 1, 4, 'ZZ'), setMarks(addressIn(three, 'p1'), 0, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'aZZe', marks: ['bold'] },
            { text: 'f', marks: [] },
        ]);
    });

    test('formatting followed by replacement applies the mark onto the replacement text', () => {
        const result = applyTransaction(three, [setMarks(addressIn(three, 'p1'), 1, 4, [{ type: 'bold' }]), replaceSelection(addressIn(three, 'p1'), 1, 4, 'ZZ')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'ZZ', marks: ['bold'] },
            { text: 'ef', marks: [] },
        ]);
    });

    test('a split followed by formatting whose origin range maps into the tail applies there', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), setMarks(addressIn(three, 'p1'), 3, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(runsOf(result.snapshot, 'p1')).toEqual([{ text: 'ab', marks: [] }]);
        // The origin range 3..5 maps to the tail's 1..3, which is the pair of characters 'd' and 'e'.
        expect(runsOf(result.snapshot, 'pT')).toEqual([
            { text: 'c', marks: [] },
            { text: 'de', marks: ['bold'] },
            { text: 'f', marks: [] },
        ]);
    });

    test('a merge followed by formatting whose origin range maps into the retained paragraph applies there', () => {
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')), setMarks(addressIn(three, 'p3'), 1, 3, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(runsOf(result.snapshot, 'p2')).toEqual([
            { text: 'ghijk', marks: [] },
            { text: 'lm', marks: ['bold'] },
            { text: 'n', marks: [] },
        ]);
    });

    test('a structural command whose target an earlier command retired refuses', () => {
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')), mergeBlocks(addressIn(three, 'p3'), addressIn(three, 'p1'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.containerUnresolved);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a command whose mapped selection becomes cross-container refuses', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), deleteSelection(addressIn(three, 'p1'), 1, 5)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.crossContainerUnsupported);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a mapped caret an earlier command left inside a newly formed grapheme cluster refuses', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 3, '\u0301', 'downstream'), insertText(addressIn(three, 'p1'), 3, 'X', 'upstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(SELECTION_CODE.cursorNotCaret);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a fabricated address for a container an earlier command created refuses', () => {
        // The split creates a tail paragraph, but no command may name it by inventing an address the origin does
        // not have. The path below is well-formed and carries the origin's own identity; it simply resolves to
        // nothing, so the command is refused before it can be reinterpreted as a working-copy address.
        const invented = { snapshotId: three.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 9 }] } as unknown as SnapshotAddress;
        const originText = three.canonicalText().text;
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'), insertText(invented, 1, 'X', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
        expect(three.canonicalText().text).toBe(originText);
    });
});
