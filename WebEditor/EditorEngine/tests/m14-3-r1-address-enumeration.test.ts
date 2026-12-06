// WE-M1.4.3-R1 (F02): structural address enumeration terminates at its effective allowance.
//
// The inherited preflight counted a whole subtree before its caller compared the total with
// `maxAddressCorrections`, so an oversized subtree was still walked in full. The replacement counts
// against the allowance that is still unspent and stops the moment the next occurrence would exceed it,
// so enumeration visits at most `allowance + 1` ID-bearing occurrences whatever the real subtree size is,
// and it allocates no structural path and no correction record while counting.
//
// The refusal reason reports the number of occurrences actually visited. That is the permanent evidence:
// a refusal at a small allowance against a large subtree names a small count, which no full walk could
// produce. Timing measurements are not used as evidence here. TD-52 stays open for a compact correction
// representation; this checkpoint keeps the accepted representation.
//
// WE-M1.4.3-R1 (CP01): visiting occurrences is only half the bound. A traversal frame carries cursors into its
// own child containers, so a wide collection is reached one child at a time instead of being enqueued wholesale.
// The refusal therefore reports the whole record of work performed - occurrences visited, child entries inspected,
// traversal frames created and the most frames ever pending at once - and states that no correction record was
// materialized. Those figures, not timing, are the permanent evidence that child enumeration and temporary
// traversal allocation are bounded independently of the shape of the document.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { mapPosition } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath } from '../src/traversal/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    SplitBlockCommand,
    MergeBlocksCommand,
    TransactionResult,
    TransactionMapping,
    AddressCorrection,
} from '../src/transactions/types';
import { DocumentPosition, POSITION_AFFINITY } from '../src/selection/types';

function paragraph(id: string, text: string): string {
    return '{"id":"' + id + '","type":"paragraph","content":[{"text":"' + text + '"}]}';
}

// `count` sibling paragraphs after the split target, so the correction domain is exactly `count`.
function wideBody(count: number): string {
    const blocks: string[] = [paragraph('p1', 'abcdef')];

    for (let index = 2; index <= count + 1; index += 1) {
        blocks.push(paragraph('p' + index, 'ab'));
    }

    return blocks.join(',');
}

// One table occurrence whose subtree is far larger than any allowance under test. A table with `rows`
// rows of `cells` cells each contributes 1 table + rows + rows*cells cells + rows*cells paragraphs.
function tableBody(rows: number, cells: number): string {
    const columns: string[] = [];

    for (let column = 0; column < cells; column += 1) {
        columns.push('{"width":100}');
    }

    const rowsJson: string[] = [];

    for (let row = 1; row <= rows; row += 1) {
        const cellsJson: string[] = [];

        for (let cell = 1; cell <= cells; cell += 1) {
            cellsJson.push('{"id":"c' + row + '_' + cell + '","blocks":[' + paragraph('pc' + row + '_' + cell, 'c') + ']}');
        }

        rowsJson.push('{"id":"r' + row + '","cells":[' + cellsJson.join(',') + ']}');
    }

    return paragraph('p1', 'abcdef') + ',{"id":"t1","type":"table","columns":[' + columns.join(',') + '],"rows":[' + rowsJson.join(',') + ']},' + paragraph('pEnd', 'end');
}

// A chain of `depth` nested group blocks followed by one sibling, so the correction domain is depth + 2.
function deepBody(depth: number): string {
    let inner = paragraph('pLeaf', 'leaf');

    for (let level = depth; level >= 1; level -= 1) {
        inner = '{"id":"g' + level + '","type":"group","blocks":[' + inner + ']}';
    }

    return paragraph('p1', 'abcdef') + ',' + inner + ',' + paragraph('pEnd', 'end');
}

// Wide AND deep at once: every group level carries `width` sibling paragraphs plus one further nested group, so
// no allowance can be satisfied by draining one collection at a time, and the pending frames follow the path's
// depth rather than the widest collection.
function nestedWide(depth: number, width: number, prefix: string): string {
    const children: string[] = [];

    if (depth > 0) {
        children.push(nestedWide(depth - 1, width, prefix + 'a'));
    }

    for (let index = 1; index <= width; index += 1) {
        children.push(paragraph(prefix + 'p' + index, 'x'));
    }

    return '{"id":"' + prefix + 'g","type":"group","blocks":[' + children.join(',') + ']}';
}

function combinedBody(depth: number, width: number): string {
    return paragraph('p1', 'abcdef') + ',' + nestedWide(depth, width, 'r') + ',' + paragraph('pEnd', 'end');
}

function document(body: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + body + ']}]}';
}

