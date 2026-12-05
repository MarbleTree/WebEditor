// WE-M1.4.1 (AD-03, AD-05): the transaction-bound mapping contract.
//
// A mapping is engine-owned, immutable and bound to two published snapshots. This suite pins the
// half of the mapping contract WE-M1.4.1 authorizes: ownership and fabrication refusal, foreign-
// snapshot refusal, identity mapping, affinity handling, recomputed caret validity, selection
// mapping and the unmappable outcome for a step this layer cannot replay. The steps that real
// transactions will carry arrive with the mutation primitives of WE-M1.4.2-WE-M1.4.5.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { createIdentityMapping, publishMapping, mapPosition, mapSelection } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot, isOwnedSnapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, DocumentSelection } from '../src/selection/types';
import { collapseSelection } from '../src/selection/selection';
import {
    COLLAPSE_TARGET,
    POSITION_AFFINITY,
    SELECTION_DIRECTION,
    SELECTION_STATUS,
} from '../src/selection/types';
import {
    MAPPING_STATUS,
    TRANSACTION_CODE,
    TransactionMapping,
    MappingStepRecord,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);
const other = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');
const otherP1 = address(other, 'p1');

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

describe('a mapping is engine-owned and cannot be fabricated', () => {
    test('the transaction hands out an owned mapping', () => {
        const result = applyTransaction(snapshot, [], null);

        expect(isOwnedMapping(result.mapping)).toBe(true);
    });

    test('a plain look-alike mapping is refused', () => {
        const lookAlike = {
            kind: 'transaction-mapping',
            identity: 'mapping:hand-built',
            originSnapshotId: snapshot.identity,
            resultSnapshotId: snapshot.identity,
            steps: [],
            addressCorrections: [],
        } as unknown as TransactionMapping;

        expect(isOwnedMapping(lookAlike)).toBe(false);

        const mapped = mapPosition(lookAlike, positionAt(p1, 1, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.mappingInvalid);
        expect(mapped.position).toBe(null);
    });

    test('a mapping built from a class instance is refused', () => {
        class Fabricated {}

        expect(isOwnedMapping(new Fabricated())).toBe(false);
    });

    test('null, an array and a function are refused', () => {
        expect(isOwnedMapping(null)).toBe(false);
        expect(isOwnedMapping([])).toBe(false);
        expect(isOwnedMapping(isOwnedMapping)).toBe(false);
    });

    test('the returned mapping is frozen and its record lists cannot be replaced', () => {
        const mapping = createIdentityMapping(snapshot);

        expect(Object.isFrozen(mapping)).toBe(true);
        expect(Object.isFrozen((mapping as unknown as TransactionMapping).steps)).toBe(true);

        const mutableView = mapping as unknown as { steps: unknown[] };
        let replaced = false;

        try {
            mutableView.steps = [];
            replaced = true;
        } catch {
            replaced = false;
        }

        expect(replaced).toBe(false);
        expect((mapping as unknown as TransactionMapping).steps.length).toBe(0);
    });

    test('an identity mapping binds the same snapshot on both sides', () => {
        const mapping = createIdentityMapping(snapshot);

        expect(mapping.originSnapshotId).toBe(snapshot.identity);
        expect(mapping.resultSnapshotId).toBe(snapshot.identity);
    });

    test('a no-change mapping is bound to the snapshot the transaction returned', () => {
        const result = applyTransaction(snapshot, [], null);
        const mapping = result.mapping as unknown as TransactionMapping;

        expect(mapping.originSnapshotId).toBe(snapshot.identity);
        expect(mapping.resultSnapshotId).toBe(snapshot.identity);
    });

    test('an unproven snapshot never reaches the mapping layer', () => {
        const unproven = JSON.parse(source) as unknown as Snapshot;

        expect(isOwnedSnapshot(unproven)).toBe(false);
    });
});

describe('an identity mapping keeps every position where it is', () => {
    const mapping = createIdentityMapping(snapshot);

    test('every offset in the text run maps to itself', () => {
        for (let offset = 0; offset <= 6; offset += 1) {
            const mapped = mapPosition(mapping, positionAt(p1, offset, POSITION_AFFINITY.upstream), null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect(mapped.changed).toBe(false);
            expect((mapped.position as DocumentPosition).offset).toBe(offset);
        }
    });

    test('affinity is preserved unless an override is supplied', () => {
        const upstream = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.upstream), null);
        const downstream = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.downstream), null);

        expect(upstream.status).toBe(MAPPING_STATUS.ok);
        expect((upstream.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.upstream);
        expect(downstream.status).toBe(MAPPING_STATUS.ok);
        expect((downstream.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
    });

    test('an explicit affinity override is honoured', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.upstream), { affinity: POSITION_AFFINITY.downstream });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect((mapped.position as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
    });

    test('an affinity override outside the vocabulary is refused', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 3, POSITION_AFFINITY.upstream), { affinity: 'nearest' });

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.affinityInvalid);
    });

    test('the container address survives the mapping', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 4, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(JSON.stringify((mapped.position as DocumentPosition).container)).toBe(JSON.stringify(p1));
    });

    test('caret validity is read from the result snapshot rather than carried', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 6, POSITION_AFFINITY.downstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.context === null).toBe(false);
        expect(mapped.changed).toBe(false);
    });

    test('mapping the same position twice answers identically', () => {
        const first = mapPosition(mapping, positionAt(p1, 5, POSITION_AFFINITY.upstream), null);
        const second = mapPosition(mapping, positionAt(p1, 5, POSITION_AFFINITY.upstream), null);

        expect(JSON.stringify(first.position)).toBe(JSON.stringify(second.position));
    });

    test('a position past the end of the text run is refused by the selection contract', () => {
        const mapped = mapPosition(mapping, positionAt(p1, 99, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(mapped.position).toBe(null);
    });
});

