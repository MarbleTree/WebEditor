// WE-M1.4.6 (WP3, AD-I01, AD-I02): the complete mapping lifecycle, proved against independently specified
// results.
//
// Every expectation below is written out from the document the milestone describes: the canonical content of each
// affected container, the authored occurrence identities, the structural addresses on both sides of the mapping,
// the mapped caret and selection endpoints, and the refusal codes. The ordering assertions compare the published
// net correction list with the order the DOCUMENTED traversal visits the origin occurrences - the walker's own
// order, read out through the public walk - rather than with the engine's own ordering function, so the ordering
// rule is checked against the specification instead of against itself.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById, walk } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition, mapSelection } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, SELECTION_DIRECTION, SELECTION_STATUS } from '../src/selection/types';
import { MAPPING_STATUS, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionMapping, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// A document that carries every supported nesting the mapping layer has to relate: a marked paragraph, a list
// item holding two paragraphs, a blockquote holding a paragraph, a table whose cell holds two paragraphs, and
// two adjacent trailing paragraphs a merge can act on.
const heteroSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"l1","type":"list","items":[{"id":"li1","blocks":[' +
    '{"id":"pn","type":"paragraph","content":[{"text":"one"}]},' +
    '{"id":"pn2","type":"paragraph","content":[{"text":"two"}]}]}]},' +
    '{"id":"q1","type":"blockquote","quoteStyle":"accent","blocks":[{"id":"pq","type":"paragraph","content":[{"text":"q"}]}]},' +
    '{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[' +
    '{"id":"pc","type":"paragraph","content":[{"text":"cell"}]},' +
    '{"id":"pc2","type":"paragraph","content":[{"text":"c2"}]}]}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"end"}]},' +
    '{"id":"pTail","type":"paragraph","content":[{"text":"tail"}]}',
);

// An extension block that carries a blocks container and a list's items container at once. The accepted validator
// lets an `ext:` block do this, and the documented traversal visits `items` before `blocks`.
const extItemsSource = wrap(
    '{"id":"xX","type":"ext:vendor.panel","description":"panel","fallback":"panel",' +
    '"blocks":[{"id":"pX1","type":"paragraph","content":[{"text":"xx"}]},{"id":"pX2","type":"paragraph","content":[{"text":"x2"}]}],' +
    '"items":[{"id":"liX","blocks":[{"id":"pX3","type":"paragraph","content":[{"text":"xy"}]},{"id":"pX4","type":"paragraph","content":[{"text":"x4"}]}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"zz"}]}',
);

// The same shape with a table's rows container instead of a list's items container.
const extRowsSource = wrap(
    '{"id":"xY","type":"ext:vendor.panel","description":"panel","fallback":"panel",' +
    '"blocks":[{"id":"pY1","type":"paragraph","content":[{"text":"yy"}]},{"id":"pY2","type":"paragraph","content":[{"text":"y2"}]}],' +
    '"rows":[{"id":"rY","cells":[{"id":"cY","blocks":[{"id":"pY3","type":"paragraph","content":[{"text":"yz"}]},{"id":"pY4","type":"paragraph","content":[{"text":"y4"}]}]}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"zz"}]}',
);

const ID_BEARING_KINDS = ['section', 'block', 'list-item', 'table-row', 'table-cell'];

// The containers the documented traversal can name. A net correction may only ever name one of these.
const STRUCTURAL_CONTAINERS = ['sections', 'blocks', 'content', 'items', 'columns', 'rows', 'cells', 'marks'];

function fmt(steps: readonly { container: string; index: number }[]): string {
    return steps.map((step) => step.container + '[' + step.index + ']').join('.');
}

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the occurrence ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

/** The ID-bearing occurrences of a snapshot, in the order the documented traversal visits them. */
function traversalPaths(snapshot: Snapshot): string[] {
    const walked = walk(snapshot, null);
    const order: string[] = [];

    for (const node of walked.nodes) {
        if (ID_BEARING_KINDS.indexOf(node.kind) >= 0) {
            order.push(fmt(node.address.path));
        }
    }

    return order;
}

/** The authored id at each ID-bearing structural address of a snapshot, as the walker reports it. */
function authoredIds(snapshot: Snapshot): Record<string, string> {
    const walked = walk(snapshot, null);
    const ids: Record<string, string> = {};

    for (const node of walked.nodes) {
        if (ID_BEARING_KINDS.indexOf(node.kind) >= 0) {
            ids[fmt(node.address.path)] = node.contentId ?? '';
        }
    }

    return ids;
}

/** True when `candidate` appears in `order` as a subsequence, i.e. in the order `order` visits them. */
function followsOrder(order: string[], candidate: string[]): boolean {
    let cursor = 0;

    for (const path of candidate) {
        cursor = order.indexOf(path, cursor);

        if (cursor < 0) {
            return false;
        }

        cursor += 1;
    }

    return true;
}

function insertText(container: SnapshotAddress, offset: number, text: string): unknown {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text };
}

function splitBlock(container: SnapshotAddress, offset: number, newId: string): unknown {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId };
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): unknown {
    return { kind: 'mergeBlocks', first, second };
}

function setBold(container: SnapshotAddress, first: number, second: number): unknown {
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks: [{ type: 'bold' }],
    };
}