function own(body: string): Snapshot {
    const loaded = loadDocument(document(body), null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const wide = own(wideBody(30));
const bigTable = own(tableBody(10, 3));
const deep = own(deepBody(8));
// Five group levels of five siblings each: 30 ID-bearing occurrences inside the group, one sibling after it.
const combined = own(combinedBody(4, 5));

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function split(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: POSITION_AFFINITY.downstream, newId } as unknown as SplitBlockCommand;
}

function merge(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function settings(maxAddressCorrections: number): unknown {
    return { limits: { maxAddressCorrections } };
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function refusalReason(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].message;
}

function corrections(mapping: TransactionMapping): AddressCorrection[] {
    return mapping.addressCorrections;
}

function pathJson(path: StructuralPath): string {
    return JSON.stringify(path);
}

describe('the correction allowance bounds the enumeration exactly', () => {
    test('splitting with thirty later siblings sits at the allowance', () => {
        const result = applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(30));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(corrections(result.mapping as TransactionMapping).length).toBe(30);
    });

    test('one occurrence beyond the allowance refuses', () => {
        const result = applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(29));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 30 ID-bearing occurrences');
        expect(result.mapping === null).toBe(true);
        expect(result.snapshot === null).toBe(true);
    });

    // The retired sibling is not corrected, so a merge of the first pair corrects the 29 that follow it.
    test('a merge sits at its own allowance', () => {
        const result = applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings(29));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(corrections(result.mapping as TransactionMapping).length).toBe(29);
    });

    test('the same merge one occurrence beyond refuses', () => {
        const result = applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings(28));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 29 ID-bearing occurrences');
        expect(result.mapping === null).toBe(true);
    });
});

describe('a small allowance against a large subtree stops inside that subtree', () => {
    // The table below holds 1 + 10 rows + 30 cells + 30 paragraphs = 71 ID-bearing occurrences, and a
    // further sibling follows it. A full walk would report 72; the bounded walk reports allowance + 1.
    test('an allowance of eight visits nine occurrences and stops', () => {
        const result = applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(8));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 9 ID-bearing occurrences');
        expect(result.mapping === null).toBe(true);
    });

    test('an allowance of one visits two occurrences and stops', () => {
        const result = applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(1));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 2 ID-bearing occurrences');
        expect(result.snapshot === null).toBe(true);
    });

    test('a deep nested chain stops at the same allowance', () => {
        // Eight nested groups plus the leaf paragraph plus one later sibling = 10 occurrences.
        const result = applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(5));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 6 ID-bearing occurrences');
        expect(result.mapping === null).toBe(true);
    });

    test('the same chain sits at its allowance and publishes every correction', () => {
        const result = applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(10));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(corrections(result.mapping as TransactionMapping).length).toBe(10);
    });
});

describe('wide sibling collections are charged one occurrence each', () => {
    test('a wide collection refuses at a tiny allowance without walking the rest', () => {
        const result = applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(3));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 4 ID-bearing occurrences');
        expect(result.mapping === null).toBe(true);
    });

    test('splitting a later paragraph charges only the shorter tail', () => {
        const result = applyTransaction(wide, [split(addressIn(wide, 'p16'), 2, 'pTail')], settings(15));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(corrections(result.mapping as TransactionMapping).length).toBe(15);
    });
});

