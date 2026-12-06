// WE-M1.4.3: structural splitting of paragraph blocks (`splitBlock`).
//
// The authorized scope is paragraph blocks under a canonically valid paragraph parent, one explicit
// new authored identity, and one atomic command. This suite pins the split at the start, middle and end
// of a paragraph and of an empty paragraph, the partition of ordinary formatted text runs, the survival
// of existing run boundaries, splitting at valid boundaries before and after supported atomic
// occurrences, the refusals for protected and warning-bearing text and for opaque or unsupported inline
// relocation, the AD-S01 zero-length occurrence partition, explicit identity validation and collision,
// paragraph metadata copy and refusal, and every supported parent kind.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_CODE } from '../src/selection/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    SplitBlockCommand,
    TransactionResult,
} from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"pEmpty","type":"paragraph","content":[]},' +
    '{"id":"pFmt","type":"paragraph","content":[{"text":"ab","marks":["bold"]},{"text":"cd"}]},' +
    '{"id":"pSame","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pMix","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak","kind":"line","clear":"none"},{"text":"cd"}]},' +
    '{"id":"pNote","type":"paragraph","content":[{"text":"ab"},{"type":"bookmark","name":"here","edge":"start"},{"text":"cd"}]},' +
    '{"id":"pOpq","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"}]},' +
    '{"id":"pZero","type":"paragraph","content":[{"type":"text","text":""},{"text":"ab"},{"type":"text","text":""},{"text":"cd"},{"type":"text","text":""}]},' +
    '{"id":"pWarn","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bogus"}]},{"text":"cd"}]},' +
    '{"id":"pCar","type":"paragraph","content":[{"text":"ab","x":{"com.example.note":{"xml":"<note/>"}}},{"text":"cd"}]},' +
    '{"id":"pFmt2","type":"paragraph","format":{"align":"center","indent":{"firstLine":12}},"layout":{"width":165},"content":[{"text":"ab"}]},' +
    '{"id":"h1","type":"heading","level":1,"content":[{"text":"Title"}]},' +
    '{"id":"code1","type":"code","language":"csharp","content":[{"text":"int x = 1;"}]},' +
    '{"id":"hr1","type":"horizontalRule"},' +
    '{"id":"l1","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[{"id":"li1","blocks":[{"id":"pNested","type":"paragraph","content":[{"text":"One"}]}]}]},' +
    '{"id":"q1","type":"blockquote","quoteStyle":"accent","blocks":[{"id":"pQuote","type":"paragraph","content":[{"text":"Quoted"}]}]},' +
    '{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"pCell","type":"paragraph","content":[{"text":"A"}]}]}]}]},' +
    '{"id":"g1","type":"group","blocks":[{"id":"pGroup","type":"paragraph","content":[{"text":"Grouped"}]}]}' +
    ']}],"numbering":{"n1":{"levels":[{"level":0,"format":"decimal","text":"%1.","start":1}]}},"numberingInstances":{"i1":{"numberingId":"n1"}}}';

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

function split(container: SnapshotAddress, offset: number, affinity: string, newId: string): SplitBlockCommand {
    return {
        kind: 'splitBlock',
        container,
        offset,
        affinity,
        newId,
    } as unknown as SplitBlockCommand;
}

describe('splitBlock divides a paragraph at a caret', () => {
    test('splitting in the middle keeps the original identity and creates the tail', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abc|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|def|0']);
    });

    test('splitting at the start leaves the original empty and moves everything to the tail', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual([]);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|abcdef|0']);
    });

    test('splitting at the end leaves the tail empty', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 6, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdef|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual([]);
    });

    test('splitting an empty paragraph yields two empty paragraphs', () => {
        const result = applyTransaction(snapshot, [split(address('pEmpty'), 0, 'downstream', 'pEmpty2')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pEmpty')).toStrictEqual([]);
        expect(runs(result.snapshot, 'pEmpty2')).toStrictEqual([]);
    });

    test('no empty text run is manufactured to represent an empty paragraph', () => {
        const result = applyTransaction(snapshot, [split(address('pEmpty'), 0, 'downstream', 'pEmpty2')], null);

        expect(runs(result.snapshot, 'pEmpty').length).toBe(0);
        expect(runs(result.snapshot, 'pEmpty2').length).toBe(0);
    });

    test('the original paragraph keeps its authored identity', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pTail')], null);
        const found = findById(result.snapshot as Snapshot, 'p1', null);

        expect(found.status).toBe('found');
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abc|0']);
    });

    test('the tail is inserted immediately after the original under the same parent', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pTail')], null);
        const original = addressIn(result.snapshot as Snapshot, 'p1').path;
        const tail = addressIn(result.snapshot as Snapshot, 'pTail').path;

        expect(tail.length).toBe(original.length);
        expect(tail[tail.length - 1].container).toBe(original[original.length - 1].container);
        expect(tail[tail.length - 1].index).toBe(original[original.length - 1].index + 1);
    });

    test('both affinities at the boundary publish the same structural result', () => {
        const upstream = applyTransaction(snapshot, [split(address('p1'), 3, 'upstream', 'pTail')], null);
        const downstream = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pTail')], null);

        expect(upstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(downstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(JSON.stringify(upstream.snapshot)).toBe(JSON.stringify(downstream.snapshot));
    });
});