function positionAt(container: SnapshotAddress, offset: number, affinity: string): DocumentPosition {
    return { container, offset, affinity } as unknown as DocumentPosition;
}

function published(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a committed outcome must publish a snapshot');
    }

    return result.snapshot;
}

function mappingOf(result: TransactionResult): TransactionMapping {
    if (result.mapping === null || !isOwnedMapping(result.mapping)) {
        throw new Error('a committed outcome must publish an engine-owned mapping');
    }

    return result.mapping;
}

function originPaths(mapping: TransactionMapping): string[] {
    return mapping.addressCorrections.map((correction) => fmt(correction.origin.path));
}

function resultPaths(mapping: TransactionMapping): string[] {
    return mapping.addressCorrections.map((correction) => fmt(correction.result.path));
}

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

/** The logical text of the container named by `id` in a published snapshot. */
function textOf(snapshot: Snapshot, id: string): string {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found') {
        throw new Error('the container ' + id + ' must be in the published document');
    }

    const printed = JSON.parse(canonicalOf(snapshot));
    const node = findInJson(printed, id);

    if (node === null) {
        throw new Error('the container ' + id + ' must be in the canonical form');
    }

    const content = (node as { content?: unknown[] }).content ?? [];

    return content.map((item) => (item as { text?: string }).text ?? '').join('');
}

function findInJson(node: unknown, id: string): Record<string, unknown> | null {
    if (typeof node !== 'object' || node === null) {
        return null;
    }

    const record = node as Record<string, unknown>;

    if (record.id === id) {
        return record;
    }

    for (const key of ['sections', 'blocks', 'items', 'rows', 'cells', 'columns']) {
        const children = record[key];

        if (!Array.isArray(children)) {
            continue;
        }

        for (const child of children) {
            const found = findInJson(child, id);

            if (found !== null) {
                return found;
            }
        }
    }

    return null;
}

function mappedPosition(outcome: ReturnType<typeof mapPosition>): DocumentPosition {
    if (outcome.position === null) {
        throw new Error('the position must map: ' + outcome.status);
    }

    return outcome.position;
}