describe('the refusal names every kind of work the bounded enumeration did', () => {
    // CP01: the visited count alone is insufficient evidence. A wide and deep shape is the case where an eager
    // traversal would allocate one pending frame per sibling at several levels at once, while the cursor-frame
    // traversal holds one frame per level of the current path.
    test('a wide and deep shape reports its own work and stops', () => {
        const result = applyTransaction(combined, [split(addressIn(combined, 'p1'), 2, 'pTail')], settings(6));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refusalReason(result)).toContain('visiting 7 ID-bearing occurrences');
        expect(refusalReason(result)).toContain('inspected 6 child entries');
        expect(refusalReason(result)).toContain('created 7 traversal frames');
        expect(refusalReason(result)).toContain('at most 6 pending at once');
        expect(result.mapping === null).toBe(true);
        expect(result.snapshot === null).toBe(true);
    });

    // The same shape at its full allowance: 30 occurrences inside the five group levels plus the one sibling after
    // them. Nothing about the accepted correction representation or its order changes.
    test('the same wide and deep shape sits at its allowance', () => {
        const at = applyTransaction(combined, [split(addressIn(combined, 'p1'), 2, 'pTail')], settings(31));
        const over = applyTransaction(combined, [split(addressIn(combined, 'p1'), 2, 'pTail')], settings(30));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(corrections(at.mapping as TransactionMapping).length).toBe(31);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(refusalReason(over)).toContain('visiting 31 ID-bearing occurrences');
    });

    // The width-independence claim, measured: thirty sibling paragraphs never become thirty pending frames, because
    // the outer sibling loop and each frame's cursor reach one child at a time.
    test('a thirty-wide sibling collection never holds more than one pending frame', () => {
        const result = applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(3));

        expect(refusalReason(result)).toContain('visiting 4 ID-bearing occurrences');
        expect(refusalReason(result)).toContain('inspected 0 child entries');
        expect(refusalReason(result)).toContain('created 4 traversal frames with at most 1 pending at once');
    });

    // A table subtree is the shape where an eager child push would enqueue every row and every cell: the pending
    // frames stay at the table's own depth (table, row, cell, paragraph) however many rows and cells exist.
    test('a wide table subtree keeps pending frames at its own depth', () => {
        const result = applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(8));

        expect(refusalReason(result)).toContain('visiting 9 ID-bearing occurrences');
        expect(refusalReason(result)).toContain('inspected 8 child entries');
        expect(refusalReason(result)).toContain('created 9 traversal frames with at most 4 pending at once');
    });

    // Child enumeration is bounded by the same allowance as occurrence processing: at an allowance of one the
    // traversal inspects exactly one child entry and creates exactly two frames, in a document holding 71.
    test('an allowance of one inspects one child entry in a 71-occurrence subtree', () => {
        const result = applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(1));

        expect(refusalReason(result)).toContain('visiting 2 ID-bearing occurrences');
        expect(refusalReason(result)).toContain('inspected 1 child entries and created 2 traversal frames with at most 2 pending at once');
    });

    // A merge runs the same preflight over the same collection, so the same bound and the same evidence apply.
    test('a merge refusal reports the same bounded work', () => {
        const result = applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings(28));

        expect(refusalReason(result)).toContain('visiting 29 ID-bearing occurrences');
        expect(refusalReason(result)).toContain('created 29 traversal frames with at most 1 pending at once');
    });

    // Nothing is materialized by a preflight that refuses: the enumeration allocates no structural path and no
    // correction record, and the published mapping is null, so the claim is stated and separately observed.
    test('no correction record is materialized by any bounded refusal', () => {
        const refusals = [
            applyTransaction(combined, [split(addressIn(combined, 'p1'), 2, 'pTail')], settings(6)),
            applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(3)),
            applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(8)),
            applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(5)),
            applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings(28)),
        ];

        for (const result of refusals) {
            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(refusalReason(result)).toContain('materialized 0 correction records');
            expect(result.mapping === null).toBe(true);
            expect(result.snapshot === null).toBe(true);
        }
    });
});

describe('a bounded refusal allocates nothing', () => {
    const wideBefore = wide.canonicalText().text;
    const bigBefore = bigTable.canonicalText().text;
    const deepBefore = deep.canonicalText().text;

    test('no correction record and no published result exist on any refusal', () => {
        const refusals = [
            applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTail')], settings(3)),
            applyTransaction(bigTable, [split(addressIn(bigTable, 'p1'), 2, 'pTail')], settings(8)),
            applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(5)),
            applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings(28)),
        ];

        for (const result of refusals) {
            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(result.snapshot === null).toBe(true);
            expect(result.mapping === null).toBe(true);
        }
    });

    test('every origin snapshot stays byte-identical across those refusals', () => {
        expect(wide.canonicalText().text).toBe(wideBefore);
        expect(bigTable.canonicalText().text).toBe(bigBefore);
        expect(deep.canonicalText().text).toBe(deepBefore);
    });
});

describe('the accepted correction representation and order survive', () => {
    test('corrections are published in document order with corrected addresses', () => {
        const result = applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(10));
        const published = result.snapshot as Snapshot;
        const mapping = result.mapping as TransactionMapping;
        const publishedPaths = corrections(mapping).map((correction) => pathJson(correction.origin.path));

        expect(publishedPaths.length).toBe(10);
        expect(publishedPaths[0]).toBe(pathJson(addressIn(deep, 'g1').path));
        expect(publishedPaths[1]).toBe(pathJson(addressIn(deep, 'g2').path));
        expect(publishedPaths[8]).toBe(pathJson(addressIn(deep, 'pLeaf').path));
        expect(publishedPaths[9]).toBe(pathJson(addressIn(deep, 'pEnd').path));

        for (const id of ['g1', 'g2', 'pLeaf', 'pEnd']) {
            const originPath = pathJson(addressIn(deep, id).path);

            expect(publishedPaths.some((candidate) => candidate === originPath)).toBe(true);
            expect(pathJson(addressIn(published, id).path)).not.toBe(originPath);
        }
    });

    test('a mapped caret still resolves through a corrected container', () => {
        const result = applyTransaction(deep, [split(addressIn(deep, 'p1'), 2, 'pTail')], settings(10));
        const published = result.snapshot as Snapshot;
        const mapped = mapPosition(result.mapping as TransactionMapping, { container: addressIn(deep, 'pEnd'), offset: 1, affinity: POSITION_AFFINITY.downstream } as unknown as DocumentPosition, null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mapped.status).toBe('ok');
        expect(mapped.position === null).toBe(false);
    });
});
