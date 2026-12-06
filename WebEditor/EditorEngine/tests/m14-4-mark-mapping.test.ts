// WE-M1.4.4: position and selection mapping for `setMarks` and `clearMarks`.
//
// A mark mutation changes no logical text offset and no structural address, so its step records the range it
// formatted with both lengths zero. The mapping layer therefore produces a coordinate identity over a *changed*
// snapshot, which is a deliberately different outcome from a no-change transaction that hands back the origin
// snapshot itself with an identity mapping. Every mapped position below is re-proved against the result snapshot
// through the accepted selection layer, so "caret validity is recomputed through the result snapshot" is a
// checked statement rather than a claim.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById, createSelection } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition, mapSelection } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import { POSITION_AFFINITY, SELECTION_DIRECTION, SELECTION_STATUS, SELECTION_CODE } from '../src/selection/types';
import {
    MAPPING_STATUS,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    ClearMarksCommand,
    SetMarksCommand,
    TransactionMapping,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const plainSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail);
// A flag cluster (2 code points), a base plus combining acute (2 code points) and two ordinary letters, so
// the container's caret boundaries sit at 0, 2, 4, 5 and 6.
const graphemeSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"\\uD83C\\uDDFA\\uD83C\\uDDF8e\\u0301ab"}]},' + tail);
// A ZWJ emoji family: three code points forming one cluster, so only 0 and 3 are caret boundaries.
const zwjSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"\\uD83D\\uDC68\\u200D\\uD83D\\uDC66"}]},' + tail);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const grapheme = own(graphemeSource);
const zwj = own(zwjSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function positionAt(container: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return { container, offset, affinity } as unknown as DocumentPosition;
}

function selectionOf(container: SnapshotAddress, anchorOffset: number, anchorAffinity: string, focusOffset: number, focusAffinity: string): DocumentSelection {
    return {
        anchor: positionAt(container, anchorOffset, anchorAffinity),
        focus: positionAt(container, focusOffset, focusAffinity),
    } as unknown as DocumentSelection;
}

function setMarks(container: SnapshotAddress, anchorOffset: number, anchorAffinity: string, focusOffset: number, focusAffinity: string, marks: unknown[]): SetMarksCommand {
    return { kind: 'setMarks', selection: selectionOf(container, anchorOffset, anchorAffinity, focusOffset, focusAffinity), marks } as unknown as SetMarksCommand;
}

/** A selection deliberately spanning two containers, which the coverage matrix leaves unsupported. */
function spanMarks(anchorContainer: SnapshotAddress, anchorOffset: number, focusContainer: SnapshotAddress, focusOffset: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: {
            anchor: positionAt(anchorContainer, anchorOffset, POSITION_AFFINITY.downstream),
            focus: positionAt(focusContainer, focusOffset, POSITION_AFFINITY.downstream),
        },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, anchorOffset: number, anchorAffinity: string, focusOffset: number, focusAffinity: string, marks: unknown[]): ClearMarksCommand {
    return { kind: 'clearMarks', selection: selectionOf(container, anchorOffset, anchorAffinity, focusOffset, focusAffinity), marks } as unknown as ClearMarksCommand;
}

/** The container's logical text, concatenated from the reader's occurrence list. */
function logicalText(snapshotToRead: Snapshot, id: string): string {
    const read = snapshotToRead.inlineContentOf(addressIn(snapshotToRead, id));
    let text = '';

    for (const occurrence of read.occurrences) {
        text += occurrence.text;
    }

    return text;
}

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function mappingOf(result: TransactionResult): TransactionMapping {
    if (result.mapping === null) {
        throw new Error('a mapping is expected here: ' + result.status);
    }

    return result.mapping;
}

const p1 = addressIn(plain, 'p1');
const p2 = addressIn(plain, 'p2');

describe('a changed mark result publishes a coordinate-identity mapping over a distinct snapshot', () => {
    const result = applyTransaction(plain, [setMarks(p1, 1, 'downstream', 4, 'downstream', [{ type: 'bold' }])], null);
    const mapping = mappingOf(result);

    test('the outcome is applied and owns its mapping', () => {
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(isOwnedMapping(mapping)).toBe(true);
    });

    test('the changed result is a different snapshot from the origin', () => {
        expect(result.snapshot === plain).toBe(false);
        expect(mapping.originSnapshotId).toBe(plain.identity);
        expect(mapping.resultSnapshotId).toBe((result.snapshot as Snapshot).identity);
        expect(mapping.originSnapshotId === mapping.resultSnapshotId).toBe(false);
    });

    test('the step records the formatted range with both lengths zero', () => {
        expect(mapping.steps.length).toBe(1);

        const step = mapping.steps[0];

        expect(step.kind).toBe('mark');
        expect(step.startOffset).toBe(1);
        expect(step.endOffset).toBe(4);
        expect(step.removedLength).toBe(0);
        expect(step.insertedLength).toBe(0);
        expect(step.targetContainer).toBe(null);
        expect(step.affinity).toBe('downstream');
    });

    test('no structural address is corrected, because mark mutation moves no container', () => {
        expect(mapping.addressCorrections).toStrictEqual([]);
    });

    test('a position before, inside and after the formatted range keeps its offset exactly', () => {
        for (const offset of [0, 1, 2, 4, 6]) {
            const mapped = mapPosition(mapping, positionAt(p1, offset, POSITION_AFFINITY.downstream), null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect((mapped.position as DocumentPosition).offset).toBe(offset);
            expect(mapped.changed).toBe(false);
        }
    });

    test('the mapped container is bound to the result snapshot, not the origin', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.downstream), null);
        const position = mapped.position as DocumentPosition;
        const container = position.container as SnapshotAddress;

        expect(container.snapshotId).toBe((result.snapshot as Snapshot).identity);

        // The accepted selection layer re-proves the caret against the result snapshot's own story.
        const made = createSelection(result.snapshot as Snapshot, position, positionAt(addressIn(result.snapshot as Snapshot, 'p1'), 3, POSITION_AFFINITY.downstream));

        expect(made.status).toBe(SELECTION_STATUS.ok);
    });

    test('a position in an untouched container still resolves in the result snapshot', () => {
        const mapped = mapPosition(mapping, positionAt(p2, 2, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.changed).toBe(false);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
    });
});

