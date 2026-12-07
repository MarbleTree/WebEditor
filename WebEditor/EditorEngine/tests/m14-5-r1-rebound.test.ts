// WE-M1.4.5-R1 (F01): structural rebound protection is stage-local. A split or merge moves a caret into another
// container, and the stage that did it must not also have its own address-correction group layered on top of that
// move (the created tail already sits at the path the next sibling held beforehand). Every LATER stage's corrections
// are ordinary and must still be applied, which is what keeps a position an earlier command moved inside a created
// tail visible to a subsequent command's structural address shifts.
//
// The cases below are built so the uncorrected answer is a position the wrong container would also accept. A
// silently wrong target is the failure mode being proved against, not merely a refusal.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, mapPosition, mapSelection } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const threeSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

// The same three paragraphs, but the two later ones nested inside a list item, so their addresses carry
// `blocks/items/blocks` steps rather than a single `blocks` step.
const nestedSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"L","type":"list","items":[{"id":"i1","blocks":[' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}' +
    ']}]}',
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
const nested = own(nestedSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function pathOf(container: SnapshotAddress): string {
    return container.path.map((step) => step.container + ':' + step.index).join('/');
}

function positionAt(container: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return { container, offset, affinity } as unknown as DocumentPosition;
}

function selectionBetween(anchor: DocumentPosition, focus: DocumentPosition): DocumentSelection {
    return { anchor, focus } as unknown as DocumentSelection;
}

function insertText(container: SnapshotAddress, offset: number, text: string, affinity: string): unknown {
    return { kind: 'insertText', container, offset, affinity, text };
}

function splitBlock(container: SnapshotAddress, offset: number, affinity: string, newId: string): unknown {
    return { kind: 'splitBlock', container, offset, affinity, newId };
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): unknown {
    return { kind: 'mergeBlocks', first, second };
}

function deleteRange(container: SnapshotAddress, first: number, second: number): unknown {
    return {
        kind: 'deleteSelection',
        selection: selectionBetween(positionAt(container, first, 'downstream'), positionAt(container, second, 'downstream')),
    };
}

function replaceRange(container: SnapshotAddress, first: number, second: number, text: string): unknown {
    return {
        kind: 'replaceSelection',
        selection: selectionBetween(positionAt(container, first, 'downstream'), positionAt(container, second, 'downstream')),
        text,
    };
}

function published(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed transaction must publish a snapshot');
    }

    return result.snapshot;
}

/** The whole text of one authored id, found by walking the published document at any nesting depth. */
function textOf(snapshotToRead: Snapshot, id: string): string {
    const document = JSON.parse(snapshotToRead.canonicalText().text) as { sections: { blocks?: unknown[] }[] };
    let found = '';

    const walk = (blocks: unknown[] | undefined): void => {
        for (const entry of blocks ?? []) {
            const block = entry as { id?: string; content?: { text?: string }[]; items?: { blocks?: unknown[] }[] };

            if (block.id === id) {
                found = (block.content ?? []).reduce((text, run) => text + ((run as { text?: string }).text ?? ''), '');
                return;
            }

            for (const item of block.items ?? []) {
                walk((item as { blocks?: unknown[] }).blocks as unknown[] | undefined);
            }
        }
    };

    for (const section of document.sections) {
        walk(section.blocks);
    }

    return found;
}

function positionOf(outcome: ReturnType<typeof mapPosition>): DocumentPosition {
    if (outcome.position === null) {
        throw new Error('the position must map: ' + outcome.status);
    }

    return outcome.position;
}

function selectionOf(outcome: ReturnType<typeof mapSelection>): DocumentSelection {
    if (outcome.selection === null) {
        throw new Error('the selection must map: ' + outcome.status);
    }

    return outcome.selection;
}

function caretIn(snapshotToQuery: Snapshot, id: string, offset: number): DocumentPosition {
    return positionAt(addressIn(snapshotToQuery, id), offset, 'downstream');
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

describe('a structural rebound protects only the stage that caused it', () => {
    test('a split rebound followed by an earlier split keeps the created tail visible to the later corrections', () => {
        // p2 splits at 2 (tail pT holds 'ij'), then p1 splits at 2 (tail pU holds 'cdef'). The second split
        // shifts every later sibling, pT included.
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p1')).toBe('ab');
        expect(textOf(final, 'pU')).toBe('cdef');
        expect(textOf(final, 'p2')).toBe('gh');
        expect(textOf(final, 'pT')).toBe('ij');
        expect(textOf(final, 'p3')).toBe('klmn');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p2', 3), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(mapped.offset).toBe(1);
        expect(mapped.affinity).toBe('downstream');

        // The stage-local rule is what makes that answer reachable: the first stage's own correction group is
        // still suppressed for the rebounded position, which is why p2@3 lands on pT@1 rather than pT@2.
        expect(result.mapping?.steps.length ?? 0).toBe(2);
    });

    test('the wrongly mapped position would have been accepted, so the correction prevents silent mutation', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        const final = published(result);

        // Suppressing the later stage's corrections leaves p2@1, an offset the retained head p2 ('gh') also
        // accepts. A follow-up transaction against the published snapshot proves that caret is a legal target,
        // so the uncorrected replay would have written into unrelated content instead of refusing.
        const followUp = applyTransaction(final, [insertText(addressIn(final, 'p2'), 1, 'Q', 'downstream')], null);

        expect(followUp.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(published(followUp), 'p2')).toBe('gQh');

        // The corrected mapping names pT@1 instead, which is the caret the origin position actually became.
        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p2', 3), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(mapped.offset).toBe(1);
    });

    test('a subsequent text command targets the origin caret and lands in the twice-shifted created tail', () => {
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'),
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU'),
            insertText(addressIn(three, 'p2'), 3, 'X', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'pT')).toBe('iXj');
        expect(textOf(final, 'p2')).toBe('gh');
        expect(textOf(final, 'p1')).toBe('ab');
        expect(textOf(final, 'pU')).toBe('cdef');
        expect(result.commandsApplied).toBe(3);
        expect(result.mapping?.steps.length ?? 0).toBe(3);
    });

    test('a split rebound followed by a merge-induced address shift still maps into the created tail', () => {
        // p2 splits at 2, then p1 and the retained head of p2 merge; pT shifts down a path as p2 retires.
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), mergeBlocks(addressIn(three, 'p1'), addressIn(three, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p1')).toBe('abcdefgh');
        expect(textOf(final, 'pT')).toBe('ij');
        expect(textOf(final, 'p3')).toBe('klmn');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p2', 3), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(mapped.offset).toBe(1);
    });

    test('a merge rebound followed by a split-induced address shift maps into the surviving paragraph', () => {
        // p2 and p3 merge (p3's caret moves into p2), then p1 splits, shifting p2 down a path.
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p1')).toBe('ab');
        expect(textOf(final, 'pU')).toBe('cdef');
        expect(textOf(final, 'p2')).toBe('ghijklmn');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p3', 1), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'p2')));
        expect(mapped.offset).toBe(5);
    });

    test('a merge rebound followed by another merge-induced shift composes both moves', () => {
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')), mergeBlocks(addressIn(three, 'p1'), addressIn(three, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p1')).toBe('abcdefghijklmn');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p3', 1), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'p1')));
        expect(mapped.offset).toBe(11);
    });

    test('several successive structural corrections after a rebound are all applied', () => {
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'),
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU'),
            splitBlock(addressIn(three, 'p2'), 1, 'downstream', 'pW'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p1')).toBe('ab');
        expect(textOf(final, 'pU')).toBe('cdef');
        expect(textOf(final, 'p2')).toBe('g');
        expect(textOf(final, 'pW')).toBe('h');
        expect(textOf(final, 'pT')).toBe('ij');
        expect(textOf(final, 'p3')).toBe('klmn');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(three, 'p2', 3), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(mapped.offset).toBe(1);
    });

    test('a rebound followed by insertion, deletion and replacement acts on the mapped caret', () => {
        const inserted = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), insertText(addressIn(three, 'p2'), 3, 'X', 'downstream')], null);

        expect(inserted.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(published(inserted), 'pT')).toBe('iXj');
        expect(textOf(published(inserted), 'p2')).toBe('gh');

        const deleted = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), deleteRange(addressIn(three, 'p2'), 3, 4)], null);

        expect(deleted.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(published(deleted), 'pT')).toBe('i');
        expect(textOf(published(deleted), 'p2')).toBe('gh');

        const replaced = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), replaceRange(addressIn(three, 'p2'), 3, 4, 'Z')], null);

        expect(replaced.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(published(replaced), 'pT')).toBe('iZ');
        expect(textOf(published(replaced), 'p2')).toBe('gh');
    });

    test('upstream and downstream affinity at the split boundary keep their distinct destinations', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        const final = published(result);

        const downstream = positionOf(mapPosition(result.mapping as never, positionAt(addressIn(three, 'p2'), 2, 'downstream'), null));

        expect(pathOf(downstream.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(downstream.offset).toBe(0);

        const upstream = positionOf(mapPosition(result.mapping as never, positionAt(addressIn(three, 'p2'), 2, 'upstream'), null));

        expect(pathOf(upstream.container)).toBe(pathOf(addressIn(final, 'p2')));
        expect(upstream.offset).toBe(2);
        expect(upstream.affinity).toBe('upstream');
    });

    test('forward and backward selections across a rebound map endpoint by endpoint with direction kept', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        const final = published(result);

        const forward = selectionOf(mapSelection(result.mapping as never, selectionBetween(caretIn(three, 'p2', 3), caretIn(three, 'p2', 4)), null));

        expect(pathOf(forward.anchor.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(forward.anchor.offset).toBe(1);
        expect(forward.anchor.container.path.length).toBe(2);
        expect(pathOf(forward.focus.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(forward.focus.offset).toBe(2);

        const backward = selectionOf(mapSelection(result.mapping as never, selectionBetween(caretIn(three, 'p2', 4), caretIn(three, 'p2', 3)), null));

        expect(pathOf(backward.anchor.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(backward.anchor.offset).toBe(2);
        expect(pathOf(backward.focus.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(backward.focus.offset).toBe(1);
    });

    test('a logically collapsed selection stays collapsed at the rebound caret', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU')], null);

        const final = published(result);

        const collapsed = selectionOf(mapSelection(result.mapping as never, selectionBetween(caretIn(three, 'p2', 3), caretIn(three, 'p2', 3)), null));

        expect(pathOf(collapsed.anchor.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(collapsed.anchor.offset).toBe(1);
        expect(pathOf(collapsed.focus.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(collapsed.focus.offset).toBe(1);
    });

    test('paragraphs nested inside a list item replay the same stage-local rule', () => {
        const result = applyTransaction(nested, [splitBlock(addressIn(nested, 'p2'), 2, 'downstream', 'pT'), splitBlock(addressIn(nested, 'p1'), 2, 'downstream', 'pU')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const final = published(result);

        expect(textOf(final, 'p2')).toBe('gh');
        expect(textOf(final, 'pT')).toBe('ij');

        const mapped = positionOf(mapPosition(result.mapping as never, caretIn(nested, 'p2', 3), null));

        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(final, 'pT')));
        expect(mapped.offset).toBe(1);
        expect(mapped.container.path.length).toBe(4);
    });

    test('a command whose mapped caret no longer exists still refuses the whole transaction atomically', () => {
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p2'), 2, 'downstream', 'pT'),
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pU'),
            insertText(addressIn(three, 'p2'), 9, 'X', 'downstream'),
        ], null);

        // The mapped caret sits past the end of the container it now belongs to, which the selection layer
        // reports with its own invalid status and offset code rather than a transaction-specific refusal.
        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toContain(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(result.commandsApplied).toBe(0);
    });
});