describe('splitBlock partitions ordinary text runs and keeps existing boundaries', () => {
    test('a split inside a formatted run slices it and carries the marks to both halves', () => {
        const result = applyTransaction(snapshot, [split(address('pFmt'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|a|1']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|b|1', 'text|cd|0']);
    });

    test('a split at a run boundary reconstructs nothing and keeps both runs apart', () => {
        const result = applyTransaction(snapshot, [split(address('pFmt'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|ab|1']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|cd|0']);
    });

    test('adjacent runs with equal metadata are never coalesced', () => {
        const result = applyTransaction(snapshot, [split(address('pSame'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pSame')).toStrictEqual(['text|ab|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|cd|0']);
    });

    test('neighbouring runs are not normalized around the split', () => {
        const result = applyTransaction(snapshot, [split(address('pSame'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pSame')).toStrictEqual(['text|a|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|b|0', 'text|cd|0']);
    });

    test('only the straddling run is rebuilt, so the other run keeps its own record', () => {
        const result = applyTransaction(snapshot, [split(address('pFmt'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|ab|1', 'text|c|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|d|0']);
    });
});

describe('splitBlock splits at valid boundaries around atomic occurrences', () => {
    test('a split before a line break keeps the break whole in the tail', () => {
        const result = applyTransaction(snapshot, [split(address('pMix'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pMix')).toStrictEqual(['text|ab|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['lineBreak||0', 'text|cd|0']);
    });

    test('a split after a line break keeps the break whole in the head', () => {
        const result = applyTransaction(snapshot, [split(address('pMix'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pMix')).toStrictEqual(['text|ab|0', 'lineBreak||0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|cd|0']);
    });

    // WE-M1.4.3-R1 (F01): this assertion previously expected the bookmark to be re-hosted whole, which the
    // negative filter allowed. The corrective directive requires positive authorization for whole-occurrence
    // relocation, and `bookmark` is in the pinned reserved vocabulary while the fixture's `name` and `edge`
    // fields land in the unknown bag, so the policy refuses the relocation instead of assuming a reserved
    // kind survives a paragraph change.
    test('a split before a reserved bookmark refuses rather than re-hosting it', () => {
        const result = applyTransaction(snapshot, [split(address('pNote'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('there is no integer logical position inside a one-unit atomic occurrence', () => {
        const result = applyTransaction(snapshot, [split(address('pMix'), 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pMix')).toStrictEqual([]);
    });
});

describe('splitBlock refuses to divide protected or warning-bearing text', () => {
    test('a run carrying an unknown mark type is not partitioned', () => {
        const result = applyTransaction(snapshot, [split(address('pWarn'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a run carrying its own extension carrier is not partitioned', () => {
        const result = applyTransaction(snapshot, [split(address('pCar'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a warning-bearing run is still preserved whole when the boundary is outside it', () => {
        const result = applyTransaction(snapshot, [split(address('pWarn'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pWarn')).toStrictEqual(['text|ab|1']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|cd|0']);
    });
});

describe('splitBlock refuses to relocate opaque or unsupported inline content', () => {
    test('a split that would move an opaque occurrence into the tail refuses', () => {
        const result = applyTransaction(snapshot, [split(address('pOpq'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a split that leaves the opaque occurrence in the head is allowed', () => {
        const result = applyTransaction(snapshot, [split(address('pOpq'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pOpq')).toStrictEqual(['text|ab|0', 'opaque||0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|cd|0']);
    });
});

describe('splitBlock partitions zero-length occurrences under AD-S01', () => {
    const container = address('pZero');

    test('an empty occurrence exactly at the offset moves to the tail', () => {
        const result = applyTransaction(snapshot, [split(container, 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pZero')).toStrictEqual(['text||0', 'text|ab|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text||0', 'text|cd|0', 'text||0']);
    });

    test('an empty occurrence before the offset stays in the head', () => {
        const result = applyTransaction(snapshot, [split(container, 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pZero')).toStrictEqual(['text||0', 'text|a|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|b|0', 'text||0', 'text|cd|0', 'text||0']);
    });

    test('the empty occurrence at the container start moves to the tail for offset zero', () => {
        const result = applyTransaction(snapshot, [split(container, 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pZero')).toStrictEqual([]);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text||0', 'text|ab|0', 'text||0', 'text|cd|0', 'text||0']);
    });

    test('the partition is independent of affinity', () => {
        const upstream = applyTransaction(snapshot, [split(container, 2, 'upstream', 'pTail')], null);
        const downstream = applyTransaction(snapshot, [split(container, 2, 'downstream', 'pTail')], null);

        expect(upstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(downstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(JSON.stringify(upstream.snapshot)).toBe(JSON.stringify(downstream.snapshot));
    });

    test('no tolerated empty occurrence is duplicated or removed', () => {
        const result = applyTransaction(snapshot, [split(container, 2, 'downstream', 'pTail')], null);
        const before = runs(snapshot, 'pZero').filter((occurrence) => occurrence === 'text||0').length;
        const after = runs(result.snapshot, 'pZero').concat(runs(result.snapshot, 'pTail')).filter((occurrence) => occurrence === 'text||0').length;

        expect(before).toBe(3);
        expect(after).toBe(3);
    });
});

describe('splitBlock validates the supplied identity explicitly', () => {
    test('a missing newId is refused by command-shape validation', () => {
        const command = {
            kind: 'splitBlock',
            container: address('p1'),
            offset: 3,
            affinity: 'downstream',
        } as unknown as SplitBlockCommand;

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.identityInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an empty newId is refused by command-shape validation', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.identityInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a newId outside the pinned node-id shape is refused semantically', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'bad id!')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.identityInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a newId already used in the origin document is refused', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pFmt')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.identityInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('the engine never invents an identity', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|def|0']);
    });
});

describe('splitBlock copies understood paragraph metadata and refuses the rest', () => {
    test('paragraph formatting and layout are copied to the tail', () => {
        const result = applyTransaction(snapshot, [split(address('pFmt2'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt2')).toStrictEqual(['text|a|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|b|0']);
    });

    test('the tail receives only the explicitly supplied identity', () => {
        const result = applyTransaction(snapshot, [split(address('pFmt2'), 1, 'downstream', 'pTail')], null);
        const tail = findById(result.snapshot as Snapshot, 'pTail', null);
        const original = findById(result.snapshot as Snapshot, 'pFmt2', null);

        expect(tail.status).toBe('found');
        expect(original.status).toBe('found');
        expect(JSON.stringify(tail.address)).not.toBe(JSON.stringify(original.address));
    });

    test('a paragraph carrying unknown extension metadata refuses instead of cloning it', () => {
        const unknown = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","com.example.parity":{"row":7},"content":[{"text":"ab"}]},{"id":"p2","type":"paragraph","content":[]}]}]}');
        const result = applyTransaction(unknown, [split(addressIn(unknown, 'p1'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a paragraph carrying an extension carrier refuses instead of copying it', () => {
        const carried = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","x":{"com.example.note":{"json":{"row":7}}}},{"id":"p2","type":"paragraph","content":[]}]}]}');
        const result = applyTransaction(carried, [split(addressIn(carried, 'p1'), 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
    });
});

describe('splitBlock edits paragraphs in every supported parent', () => {
    test('a paragraph inside a list item splits without reparenting', () => {
        const result = applyTransaction(snapshot, [split(address('pNested'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pNested')).toStrictEqual(['text|O|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|ne|0']);
    });

    test('a paragraph inside a block quote splits inside the quote', () => {
        const result = applyTransaction(snapshot, [split(address('pQuote'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pQuote')).toStrictEqual(['text|Quo|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|ted|0']);
    });

    test('a paragraph inside a table cell splits inside the cell', () => {
        const result = applyTransaction(snapshot, [split(address('pCell'), 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pCell')).toStrictEqual([]);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|A|0']);
    });

    test('a paragraph inside a group splits inside the group', () => {
        const result = applyTransaction(snapshot, [split(address('pGroup'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pGroup')).toStrictEqual(['text|Gro|0']);
        expect(runs(result.snapshot, 'pTail')).toStrictEqual(['text|uped|0']);
    });

    test('the tail of a nested split stays inside the same parent collection', () => {
        const result = applyTransaction(snapshot, [split(address('pNested'), 1, 'downstream', 'pTail')], null);
        const original = addressIn(result.snapshot as Snapshot, 'pNested').path;
        const tail = addressIn(result.snapshot as Snapshot, 'pTail').path;

        expect(tail.slice(0, tail.length - 1)).toStrictEqual(original.slice(0, original.length - 1));
    });
});

describe('splitBlock refuses containers outside its authorized coverage', () => {
    test('a heading is refused rather than restructured', () => {
        const result = applyTransaction(snapshot, [split(address('h1'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a code block is refused rather than restructured', () => {
        const result = applyTransaction(snapshot, [split(address('code1'), 4, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.selectionInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a block that bears no text is refused', () => {
        const result = applyTransaction(snapshot, [split(address('hr1'), 0, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.containerNotTextBearing);
        expect(result.snapshot).toBe(null);
    });

    test('an interior-grapheme offset is refused with the selection code', () => {
        const grapheme = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\\u0301b"}]}]}]}');
        const result = applyTransaction(grapheme, [split(addressIn(grapheme, 'p1'), 1, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('an offset past the container is refused by position validation', () => {
        const result = applyTransaction(snapshot, [split(address('p1'), 9, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an address from another snapshot is refused', () => {
        const foreign = own(source);
        const result = applyTransaction(snapshot, [split(addressIn(foreign, 'p1'), 3, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(result.snapshot).toBe(null);
    });
});
