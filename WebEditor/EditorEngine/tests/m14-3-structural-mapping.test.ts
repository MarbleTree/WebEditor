// WE-M1.4.3: forward position mapping for the two structural commands.
//
// PositionMappingContract section 6 is replayed here: a split keeps positions before the boundary in
// the original paragraph, moves positions after the boundary into the tail with the boundary offset
// removed, keeps an upstream caret at the boundary at the original paragraph end and sends a downstream
// caret at the boundary to the tail start. A merge keeps the first paragraph's offsets and moves the
// second paragraph's offsets onto the first by the first paragraph's pre-merge logical length. Every
// other position keeps its logical offset and receives its corrected structural address. Caret validity
// is always recomputed against the result snapshot (AD-S02), so a merge join that creates a grapheme
// cluster leaves the mapped logical offset unmappable until normalization is requested explicitly.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { mapPosition, mapSelection } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { COLLAPSE_TARGET, DocumentPosition, DocumentSelection, POSITION_AFFINITY, PositionContext, SELECTION_DIRECTION } from '../src/selection/types';
import {
    MAPPING_STATUS,
    TRANSACTION_CODE,
    SplitBlockCommand,
    MergeBlocksCommand,
    TransactionResult,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"kl"}]},' +
    '{"id":"pJoinA","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"pJoinB","type":"paragraph","content":[{"text":"\u0301cd"}]},' +
    '{"id":"l1","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[{"id":"li1","blocks":[{"id":"pNested","type":"paragraph","content":[{"text":"mno"}]}]}]}' +
    ']}],"numbering":{"n1":{"levels":[{"level":0,"format":"decimal","text":"%1.","start":1}]}},"numberingInstances":{"i1":{"numberingId":"n1"}}}';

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

function positionAt(container: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return {
        container,
        offset,
        affinity,
    } as unknown as DocumentPosition;
}

function selectionOf(anchorContainer: SnapshotAddress, anchorOffset: number, anchorAffinity: string, focusContainer: SnapshotAddress, focusOffset: number, focusAffinity: string): DocumentSelection {
    return {
        anchor: positionAt(anchorContainer, anchorOffset, anchorAffinity),
        focus: positionAt(focusContainer, focusOffset, focusAffinity),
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

const splitResult = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('p1'), offset: 3, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
const splitMapping = mappingOf(splitResult);

const mergeResult = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pJoinA'), second: address('pJoinB') } as unknown as MergeBlocksCommand], null);
const mergeMapping = mappingOf(mergeResult);

describe('a split maps positions on both sides of the boundary', () => {
    test('a position before the boundary stays in the original paragraph', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p1')));
        expect(mapped.changed).toBe(false);
    });

    test('a position after the boundary moves to the tail with the boundary offset removed', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 4, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(1);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pTail')));
        expect(mapped.changed).toBe(true);
    });

    test('the end of the original paragraph maps to the end of the head run', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 6, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(3);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pTail')));
    });

    test('an upstream caret at the boundary stays at the original paragraph end', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 3, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(3);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p1')));
        expect(mapped.changed).toBe(false);
    });

    test('a downstream caret at the boundary moves to the tail start', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 3, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(0);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pTail')));
        expect(mapped.changed).toBe(true);
    });
});

describe('unaffected positions keep their logical offsets and receive corrected addresses', () => {
    test('a sibling after the split keeps its offset and moves one address forward', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p2'), 1, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(1);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p2')));
        expect(mapped.changed).toBe(true);
    });

    test('a descendant inside a later list item keeps its offset and follows the corrected ancestor', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('pNested'), 2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pNested')));
        expect(mapped.changed).toBe(true);
    });

    test('a sibling before the split is untouched in both offset and address', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 0, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(0);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p1')));
        expect(mapped.changed).toBe(false);
    });

    test('the tail is a container the origin never had', () => {
        const tail = addressIn(splitResult.snapshot as Snapshot, 'pTail');

        expect(JSON.stringify(tail)).toBe(JSON.stringify((mapPosition(splitMapping, positionAt(address('p1'), 4, POSITION_AFFINITY.upstream), null).position as DocumentPosition).container));
        expect(findById(snapshot, 'pTail', null).status).toBe('not-found');
    });
});

describe('a merge moves the retired paragraph onto the retained one', () => {
    test('the retained paragraph keeps its logical offsets', () => {
        const mapped = mapPosition(mergeMapping, positionAt(address('pJoinA'), 1, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(1);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, 'pJoinA')));
        expect(mapped.changed).toBe(false);
    });

    test('the retired paragraph positions move onto the retained one by its pre-merge length', () => {
        const mapped = mapPosition(mergeMapping, positionAt(address('pJoinB'), 1, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(3);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, 'pJoinA')));
        expect(mapped.changed).toBe(true);
    });

    test('a later sibling keeps its offset and moves one address back', () => {
        const mapped = mapPosition(mergeMapping, positionAt(address('pNested'), 2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, 'pNested')));
        expect(mapped.changed).toBe(true);
    });
});