describe('WP3: the mapping relates origin coordinates to the final result', () => {
    const origin = own(heteroSource);

    test('a mixed transaction publishes its steps in execution order', () => {
        const result = applyTransaction(origin, [
            insertText(addressIn(origin, 'p1'), 2, 'X'),
            splitBlock(addressIn(origin, 'pn'), 1, 'newA'),
            setBold(addressIn(origin, 'pEnd'), 0, 3),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(3);

        const mapping = mappingOf(result);

        expect(mapping.steps.map((step) => step.kind)).toEqual(['insert', 'split', 'mark']);
        expect(mapping.originSnapshotId).toBe(origin.identity);
        expect(mapping.resultSnapshotId).toBe(published(result).identity);
    });

    test('the mixed transaction produces the independently specified document', () => {
        const result = applyTransaction(origin, [
            insertText(addressIn(origin, 'p1'), 2, 'X'),
            splitBlock(addressIn(origin, 'pn'), 1, 'newA'),
            setBold(addressIn(origin, 'pEnd'), 0, 3),
        ], null);
        const snapshot = published(result);

        expect(textOf(snapshot, 'p1')).toBe('abXcdef');
        expect(textOf(snapshot, 'pn')).toBe('o');
        expect(textOf(snapshot, 'newA')).toBe('ne');
        expect(textOf(snapshot, 'pn2')).toBe('two');
        expect(textOf(snapshot, 'pq')).toBe('q');
        expect(textOf(snapshot, 'pc')).toBe('cell');
        expect(textOf(snapshot, 'pc2')).toBe('c2');
        expect(textOf(snapshot, 'pEnd')).toBe('end');
        expect(textOf(snapshot, 'pTail')).toBe('tail');

        // The created tail sits immediately after the paragraph the command split.
        expect(fmt(addressIn(snapshot, 'newA').path)).toBe('sections[0].blocks[1].items[0].blocks[1]');
        expect(fmt(addressIn(snapshot, 'pn2').path)).toBe('sections[0].blocks[1].items[0].blocks[2]');
    });

    test('the mixed transaction publishes exactly the occurrence that moved, once', () => {
        const result = applyTransaction(origin, [
            insertText(addressIn(origin, 'p1'), 2, 'X'),
            splitBlock(addressIn(origin, 'pn'), 1, 'newA'),
            setBold(addressIn(origin, 'pEnd'), 0, 3),
        ], null);
        const mapping = mappingOf(result);

        expect(originPaths(mapping)).toEqual(['sections[0].blocks[1].items[0].blocks[1]']);
        expect(resultPaths(mapping)).toEqual(['sections[0].blocks[1].items[0].blocks[2]']);
    });

    test('an origin caret reaches the independently specified result caret', () => {
        const result = applyTransaction(origin, [
            insertText(addressIn(origin, 'p1'), 2, 'X'),
            splitBlock(addressIn(origin, 'pn'), 1, 'newA'),
            setBold(addressIn(origin, 'pEnd'), 0, 3),
        ], null);
        const mapping = mappingOf(result);
        const snapshot = published(result);

        // A caret past the inserted character shifts by the inserted character.
        const inP1 = mapPosition(mapping, positionAt(addressIn(origin, 'p1'), 3, 'downstream'), null);
        expect(inP1.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(inP1).offset).toBe(4);
        expect(fmt((mappedPosition(inP1).container as SnapshotAddress).path)).toBe(fmt(addressIn(snapshot, 'p1').path));

        // A caret at offset 2 of 'one' is past the split's offset 1, so it belongs to the created tail.
        const inPn = mapPosition(mapping, positionAt(addressIn(origin, 'pn'), 2, 'downstream'), null);
        expect(inPn.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(inPn).offset).toBe(1);
        expect(fmt((mappedPosition(inPn).container as SnapshotAddress).path)).toBe(fmt(addressIn(snapshot, 'newA').path));

        // A caret in the paragraph the split displaced keeps its offset and takes the corrected address.
        const inPn2 = mapPosition(mapping, positionAt(addressIn(origin, 'pn2'), 1, 'downstream'), null);
        expect(inPn2.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(inPn2).offset).toBe(1);
        expect(fmt((mappedPosition(inPn2).container as SnapshotAddress).path)).toBe(fmt(addressIn(snapshot, 'pn2').path));

        // A caret at the start of a paragraph only a mark command touched does not move at all.
        const inEnd = mapPosition(mapping, positionAt(addressIn(origin, 'pEnd'), 0, 'downstream'), null);
        expect(inEnd.status).toBe(MAPPING_STATUS.ok);
        expect(inEnd.changed).toBe(false);
        expect(mappedPosition(inEnd).offset).toBe(0);
    });

    test('a transaction that moves no occurrence publishes no corrections', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mappingOf(result).addressCorrections).toEqual([]);
    });
});

