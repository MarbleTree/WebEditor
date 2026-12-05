// WE-M1.4.2: text insertion.
//
// insertText is the first primitive the transaction layer executes. This suite pins the authorized
// scope: paragraph, heading and code containers, container-relative code-point offsets, grapheme
// boundary validation, formatting inheritance resolved from the accepted affinity and insertion
// context, local run normalization, and the refusals for everything outside the scope. Nothing here
// reaches the DOM, and every changed result is proved by reading the published snapshot back.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';
import { SELECTION_CODE } from '../src/selection/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"pEmpty","type":"paragraph","content":[]},' +
    '{"id":"pFmt","type":"paragraph","content":[{"text":"ab","marks":["bold"]},{"text":"cd"}]},' +
    '{"id":"pSame","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pMix","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak","kind":"line","clear":"none"},{"text":"cd"}]},' +
    '{"id":"pNote","type":"paragraph","content":[{"text":"ab"},{"type":"bookmark","name":"here","edge":"start"},{"text":"cd"}]},' +
    '{"id":"pOpq","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"}]},' +
    '{"id":"h1","type":"heading","level":1,"content":[{"text":"Title"}]},' +
    '{"id":"code1","type":"code","language":"csharp","content":[{"text":"int x = 1;"},{"text":"int y = 2;"}]},' +
    '{"id":"hr1","type":"horizontalRule"},' +
    '{"id":"l1","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[{"id":"li1","blocks":[{"id":"pNested","type":"paragraph","content":[{"text":"One"}]}]}]},' +
    '{"id":"q1","type":"blockquote","quoteStyle":"accent","quoteCitation":"Someone","blocks":[{"id":"pQuote","type":"paragraph","content":[{"text":"Quoted"}]}]},' +
    '{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"pCell","type":"paragraph","content":[{"text":"A"}]}]}]}]},' +
    '{"id":"g1","type":"group","name":"intro","blocks":[{"id":"pGroup","type":"paragraph","content":[{"text":"Grouped"}]}]}' +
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

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function changed(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    return result.snapshot;
}

function insertText(container: SnapshotAddress, offset: number, affinity: string, text: string): InsertTextCommand {
    return {
        kind: 'insertText',
        container,
        offset,
        affinity,
        text,
    } as unknown as InsertTextCommand;
}

function runs(published: Snapshot | null, id: string): string[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const read = published.inlineContentOf(address(published, id));

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    return read.occurrences.map((occurrence) => occurrence.type + '|' + occurrence.text + '|' + occurrence.marks.length);
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('insertText executes inside a paragraph', () => {
    test('an empty paragraph gains one text run', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pEmpty'), 0, 'downstream', 'seed')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(runs(result.snapshot, 'pEmpty')).toStrictEqual(['text|seed|0']);
    });

    test('insertion at the container start keeps the tail intact', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 0, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|XYabcdef|0']);
    });

    test('insertion at the container end keeps the head intact', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 6, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcdefXY|0']);
    });

    test('insertion inside a text run splits it and keeps both halves', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 3, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'p1')).toStrictEqual(['text|abcXYdef|0']);
    });

    test('insertion at a run boundary with equivalent metadata merges the runs', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pSame'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pSame')).toStrictEqual(['text|abXYcd|0']);
    });

    test('insertion at a run boundary with different formatting keeps the runs apart', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pFmt'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|ab|1', 'text|XYcd|0']);
    });

    test('downstream affinity inherits the formatting of the run after the caret', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pFmt'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')[1]).toBe('text|XYcd|0');
    });

    test('upstream affinity inherits the formatting of the run before the caret', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pFmt'), 2, 'upstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pFmt')).toStrictEqual(['text|abXY|1', 'text|cd|0']);
    });

    test('a caret strictly inside a run inherits that run for either affinity', () => {
        const downstream = applyTransaction(snapshot, [insertText(address(snapshot, 'pFmt'), 1, 'downstream', 'XY')], null);
        const upstream = applyTransaction(snapshot, [insertText(address(snapshot, 'pFmt'), 1, 'upstream', 'XY')], null);

        expect(downstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(upstream.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(downstream.snapshot, 'pFmt')).toStrictEqual(['text|aXYb|1', 'text|cd|0']);
        expect(runs(upstream.snapshot, 'pFmt')).toStrictEqual(['text|aXYb|1', 'text|cd|0']);
    });

    test('inserted text carries no typing mark of its own', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 3, 'downstream', 'XY')], null);

        const read = changed(result).inlineContentOf(address(changed(result), 'p1'));

        expect(read.status).toBe('found');
        expect(read.occurrences.length).toBe(1);
        expect(read.occurrences[0].marks).toStrictEqual([]);
    });
});

