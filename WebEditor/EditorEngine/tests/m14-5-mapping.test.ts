// WE-M1.4.5: the composed mapping replays the actual transformations in execution order, and each command's
// structural address corrections are anchored at the point in that sequence where the command that published
// them ran (TD-55). Nothing here is derived from a before/after text comparison, and no snapshot is rebased.
//
// Origin coordinates stay in the origin's coordinate space and result coordinates stay in the result's, so a
// reader can prove which side of the transaction every address names.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition, mapSelection } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection, SELECTION_DIRECTION, SELECTION_STATUS } from '../src/selection/types';
import { MAPPING_STATUS, TRANSACTION_STATUS, TransactionMapping, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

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

/** WE-M1.4.5-R1 (F02): a step container may be null when the step's container was both created and retired
 * inside the transaction, so the readable form of "no name in either published snapshot" is a dash. */
function pathOf(container: SnapshotAddress | null): string {
    if (container === null) {
        return '-';
    }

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

function setBold(container: SnapshotAddress, first: number, second: number): unknown {
    return {
        kind: 'setMarks',
        selection: selectionBetween(positionAt(container, first, 'downstream'), positionAt(container, second, 'downstream')),
        marks: [{ type: 'bold' }],
    };
}

function deleteRange(container: SnapshotAddress, first: number, second: number): unknown {
    return {
        kind: 'deleteSelection',
        selection: selectionBetween(positionAt(container, first, 'downstream'), positionAt(container, second, 'downstream')),
    };
}

/** The snapshot a changed outcome published, narrowed once so the assertions below stay readable. */
function published(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed transaction must publish a snapshot');
    }

    return result.snapshot;
}

function mappingOf(result: TransactionResult): TransactionMapping {
    if (result.mapping === null || !isOwnedMapping(result.mapping)) {
        throw new Error('a changed transaction must publish an engine-owned mapping');
    }

    return result.mapping;
}

function positionOf(outcome: ReturnType<typeof mapPosition>): DocumentPosition {
    if (outcome.position === null) {
        throw new Error('the position must map: ' + outcome.status);
    }

    return outcome.position;
}

/** The ordered shape a mapping describes, with the per-run result identity removed so two runs can be compared. */
function shapeOf(mapping: TransactionMapping): string {
    const parts: string[] = mapping.steps.map((step) => [
        step.kind,
        pathOf(step.container),
        step.startOffset,
        step.endOffset,
        step.removedLength,
        step.insertedLength,
        step.targetContainer === null ? '-' : pathOf(step.targetContainer),
        step.affinity,
    ].join(':'));

    parts.push('#');
    parts.push(...mapping.addressCorrections.map((correction) => pathOf(correction.origin) + '>' + pathOf(correction.result)));

    return parts.join('|');
}

function selectionOf(outcome: ReturnType<typeof mapSelection>): DocumentSelection {
    if (outcome.selection === null) {
        throw new Error('the selection must map: ' + outcome.status);
    }

    return outcome.selection;
}

describe('the composed mapping keeps origin and result ownership exact', () => {
    test('the mapping names the origin and the result it actually relates', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const mapping = mappingOf(result);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mapping.originSnapshotId).toBe(three.identity);
        expect(mapping.resultSnapshotId).toBe(published(result).identity);
    });

    test('a step reads its before-side address from the origin and its after-side address from the result', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT')], null);
        const step = mappingOf(result).steps[0];

        expect(step.kind).toBe('split');
        const container = step.container;
        expect(container !== null && container.snapshotId === three.identity).toBe(true);
        const created = step.targetContainer;
        expect(created !== null && created.snapshotId === published(result).identity).toBe(true);
    });

    test('no transaction-local address token escapes into a published step or correction', () => {
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'),
            mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')),
        ], null);
        const mapping = mappingOf(result);

        for (const step of mapping.steps) {
            const container = step.container;
            expect(container !== null && container.snapshotId === three.identity).toBe(true);

            if (step.targetContainer !== null) {
                // A split creates a container, so its after-side address belongs to the result. A merge retires
                // one, so its after-side field names the retired container, which only exists in the origin.
                const expected = step.kind === 'split' ? published(result).identity : three.identity;
                expect(step.targetContainer.snapshotId).toBe(expected);
            }
        }

        for (const correction of mapping.addressCorrections) {
            expect(correction.origin.snapshotId).toBe(three.identity);
            expect(correction.result.snapshotId).toBe(published(result).identity);
        }
    });

    test('the published step and correction records are frozen', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT')], null);
        const mapping = mappingOf(result);

        expect(Object.isFrozen(mapping.steps)).toBe(true);
        expect(Object.isFrozen(mapping.steps[0])).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections)).toBe(true);
    });
});