describe('a merge join can create a grapheme cluster the mapped caret cannot hold', () => {
    test('the mapped logical offset is preserved and caret validity is recomputed', () => {
        const mapped = mapPosition(mergeMapping, positionAt(address('pJoinB'), 0, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, 'pJoinA')));
        expect(mapped.changed).toBe(true);
        expect((mapped.context as PositionContext).caret).toBe(false);
    });

    test('an explicit normalization request is the only way to land on a caret', () => {
        const caret = selectionOf(address('pJoinB'), 0, POSITION_AFFINITY.downstream, address('pJoinB'), 0, POSITION_AFFINITY.downstream);
        const plain = mapSelection(mergeMapping, caret, null);
        const normalized = mapSelection(mergeMapping, caret, { normalize: true });

        expect(plain.status).toBe(MAPPING_STATUS.ok);
        expect(plain.collapsed).toBe(true);
        expect((plain.selection as DocumentSelection).anchor.offset).toBe(2);
        expect(normalized.status).toBe(MAPPING_STATUS.ok);
        expect(normalized.collapsed).toBe(true);
        expect((normalized.selection as DocumentSelection).anchor.offset).not.toBe(2);
    });
});

describe('selections keep their endpoint roles, direction and affinity', () => {
    test('a forward selection crossing the split boundary maps across containers', () => {
        const mapped = mapSelection(splitMapping, selectionOf(address('p1'), 1, POSITION_AFFINITY.downstream, address('p1'), 5, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.forward);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(1);
        expect((mapped.selection as DocumentSelection).focus.offset).toBe(2);
        expect(JSON.stringify((mapped.selection as DocumentSelection).anchor.container)).not.toBe(JSON.stringify((mapped.selection as DocumentSelection).focus.container));
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(true);
    });

    test('a backward selection keeps its direction and its endpoint roles', () => {
        const mapped = mapSelection(splitMapping, selectionOf(address('p1'), 5, POSITION_AFFINITY.upstream, address('p1'), 1, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.backward);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(2);
        expect((mapped.selection as DocumentSelection).focus.offset).toBe(1);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(false);
    });

    test('a logically collapsed selection maps as one caret at its focus affinity', () => {
        const caret = selectionOf(address('p1'), 3, POSITION_AFFINITY.downstream, address('p1'), 3, POSITION_AFFINITY.upstream);
        const mapped = mapSelection(splitMapping, caret, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.collapsed);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(3);
        expect(JSON.stringify((mapped.selection as DocumentSelection).anchor.container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p1')));
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(false);
    });

    test('an explicit collapse target chooses the other side of the boundary', () => {
        const caret = selectionOf(address('p1'), 3, POSITION_AFFINITY.downstream, address('p1'), 3, POSITION_AFFINITY.upstream);
        const mapped = mapSelection(splitMapping, caret, { collapse: COLLAPSE_TARGET.anchor });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(0);
        expect(JSON.stringify((mapped.selection as DocumentSelection).anchor.container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pTail')));
    });

    test('a selection wholly inside the tail keeps its offsets', () => {
        const mapped = mapSelection(splitMapping, selectionOf(address('p1'), 4, POSITION_AFFINITY.downstream, address('p1'), 5, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.forward);
        expect((mapped.selection as DocumentSelection).anchor.offset).toBe(1);
        expect((mapped.selection as DocumentSelection).focus.offset).toBe(2);
        expect(JSON.stringify((mapped.selection as DocumentSelection).anchor.container)).toBe(JSON.stringify((mapped.selection as DocumentSelection).focus.container));
    });
});

describe('a mapping refuses positions and mappings it does not own', () => {
    test('the mapped container names the result snapshot', () => {
        const mapped = mapPosition(splitMapping, positionAt(address('p1'), 4, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).container.snapshotId).toBe((splitResult.snapshot as Snapshot).identity);
    });

    test('a position from an unrelated snapshot is refused', () => {
        const rebuilt = createSnapshot(loaded.document as DocumentModel, null);

        if (!rebuilt.ok || rebuilt.snapshot === null) {
            throw new Error('the other snapshot must be created');
        }

        const foreign = mapPosition(splitMapping, positionAt(addressIn(rebuilt.snapshot, 'p1'), 4, POSITION_AFFINITY.downstream), null);

        expect(foreign.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(foreign.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
        expect(foreign.position).toBe(null);
    });

    test('a result-qualified position is not an origin position', () => {
        const mapped = mapPosition(splitMapping, positionAt(addressIn(splitResult.snapshot as Snapshot, 'p1'), 2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
        expect(mapped.position).toBe(null);
    });

    test('a fabricated mapping is refused rather than applied', () => {
        const fabricated = { origin: null, result: null, steps: [], addressCorrections: [] };

        expect(isOwnedMapping(fabricated)).toBe(false);

        const mapped = mapPosition(fabricated, positionAt(address('p1'), 2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.mappingInvalid);
        expect(mapped.position).toBe(null);
    });

    test('the published mapping is engine-owned', () => {
        expect(isOwnedMapping(splitMapping)).toBe(true);
        expect(isOwnedMapping(mergeMapping)).toBe(true);
    });

    test('mapping the same position twice answers identically', () => {
        const first = mapPosition(splitMapping, positionAt(address('p1'), 4, POSITION_AFFINITY.upstream), null);
        const second = mapPosition(splitMapping, positionAt(address('p1'), 4, POSITION_AFFINITY.upstream), null);

        expect(JSON.stringify(first.position)).toBe(JSON.stringify(second.position));
    });
});
