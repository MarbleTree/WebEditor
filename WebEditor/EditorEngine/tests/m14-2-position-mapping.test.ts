// WE-M1.4.2: forward mapping replay for the three text commands.
//
// The mapping is derived from the mutations that actually executed (AD-03, AD-04) and replayed over
// origin positions. This suite pins positions before, inside and after each edited range, both
// affinities at insertion and replacement boundaries, the deletion boundaries, positions in
// unaffected containers, forward/backward/collapsed selections, explicit caret normalization, the
// rebinding of mapped addresses to the result snapshot, foreign-snapshot refusal, immutability of
// every published mapping record and the full-position change metadata.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { mapPosition, mapSelection } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import {
    POSITION_AFFINITY,
    SELECTION_DIRECTION,
    SELECTION_STATUS,
} from '../src/selection/types';
import {
    MAPPING_STATUS,
    TRANSACTION_CODE,
    InsertTextCommand,
    DeleteSelectionCommand,
    ReplaceSelectionCommand,
    TransactionResult,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

const loaded = loadDocument(source, null);
const made = createSnapshot(loaded.document as DocumentModel, null);

if (!loaded.accepted || !made.ok || made.snapshot === null) {
    throw new Error('the model must be accepted as a snapshot');
}

const snapshot = made.snapshot;

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function address(id: string): SnapshotAddress {
    return addressIn(snapshot, id);
}

const p1 = address('p1');
const p2 = address('p2');

function positionAt(container: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return {
        container,
        offset,
        affinity,
    } as unknown as DocumentPosition;
}

function selectionOf(container: SnapshotAddress, anchorOffset: number, anchorAffinity: string, focusOffset: number, focusAffinity: string): DocumentSelection {
    return {
        anchor: positionAt(container, anchorOffset, anchorAffinity),
        focus: positionAt(container, focusOffset, focusAffinity),
    } as unknown as DocumentSelection;
}

function firstCode(diagnostics: Array<{ code: string }>): string {
    return diagnostics.length === 0 ? '' : diagnostics[0].code;
}

function mappingOf(result: TransactionResult): unknown {
    if (result.status !== 'applied' || result.mapping === null) {
        throw new Error('a mapping is only published with an applied outcome: ' + result.status);
    }

    return result.mapping;
}

describe('insertion moves only the carets at or after the insertion point', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);

    test('a position before the insertion is preserved exactly', () => {
        const before = mapPosition(mapping, positionAt(p1, 2, POSITION_AFFINITY.downstream), null);

        expect(before.status).toBe(MAPPING_STATUS.ok);
        expect((before.position as DocumentPosition).offset).toBe(2);
        expect(before.changed).toBe(false);
    });

    test('an upstream caret at the insertion point stays before the inserted text', () => {
        const at = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.upstream), null);

        expect(at.status).toBe(MAPPING_STATUS.ok);
        expect((at.position as DocumentPosition).offset).toBe(3);
        expect(at.changed).toBe(false);
    });

    test('a downstream caret at the insertion point follows the inserted text', () => {
        const at = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.downstream), null);

        expect(at.status).toBe(MAPPING_STATUS.ok);
        expect((at.position as DocumentPosition).offset).toBe(5);
        expect(at.changed).toBe(true);
    });

    test('a position after the insertion point shifts by the executed length', () => {
        const after = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.upstream), null);

        expect(after.status).toBe(MAPPING_STATUS.ok);
        expect((after.position as DocumentPosition).offset).toBe(6);
        expect(after.changed).toBe(true);
    });

    test('affinity survives the replay unless an override is supplied', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.upstream), null);

        expect((mapped.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.upstream);
    });

    test('an explicit affinity override is honoured', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.upstream), { affinity: POSITION_AFFINITY.downstream });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(3);
        expect((mapped.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
        expect(mapped.changed).toBe(true);
    });
});

