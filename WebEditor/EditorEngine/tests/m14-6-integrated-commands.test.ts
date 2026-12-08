// WE-M1.4.6 (WP2, AD-I01): the seven authorized commands, singly and in supported mixed transactions, proved
// against independently specified results.
//
// Every expectation below is written out from the document the directive describes: the canonical content of each
// affected container, the logical text, the formatting, the authored occurrence identities, the structural addresses,
// the mapping steps and net corrections, the refusal codes, and the content that must not have changed. Comparing a
// multi-command transaction with the engine's own single-command resolution would only prove the two paths agree, so
// it is not used as an oracle here.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById, walk } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    ClearMarksCommand,
    DeleteSelectionCommand,
    InsertTextCommand,
    MergeBlocksCommand,
    ReplaceSelectionCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// A document that carries every supported nesting the transaction layer has to reach: a marked paragraph, a list
// item's paragraph, a blockquote's paragraph, a table cell's paragraph, and a trailing paragraph.
const richSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":["bold"]}]},' +
    '{"id":"l1","type":"list","items":[{"id":"li1","blocks":[{"id":"pn","type":"paragraph","content":[{"text":"one"}]}]}]},' +
    '{"id":"q1","type":"blockquote","quoteStyle":"accent","blocks":[{"id":"pq","type":"paragraph","content":[{"text":"q"}]}]},' +
    '{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"pc","type":"paragraph","content":[{"text":"cell"}]}]}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"end"}]}',
);

// Four adjacent paragraphs, so a split, a second split and a merge all act on supported neighbours.
const chainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"kl"}]},' +
    '{"id":"p4","type":"paragraph","content":[{"text":"mn"}]}',
);

// A paragraph whose second run carries a revision-family mark, so the shared protection policy protects it.
const guardedSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"comment"}]}]},' +
    '{"id":"pEnd","type":"paragraph","content":[{"text":"end"}]}',
);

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
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(container: SnapshotAddress, offset: number, text: string, affinity: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity, text } as unknown as InsertTextCommand;
}

function splitBlock(container: SnapshotAddress, offset: number, affinity: string, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity, newId } as unknown as SplitBlockCommand;
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function deleteSelection(container: SnapshotAddress, first: number, second: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function replaceSelection(container: SnapshotAddress, first: number, second: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        text,
    } as unknown as ReplaceSelectionCommand;
}

function markRecord(type: string, value?: unknown): Record<string, unknown> {
    return value === undefined ? { type } : { type, value };
}

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
        marks,
    } as unknown as ClearMarksCommand;
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/** The snapshot a changed outcome published, narrowed for the assertions that need a live snapshot. */
function publishedSnapshot(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    return result.snapshot;
}