describe('WP3: multiple structural rebounds compose into one mapping', () => {
    const origin = own(heteroSource);

    const rebounded = applyTransaction(origin, [
        splitBlock(addressIn(origin, 'p1'), 2, 'pT'),
        splitBlock(addressIn(origin, 'pn'), 1, 'newA'),
        mergeBlocks(addressIn(origin, 'pEnd'), addressIn(origin, 'pTail')),
        insertText(addressIn(origin, 'pq'), 1, '?'),
    ], null);

    test('the four stages run in the supplied order and one mapping is published', () => {
        expect(rebounded.status).toBe(TRANSACTION_STATUS.applied);
        expect(rebounded.commandsApplied).toBe(4);
        expect(mappingOf(rebounded).steps.map((step) => step.kind)).toEqual(['split', 'split', 'merge', 'insert']);
    });

    test('the final document is the independently specified one', () => {
        const snapshot = published(rebounded);

        expect(textOf(snapshot, 'p1')).toBe('ab');
        expect(textOf(snapshot, 'pT')).toBe('cdef');
        expect(textOf(snapshot, 'pn')).toBe('o');
        expect(textOf(snapshot, 'newA')).toBe('ne');
        expect(textOf(snapshot, 'pn2')).toBe('two');
        expect(textOf(snapshot, 'pq')).toBe('q?');
        expect(textOf(snapshot, 'pc')).toBe('cell');
        expect(textOf(snapshot, 'pc2')).toBe('c2');
        expect(textOf(snapshot, 'pEnd')).toBe('endtail');
        expect(findById(snapshot, 'pTail', null).status).toBe('not-found');

        // The section-level split displaced every later block, and the merge removed one of them.
        expect(fmt(addressIn(snapshot, 'l1').path)).toBe('sections[0].blocks[2]');
        expect(fmt(addressIn(snapshot, 'q1').path)).toBe('sections[0].blocks[3]');
        expect(fmt(addressIn(snapshot, 't1').path)).toBe('sections[0].blocks[4]');
        expect(fmt(addressIn(snapshot, 'pEnd').path)).toBe('sections[0].blocks[5]');
    });

    test('a caret in an occurrence two earlier commands moved still maps', () => {
        const mapping = mappingOf(rebounded);
        const snapshot = published(rebounded);

        // Offset 2 of the origin 'klmn'-style caret: 'tail' begins at offset 3 of the merged paragraph.
        const inTail = mapPosition(mapping, positionAt(addressIn(origin, 'pTail'), 2, 'downstream'), null);
        expect(inTail.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(inTail).offset).toBe(5);
        expect(fmt((mappedPosition(inTail).container as SnapshotAddress).path)).toBe(fmt(addressIn(snapshot, 'pEnd').path));

        // A caret inside the table cell's second paragraph crosses the section-level rebound only.
        const inCell = mapPosition(mapping, positionAt(addressIn(origin, 'pc2'), 1, 'downstream'), null);
        expect(inCell.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(inCell).offset).toBe(1);
        expect(fmt((mappedPosition(inCell).container as SnapshotAddress).path)).toBe(fmt(addressIn(snapshot, 'pc2').path));
    });

    test('a later command naming a displaced origin address reaches the occurrence that address named', () => {
        const result = applyTransaction(origin, [
            splitBlock(addressIn(origin, 'p1'), 2, 'pT'),
            mergeBlocks(addressIn(origin, 'pEnd'), addressIn(origin, 'pTail')),
            insertText(addressIn(origin, 'pEnd'), 1, '!'),
        ], null);

        // The split displaced pEnd from blocks[4] to blocks[5]; the merge then retired pTail. The insert names the
        // ORIGIN address of pEnd, so it must land in pEnd - the raw index would name the table instead, which a
        // text insert cannot address. The offset is an origin coordinate, so it is bounded by the origin paragraph.
        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(3);
        expect(textOf(published(result), 'pEnd')).toBe('e!ndtail');
        expect(fmt(addressIn(published(result), 'pEnd').path)).toBe('sections[0].blocks[5]');
    });

    test('the published corrections follow the traversal order of the origin occurrences', () => {
        const mapping = mappingOf(rebounded);
        const order = traversalPaths(origin);

        expect(followsOrder(order, originPaths(mapping))).toBe(true);
        expect(originPaths(mapping).length).toBe(mapping.addressCorrections.length);
    });

    test('an ancestor occurrence is published before every occurrence below it', () => {
        const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'p1'), 2, 'pT')], null);

        expect(originPaths(mappingOf(result))).toEqual([
            'sections[0].blocks[1]',
            'sections[0].blocks[1].items[0]',
            'sections[0].blocks[1].items[0].blocks[0]',
            'sections[0].blocks[1].items[0].blocks[1]',
            'sections[0].blocks[2]',
            'sections[0].blocks[2].blocks[0]',
            'sections[0].blocks[3]',
            'sections[0].blocks[3].rows[0]',
            'sections[0].blocks[3].rows[0].cells[0]',
            'sections[0].blocks[3].rows[0].cells[0].blocks[0]',
            'sections[0].blocks[3].rows[0].cells[0].blocks[1]',
            'sections[0].blocks[4]',
            'sections[0].blocks[5]',
        ]);
    });
});

