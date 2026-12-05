// WE-M1.4.3: structural address corrections.
//
// A structural command moves whole siblings, so every ID-bearing address below the moved boundary has
// to be corrected while its logical offset survives (AD-04). The correction domain is exactly the ID-bearing
// kinds the traversal contract names, the enumeration is bounded before any correction record is
// allocated (AD-S06 preflight), and the published records are engine-owned copies rather than caller data.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { mapPosition } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath } from '../src/traversal/types';
import { DocumentPosition, POSITION_AFFINITY } from '../src/selection/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    SplitBlockCommand,
    MergeBlocksCommand,
    TransactionResult,
    TransactionOptions,
    TransactionMapping,
    AddressCorrection,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"gh"}]},' +
    '{"id":"pMergeA","type":"paragraph","content":[{"text":"ma"}]},' +
    '{"id":"pMergeB","type":"paragraph","content":[{"text":"mb"}]},' +
    '{"id":"l1","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[{"id":"li1","blocks":[{"id":"pNested","type":"paragraph","content":[{"text":"one"}]}]}]},' +
    '{"id":"q1","type":"blockquote","quoteStyle":"accent","blocks":[{"id":"pQuote","type":"paragraph","content":[{"text":"q"}]}]},' +
    '{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"pCell","type":"paragraph","content":[{"text":"c"}]}]}]}]},' +
    '{"id":"g1","type":"group","blocks":[{"id":"pGroup","type":"paragraph","content":[{"text":"g"}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"end"}]}' +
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

function pathOf(addressRecord: SnapshotAddress): StructuralPath {
    return addressRecord.path;
}

function correctionsOf(result: TransactionResult): AddressCorrection[] {
    if (result.status !== 'applied' || result.mapping === null) {
        throw new Error('a mapping is only published with an applied outcome: ' + result.status);
    }

    return (result.mapping as TransactionMapping).addressCorrections;
}

function corrected(mapping: TransactionMapping, id: string): SnapshotAddress | null {
    const wanted = JSON.stringify(pathOf(address(id)));

    for (const correction of mapping.addressCorrections) {
        if (JSON.stringify(pathOf(correction.origin)) === wanted) {
            return correction.result;
        }
    }

    return null;
}

function mappedOf(mapping: TransactionMapping, container: SnapshotAddress, offset: number): DocumentPosition {
    const mapped = mapPosition(mapping, { container, offset, affinity: POSITION_AFFINITY.downstream } as unknown as DocumentPosition, null);

    if (mapped.status !== 'ok' || mapped.position === null) {
        throw new Error('the corrected container must hold the mapped caret: ' + mapped.status);
    }

    return mapped.position as DocumentPosition;
}

const splitResult = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('p1'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], null);
const splitMapping = (splitResult.mapping as TransactionMapping);

const mergeResult = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pMergeA'), second: address('pMergeB') } as unknown as MergeBlocksCommand], null);
const mergeMapping = (mergeResult.mapping as TransactionMapping);

describe('a split corrects every ID-bearing address below the moved boundary', () => {
    test('the correction set covers each later sibling and every ID-bearing descendant', () => {
        expect(splitResult.status).toBe('applied');
        expect(splitMapping.addressCorrections.length).toBe(15);
    });

    test('a later sibling paragraph is corrected by one address step', () => {
        const correction = corrected(splitMapping, 'p2');

        expect(correction).not.toBe(null);
        expect(JSON.stringify(correction)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'p2')));
    });

    test('a list item and the paragraph inside it follow the corrected list', () => {
        for (const id of ['l1', 'li1', 'pNested']) {
            const correction = corrected(splitMapping, id);

            expect(correction).not.toBe(null);
            expect(JSON.stringify(correction)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, id)));
        }
    });

    test('a table row, a table cell and the paragraph inside them are all corrected', () => {
        for (const id of ['t1', 'r1', 'c1', 'pCell']) {
            const correction = corrected(splitMapping, id);

            expect(correction).not.toBe(null);
            expect(JSON.stringify(correction)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, id)));
        }
    });

    test('only the sibling index moves, so the ancestor steps of a nested address survive', () => {
        const correction = corrected(splitMapping, 'pCell');

        if (correction === null) {
            throw new Error('the corrected address must be published');
        }

        const originPath = pathOf(address('pCell'));

        expect(correction.path.length).toBe(originPath.length);

        let differing = 0;

        for (let index = 0; index < originPath.length; index += 1) {
            expect(correction.path[index].container).toBe(originPath[index].container);

            if (correction.path[index].index !== originPath[index].index) {
                differing += 1;
                expect(correction.path[index].index).toBe(originPath[index].index + 1);
            }
        }

        expect(differing).toBe(1);
    });

    test('the edited paragraph and the tail carry no correction of their own', () => {
        const edited = JSON.stringify(pathOf(address('p1')));

        for (const correction of splitMapping.addressCorrections) {
            expect(JSON.stringify(pathOf(correction.origin))).not.toBe(edited);
        }
    });

    test('splitting the last sibling moves nothing and publishes no correction', () => {
        const last = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('pEnd'), offset: 1, affinity: POSITION_AFFINITY.downstream, newId: 'pTail2' } as unknown as SplitBlockCommand], null);

        expect(last.status).toBe('applied');
        expect((last.mapping as TransactionMapping).addressCorrections.length).toBe(0);
    });
});