/** The canonical form of a published snapshot, exactly as the engine's own writer prints it. */
function canonicalOf(published: Snapshot | null): string {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const printed = published.canonicalText();

    if (!printed.ok) {
        throw new Error('the result must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

/**
 * The container's inline collection as { text, marks } pairs read out of the canonical form. A mark is rendered as a
 * compact label - a bare kind on its own, or `kind:payload` when the canonical writer carries a value - so an
 * expectation states the formatting the document is supposed to have without depending on field order.
 */
function runsOf(published: Snapshot | null, id: string): { text: string; marks: string[] }[] {
    const block = findNode(JSON.parse(canonicalOf(published)), id);

    if (block === null) {
        throw new Error('the container ' + id + ' is not in the published document');
    }

    return ((block as { content?: unknown[] }).content ?? []).map((item) => {
        const inline = item as { text?: string; marks?: unknown[] };

        return {
            text: inline.text ?? '',
            marks: (inline.marks ?? []).map((mark) => {
                if (typeof mark === 'string') {
                    return mark;
                }

                const record = mark as { type?: string; value?: unknown };

                return record.type + (record.value === undefined ? '' : ':' + JSON.stringify(record.value));
            }),
        };
    });
}

/**
 * The node with the given authored id anywhere in a canonical document. The search follows every child container the
 * supported vocabulary allows - a section's blocks, a list's items, a blockquote's or group's blocks, a table's rows
 * and cells - so a nested paragraph can be asserted by the id the document authored it with.
 */
function findNode(document: unknown, id: string): Record<string, unknown> | null {
    const visit = (node: unknown): Record<string, unknown> | null => {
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
                const found = visit(child);

                if (found !== null) {
                    return found;
                }
            }
        }

        return null;
    };

    return visit(document);
}

function textOf(published: Snapshot | null, id: string): string {
    return runsOf(published, id).reduce((text, run) => text + run.text, '');
}

/** The authored identities of every ID-bearing occurrence, in canonical traversal order. */
function idsIn(published: Snapshot | null): string[] {
    const walked = walk(published ?? (() => {
        throw new Error('a changed outcome must publish a snapshot');
    })(), null);

    if (!walked.ok) {
        throw new Error('the result must traverse: ' + JSON.stringify(walked.diagnostics));
    }

    const ids: string[] = [];

    for (const node of walked.nodes) {
        if (node.contentId !== '') {
            ids.push(node.contentId);
        }
    }

    return ids;
}

/** The structural address path the engine reports for an authored id. */
function pathOf(published: Snapshot | null, id: string): string {
    const found = findById(published ?? (() => {
        throw new Error('a changed outcome must publish a snapshot');
    })(), id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the id ' + id + ' must resolve in the result: ' + found.status);
    }

    return found.address.path.map((step) => step.container + '[' + step.index + ']').join('/');
}

/** A compact view of the published mapping, so an expectation states the transformations it expects to see. */
function ledger(result: TransactionResult): { kind: string; start: number; end: number; removed: number; inserted: number; target: string | null }[] {
    if (result.mapping === null) {
        throw new Error('a changed outcome must publish a mapping');
    }

    return result.mapping.steps.map((step) => ({
        kind: step.kind,
        start: step.startOffset,
        end: step.endOffset,
        removed: step.removedLength,
        inserted: step.insertedLength,
        target: step.targetContainer === null ? null : step.targetContainer.path.map((s) => s.container + '[' + s.index + ']').join('/'),
    }));
}

/** The net address corrections the mapping owns, as origin index -> result index within the section's block list. */
function corrections(result: TransactionResult): { origin: number; result: number }[] {
    if (result.mapping === null) {
        throw new Error('a changed outcome must publish a mapping');
    }

    return result.mapping.addressCorrections.map((correction) => ({
        origin: correction.origin.path[correction.origin.path.length - 1].index,
        result: correction.result.path[correction.result.path.length - 1].index,
    }));
}

const rich = own(richSource);
const chain = own(chainSource);

describe('each authorized command against an independently specified result', () => {
    test('insertText inserts a grapheme cluster and leaves every other container alone', () => {
        const before = canonicalOf(rich);
        const result = applyTransaction(rich, [insertText(addressIn(rich, 'p1'), 1, '\u{1F601}', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(codes(result)).toEqual([]);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a\u{1F601}b', marks: [] },
            { text: 'cd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('a\u{1F601}bcd');
        // The step counts the emoji as one grapheme cluster, at the coordinate the command supplied.
        expect(ledger(result)).toEqual([
            { kind: 'insert', start: 1, end: 1, removed: 0, inserted: 1, target: null },
        ]);
        // Nothing else in the document changed: the nested containers and the trailing paragraph are identical.
        expect(runsOf(result.snapshot, 'pn')).toEqual(runsOf(rich, 'pn'));
        expect(runsOf(result.snapshot, 'pq')).toEqual(runsOf(rich, 'pq'));
        expect(runsOf(result.snapshot, 'pc')).toEqual(runsOf(rich, 'pc'));
        expect(runsOf(result.snapshot, 'pEnd')).toEqual(runsOf(rich, 'pEnd'));
        // A pure text insertion moves no structural occurrence, so no net correction is published.
        expect(corrections(result)).toEqual([]);
        // The origin snapshot is untouched by a transaction that published a result.
        expect(canonicalOf(rich)).toBe(before);
    });

    test('insertText counts a multi-code-point flag as two grapheme clusters', () => {
        const result = applyTransaction(rich, [insertText(addressIn(rich, 'pEnd'), 3, '\u{1F1F8}\u{1F1E6}', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'pEnd')).toBe('end\u{1F1F8}\u{1F1E6}');
        expect(ledger(result)).toEqual([
            { kind: 'insert', start: 3, end: 3, removed: 0, inserted: 2, target: null },
        ]);
    });

    test('deleteSelection removes across a formatting boundary', () => {
        const result = applyTransaction(rich, [deleteSelection(addressIn(rich, 'p1'), 1, 3)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('ad');
        expect(ledger(result)).toEqual([
            { kind: 'delete', start: 1, end: 3, removed: 2, inserted: 0, target: null },
        ]);
    });

    test('replaceSelection substitutes text and keeps the untouched run\'s formatting', () => {
        const result = applyTransaction(rich, [replaceSelection(addressIn(rich, 'p1'), 0, 2, 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'XY', marks: [] },
            { text: 'cd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('XYcd');
        expect(ledger(result)).toEqual([
            { kind: 'replace', start: 0, end: 2, removed: 2, inserted: 2, target: null },
        ]);
    });

    test('splitBlock authors the tail identity where the caller asked and keeps the marked run in the tail', () => {
        const result = applyTransaction(rich, [splitBlock(addressIn(rich, 'p1'), 2, 'downstream', 'pTail')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'p1')).toEqual([{ text: 'ab', marks: [] }]);
        expect(runsOf(result.snapshot, 'pTail')).toEqual([{ text: 'cd', marks: ['bold'] }]);
        // The authored identity is the caller's, and the tail sits immediately after its source paragraph.
        expect(pathOf(result.snapshot, 'pTail')).toBe('sections[0]/blocks[1]');
        expect(idsIn(result.snapshot).slice(0, 3)).toEqual(['s1', 'p1', 'pTail']);
        // The step names the origin container and the result-qualified container the split created.
        expect(ledger(result)).toEqual([
            { kind: 'split', start: 2, end: 2, removed: 0, inserted: 0, target: 'sections[0]/blocks[1]' },
        ]);
    });

    test('mergeBlocks retains the first identity, retires the second and keeps both runs', () => {
        const pair = own(wrap('{"id":"pA","type":"paragraph","content":[{"text":"ab"}]},{"id":"pB","type":"paragraph","content":[{"text":"cd","marks":["bold"]}]}'));
        const result = applyTransaction(pair, [mergeBlocks(addressIn(pair, 'pA'), addressIn(pair, 'pB'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'pA')).toEqual([
            { text: 'ab', marks: [] },
            { text: 'cd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'pA')).toBe('abcd');
        expect(findById(publishedSnapshot(result), 'pB', null).status).not.toBe('found');
        expect(idsIn(result.snapshot)).toEqual(['s1', 'pA']);
        expect(ledger(result)).toEqual([
            { kind: 'merge', start: 2, end: 2, removed: 0, inserted: 0, target: 'sections[0]/blocks[1]' },
        ]);
    });

    test('setMarks replaces one kind and preserves every other mark verbatim', () => {
        const result = applyTransaction(rich, [setMarks(addressIn(rich, 'p1'), 1, 3, [markRecord('color', { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 })])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: [] },
            { text: 'b', marks: ['color:"#ff0000"'] },
            { text: 'c', marks: ['bold', 'color:"#ff0000"'] },
            { text: 'd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('abcd');
        expect(ledger(result)).toEqual([
            { kind: 'mark', start: 1, end: 3, removed: 0, inserted: 0, target: null },
        ]);
    });

    test('clearMarks removes the named kind and lets local normalization join the runs', () => {
        const result = applyTransaction(rich, [clearMarks(addressIn(rich, 'p1'), 2, 3, [markRecord('bold')])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'abc', marks: [] },
            { text: 'd', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('abcd');
    });

    test('a run carrying a revision-family mark is protected from a mark change', () => {
        const guarded = own(guardedSource);
        const before = canonicalOf(guarded);
        const result = applyTransaction(guarded, [setMarks(addressIn(guarded, 'p1'), 1, 3, [markRecord('bold')])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('protected because it carries');
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(guarded)).toBe(before);
    });

    test('the same protected run is protected from a text edit', () => {
        const guarded = own(guardedSource);
        const before = canonicalOf(guarded);
        const result = applyTransaction(guarded, [deleteSelection(addressIn(guarded, 'p1'), 2, 4)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('modify, shorten or remove a protected text run');
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(guarded)).toBe(before);
    });
});

describe('the supported nesting is reachable by the same entry point', () => {
    test('a list item\'s paragraph, a blockquote\'s paragraph and a table cell\'s paragraph each take an insertion', () => {
        const result = applyTransaction(rich, [
            insertText(addressIn(rich, 'pn'), 3, '!', 'downstream'),
            insertText(addressIn(rich, 'pq'), 1, '?', 'downstream'),
            insertText(addressIn(rich, 'pc'), 4, '.', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(3);
        expect(codes(result)).toEqual([]);
        expect(textOf(result.snapshot, 'pn')).toBe('one!');
        expect(textOf(result.snapshot, 'pq')).toBe('q?');
        expect(textOf(result.snapshot, 'pc')).toBe('cell.');
        // The top-level paragraph and the trailing paragraph are untouched, formatting and all.
        expect(runsOf(result.snapshot, 'p1')).toEqual(runsOf(rich, 'p1'));
        expect(runsOf(result.snapshot, 'pEnd')).toEqual(runsOf(rich, 'pEnd'));
        // The nesting is unchanged: the same identities sit at the same structural addresses.
        expect(idsIn(result.snapshot)).toEqual(idsIn(rich));
        expect(pathOf(result.snapshot, 'pc')).toBe(pathOf(rich, 'pc'));
    });
});

describe('mixed command families against independently specified results', () => {
    test('several structural transformations followed by a text and a mark mutation', () => {
        const result = applyTransaction(chain, [
            splitBlock(addressIn(chain, 'p1'), 2, 'downstream', 'pT1'),
            splitBlock(addressIn(chain, 'p2'), 2, 'downstream', 'pT2'),
            mergeBlocks(addressIn(chain, 'p3'), addressIn(chain, 'p4')),
            insertText(addressIn(chain, 'p4'), 1, 'X', 'downstream'),
            setMarks(addressIn(chain, 'p1'), 0, 1, [markRecord('bold')]),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(5);
        expect(codes(result)).toEqual([]);
        // The two splits kept the heads and authored the tails; the merge retained p3 and retired p4.
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'a', marks: ['bold'] },
            { text: 'b', marks: [] },
        ]);
        expect(textOf(result.snapshot, 'pT1')).toBe('cdef');
        expect(textOf(result.snapshot, 'p2')).toBe('gh');
        expect(textOf(result.snapshot, 'pT2')).toBe('ij');
        // The insertion named the retired p4 at offset 1; that coordinate maps into the surviving p3 one past its
        // own pre-merge length, so the X lands between 'm' and 'n'.
        expect(textOf(result.snapshot, 'p3')).toBe('klmXn');
        expect(findById(publishedSnapshot(result), 'p4', null).status).not.toBe('found');
        // The surviving identities sit at the addresses the net corrections describe.
        expect(idsIn(result.snapshot)).toEqual(['s1', 'p1', 'pT1', 'p2', 'pT2', 'p3']);
        expect(pathOf(result.snapshot, 'p2')).toBe('sections[0]/blocks[2]');
        expect(pathOf(result.snapshot, 'p3')).toBe('sections[0]/blocks[4]');
        // The ledger records the five transformations in the order they actually happened, each against the
        // working state that existed when its turn came.
        expect(ledger(result)).toEqual([
            { kind: 'split', start: 2, end: 2, removed: 0, inserted: 0, target: 'sections[0]/blocks[1]' },
            { kind: 'split', start: 2, end: 2, removed: 0, inserted: 0, target: 'sections[0]/blocks[3]' },
            { kind: 'merge', start: 2, end: 2, removed: 0, inserted: 0, target: 'sections[0]/blocks[3]' },
            { kind: 'insert', start: 3, end: 3, removed: 0, inserted: 1, target: null },
            { kind: 'mark', start: 0, end: 1, removed: 0, inserted: 0, target: null },
        ]);
        // Only the two origin paragraphs whose addresses actually moved get a net correction.
        expect(corrections(result)).toEqual([
            { origin: 1, result: 2 },
            { origin: 2, result: 4 },
        ]);
    });

    test('a mark family and a text family compose on one container', () => {
        const result = applyTransaction(rich, [
            setMarks(addressIn(rich, 'p1'), 0, 2, [markRecord('italic')]),
            insertText(addressIn(rich, 'p1'), 1, 'X', 'downstream'),
            deleteSelection(addressIn(rich, 'p1'), 3, 4),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(3);
        expect(runsOf(result.snapshot, 'p1')).toEqual([
            { text: 'aXb', marks: ['italic'] },
            { text: 'c', marks: ['bold'] },
        ]);
        expect(textOf(result.snapshot, 'p1')).toBe('aXbc');
        // The delete named origin offsets 3..4; by the time its turn came the insertion had shifted them to 4..5.
        expect(ledger(result)).toEqual([
            { kind: 'mark', start: 0, end: 2, removed: 0, inserted: 0, target: null },
            { kind: 'insert', start: 1, end: 1, removed: 0, inserted: 1, target: null },
            { kind: 'delete', start: 4, end: 5, removed: 1, inserted: 0, target: null },
        ]);
        expect(textOf(result.snapshot, 'pEnd')).toBe('end');
    });

    test('a command addressed at a container an earlier command retired refuses the whole transaction', () => {
        const result = applyTransaction(chain, [
            mergeBlocks(addressIn(chain, 'p3'), addressIn(chain, 'p4')),
            mergeBlocks(addressIn(chain, 'p4'), addressIn(chain, 'p1')),
            insertText(addressIn(chain, 'p1'), 0, 'Y', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.containerUnresolved);
        expect(result.diagnostics[0].message).toContain('retired by an earlier command');
        expect(nothingPublished(result)).toBe(true);
        expect(result.commandsApplied).toBe(0);
        // The merge that would have succeeded published nothing either: the transaction is atomic.
        expect(textOf(chain, 'p3')).toBe('kl');
        expect(canonicalOf(chain)).toBe(canonicalOf(own(chainSource)));
    });

    test('a mapped selection an earlier split pushed across a container boundary refuses', () => {
        const result = applyTransaction(chain, [
            splitBlock(addressIn(chain, 'p1'), 2, 'downstream', 'pT1'),
            setMarks(addressIn(chain, 'p1'), 0, 2, [markRecord('bold')]),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.crossContainerUnsupported);
        expect(nothingPublished(result)).toBe(true);
        // The split that would otherwise have applied published nothing.
        expect(textOf(chain, 'p1')).toBe('abcdef');
    });

    test('an empty insertion is a no-change that hands back the origin snapshot and an empty mapping', () => {
        const result = applyTransaction(rich, [insertText(addressIn(rich, 'p1'), 1, '', 'downstream')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        // A no-change outcome hands out the origin snapshot itself rather than a copy of it.
        expect(result.snapshot).toBe(rich);
        expect(result.mapping).not.toBeNull();
        expect(ledger(result)).toEqual([]);
        expect(corrections(result)).toEqual([]);
        expect(canonicalOf(result.snapshot)).toBe(canonicalOf(rich));
    });

    test('a malformed command refuses the whole list without executing a prefix', () => {
        const before = canonicalOf(rich);
        const result = applyTransaction(rich, [
            insertText(addressIn(rich, 'p1'), 1, 'X', 'downstream'),
            insertText(addressIn(rich, 'p1'), 99, 'Y', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toContain(TRANSACTION_CODE.offsetInvalid);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(rich)).toBe(before);
    });

    test('a refusal after an applied prefix publishes nothing', () => {
        const guarded = own(guardedSource);
        const before = canonicalOf(guarded);
        const result = applyTransaction(guarded, [
            insertText(addressIn(guarded, 'pEnd'), 0, 'Z', 'downstream'),
            deleteSelection(addressIn(guarded, 'p1'), 2, 4),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain(TRANSACTION_CODE.resultInvalid);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(guarded)).toBe(before);
    });
});

describe('the seven command kinds are all live on the one entry point', () => {
    const cases: { label: string; command: unknown }[] = [
        { label: 'insertText', command: insertText(addressIn(rich, 'p1'), 1, 'X', 'downstream') },
        { label: 'deleteSelection', command: deleteSelection(addressIn(rich, 'p1'), 1, 2) },
        { label: 'replaceSelection', command: replaceSelection(addressIn(rich, 'p1'), 1, 2, 'X') },
        { label: 'splitBlock', command: splitBlock(addressIn(rich, 'p1'), 1, 'downstream', 'pX') },
        { label: 'setMarks', command: setMarks(addressIn(rich, 'p1'), 1, 2, [markRecord('italic')]) },
        { label: 'clearMarks', command: clearMarks(addressIn(rich, 'p1'), 2, 3, [markRecord('bold')]) },
    ];

    test('each supported kind executes rather than reporting an unavailable primitive', () => {
        for (const entry of cases) {
            const result = applyTransaction(rich, [entry.command], null);

            expect(result.status + ' for ' + entry.label).toBe(TRANSACTION_STATUS.applied + ' for ' + entry.label);
            expect(codes(result)).toEqual([]);
            expect(result.commandsApplied).toBe(1);
            expect(result.snapshot).not.toBeNull();
            expect(result.mapping).not.toBeNull();
        }
    });

    test('mergeBlocks executes on adjacent compatible paragraphs', () => {
        const pair = own(wrap('{"id":"pA","type":"paragraph","content":[{"text":"ab"}]},{"id":"pB","type":"paragraph","content":[{"text":"cd"}]}'));
        const result = applyTransaction(pair, [mergeBlocks(addressIn(pair, 'pA'), addressIn(pair, 'pB'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'pA')).toBe('abcd');
    });

    test('an unauthorized command kind refuses the whole list without executing a prefix', () => {
        const before = canonicalOf(rich);
        const result = applyTransaction(rich, [
            insertText(addressIn(rich, 'p1'), 1, 'X', 'downstream'),
            { kind: 'moveBlock', source: addressIn(rich, 'p1'), target: addressIn(rich, 'pEnd') } as unknown,
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(codes(result)).toContain(TRANSACTION_CODE.commandKindUnknown);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(rich)).toBe(before);
    });
});