describe('WP3: created and retired occurrences own their provenance', () => {
    const origin = own(heteroSource);

    test('content a command created is never published as a net correction', () => {
        const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'pc'), 2, 'newC')], null);
        const mapping = mappingOf(result);

        expect(originPaths(mapping)).toEqual(['sections[0].blocks[3].rows[0].cells[0].blocks[1]']);

        const splitStep = mapping.steps[0];
        expect(splitStep.kind).toBe('split');
        expect(splitStep.targetContainer !== null && splitStep.targetContainer.snapshotId === published(result).identity).toBe(true);
    });

    test('content a command retired is never published as a surviving correction', () => {
        const result = applyTransaction(origin, [mergeBlocks(addressIn(origin, 'pEnd'), addressIn(origin, 'pTail'))], null);
        const mapping = mappingOf(result);

        expect(originPaths(mapping)).toEqual([]);

        const mergeStep = mapping.steps[0];
        expect(mergeStep.kind).toBe('merge');
        expect(mergeStep.targetContainer !== null && mergeStep.targetContainer.snapshotId === origin.identity).toBe(true);
        expect(fmt((mergeStep.targetContainer as SnapshotAddress).path)).toBe(fmt(addressIn(origin, 'pTail').path));
    });

    test('a retired occurrence maps into the surviving one', () => {
        const result = applyTransaction(origin, [mergeBlocks(addressIn(origin, 'pEnd'), addressIn(origin, 'pTail'))], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(origin, 'pTail'), 1, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.changed).toBe(true);
        expect(mappedPosition(outcome).offset).toBe(4);
        expect(fmt((mappedPosition(outcome).container as SnapshotAddress).path)).toBe(fmt(addressIn(published(result), 'pEnd').path));
    });

    test('each published correction names the same authored occurrence on both sides', () => {
        const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'p1'), 2, 'pT')], null);
        const mapping = mappingOf(result);
        const snapshot = published(result);

        const originIds = authoredIds(origin);
        const resultIds = authoredIds(snapshot);

        expect(mapping.addressCorrections.length).toBe(13);

        for (const correction of mapping.addressCorrections) {
            const before = originIds[fmt(correction.origin.path)];
            const after = resultIds[fmt(correction.result.path)];

            // The correction must relate one authored occurrence to itself, not two unrelated locations that
            // happen to share an index shape.
            expect(before !== undefined && before.length > 0).toBe(true);
            expect(after).toBe(before);
        }
    });
});

