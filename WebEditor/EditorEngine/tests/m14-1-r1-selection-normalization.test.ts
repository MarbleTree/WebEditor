// WE-M1.4.1-R1 (M14.1-F04): collapsed-selection normalization and change metadata.
//
// A logically collapsed selection maps as ONE caret. When `normalize` is explicitly true, that caret is
// normalized against the RESULT snapshot and both endpoints take the normalized position, so the
// selection stays logically collapsed at the caret normalization chose. When `normalize` is omitted or
// false, the logical mapped position is returned without implicit snapping.
//
// The change flags are the full-position comparison documented in the contract: a flag is true only when
// the returned position differs from the supplied one in container path, code-point offset or caret
// affinity, and it is evaluated after any explicit normalization.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { createIdentityMapping, mapSelection, mapPosition } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import { POSITION_AFFINITY } from '../src/selection/types';
import { MAPPING_STATUS } from '../src/transactions/types';

// The paragraph holds a flag cluster (2 code points), an e plus combining acute (2 code points) and two
// plain letters, so the code-point grapheme boundaries are 0, 2, 4, 5 and 6. Offsets 1 and 3 sit inside
// a cluster and are the offsets normalization has to snap.
const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"\\uD83C\\uDDFA\\uD83C\\uDDF8e\\u0301ab"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');

function positionAt(offset: number, affinity: string): DocumentPosition {
    return { container: p1, offset, affinity } as unknown as DocumentPosition;
}

function caretAt(offset: number, affinity: string): DocumentSelection {
    return {
        anchor: positionAt(offset, affinity),
        focus: positionAt(offset, affinity),
    } as unknown as DocumentSelection;
}

function selectionBetween(anchorOffset: number, anchorAffinity: string, focusOffset: number, focusAffinity: string): DocumentSelection {
    return {
        anchor: positionAt(anchorOffset, anchorAffinity),
        focus: positionAt(focusOffset, focusAffinity),
    } as unknown as DocumentSelection;
}

const mapping = createIdentityMapping(snapshot);

describe('a collapsed caret inside a grapheme cluster keeps its logical position when normalization is not asked for', () => {
    test('the mapped caret stays at the interior offset with normalization omitted', () => {
        const mapped = mapSelection(mapping, caretAt(3, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe('collapsed');

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(3);
        expect((selection.focus as DocumentPosition).offset).toBe(3);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });

    test('normalization disabled answers the same as normalization omitted', () => {
        const mapped = mapSelection(mapping, caretAt(3, POSITION_AFFINITY.downstream), { normalize: false });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(3);
        expect((selection.focus as DocumentPosition).offset).toBe(3);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });

    test('the caret affinity is preserved when nothing snaps', () => {
        const mapped = mapSelection(mapping, caretAt(3, POSITION_AFFINITY.upstream), null);
        const selection = mapped.selection as DocumentSelection;

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((selection.anchor as DocumentPosition).affinity).toBe(POSITION_AFFINITY.upstream);
        expect((selection.focus as DocumentPosition).affinity).toBe(POSITION_AFFINITY.upstream);
    });
});

describe('explicit normalization snaps the collapsed caret against the result snapshot', () => {
    test('a downstream caret inside a cluster snaps to the next boundary', () => {
        const mapped = mapSelection(mapping, caretAt(3, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe('collapsed');

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(4);
        expect((selection.focus as DocumentPosition).offset).toBe(4);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(true);
    });

    test('an upstream caret inside the same cluster snaps to the previous boundary', () => {
        const mapped = mapSelection(mapping, caretAt(3, POSITION_AFFINITY.upstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(2);
        expect((selection.focus as DocumentPosition).offset).toBe(2);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(true);
    });

    test('both affinities are exercised at the other interior offset', () => {
        const down = mapSelection(mapping, caretAt(1, POSITION_AFFINITY.downstream), { normalize: true });
        const up = mapSelection(mapping, caretAt(1, POSITION_AFFINITY.upstream), { normalize: true });

        expect(down.status).toBe(MAPPING_STATUS.ok);
        expect(up.status).toBe(MAPPING_STATUS.ok);

        expect(((down.selection as DocumentSelection).anchor as DocumentPosition).offset).toBe(2);
        expect(((up.selection as DocumentSelection).anchor as DocumentPosition).offset).toBe(0);
        expect(down.collapsed).toBe(true);
        expect(up.collapsed).toBe(true);
    });

    test('a caret already on a boundary is not moved and reports no change', () => {
        const mapped = mapSelection(mapping, caretAt(4, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(4);
        expect((selection.focus as DocumentPosition).offset).toBe(4);
    });

    test('logical collapse survives normalization', () => {
        const mapped = mapSelection(mapping, caretAt(1, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe('collapsed');

        const selection = mapped.selection as DocumentSelection;

        expect(Object.is(selection.anchor, selection.focus)).toBe(false);
        expect((selection.anchor as DocumentPosition).offset).toBe((selection.focus as DocumentPosition).offset);
    });
});

describe('a noncollapsed selection normalizes each endpoint against the result snapshot', () => {
    test('both interior endpoints snap in their own affinity direction', () => {
        const mapped = mapSelection(mapping, selectionBetween(1, POSITION_AFFINITY.downstream, 3, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(2);
        expect((selection.focus as DocumentPosition).offset).toBe(4);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(true);
    });

    test('endpoints with different affinities snap in their own direction', () => {
        const mapped = mapSelection(mapping, selectionBetween(1, POSITION_AFFINITY.upstream, 3, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(0);
        expect((selection.focus as DocumentPosition).offset).toBe(4);
        expect(mapped.anchorChanged).toBe(true);
        expect(mapped.focusChanged).toBe(true);
    });

    test('without normalization the logical mapped endpoints are returned unsnapped', () => {
        const mapped = mapSelection(mapping, selectionBetween(1, POSITION_AFFINITY.upstream, 3, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);

        const selection = mapped.selection as DocumentSelection;

        expect((selection.anchor as DocumentPosition).offset).toBe(1);
        expect((selection.focus as DocumentPosition).offset).toBe(3);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });

    test('an endpoint already on a boundary reports no change', () => {
        const mapped = mapSelection(mapping, selectionBetween(4, POSITION_AFFINITY.downstream, 5, POSITION_AFFINITY.downstream), { normalize: true });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });
});

describe('the change flags compare the full position, affinity included', () => {
    test('an affinity override alone is reported as a change', () => {
        const mapped = mapPosition(mapping, positionAt(2, POSITION_AFFINITY.upstream), { affinity: POSITION_AFFINITY.downstream });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.changed).toBe(true);
        expect((mapped.position as DocumentPosition).offset).toBe(2);
        expect((mapped.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
    });

    test('an identity mapping with no override reports no change at a boundary offset', () => {
        const mapped = mapPosition(mapping, positionAt(2, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.changed).toBe(false);
    });

    test('caret validity is recomputed against the result snapshot', () => {
        const interior = mapPosition(mapping, positionAt(3, POSITION_AFFINITY.downstream), null);
        const boundary = mapPosition(mapping, positionAt(2, POSITION_AFFINITY.downstream), null);

        expect(interior.status).toBe(MAPPING_STATUS.ok);
        expect(boundary.status).toBe(MAPPING_STATUS.ok);
        expect(interior.context).not.toBe(null);
        expect(boundary.context).not.toBe(null);
        expect(interior.changed).toBe(false);
        expect(boundary.changed).toBe(false);
    });
});
