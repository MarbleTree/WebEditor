// WE-M1.4.3: structural merging of adjacent paragraph blocks (`mergeBlocks`).
//
// The authorized scope is one adjacent pair under the same parent, proved compatible on the understood
// paragraph metadata, with the retired identity carrying no registry edge the retained identity lacks.
// This suite pins adjacency, the empty/non-empty combinations, identity preservation and retirement,
// reference safety, metadata incompatibility, unsupported attachments, inline boundary preservation,
// protected-content behaviour, and every out-of-scope pairing.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    MergeBlocksCommand,
    TransactionResult,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pA","type":"paragraph","content":[{"text":"ab"}]},' +
    '{"id":"pB","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"pEmptyA","type":"paragraph","content":[]},' +
    '{"id":"pNonEmpty","type":"paragraph","content":[{"text":"ef"}]},' +
    '{"id":"pNonEmpty2","type":"paragraph","content":[{"text":"gh"}]},' +
    '{"id":"pEmptyB","type":"paragraph","content":[]},' +
    '{"id":"pEmpty1","type":"paragraph","content":[]},' +
    '{"id":"pEmpty2","type":"paragraph","content":[]},' +
    '{"id":"pSame","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pSame2","type":"paragraph","content":[{"text":"ef"},{"text":"gh"}]},' +
    '{"id":"pWarn","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bogus"}]}]},' +
    '{"id":"pWarn2","type":"paragraph","content":[{"text":"cd","marks":["bold","italic"]}]},' +
    '{"id":"pCar","type":"paragraph","x":{"com.example.note":{"xml":"<note/>"}},"content":[{"text":"ab"}]},' +
    '{"id":"pCar2","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"text":"cd"}]},' +
    '{"id":"pOpq","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"}]},' +
    '{"id":"pFmtL","type":"paragraph","format":{"align":"left"},"content":[{"text":"ab"}]},' +
    '{"id":"pFmtR","type":"paragraph","format":{"align":"right"},"content":[{"text":"cd"}]},' +
    '{"id":"pStyleA","type":"paragraph","styleId":"Body","content":[{"text":"ab"}]},' +
    '{"id":"pStyleA2","type":"paragraph","styleId":"Body","content":[{"text":"cd"}]},' +
    '{"id":"pStyleB","type":"paragraph","styleId":"Aside","content":[{"text":"ab"}]},' +
    '{"id":"pStyleC","type":"paragraph","styleId":"Body","content":[{"text":"cd"}]},' +
    '{"id":"pJoinA","type":"paragraph","content":[{"text":"e"}]},' +
    '{"id":"pJoinB","type":"paragraph","content":[{"text":"\\u0301"}]}' +
    ']}],"styles":{"defaults":{},"items":{"Body":{"type":"paragraph","name":"Body","builtin":"normal"},"Aside":{"type":"paragraph","name":"Aside"}}}}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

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