describe('WP3: the published ordering is the documented traversal order (AD-I02)', () => {
    test('a heterogeneous standard document publishes corrections in traversal order', () => {
        const origin = own(heteroSource);
        const result = applyTransaction(origin, [
            splitBlock(addressIn(origin, 'pn'), 1, 'newL'),
            splitBlock(addressIn(origin, 'pc'), 1, 'newT'),
        ], null);
        const mapping = mappingOf(result);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(originPaths(mapping)).toEqual([
            'sections[0].blocks[1].items[0].blocks[1]',
            'sections[0].blocks[3].rows[0].cells[0].blocks[1]',
        ]);
        expect(followsOrder(traversalPaths(origin), originPaths(mapping))).toBe(true);
    });

    test('an extension block carrying items and blocks publishes items corrections first', () => {
        const origin = own(extItemsSource);

        // The documented traversal visits a block's content, items, columns, rows and then blocks, so the list
        // item's paragraphs come before the extension block's own child paragraphs.
        expect(traversalPaths(origin)).toEqual([
            'sections[0]',
            'sections[0].blocks[0]',
            'sections[0].blocks[0].items[0]',
            'sections[0].blocks[0].items[0].blocks[0]',
            'sections[0].blocks[0].items[0].blocks[1]',
            'sections[0].blocks[0].blocks[0]',
            'sections[0].blocks[0].blocks[1]',
            'sections[0].blocks[1]',
        ]);

        const result = applyTransaction(origin, [
            splitBlock(addressIn(origin, 'pX3'), 1, 'newX1'),
            splitBlock(addressIn(origin, 'pX1'), 1, 'newX2'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(originPaths(mappingOf(result))).toEqual([
            'sections[0].blocks[0].items[0].blocks[1]',
            'sections[0].blocks[0].blocks[1]',
        ]);
    });

    test('an extension block carrying rows and blocks publishes rows corrections first', () => {
        const origin = own(extRowsSource);
        const result = applyTransaction(origin, [
            splitBlock(addressIn(origin, 'pY3'), 1, 'newY1'),
            splitBlock(addressIn(origin, 'pY1'), 1, 'newY2'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(originPaths(mappingOf(result))).toEqual([
            'sections[0].blocks[0].rows[0].cells[0].blocks[1]',
            'sections[0].blocks[0].blocks[1]',
        ]);
        expect(followsOrder(traversalPaths(origin), originPaths(mappingOf(result)))).toBe(true);
    });

    test('a net correction only ever names a structural occurrence', () => {
        const origin = own(heteroSource);
        const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'p1'), 2, 'pT')], null);
        const mapping = mappingOf(result);

        for (const correction of mapping.addressCorrections) {
            for (const step of correction.origin.path) {
                expect(STRUCTURAL_CONTAINERS.indexOf(step.container) >= 0).toBe(true);
            }

            for (const step of correction.result.path) {
                expect(STRUCTURAL_CONTAINERS.indexOf(step.container) >= 0).toBe(true);
            }
        }

        // Every correction resolves through the identity layer on both sides, so none of them names a registry
        // entry, a metadata field or a preserved payload location.
        expect(mapping.addressCorrections.length).toBe(13);
    });
});

describe('WP3: selection mapping keeps direction, affinity and collapse', () => {
    const origin = own(heteroSource);

    test('a forward selection keeps its roles and maps each endpoint separately', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const outcome = mapSelection(
            mappingOf(result),
            {
                anchor: { container: addressIn(origin, 'p1'), offset: 1, affinity: 'downstream' },
                focus: { container: addressIn(origin, 'p1'), offset: 4, affinity: 'downstream' },
            },
            null,
        );

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.direction).toBe(SELECTION_DIRECTION.forward);
        expect(outcome.collapsed).toBe(false);
        expect((outcome.selection as { anchor: DocumentPosition; focus: DocumentPosition }).anchor.offset).toBe(1);
        expect((outcome.selection as { anchor: DocumentPosition; focus: DocumentPosition }).focus.offset).toBe(5);
    });

    test('a backward selection keeps its anchor and focus roles across the mapping', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const outcome = mapSelection(
            mappingOf(result),
            {
                anchor: { container: addressIn(origin, 'p1'), offset: 4, affinity: 'downstream' },
                focus: { container: addressIn(origin, 'p1'), offset: 1, affinity: 'downstream' },
            },
            null,
        );

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.direction).toBe(SELECTION_DIRECTION.backward);
        expect((outcome.selection as { anchor: DocumentPosition }).anchor.offset).toBe(5);
        expect((outcome.selection as { focus: DocumentPosition }).focus.offset).toBe(1);
    });

    test('a selection whose endpoints cross a split keeps both endpoints in the right containers', () => {
        const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'p1'), 2, 'pT')], null);
        const outcome = mapSelection(
            mappingOf(result),
            {
                anchor: { container: addressIn(origin, 'p1'), offset: 1, affinity: 'downstream' },
                focus: { container: addressIn(origin, 'p1'), offset: 4, affinity: 'downstream' },
            },
            null,
        );
        const mapped = outcome.selection as { anchor: DocumentPosition; focus: DocumentPosition };

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(mapped.anchor.offset).toBe(1);
        expect(mapped.focus.offset).toBe(2);
        expect(fmt((mapped.anchor.container as SnapshotAddress).path)).toBe(fmt(addressIn(published(result), 'p1').path));
        expect(fmt((mapped.focus.container as SnapshotAddress).path)).toBe(fmt(addressIn(published(result), 'pT').path));
    });

    test('a logically collapsed selection maps to one caret', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const outcome = mapSelection(
            mappingOf(result),
            {
                anchor: { container: addressIn(origin, 'p1'), offset: 3, affinity: 'downstream' },
                focus: { container: addressIn(origin, 'p1'), offset: 3, affinity: 'upstream' },
            },
            null,
        );

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(outcome.direction).toBe(SELECTION_DIRECTION.collapsed);
        expect(outcome.collapsed).toBe(true);
        expect((outcome.selection as { anchor: DocumentPosition; focus: DocumentPosition }).anchor.offset).toBe(4);
        expect((outcome.selection as { anchor: DocumentPosition; focus: DocumentPosition }).focus.offset).toBe(4);
    });

    test('a caret at an insertion boundary follows its own affinity', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const mapping = mappingOf(result);

        // The character was inserted at offset 2. A caret sitting exactly there belongs to whichever side its
        // affinity names: downstream takes the inserted character, upstream stays before it.
        const downstream = mapPosition(mapping, positionAt(addressIn(origin, 'p1'), 2, 'downstream'), null);
        const upstream = mapPosition(mapping, positionAt(addressIn(origin, 'p1'), 2, 'upstream'), null);

        expect(downstream.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(downstream).offset).toBe(3);
        expect(upstream.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(upstream).offset).toBe(2);
    });

    test('an explicit affinity override relabels the mapped caret without replaying it', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const mapping = mappingOf(result);

        // The accepted contract: the option relabels the mapped caret after the replay completes, so the offset
        // still comes from the origin caret's own affinity.
        const outcome = mapPosition(mapping, positionAt(addressIn(origin, 'p1'), 2, 'downstream'), { affinity: 'upstream' });

        expect(outcome.status).toBe(MAPPING_STATUS.ok);
        expect(mappedPosition(outcome).offset).toBe(3);
        expect(mappedPosition(outcome).affinity).toBe('upstream');
        expect(outcome.changed).toBe(true);
    });

    test('an unsupported affinity override refuses rather than being ignored', () => {
        const result = applyTransaction(origin, [insertText(addressIn(origin, 'p1'), 2, 'X')], null);
        const outcome = mapPosition(mappingOf(result), positionAt(addressIn(origin, 'p1'), 2, 'downstream'), { affinity: 'sideways' });

        expect(outcome.status).toBe(MAPPING_STATUS.invalid);
        expect(outcome.position).toBeNull();
        expect(outcome.diagnostics[0].code).toBe(TRANSACTION_CODE.affinityInvalid);
    });
});