describe('a merge corrects the addresses after the retired paragraph', () => {
    test('every later ID-bearing address moves one index back', () => {
        expect(mergeResult.status).toBe('applied');
        expect(mergeMapping.addressCorrections.length).toBe(12);
    });

    test('the retired paragraph keeps no correction because it no longer exists', () => {
        const retired = JSON.stringify(pathOf(address('pMergeB')));

        for (const correction of mergeMapping.addressCorrections) {
            expect(JSON.stringify(pathOf(correction.origin))).not.toBe(retired);
        }

        expect(findById(splitResult.snapshot as Snapshot, 'pMergeB', null).status).not.toBe('not-found');
        expect(findById(mergeResult.snapshot as Snapshot, 'pMergeB', null).status).toBe('not-found');
    });

    test('a nested address below the retired pair follows its corrected ancestor', () => {
        for (const id of ['l1', 'li1', 'pNested', 't1', 'r1', 'c1', 'pCell']) {
            const correction = corrected(mergeMapping, id);

            expect(correction).not.toBe(null);
            expect(JSON.stringify(correction)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, id)));
        }
    });
});

describe('corrections preserve logical offsets', () => {
    test('a position in a corrected table cell keeps its offset and only its address moves', () => {
        const mapped = mappedOf(splitMapping, address('pCell'), 1);

        expect(mapped.offset).toBe(1);
        expect(JSON.stringify(mapped.container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pCell')));
    });

    test('a position in a corrected list item keeps its offset', () => {
        const mapped = mappedOf(splitMapping, address('pNested'), 2);

        expect(mapped.offset).toBe(2);
        expect(JSON.stringify(mapped.container)).toBe(JSON.stringify(addressIn(splitResult.snapshot as Snapshot, 'pNested')));
    });

    test('a position in the merged paragraph keeps its offset after the join', () => {
        const mapped = mappedOf(mergeMapping, address('pMergeB'), 1);

        expect(mapped.offset).toBe(3);
        expect(JSON.stringify(mapped.container)).toBe(JSON.stringify(addressIn(mergeResult.snapshot as Snapshot, 'pMergeA')));
    });
});

describe('the correction enumeration is bounded before any record is allocated', () => {
    test('an allowance exactly at the enumeration answers applied', () => {
        const options = { limits: { maxAddressCorrections: 15 } } as unknown as TransactionOptions;
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('p1'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], options);

        expect(result.status).toBe('applied');
        expect((result.mapping as TransactionMapping).addressCorrections.length).toBe(15);
    });

    test('an allowance one below the enumeration refuses with the budget code', () => {
        const options = { limits: { maxAddressCorrections: 14 } } as unknown as TransactionOptions;
        const result = applyTransaction(snapshot, [{ kind: 'splitBlock', container: address('p1'), offset: 2, affinity: POSITION_AFFINITY.downstream, newId: 'pTail' } as unknown as SplitBlockCommand], options);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.diagnostics[0].code).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('a merge is bounded by its own enumeration', () => {
        const options = { limits: { maxAddressCorrections: 11 } } as unknown as TransactionOptions;
        const result = applyTransaction(snapshot, [{ kind: 'mergeBlocks', first: address('pMergeA'), second: address('pMergeB') } as unknown as MergeBlocksCommand], options);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].code).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('the default allowance is the inherited one rather than a structural ceiling', () => {
        expect(splitMapping.addressCorrections.length).toBeLessThan(1024);
    });
});

describe('published correction records are engine-owned and immutable', () => {
    test('the correction list and every record in it are frozen', () => {
        expect(Object.isFrozen(splitMapping.addressCorrections)).toBe(true);
        expect(Object.isFrozen(splitMapping.addressCorrections[0])).toBe(true);
        expect(Object.isFrozen(splitMapping.addressCorrections[0].origin)).toBe(true);
        expect(Object.isFrozen(splitMapping.addressCorrections[0].result)).toBe(true);
    });

    test('the two halves of a correction name the two published snapshots', () => {
        const correction = splitMapping.addressCorrections[0];

        expect(correction.origin.snapshotId).toBe(snapshot.identity);
        expect(correction.result.snapshotId).toBe((splitResult.snapshot as Snapshot).identity);
    });

    test('correcting the same address twice answers identically', () => {
        const first = corrected(splitMapping, 'pCell');
        const second = corrected(splitMapping, 'pCell');

        expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    });
});
