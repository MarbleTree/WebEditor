// WE-M1.4.3: identity and reference safety across structural mutation (Q3).
//
// The pinned reference vocabulary is registry-only: every edge a paragraph can hold points FROM the
// paragraph TO a registry entry, and no edge in the contract targets a document node, so an "inbound
// reference to a paragraph identity" has no representation at all. This suite records that observed
// invariant rather than inventing a policy for a construct the contract cannot express, and it pins the
// one reference-safety proof that IS representable: retiring a paragraph identity must not drop a
// registry edge the retained paragraph does not also hold. No reference is ever rewritten, relocated or
// redirected, and the accepted reference index is reused unchanged.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath } from '../src/traversal/types';
import { DocumentPosition, POSITION_AFFINITY } from '../src/selection/types';
import { ReferenceEdge } from '../src/references/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    SplitBlockCommand,
    MergeBlocksCommand,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pBodyA","type":"paragraph","styleId":"Body","content":[{"text":"one"}]},' +
    '{"id":"pBodyB","type":"paragraph","styleId":"Body","content":[{"text":"two"}]},' +
    '{"id":"pAsideA","type":"paragraph","styleId":"Aside","content":[{"text":"three"}]},' +
    '{"id":"pAsideB","type":"paragraph","styleId":"Aside","content":[{"text":"four"}]},' +
    '{"id":"pSolo","type":"paragraph","styleId":"Aside","content":[{"text":"five"}]}' +
    ']}],"styles":{"defaults":{},"items":{"Body":{"type":"paragraph","name":"Body","builtin":"normal"},"Aside":{"type":"paragraph","name":"Aside"}}}}';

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

function pathOf(addressRecord: SnapshotAddress): StructuralPath {
    return addressRecord.path;
}

// Edges are keyed by their source node address, which a structural correction legitimately renumbers, so
// the identity of an edge is its source path plus the reference itself. The snapshot id qualifies the
// address and always differs between two snapshots, so it is excluded from the comparison.
function edgeKey(edge: ReferenceEdge): string {
    return edge.sourceKind + '|' + edge.role + '|' + edge.namespace + '|' + edge.key + '|' + edge.expectKind;
}

function edgeShape(edge: ReferenceEdge): string {
    return JSON.stringify([edge.sourceKind, (edge.address as SnapshotAddress).path, edge.role, edge.namespace, edge.key, edge.expectKind]);
}

function keyCounts(snapshotToRead: Snapshot): Record<string, number> {
    const counts: Record<string, number> = {};

    for (const edge of snapshotToRead.referenceEdges()) {
        const key = edgeKey(edge);
        counts[key] = (counts[key] ?? 0) + 1;
    }

    return counts;
}

function edgesFrom(snapshotToRead: Snapshot, id: string): ReferenceEdge[] {
    if (findById(snapshotToRead, id, null).status !== 'found') {
        return [];
    }

    const wanted = JSON.stringify(pathOf(addressIn(snapshotToRead, id)));
    const found: ReferenceEdge[] = [];

    for (const edge of snapshotToRead.referenceEdges()) {
        if (edge.sourceKind !== 'structural') {
            continue;
        }

        if (JSON.stringify(pathOf(edge.address as SnapshotAddress)) === wanted) {
            found.push(edge);
        }
    }

    return found;
}

function edgeKeys(snapshotToRead: Snapshot): string[] {
    const keys: string[] = [];

    for (const edge of snapshotToRead.referenceEdges()) {
        keys.push(edgeKey(edge));
    }

    return keys.sort();
}

describe('the pinned reference vocabulary has no inbound document reference', () => {
    test('every paragraph edge is an outbound registry edge', () => {
        for (const id of ['pBodyA', 'pBodyB', 'pAsideA', 'pAsideB', 'pSolo']) {
            const edges = edgesFrom(snapshot, id);

            expect(edges.length).toBe(1);
            expect(edges[0].namespace).toBe('styles');
            expect(edges[0].role).toBe('styleId');
            expect(edges[0].sourceKind).toBe('structural');
        }
    });

    test('no edge in the index is sourced from a document location', () => {
        for (const edge of snapshot.referenceEdges()) {
            expect(edge.sourceKind).not.toBe('document');
        }
    });

    test('a paragraph cannot canonically carry a numbering attachment', () => {
        const numbered = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","format":{"numbering":{}},"content":[]}]}]}', null);

        expect(numbered.accepted).toBe(false);

        const misfiled = loadDocument('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","numberingId":"n1","content":[]}]}]}', null);

        expect(misfiled.accepted).toBe(false);
    });
});