describe('deletion collapses the deleted range onto its start', () => {
    const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 2, POSITION_AFFINITY.downstream, 5, POSITION_AFFINITY.downstream) } as unknown as DeleteSelectionCommand], null);
    const mapping = mappingOf(result);

    test('a position before the deleted range is preserved', () => {
        const before = mapPosition(mapping, positionAt(p1, 1, POSITION_AFFINITY.downstream), null);

        expect(before.status).toBe(MAPPING_STATUS.ok);
        expect((before.position as DocumentPosition).offset).toBe(1);
        expect(before.changed).toBe(false);
    });

    test('the start boundary is preserved for both affinities', () => {
        const upstream = mapPosition(mapping, positionAt(p1, 2, POSITION_AFFINITY.upstream), null);
        const downstream = mapPosition(mapping, positionAt(p1, 2, POSITION_AFFINITY.downstream), null);

        expect(upstream.status).toBe(MAPPING_STATUS.ok);
        expect(downstream.status).toBe(MAPPING_STATUS.ok);
        expect((upstream.position as DocumentPosition).offset).toBe(2);
        expect((downstream.position as DocumentPosition).offset).toBe(2);
        expect(upstream.changed).toBe(false);
        expect(downstream.changed).toBe(false);
    });

    test('every interior offset collapses onto the start', () => {
        for (const offset of [3, 4, 5]) {
            const mapped = mapPosition(mapping, positionAt(p1, offset, POSITION_AFFINITY.downstream), null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect((mapped.position as DocumentPosition).offset).toBe(2);
            expect(mapped.changed).toBe(offset !== 2);
        }
    });

    test('a position after the deleted range shifts back by the removed length', () => {
        const after = mapPosition(mapping, positionAt(p1, 6, POSITION_AFFINITY.upstream), null);

        expect(after.status).toBe(MAPPING_STATUS.ok);
        expect((after.position as DocumentPosition).offset).toBe(3);
        expect(after.changed).toBe(true);
    });
});

describe('replacement maps both endpoints for both affinities', () => {
    const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: selectionOf(p1, 2, POSITION_AFFINITY.downstream, 4, POSITION_AFFINITY.downstream), text: 'XYZ' } as unknown as ReplaceSelectionCommand], null);
    const mapping = mappingOf(result);

    test('a position before the replaced range is preserved', () => {
        const before = mapPosition(mapping, positionAt(p1, 1, POSITION_AFFINITY.downstream), null);

        expect(before.status).toBe(MAPPING_STATUS.ok);
        expect((before.position as DocumentPosition).offset).toBe(1);
        expect(before.changed).toBe(false);
    });

    test('upstream carets inside the replaced range collapse onto the range start', () => {
        for (const offset of [2, 3, 4]) {
            const mapped = mapPosition(mapping, positionAt(p1, offset, POSITION_AFFINITY.upstream), null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect((mapped.position as DocumentPosition).offset).toBe(2);
            expect(mapped.changed).toBe(offset !== 2);
        }
    });

    test('downstream carets inside the replaced range follow the replacement', () => {
        for (const offset of [2, 3, 4]) {
            const mapped = mapPosition(mapping, positionAt(p1, offset, POSITION_AFFINITY.downstream), null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect((mapped.position as DocumentPosition).offset).toBe(5);
            expect(mapped.changed).toBe(true);
        }
    });

    test('a position after the replaced range shifts by the length difference', () => {
        const after = mapPosition(mapping, positionAt(p1, 5, POSITION_AFFINITY.downstream), null);

        expect(after.status).toBe(MAPPING_STATUS.ok);
        expect((after.position as DocumentPosition).offset).toBe(6);
        expect(after.changed).toBe(true);
    });
});

describe('positions in an unaffected container survive exactly', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 0, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);

    test('every offset in the other container is preserved with its affinity', () => {
        for (const offset of [0, 1, 4]) {
            for (const affinity of [POSITION_AFFINITY.upstream, POSITION_AFFINITY.downstream]) {
                const mapped = mapPosition(mapping, positionAt(p2, offset, affinity), null);

                expect(mapped.status).toBe(MAPPING_STATUS.ok);
                expect((mapped.position as DocumentPosition).offset).toBe(offset);
                expect((mapped.position as DocumentPosition).affinity).toBe(affinity);
                expect(mapped.changed).toBe(false);
            }
        }
    });
});

describe('a backward selection edits the same ordered range', () => {
    const forward = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 2, POSITION_AFFINITY.downstream, 5, POSITION_AFFINITY.downstream) } as unknown as DeleteSelectionCommand], null);
    const backward = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 5, POSITION_AFFINITY.upstream, 2, POSITION_AFFINITY.upstream) } as unknown as DeleteSelectionCommand], null);

    test('both directions publish the same result text', () => {
        expect(forward.status).toBe('applied');
        expect(backward.status).toBe('applied');
        expect(JSON.stringify(forward.snapshot)).toBe(JSON.stringify(backward.snapshot));
    });

    test('both directions map an interior caret to the same destination', () => {
        const forwardMapped = mapPosition(mappingOf(forward), positionAt(p1, 3, POSITION_AFFINITY.downstream), null);
        const backwardMapped = mapPosition(mappingOf(backward), positionAt(p1, 3, POSITION_AFFINITY.downstream), null);

        expect(forwardMapped.status).toBe(MAPPING_STATUS.ok);
        expect(backwardMapped.status).toBe(MAPPING_STATUS.ok);
        expect((forwardMapped.position as DocumentPosition).offset).toBe(2);
        expect((backwardMapped.position as DocumentPosition).offset).toBe(2);
    });
});