describe('the mapping replays the actual transformations in execution order', () => {
    test('steps appear in the order the commands executed', () => {
        const result = applyTransaction(three, [
            insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'),
            setBold(addressIn(three, 'p2'), 1, 3),
            splitBlock(addressIn(three, 'p1'), 4, 'downstream', 'pT'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mappingOf(result).steps.map((step) => step.kind)).toEqual(['insert', 'mark', 'split']);
    });

    test('a structural correction is visible to the steps that run after it', () => {
        // The split corrects p2's and p3's addresses. The merge that follows names those paragraphs by their
        // ORIGIN addresses and composes against the corrected places, which is only observable because the
        // correction is applied at its own point in the sequence rather than as one final phase.
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'),
            mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(three, 'p3'), 2, 'downstream'), null);
        const mapped = positionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.offset).toBe(6);
        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(published(result), 'p2')));
    });

    test('two correction stages compose rather than one global correction', () => {
        // The third command's caret is an ORIGIN coordinate, so it is written where the origin paragraph actually
        // has it: offset 2 of 'klmn'. The merge carries that caret to offset 6 of the retained paragraph, and the
        // final split then puts it in the container that split creates.
        const result = applyTransaction(three, [
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'),
            mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')),
            splitBlock(addressIn(three, 'p3'), 2, 'downstream', 'pU'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const mapping = mappingOf(result);

        expect(mapping.steps.map((step) => step.kind)).toEqual(['split', 'merge', 'split']);

        // A caret in the third origin paragraph sits in a container two earlier commands moved. It is carried
        // through the split's correction group, then the merge, then the final split's own partition.
        const outcome = mapPosition(mapping, positionAt(addressIn(three, 'p3'), 3, 'downstream'), null);
        const mapped = positionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.offset).toBe(1);
        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(published(result), 'pU')));
    });

    test('a position in a paragraph an earlier command retired moves into the surviving paragraph', () => {
        const result = applyTransaction(three, [mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3'))], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(three, 'p3'), 1, 'downstream'), null);
        const mapped = positionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.changed).toBe(true);
        expect(mapped.offset).toBe(5);
        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(published(result), 'p2')));
    });

    test('a position nothing touched keeps its offset and takes the corrected address', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT')], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(three, 'p3'), 2, 'downstream'), null);
        const mapped = positionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.changed).toBe(true);
        expect(mapped.offset).toBe(2);
        expect(pathOf(mapped.container)).toBe(pathOf(addressIn(published(result), 'p3')));
    });
});

describe('selection mapping through a multi-command transaction', () => {
    test('a forward selection keeps its anchor and focus roles and maps each endpoint separately', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const outcome = mapSelection(mappingOf(result), selectionBetween(positionAt(addressIn(three, 'p1'), 1, 'downstream'), positionAt(addressIn(three, 'p1'), 4, 'downstream')), null);
        const mapped = selectionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.direction).toBe(SELECTION_DIRECTION.forward);
        expect(outcome.collapsed).toBe(false);
        expect(mapped.anchor.offset).toBe(1);
        expect(mapped.focus.offset).toBe(5);
    });

    test('a backward selection keeps its anchor and focus roles across the mapping', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const outcome = mapSelection(mappingOf(result), selectionBetween(positionAt(addressIn(three, 'p1'), 4, 'downstream'), positionAt(addressIn(three, 'p1'), 1, 'downstream')), null);
        const mapped = selectionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.direction).toBe(SELECTION_DIRECTION.backward);
        expect(outcome.collapsed).toBe(false);
        expect(mapped.anchor.offset).toBe(5);
        expect(mapped.focus.offset).toBe(1);
    });

    test('a collapsed selection with differing endpoint affinities maps as one caret at its focus', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const outcome = mapSelection(mappingOf(result), selectionBetween(positionAt(addressIn(three, 'p1'), 2, 'upstream'), positionAt(addressIn(three, 'p1'), 2, 'downstream')), null);
        const mapped = selectionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        // The two endpoint affinities differ, and the accepted contract still maps ONE caret: the selection may
        // not become noncollapsed because of that.
        expect(outcome.collapsed).toBe(true);
        expect(mapped.anchor.offset).toBe(3);
        expect(mapped.focus.offset).toBe(3);
    });

    test('affinity at a repeated insertion boundary is distinguishable', () => {
        const result = applyTransaction(three, [
            insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'),
            insertText(addressIn(three, 'p1'), 2, 'Y', 'downstream'),
        ], null);
        const mapping = mappingOf(result);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const before = mapPosition(mapping, positionAt(addressIn(three, 'p1'), 2, 'upstream'), null);
        const after = mapPosition(mapping, positionAt(addressIn(three, 'p1'), 2, 'downstream'), null);
        const overridden = mapPosition(mapping, positionAt(addressIn(three, 'p1'), 2, 'downstream'), { affinity: 'upstream' });

        expect(before.status).toBe(MAPPING_STATUS.ok);
        expect(after.status).toBe(MAPPING_STATUS.ok);
        expect(overridden.status).toBe(MAPPING_STATUS.ok);
        // Two insertions both landed at the same origin caret, so the two sides of that caret are two different
        // result offsets. The override relabels the mapped caret's affinity; it does not re-run the replay, so
        // the caller sees the offset the actual transformations produced together with the affinity they asked for.
        expect(positionOf(before).offset).toBe(2);
        expect(positionOf(before).affinity).toBe('upstream');
        expect(positionOf(after).offset).toBe(4);
        expect(positionOf(after).affinity).toBe('downstream');
        expect(positionOf(overridden).offset).toBe(4);
        expect(positionOf(overridden).affinity).toBe('upstream');
    });

    test('a mapped caret inside a grapheme cluster an earlier command formed is reported, not snapped', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 3, '\u0301', 'downstream')], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(three, 'p1'), 3, 'upstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(positionOf(outcome).offset).toBe(3);
        // The context is a fresh read of the result's own grapheme boundaries, so it reports the interior
        // position honestly instead of moving the caret.
        expect(outcome.context !== null && outcome.context.caret === false).toBe(true);
    });

    test('a cross-container mapped selection is representable, and no command may act on it', () => {
        const result = applyTransaction(three, [splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT')], null);
        const outcome = mapSelection(mappingOf(result), selectionBetween(positionAt(addressIn(three, 'p1'), 1, 'downstream'), positionAt(addressIn(three, 'p1'), 5, 'downstream')), null);
        const mapped = selectionOf(outcome);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.anchor.container.snapshotId).toBe(published(result).identity);
        expect(mapped.focus.container.snapshotId).toBe(published(result).identity);
        expect(pathOf(mapped.anchor.container)).not.toBe(pathOf(mapped.focus.container));

        // Representability is not authorization: the same endpoints as a command refuse the whole transaction.
        const refused = applyTransaction(three, [
            splitBlock(addressIn(three, 'p1'), 2, 'downstream', 'pT'),
            deleteRange(addressIn(three, 'p1'), 1, 5),
        ], null);

        expect(refused.status).toBe(TRANSACTION_STATUS.refused);
        expect(refused.mapping).toBe(null);
    });
});