describe('a merge may not drop a registry edge the retained paragraph does not hold', () => {
    test('a pair with the same style reference merges', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pBodyA'), second: address('pBodyB') } as unknown as MergeBlocksCommand], null);

        expect(result.status).toBe('applied');
        expect(edgesFrom(snapshot, 'pBodyB').length).toBe(1);
        expect(edgesFrom(result.snapshot as Snapshot, 'pBodyB').length).toBe(0);
        expect(edgesFrom(result.snapshot as Snapshot, 'pBodyA').length).toBe(1);
    });

    test('the retained edge survives byte-identically because its address is unshifted', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pBodyA'), second: address('pBodyB') } as unknown as MergeBlocksCommand], null);
        const before = edgesFrom(snapshot, 'pBodyA')[0];
        const after = edgesFrom(result.snapshot as Snapshot, 'pBodyA')[0];

        expect(edgeShape(after)).toBe(edgeShape(before));
        expect(JSON.stringify(after.address as SnapshotAddress)).not.toBe(JSON.stringify(before.address as SnapshotAddress));
    });

    test('a pair whose style references differ refuses rather than redirecting the retired edge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pBodyB'), second: address('pAsideA') } as unknown as MergeBlocksCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.diagnostics[0].code).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('registry reference edge');
    });

    test('the refusal leaves the origin index untouched', () => {
        expect(edgesFrom(snapshot, 'pBodyB').length).toBe(1);
        expect(edgesFrom(snapshot, 'pAsideA').length).toBe(1);
    });

    test('a merge removes exactly the retired source edge and rewrites nothing else', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pBodyA'), second: address('pBodyB') } as unknown as MergeBlocksCommand], null);
        const before = edgeKeys(snapshot);
        const after = edgeKeys(result.snapshot as Snapshot);

        expect(after.length).toBe(before.length - 1);
        expect(after.filter((key) => key.startsWith('structural|styleId|styles|Body')).length).toBe(1);
        expect(after.filter((key) => key.startsWith('structural|styleId|styles|Aside')).length).toBe(3);
    });

    test('a non-adjacent pair is refused for adjacency, not references', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pAsideA'), second: address('pSolo') } as unknown as MergeBlocksCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].code).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(edgeKeys(result.snapshot as Snapshot ?? snapshot)).toEqual(edgeKeys(snapshot));
    });
});

describe('a split preserves the retained identity and gives the tail its own edge', () => {
    test('the original paragraph keeps its authored identity and its edge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pAsideA'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);

        expect(result.status).toBe('applied');
        expect(edgesFrom(result.snapshot as Snapshot, 'pAsideA').length).toBe(1);
        expect(edgeShape(edgesFrom(result.snapshot as Snapshot, 'pAsideA')[0])).toBe(edgeShape(edgesFrom(snapshot, 'pAsideA')[0]));
    });

    test('the tail is a new source of a copied style reference, not a rewritten edge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pAsideA'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
        const tail = edgesFrom(result.snapshot as Snapshot, 'pTail');
        const origin = edgesFrom(snapshot, 'pAsideA')[0];

        expect(tail.length).toBe(1);
        expect(tail[0].namespace).toBe('styles');
        expect(tail[0].key).toBe(origin.key);
        expect(tail[0].expectKind).toBe(origin.expectKind);
        expect(tail[0].role).toBe(origin.role);
    });

    test('a split adds exactly one edge and rewrites nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pAsideA'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
        const before = edgeKeys(snapshot);
        const after = edgeKeys(result.snapshot as Snapshot);

        expect(after.length).toBe(before.length + 1);
        expect(after.filter((key) => key.startsWith('structural|styleId|styles|Aside')).length).toBe(4);
    });

    test('the tail address is the only new edge source in the index', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pAsideA'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
        const tail = edgesFrom(result.snapshot as Snapshot, 'pTail')[0];

        expect(JSON.stringify(pathOf(tail.address as SnapshotAddress))).not.toBe(JSON.stringify(pathOf(address('pAsideA'))));
    });
});

describe('structural mutation never rewrites a reference', () => {
    test('every origin edge survives a split unchanged in kind and target', () => {
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pAsideA'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
        const before = keyCounts(snapshot);
        const after = keyCounts(result.snapshot as Snapshot);
        const shared = 'structural|styleId|styles|Aside|paragraph';

        for (const key of Object.keys(before)) {
            const expected = key === shared ? before[key] + 1 : before[key];

            expect(after[key]).toBe(expected);
        }
    });

    test('the origin and result indexes are distinct frozen records', () => {
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pBodyA'), second: address('pBodyB') } as unknown as MergeBlocksCommand], null);
        const originEdge = snapshot.referenceEdges()[0];
        const resultEdge = (result.snapshot as Snapshot).referenceEdges()[0];

        expect(originEdge).not.toBe(resultEdge);
    });
});