describe('insertText executes inside the other authorized containers', () => {
    test('a heading container accepts insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'h1'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'h1')).toStrictEqual(['text|TiXYtle|0']);
    });

    test('a code container accepts insertion inside one of its runs', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'code1'), 4, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'code1')).toStrictEqual(['text|int XYx = 1;int y = 2;|0']);
    });

    test('a code container accepts insertion at the seam between its runs', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'code1'), 11, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'code1')).toStrictEqual(['text|int x = 1;iXYnt y = 2;|0']);
    });

    test('a paragraph nested in a list item accepts insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pNested'), 1, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pNested')).toStrictEqual(['text|OXne|0']);
    });

    test('a paragraph nested in a block quote accepts insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pQuote'), 6, 'downstream', '!')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pQuote')).toStrictEqual(['text|Quoted!|0']);
    });

    test('a paragraph nested in a table cell accepts insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pCell'), 0, 'downstream', 'Z')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pCell')).toStrictEqual(['text|ZA|0']);
    });

    test('a paragraph nested in a group accepts insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pGroup'), 3, 'downstream', '-')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(result.snapshot, 'pGroup')).toStrictEqual(['text|Gro-uped|0']);
    });

    test('the container the command names keeps its authored identity', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 3, 'downstream', 'XY')], null);
        const found = findById(changed(result), 'p1', null);

        expect(found.status).toBe('found');
        expect(runs(changed(result), 'p1')).toStrictEqual(['text|abcXYdef|0']);
    });
});

describe('insertText refuses outside its authorized scope', () => {
    test('a container that bears no text is refused', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'hr1'), 0, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.containerNotTextBearing);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('a container that is not a block is refused', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 's1'), 0, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.snapshot).toBe(null);
    });

    test('an offset past the container is refused', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 7, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a negative offset is refused', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), -1, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an address from another snapshot is refused', () => {
        const foreign = own(source);
        const foreignAddress = address(foreign, 'p1');

        const result = applyTransaction(snapshot, [insertText(foreignAddress, 1, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(result.snapshot).toBe(null);
    });

    test('an interior-grapheme offset is refused', () => {
        const grapheme = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\u0301b"}]}]}]}');

        const result = applyTransaction(grapheme, [insertText(address(grapheme, 'p1'), 1, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });
});

describe('empty inserted text produces no change', () => {
    test('inserting an empty string keeps the original snapshot identity', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 3, 'downstream', '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('inserting an empty string into an empty paragraph keeps the original snapshot identity', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pEmpty'), 0, 'downstream', '')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });
});

describe('insertion preserves unrelated content', () => {
    test('a paragraph beside the edited one is untouched', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'p1'), 3, 'downstream', 'XY')], null);

        expect(runs(changed(result), 'pFmt')).toStrictEqual(runs(snapshot, 'pFmt'));
        expect(runs(changed(result), 'pMix')).toStrictEqual(runs(snapshot, 'pMix'));
        expect(runs(changed(result), 'pNote')).toStrictEqual(runs(snapshot, 'pNote'));
        expect(runs(changed(result), 'pOpq')).toStrictEqual(runs(snapshot, 'pOpq'));        expect(runs(changed(result), 'pNote')).toStrictEqual(runs(snapshot, 'pNote'));
    });

    test('an atomic occurrence beside the caret survives insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pNote'), 2, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pNote')).toStrictEqual(['text|abX|0', 'bookmark||0', 'text|cd|0']);
    });

    test('an opaque occurrence beside the caret survives insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pOpq'), 2, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pOpq')).toStrictEqual(['text|abX|0', 'opaque||0', 'text|cd|0']);
    });

    test('a line break inside the container survives insertion', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pMix'), 2, 'downstream', 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pMix')).toStrictEqual(['text|abX|0', 'lineBreak||0', 'text|cd|0']);
    });
});