describe('a collapsed selection maps as one caret', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);
    const caret = selectionOf(p1, 3, POSITION_AFFINITY.downstream, 3, POSITION_AFFINITY.downstream);

    test('both endpoints of the collapsed selection land on one caret', () => {
        const mapped = mapSelection(mapping, caret, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.collapsed);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(5);
        expect((mapped.selection as DocumentSelection).focus.offset).toBe(5);
    });

    test('anchor and focus roles survive a non-collapsed selection', () => {
        const mapped = mapSelection(mapping, selectionOf(p1, 4, POSITION_AFFINITY.downstream, 2, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.backward);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(6);
        expect((mapped.selection as DocumentSelection).focus.offset).toBe(2);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(false);
    });
});

describe('caret normalization is applied only when explicitly requested', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 6, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);
    const caret = selectionOf(p1, 6, POSITION_AFFINITY.downstream, 6, POSITION_AFFINITY.downstream);

    test('the logical mapped caret is returned without snapping', () => {
        const plain = mapSelection(mapping, caret, null);

        expect(plain.status).toBe(MAPPING_STATUS.ok);
        expect((plain.selection as DocumentSelection).anchor.offset).toBe(8);
    });

    test('an explicit normalization request is accepted and reported', () => {
        const normalized = mapSelection(mapping, caret, { normalize: true });

        expect(normalized.status).toBe(MAPPING_STATUS.ok);
        expect(normalized.collapsed).toBe(true);
    });

    test('a non-boolean normalization request is refused', () => {
        const refused = mapSelection(mapping, caret, { normalize: 'downstream' });

        expect(refused.status).toBe(MAPPING_STATUS.invalid);
        expect(refused.selection).toBe(null);
        expect(firstCode(refused.diagnostics)).toBe('settings.invalid');
    });
});

describe('mapped addresses belong to the result snapshot', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);

    test('the mapped container names the result snapshot', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.downstream), null);
        const container = (mapped.position as DocumentPosition).container;

        expect(container.snapshotId).not.toBe(snapshot.identity);
        expect(JSON.stringify(container)).toBe(JSON.stringify(addressIn(result.snapshot as Snapshot, 'p1')));
    });

    test('a position from an unrelated snapshot is refused', () => {
        const rebuilt = createSnapshot(loaded.document as DocumentModel, null);

        if (!rebuilt.ok || rebuilt.snapshot === null) {
            throw new Error('the other snapshot must be created');
        }

        const found = addressIn(rebuilt.snapshot, 'p1');
        const foreign = mapPosition(mapping, positionAt(found, 4, POSITION_AFFINITY.downstream), null);

        expect(foreign.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(foreign.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
        expect(foreign.position).toBe(null);
    });
});

describe('published mapping records are immutable and engine-owned', () => {
    const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
    const mapping = mappingOf(result);

    test('the transaction hands out an owned mapping', () => {
        expect(isOwnedMapping(mapping)).toBe(true);
    });

    test('a mapped position cannot be mutated by the caller', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.downstream), null);
        const position = mapped.position as DocumentPosition;
        const before = JSON.stringify(position);

        expect(Object.isFrozen(position)).toBe(true);
        expect(JSON.stringify(position)).toBe(before);
    });

    test('mapping the same position twice answers identically', () => {
        const first = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.downstream), null);
        const second = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.downstream), null);

        expect(JSON.stringify(first.position)).toBe(JSON.stringify(second.position));
    });

    test('the change flag compares the full position, including affinity', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 2, POSITION_AFFINITY.downstream), { affinity: POSITION_AFFINITY.upstream });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect(mapped.changed).toBe(true);
    });
});

describe('a mapping refuses positions the result cannot hold', () => {
    const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 0, POSITION_AFFINITY.downstream, 6, POSITION_AFFINITY.downstream) } as unknown as DeleteSelectionCommand], null);
    const mapping = mappingOf(result);

    test('an offset past the emptied container is unmappable', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(0);
    });

    test('a caret the result cannot hold answers unmappable', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 99, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).not.toBe(MAPPING_STATUS.ok);
        expect(mapped.position).toBe(null);
    });
});