describe('WP3: the mapping is immutable and refuses anything it did not publish', () => {
    const origin = own(heteroSource);
    const result = applyTransaction(origin, [splitBlock(addressIn(origin, 'p1'), 2, 'pT')], null);
    const mapping = mappingOf(result);

    test('the published mapping records cannot be written through', () => {
        expect(Object.isFrozen(mapping.steps)).toBe(true);
        expect(Object.isFrozen(mapping.steps[0])).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections)).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0].origin.path)).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections[0].origin.path[0])).toBe(true);

        const corrections = mapping.addressCorrections as unknown as Record<string, unknown>[];

        expect(() => {
            corrections.splice(0, 1);
        }).toThrow();
    });

    test('a fabricated mapping record is refused', () => {
        const copy = { ...mapping };

        expect(isOwnedMapping(copy)).toBe(false);

        const outcome = mapPosition(copy, positionAt(addressIn(origin, 'p1'), 1, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.invalid);
        expect(outcome.diagnostics[0].code).toBe(TRANSACTION_CODE.mappingInvalid);
    });

    test('a mapping round-tripped through JSON is refused', () => {
        const revived = JSON.parse(JSON.stringify(mapping)) as Record<string, unknown>;

        expect(isOwnedMapping(revived)).toBe(false);

        const outcome = mapSelection(revived, {
            anchor: { container: addressIn(origin, 'p1'), offset: 1, affinity: 'downstream' },
            focus: { container: addressIn(origin, 'p1'), offset: 3, affinity: 'downstream' },
        }, null);

        expect(outcome.status).toBe(MAPPING_STATUS.invalid);
        expect(outcome.diagnostics[0].code).toBe(TRANSACTION_CODE.mappingInvalid);
    });

    test('a position belonging to another snapshot is refused rather than rebased', () => {
        const other = own(heteroSource);
        const outcome = mapPosition(mapping, positionAt(addressIn(other, 'p1'), 1, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.mismatch);
        expect(outcome.position).toBeNull();
        expect(outcome.diagnostics[0].code).toBe(TRANSACTION_CODE.addressForeign);
    });

    test('a position from the result side of the mapping is refused', () => {
        const outcome = mapPosition(mapping, positionAt(addressIn(published(result), 'pT'), 1, 'downstream'), null);

        expect(outcome.status).toBe(MAPPING_STATUS.mismatch);
        expect(outcome.position).toBeNull();
    });

    test('the origin snapshot is unchanged by the transaction and its mapping', () => {
        expect(canonicalOf(origin)).toBe(canonicalOf(own(heteroSource)));
    });
});