describe('mapping refusals for addresses the transaction does not relate', () => {
    test('a position from another snapshot is refused rather than rebased', () => {
        const other = own(threeSource);
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(other, 'p1'), 2, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.mismatch);
        expect(outcome.position).toBe(null);
    });

    test('an address the origin does not carry is refused', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const invented = { snapshotId: three.identity, path: [{ container: 'sections', index: 0 }, { container: 'blocks', index: 9 }] } as unknown as SnapshotAddress;
        const outcome = mapPosition(mappingOf(result), positionAt(invented, 1, 'downstream'), null);

        // The status is propagated from the selection layer, which reports an unresolved container as not-found
        // rather than inventing a mapping-specific code for it.
        expect(outcome.status).toBe(SELECTION_STATUS.notFound);
        expect(outcome.position).toBe(null);
    });

    test('a mapping the layer did not publish is refused', () => {
        const result = applyTransaction(three, [insertText(addressIn(three, 'p1'), 2, 'X', 'downstream')], null);
        const mapping = mappingOf(result);
        const forged = { ...mapping, identity: 'forged' } as unknown as TransactionMapping;

        expect(isOwnedMapping(forged)).toBe(false);

        const outcome = mapPosition(forged, positionAt(addressIn(three, 'p1'), 2, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.invalid);
    });
});

describe('multi-command mapping is deterministic and derived from what ran', () => {
    test('the same commands from the same origin compose the same steps and the same bytes', () => {
        const commands = [
            insertText(addressIn(three, 'p1'), 2, 'X', 'downstream'),
            splitBlock(addressIn(three, 'p1'), 4, 'downstream', 'pT'),
            mergeBlocks(addressIn(three, 'p2'), addressIn(three, 'p3')),
        ];

        const first = applyTransaction(three, commands, null);
        const second = applyTransaction(three, commands, null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        // Each run publishes its own result snapshot, so the step records cannot be byte-compared: they are
        // compared as the shape they describe, which is the ordered steps and corrections without the per-run
        // result identity.
        expect(shapeOf(mappingOf(first))).toBe(shapeOf(mappingOf(second)));
        expect(published(first).canonicalText().text).toBe(published(second).canonicalText().text);
    });

    test('a content-restoring transaction still publishes the steps that actually ran', () => {
        // The final canonical text equals the origin's, so a before/after diff would publish nothing. The
        // mapping is derived from the two commands that ran, so both steps are there and the second one's
        // caret is the collapsed destination of the first one's range.
        const result = applyTransaction(three, [
            deleteRange(addressIn(three, 'p1'), 1, 4),
            insertText(addressIn(three, 'p1'), 1, 'bcd', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(mappingOf(result).steps.map((step) => step.kind)).toEqual(['delete', 'insert']);
        expect(published(result).canonicalText().text).toBe(three.canonicalText().text);
    });
});