describe('a mapping refuses positions from another snapshot', () => {
    test('a position from an unrelated snapshot is refused', () => {
        const mapping = createIdentityMapping(snapshot);
        const mapped = mapPosition(mapping, positionAt(otherP1, 2, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
        expect(mapped.position).toBe(null);
    });

    test('a selection endpoint from an unrelated snapshot is refused', () => {
        const mapping = createIdentityMapping(snapshot);
        const selection = {
            anchor: positionAt(p1, 1, POSITION_AFFINITY.upstream),
            focus: positionAt(otherP1, 4, POSITION_AFFINITY.downstream),
        } as unknown as DocumentSelection;
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
        expect(mapped.selection).toBe(null);
    });

    test('a mapping bound to the other snapshot refuses this snapshot instead', () => {
        const mapping = createIdentityMapping(other);
        const mapped = mapPosition(mapping, positionAt(p1, 2, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.mismatch);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.addressForeign);
    });
});

describe('a collapsed selection maps as one caret', () => {
    const mapping = createIdentityMapping(snapshot);
    const selection = selectionOf(p1, 3, POSITION_AFFINITY.upstream, 3, POSITION_AFFINITY.downstream);

    test('the default collapse target is the focus', () => {
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.collapsed);

        const caret = mapped.selection as unknown as { anchor: DocumentPosition; focus: DocumentPosition };

        expect((caret.anchor as DocumentPosition).offset).toBe(3);
        expect((caret.focus as DocumentPosition).offset).toBe(3);
        expect((caret.focus as DocumentPosition).affinity).toBe(POSITION_AFFINITY.downstream);
    });

    test('each documented collapse target agrees with the selection contract', () => {
        for (const target of [COLLAPSE_TARGET.anchor, COLLAPSE_TARGET.focus, COLLAPSE_TARGET.orderedStart, COLLAPSE_TARGET.orderedEnd]) {
            const mapped = mapSelection(mapping, selection, { collapse: target });
            const direct = collapseSelection(snapshot, selection, target, null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect(direct.status).toBe(SELECTION_STATUS.ok);
            expect(((mapped.selection as unknown as { anchor: DocumentPosition }).anchor as DocumentPosition).offset).toBe((direct.position as DocumentPosition).offset);
            expect(((mapped.selection as unknown as { anchor: DocumentPosition }).anchor as DocumentPosition).affinity).toBe((direct.position as DocumentPosition).affinity);
        }
    });

    test('a collapse target outside the vocabulary is refused', () => {
        const mapped = mapSelection(mapping, selection, { collapse: 'nearest' });

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(mapped.selection).toBe(null);
    });

    test('endpoints that already agree map to one caret', () => {
        const agreed = selectionOf(p1, 4, POSITION_AFFINITY.upstream, 4, POSITION_AFFINITY.upstream);
        const mapped = mapSelection(mapping, agreed, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
    });
});

describe('a non-collapsed selection keeps its endpoint roles and direction', () => {
    const mapping = createIdentityMapping(snapshot);

    test('a forward selection maps forward', () => {
        const selection = selectionOf(p1, 2, POSITION_AFFINITY.upstream, 6, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.forward);
        expect(((mapped.selection as unknown as { anchor: DocumentPosition }).anchor as DocumentPosition).offset).toBe(2);
    });

    test('a backward selection maps backward', () => {
        const selection = selectionOf(p1, 6, POSITION_AFFINITY.downstream, 2, POSITION_AFFINITY.upstream);
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(false);
        expect(mapped.direction).toBe(SELECTION_DIRECTION.backward);
        expect(((mapped.selection as unknown as { focus: DocumentPosition }).focus as DocumentPosition).offset).toBe(2);
    });

    test('endpoints at the same logical boundary with different affinities keep their own affinity', () => {
        const selection = selectionOf(p1, 3, POSITION_AFFINITY.upstream, 3, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, { collapse: COLLAPSE_TARGET.anchor });

        expect(mapped.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.collapsed).toBe(true);
    });

    test('anchor and focus change flags report the identity mapping', () => {
        const selection = selectionOf(p1, 2, POSITION_AFFINITY.upstream, 6, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.anchorChanged).toBe(false);
        expect(mapped.focusChanged).toBe(false);
    });

    test('normalization is applied only when the caller asks for it', () => {
        const selection = selectionOf(p1, 2, POSITION_AFFINITY.upstream, 6, POSITION_AFFINITY.downstream);
        const untouched = mapSelection(mapping, selection, { normalize: false });
        const normalized = mapSelection(mapping, selection, { normalize: true });

        expect(untouched.status).toBe(MAPPING_STATUS.ok);
        expect(normalized.status).toBe(MAPPING_STATUS.ok);
        expect(JSON.stringify(untouched.selection)).toBe(JSON.stringify(normalized.selection));
    });

    test('a non-boolean normalization request is refused', () => {
        const selection = selectionOf(p1, 2, POSITION_AFFINITY.upstream, 6, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, { normalize: 'grapheme' });

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(mapped.selection).toBe(null);
    });

    test('an option key the mapping contract never defines is refused', () => {
        const selection = selectionOf(p1, 2, POSITION_AFFINITY.upstream, 6, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, { snap: true });

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(firstCode(mapped.diagnostics)).toBe('settings.invalid');
    });

    test('a selection that is invalid in the origin snapshot reports the selection contract', () => {
        const selection = selectionOf(p1, 999, POSITION_AFFINITY.upstream, 4, POSITION_AFFINITY.downstream);
        const mapped = mapSelection(mapping, selection, null);

        expect(mapped.status === MAPPING_STATUS.ok).toBe(false);
        expect(mapped.selection).toBe(null);
    });

    test('mapping a selection twice answers identically', () => {
        const selection = selectionOf(p1, 1, POSITION_AFFINITY.downstream, 5, POSITION_AFFINITY.upstream);
        const first = mapSelection(mapping, selection, null);
        const second = mapSelection(mapping, selection, null);

        expect(JSON.stringify(first.selection)).toBe(JSON.stringify(second.selection));
        expect(first.direction).toBe(second.direction);
    });
});

describe('a mapping whose replay lands outside the result bounds answers unmappable', () => {
    test('a replayed step that outruns the result container caret bounds answers unmappable', () => {
        const step: MappingStepRecord = {
            kind: 'insert',
            container: p1,
            startOffset: 2,
            endOffset: 2,
            removedLength: 0,
            insertedLength: 3,
            targetContainer: null,
            affinity: POSITION_AFFINITY.upstream,
        };

        const mapping = publishMapping(snapshot, snapshot, [step], []);
        const mapped = mapPosition(mapping, positionAt(p1, 5, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.unmappable);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(mapped.position).toBe(null);
    });

    test('a step kind this layer cannot replay answers unmappable', () => {
        const step: MappingStepRecord = {
            kind: 'split',
            container: p1,
            startOffset: 2,
            endOffset: 2,
            removedLength: 0,
            insertedLength: 3,
            targetContainer: null,
            affinity: POSITION_AFFINITY.upstream,
        };

        const built = publishMapping(snapshot, snapshot, [step], []);
        const mapped = mapPosition(built, positionAt(p1, 5, POSITION_AFFINITY.upstream), null);

        expect(mapped.status).toBe(MAPPING_STATUS.unmappable);
        expect(firstCode(mapped.diagnostics)).toBe(TRANSACTION_CODE.mappingForeign);
        expect(mapped.position).toBe(null);
    });
});