function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(addressIn(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    return read.occurrences.map((occurrence) => occurrence.type + '|' + occurrence.text + '|' + occurrence.marks.length);
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function merge(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return {
        kind: 'mergeBlocks',
        first,
        second,
    } as unknown as MergeBlocksCommand;
}

function lookup(published: TransactionResult, id: string): string {
    if (published.snapshot === null) {
        return 'no-snapshot';
    }

    return findById(published.snapshot, id, null).status;
}

describe('mergeBlocks joins the immediate next sibling', () => {
    test('two adjacent compatible paragraphs merge into the first', () => {
        const result = applyTransaction(snapshot, [merge(address('pA'), address('pB'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'pA')).toStrictEqual(['text|ab|0', 'text|cd|0']);
    });

    test('the first paragraph keeps its authored identity', () => {
        const result = applyTransaction(snapshot, [merge(address('pA'), address('pB'))], null);

        expect(lookup(result, 'pA')).toBe('found');
        expect(runs(result.snapshot, 'pA')).toStrictEqual(['text|ab|0', 'text|cd|0']);
    });

    test('the retired identity is gone from the result snapshot', () => {
        const result = applyTransaction(snapshot, [merge(address('pA'), address('pB'))], null);

        expect(lookup(result, 'pB')).toBe('not-found');
    });

    test('an empty first paragraph absorbs the second', () => {
        const result = applyTransaction(snapshot, [merge(address('pEmptyA'), address('pNonEmpty'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pEmptyA')).toStrictEqual(['text|ef|0']);
        expect(lookup(result, 'pNonEmpty')).toBe('not-found');
    });

    test('a non-empty first paragraph absorbs an empty second', () => {
        const result = applyTransaction(snapshot, [merge(address('pNonEmpty2'), address('pEmptyB'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pNonEmpty2')).toStrictEqual(['text|gh|0']);
        expect(lookup(result, 'pEmptyB')).toBe('not-found');
    });

    test('two empty paragraphs merge into one empty paragraph', () => {
        const result = applyTransaction(snapshot, [merge(address('pEmpty1'), address('pEmpty2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pEmpty1')).toStrictEqual([]);
        expect(lookup(result, 'pEmpty2')).toBe('not-found');
    });

    test('no empty text run is manufactured for an empty result', () => {
        const result = applyTransaction(snapshot, [merge(address('pEmpty1'), address('pEmpty2'))], null);

        expect(runs(result.snapshot, 'pEmpty1').length).toBe(0);
    });
});

describe('mergeBlocks appends inline occurrences without normalization', () => {
    test('every run boundary of both paragraphs survives', () => {
        const result = applyTransaction(snapshot, [merge(address('pSame'), address('pSame2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pSame')).toStrictEqual(['text|ab|0', 'text|cd|0', 'text|ef|0', 'text|gh|0']);
    });

    test('adjacent runs with equal metadata are not coalesced', () => {
        const result = applyTransaction(snapshot, [merge(address('pSame'), address('pSame2'))], null);

        expect(runs(result.snapshot, 'pSame').length).toBe(4);
    });

    test('a zero-length barrier between the paragraphs survives the join', () => {
        const barrier = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"text","text":""}]},{"id":"p2","type":"paragraph","content":[{"type":"text","text":""},{"text":"cd"}]}]}]}');
        const result = applyTransaction(barrier, [merge(addressIn(barrier, 'p1'), addressIn(barrier, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|0', 'text||0', 'text||0', 'text|cd|0']);
    });
});

describe('mergeBlocks proves reference safety for the retired identity', () => {
    test('two paragraphs sharing one style reference merge', () => {
        const result = applyTransaction(snapshot, [merge(address('pStyleA'), address('pStyleA2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pStyleA')).toStrictEqual(['text|ab|0', 'text|cd|0']);
    });

    test('retiring a paragraph that resolves a style reference the survivor lacks refuses', () => {
        const result = applyTransaction(snapshot, [merge(address('pStyleB'), address('pStyleC'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('the origin document is untouched by the refusal', () => {
        const result = applyTransaction(snapshot, [merge(address('pStyleB'), address('pStyleC'))], null);

        expect(lookup(result, 'pStyleB')).toBe('no-snapshot');
        expect(findById(snapshot, 'pStyleB', null).status).toBe('found');
    });
});

describe('mergeBlocks refuses incompatible metadata instead of choosing a side', () => {
    test('differing paragraph alignment refuses', () => {
        const result = applyTransaction(snapshot, [merge(address('pFmtL'), address('pFmtR'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a paragraph carrying an extension carrier refuses rather than dropping it', () => {
        const result = applyTransaction(snapshot, [merge(address('pCar'), address('pCar2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('equivalent metadata on both sides is accepted', () => {
        const pair = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","format":{"align":"center"},"content":[{"text":"ab"}]},{"id":"p2","type":"paragraph","format":{"align":"center"},"content":[{"text":"cd"}]}]}]}');
        const result = applyTransaction(pair, [merge(addressIn(pair, 'p1'), addressIn(pair, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|ab|0', 'text|cd|0']);
    });
});

describe('mergeBlocks refuses to relocate opaque or unsupported inline content', () => {
    test('an opaque occurrence in the retired paragraph refuses', () => {
        const result = applyTransaction(snapshot, [merge(address('pPlain'), address('pOpq'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('protected and warning-bearing runs move whole and keep their marks', () => {
        const result = applyTransaction(snapshot, [merge(address('pWarn'), address('pWarn2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pWarn')).toStrictEqual(['text|ab|1', 'text|cd|2']);
    });
});

describe('mergeBlocks refuses every pairing outside its scope', () => {
    test('merging a paragraph with itself is refused', () => {
        const result = applyTransaction(snapshot, [merge(address('pA'), address('pA'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a reversed pair is refused rather than reordered', () => {
        const result = applyTransaction(snapshot, [merge(address('pB'), address('pA'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a non-adjacent pair is refused', () => {
        const result = applyTransaction(snapshot, [merge(address('pA'), address('pEmptyA'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a cross-parent pair is refused', () => {
        const nested = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pTop","type":"paragraph","content":[{"text":"ab"}]},{"id":"g1","type":"group","blocks":[{"id":"pInner","type":"paragraph","content":[{"text":"cd"}]}]}]}]}');
        const result = applyTransaction(nested, [merge(addressIn(nested, 'pTop'), addressIn(nested, 'pInner'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a heading is refused rather than restructured', () => {
        const headings = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"h1","type":"heading","level":1,"content":[{"text":"ab"}]},{"id":"h2","type":"heading","level":1,"content":[{"text":"cd"}]}]}]}');
        const result = applyTransaction(headings, [merge(addressIn(headings, 'h1'), addressIn(headings, 'h2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an address the origin snapshot does not carry is refused by command validation', () => {
        const fabricated: SnapshotAddress = {
            snapshotId: snapshot.identity,
            path: [
                { container: 'sections', index: 0 },
                { container: 'blocks', index: 99 },
            ],
        } as unknown as SnapshotAddress;
        const result = applyTransaction(snapshot, [merge(address('pA'), fabricated)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('mergeBlocks joins a grapheme cluster across the former boundary', () => {
    test('a combining mark at the start of the retired paragraph joins the survivor', () => {
        const result = applyTransaction(snapshot, [merge(address('pJoinA'), address('pJoinB'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pJoinA')).toStrictEqual(['text|e|0', 'text|' + '\u0301' + '|0']);
    });
});