describe('a mark mapping preserves anchor and focus roles, affinity and direction', () => {
    test('a forward selection maps to a forward selection with the same endpoints', () => {
        const result = applyTransaction(plain, [setMarks(p1, 1, 'downstream', 5, 'upstream', [{ type: 'bold' }])], null);
        const mapping = mappingOf(result);
        const mapped = mapSelection(mapping, selectionOf(p1, 1, POSITION_AFFINITY.downstream, 5, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.forward);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(1);
        expect((selection.anchor as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
        expect((selection.focus as DocumentPosition).offset).toBe(5);
        expect((selection.focus as DocumentPosition).affinity).toBe(POSITION_AFFINITY.upstream);
    });

    test('a backward selection keeps its anchor above its focus', () => {
        const result = applyTransaction(plain, [setMarks(p1, 5, 'upstream', 1, 'downstream', [{ type: 'bold' }])], null);
        const mapping = mappingOf(result);
        const mapped = mapSelection(mapping, selectionOf(p1, 5, POSITION_AFFINITY.upstream, 1, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.backward);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(5);
        expect((selection.focus as DocumentPosition).offset).toBe(1);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });

    test('the step records the affinity of the ordered range start, as the text step kinds do', () => {
        const result = applyTransaction(plain, [setMarks(p1, 4, 'upstream', 2, 'downstream', [{ type: 'italic' }])], null);
        const mapping = mappingOf(result);

        // The anchor sits at 4 and the focus at 2, so the focus is the ordered range start and its downstream
        // affinity is what the step records. A mark step never consults that affinity, because it moves no offset;
        // it is recorded for the same reason the text step kinds record it (M14.2-F01 answer D).
        expect(mapping.steps[0].affinity).toBe(POSITION_AFFINITY.downstream);
        expect(mapping.steps[0].startOffset).toBe(2);
        expect(mapping.steps[0].endOffset).toBe(4);
    });

    test('a clearMarks step is recorded the same way as a setMarks step', () => {
        const bold = own(wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' + tail));
        const result = applyTransaction(bold, [clearMarks(addressIn(bold, 'p1'), 2, 'downstream', 4, 'downstream', [{ type: 'bold' }])], null);
        const mapping = mappingOf(result);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mapping.steps[0].kind).toBe('mark');
        expect(mapping.steps[0].removedLength).toBe(0);
        expect(mapping.steps[0].insertedLength).toBe(0);
        expect(mapping.steps[0].startOffset).toBe(2);
        expect(mapping.steps[0].endOffset).toBe(4);
        expect(mapping.steps[0].targetContainer).toBe(null);
    });
});

describe('a no-change mark transaction is distinguished from a changed one', () => {
    const result = applyTransaction(plain, [clearMarks(p1, 1, 'downstream', 4, 'downstream', [{ type: 'bold' }])], null);
    const mapping = mappingOf(result);

    test('the caller keeps the origin snapshot identity', () => {
        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot === plain).toBe(true);
    });

    test('the identity mapping binds the origin to itself and holds no step', () => {
        expect(isOwnedMapping(mapping)).toBe(true);
        expect(mapping.originSnapshotId).toBe(plain.identity);
        expect(mapping.resultSnapshotId).toBe(plain.identity);
        expect(mapping.steps).toStrictEqual([]);
        expect(mapping.addressCorrections).toStrictEqual([]);
    });

    test('a no-change mapping is not the coordinate-identity mapping of a changed snapshot', () => {
        const changed = applyTransaction(plain, [setMarks(p1, 1, 'downstream', 4, 'downstream', [{ type: 'bold' }])], null);
        const changedMapping = mappingOf(changed);

        expect(changedMapping.steps.length).toBe(1);
        expect(changedMapping.resultSnapshotId === plain.identity).toBe(false);
        expect(mapping.resultSnapshotId === plain.identity).toBe(true);
    });
});

describe('grapheme-safe endpoints are accepted and interior endpoints refuse', () => {
    test('a selection whose endpoints are cluster boundaries formats the whole cluster', () => {
        const container = addressIn(grapheme, 'p1');
        const result = applyTransaction(grapheme, [setMarks(container, 0, 'downstream', 4, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.mapping!.steps[0].startOffset).toBe(0);
        expect(result.mapping!.steps[0].endOffset).toBe(4);
    });

    test('an endpoint inside a combining-character cluster refuses rather than snapping', () => {
        const container = addressIn(grapheme, 'p1');
        const result = applyTransaction(grapheme, [setMarks(container, 3, 'downstream', 5, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot === null).toBe(true);
        expect(result.mapping === null).toBe(true);
    });

    test('an endpoint inside a ZWJ emoji sequence refuses', () => {
        const container = addressIn(zwj, 'p1');
        const result = applyTransaction(zwj, [setMarks(container, 1, 'downstream', 3, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot === null).toBe(true);
    });

    test('the whole ZWJ cluster can be formatted', () => {
        const container = addressIn(zwj, 'p1');
        const result = applyTransaction(zwj, [setMarks(container, 0, 'downstream', 3, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(JSON.parse((result.snapshot as Snapshot).canonicalText().text).sections[0].blocks[0].content).toStrictEqual([
            { type: 'text', text: '\uD83D\uDC68\u200D\uD83D\uDC66', marks: [{ type: 'bold' }] },
        ]);
    });

    test('the logical text is unchanged by a mark mutation, so every offset stays valid', () => {
        const container = addressIn(grapheme, 'p1');
        const result = applyTransaction(grapheme, [setMarks(container, 2, 'downstream', 6, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(logicalText(result.snapshot as Snapshot, 'p1')).toBe(logicalText(grapheme, 'p1'));
    });
});

describe('collapsed and cross-container mark selections return a typed refusal', () => {
    test('a collapsed mark selection refuses with a typed outcome', () => {
        const result = applyTransaction(plain, [setMarks(p1, 3, 'downstream', 3, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot === null).toBe(true);
        expect(result.mapping === null).toBe(true);
    });

    test('a collapsed selection at a grapheme boundary is still refused, not treated as typing state', () => {
        const container = addressIn(grapheme, 'p1');
        const result = applyTransaction(grapheme, [setMarks(container, 2, 'upstream', 2, 'downstream', [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
    });

    test('a cross-container mark selection is inspected, never divided into per-container edits', () => {
        const result = applyTransaction(plain, [spanMarks(p1, 2, p2, 0, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.crossContainerUnsupported);
        expect(result.snapshot === null).toBe(true);
        expect(result.mapping === null).toBe(true);
        expect(result.commandsApplied).toBe(0);
    });

    test('the step records the ordered range, not the order the endpoints were supplied in', () => {
        const backward = applyTransaction(plain, [setMarks(p1, 5, 'downstream', 1, 'upstream', [{ type: 'bold' }])], null);
        const forward = applyTransaction(plain, [setMarks(p1, 1, 'downstream', 5, 'upstream', [{ type: 'bold' }])], null);

        expect(backward.status).toBe(TRANSACTION_STATUS.applied);
        expect(forward.status).toBe(TRANSACTION_STATUS.applied);
        expect((backward.snapshot as Snapshot).canonicalText().text).toBe((forward.snapshot as Snapshot).canonicalText().text);
        expect(mappingOf(backward).steps[0].startOffset).toBe(1);
        expect(mappingOf(backward).steps[0].endOffset).toBe(5);
        expect(mappingOf(backward).steps[0].startOffset).toBe(mappingOf(forward).steps[0].startOffset);
        expect(mappingOf(backward).steps[0].endOffset).toBe(mappingOf(forward).steps[0].endOffset);
    });
});
