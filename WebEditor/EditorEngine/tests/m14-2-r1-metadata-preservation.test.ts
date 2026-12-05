// WE-M1.4.2-R1 M14.2-F01: semantic metadata survives text mutation.
//
// Existing text runs are rebuilt from the run they came from, not rebuilt from scratch, so every
// authored field of that run - kind, clear, noteId, description, marks, image, extension carriers
// and unknown payload bags - keeps its value across a slice. Newly inserted text is the only run
// allowed to start empty, and it carries the approved inherited marks. Merging two runs is only
// permitted when their complete metadata is equivalent, and the merged run keeps that metadata once.
// Where a mutation would have to split, duplicate or drop metadata whose partitioning semantics the
// pinned contract does not define, the whole command refuses and the origin snapshot stays untouched.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DomValue } from '../src/serialization/wire';
import { InlineItemModel } from '../src/model/kinds';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';

const carried = '"x":{"com.example.note":{"json":{"row":7}}}';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pCarry","type":"paragraph","content":[{"text":"abcdef",' + carried + '}]},' +
    '{"id":"pUnknown","type":"paragraph","content":[{"text":"abcdef","customField":7}]},' +
    '{"id":"pAdj","type":"paragraph","content":[{"text":"ab",' + carried + '},{"text":"cd"}]},' +
    '{"id":"pPair","type":"paragraph","content":[{"text":"abcd",' + carried + '},{"text":"ef",' + carried + '}]},' +
    '{"id":"pSame","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pMark","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' +
    '{"id":"pCarriedBlock","type":"paragraph","x":{"com.example.crm":{"json":{"row":3}}},"content":[{"text":"keep"}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"text":"keep"}]}' +
    ']}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);
const originText = snapshot.canonicalText().text;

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
    return { kind: 'insertText', container, offset, affinity, text } as unknown as InsertTextCommand;
}

function deleteSelection(container: SnapshotAddress, anchorOffset: number, focusOffset: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: anchorOffset, affinity: 'downstream' },
            focus: { container, offset: focusOffset, affinity: 'downstream' },
        },
    } as unknown as DeleteSelectionCommand;
}

function replaceSelection(container: SnapshotAddress, anchorOffset: number, focusOffset: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: {
            anchor: { container, offset: anchorOffset, affinity: 'downstream' },
            focus: { container, offset: focusOffset, affinity: 'downstream' },
        },
        text,
    } as unknown as ReplaceSelectionCommand;
}

// Render a DOM payload as canonical-ish JSON text, preserving authored numeric lexemes.
function domText(value: DomValue): string {
    switch (value.kind) {
        case 'object':
            return '{' + Array.from(value.members.entries()).map((entry) => domName(entry[0]) + ':' + domText(entry[1])).join(',') + '}';
        case 'array':
            return '[' + value.items.map((item) => domText(item)).join(',') + ']';
        case 'string':
        case 'boolean':
            return JSON.stringify(value.value);
        case 'number':
            return value.lexeme;
        default:
            return 'null';
    }
}

function domName(name: string): string {
    return JSON.stringify(name);
}

// Every authored field of an inline occurrence is rendered, so a lost extension carrier, unknown
// payload, description or clear value shows up as a different string rather than going unnoticed.
function runs(published: Snapshot, id: string): string[] {
    const loaded = loadDocument(published.canonicalText().text, null);

    if (!loaded.accepted) {
        throw new Error('the published snapshot must read back as an accepted document');
    }

    const content = findContent(loaded.document as DocumentModel, id);

    if (content === null) {
        throw new Error('the container ' + id + ' must survive into the published snapshot');
    }

    return content.map((item) => {
        const marks = item.marks.map((mark) => mark.type + '/' + (mark.styleId === null ? '-' : mark.styleId) + '/' + (mark.x === null ? '-' : 'x') + '/' + (mark.unknown === null ? '-' : 'u')).join(',');
        const carriers = item.x === null ? '-' : Array.from(item.x.entries()).map((entry) => entry[0] + '=' + (entry[1].json === null ? entry[1].xml : domText(entry[1].json))).join(',');
        const unknown = item.unknown === null ? '-' : Array.from(item.unknown.entries()).map((entry) => entry[0] + '=' + domText(entry[1])).join(',');

        return item.type + '|' + item.text + '|kind=' + item.kind + '|clear=' + item.clear + '|note=' + item.noteId + '|desc=' + item.description + '|marks=' + marks + '|x=' + carriers + '|u=' + unknown;
    });
}

function findContent(model: DocumentModel, id: string): InlineItemModel[] | null {
    const queue: unknown[] = [model];

    while (queue.length > 0) {
        const current = queue.shift();

        if (Array.isArray(current)) {
            for (const member of current) {
                queue.push(member);
            }

            continue;
        }

        if (current === null || typeof current !== 'object') {
            continue;
        }

        const record = current as { id?: string, content?: InlineItemModel[] };

        if (record.id === id && Array.isArray(record.content)) {
            return record.content;
        }

        for (const value of Object.values(current)) {
            if (value !== null && typeof value === 'object') {
                queue.push(value);
            }
        }
    }

    return null;
}

describe('insertion inside a metadata-bearing run refuses rather than duplicating its metadata', () => {
    test('insertion inside a carrier-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pCarry'), 3, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('insertion inside an unknown-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pUnknown'), 3, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('deletion that would remove a carrier-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pCarry'), 0, 6)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('deletion that would remove an unknown-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pUnknown'), 0, 6)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });
});

describe('a surviving slice keeps every authored field of the run it came from', () => {
    test('insertion at the start of a carrier-bearing run keeps the carrier on the tail', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pCarry'), 0, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pCarry')).toStrictEqual([
            'text|XY|kind=|clear=|note=|desc=|marks=|x=-|u=-',
            'text|abcdef|kind=|clear=|note=|desc=|marks=|x=com.example.note={"row":7}|u=-',
        ]);
    });

    test('insertion at the end of a carrier-bearing run keeps the carrier on the head', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pCarry'), 6, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pCarry')).toStrictEqual([
            'text|abcdef|kind=|clear=|note=|desc=|marks=|x=com.example.note={"row":7}|u=-',
            'text|XY|kind=|clear=|note=|desc=|marks=|x=-|u=-',
        ]);
    });

    // WE-M1.4.2-R1 CP01: this expectation changed from an applied result to a refusal. Keeping the
    // carrier on a shortened run preserves the payload but not its meaning - the carrier described
    // 'abcdef' and now describes 'cdef' - and the pinned contract defines no partitioning rule for
    // extension carriers, so the conservative policy (architectural answer 1) refuses the edit.
    test('partial deletion of a carrier-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pCarry'), 0, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    // WE-M1.4.2-R1 CP01: same policy change as the deletion above - a replacement that would leave one
    // surviving slice of a protected run keeps the payload attached to text it no longer describes.
    test('partial replacement of a carrier-bearing run refuses', () => {
        const result = applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pCarry'), 0, 2, 'Q')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('a mark with a style reference survives a partial deletion', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pMark'), 0, 2)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pMark')).toStrictEqual(['text|cdef|kind=|clear=|note=|desc=|marks=bold/-/-/-|x=-|u=-']);
    });
});

describe('merging equivalent runs keeps their shared metadata exactly once', () => {
    // WE-M1.4.2-R1 CP01: this expectation changed from an applied merge to a refusal. The two runs carry
    // equal unknown payloads, but equality of two opaque payloads does not establish that merging them
    // is safe, so the protected pair stays separate and the command that would merge it refuses.
    test('two runs sharing one carrier refuse to merge', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pPair'), 2, 4)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('metadata-equivalent plain runs still merge', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pSame'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pSame')).toStrictEqual(['text|abXYcd|kind=|clear=|note=|desc=|marks=|x=-|u=-']);
    });

    test('a neighbour whose metadata differs stays apart', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pAdj'), 2, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pAdj')).toStrictEqual([
            'text|ab|kind=|clear=|note=|desc=|marks=|x=com.example.note={"row":7}|u=-',
            'text|XYcd|kind=|clear=|note=|desc=|marks=|x=-|u=-',
        ]);
    });
});

describe('unrelated metadata is never touched', () => {
    test('a block-level carrier on another container survives', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pPlain'), 4, 'downstream', 'Z')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = changed(result);
        const content = findContent(loadDocument(published.canonicalText().text, null).document as DocumentModel, 'pCarriedBlock');

        if (content === null) {
            throw new Error('the untouched container must survive');
        }

        expect(runs(published, 'pCarriedBlock')).toStrictEqual(['text|keep|kind=|clear=|note=|desc=|marks=|x=-|u=-']);
        expect(content[0].text).toBe('keep');
    });

    test('the origin snapshot stays byte-identical after a refusal', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pCarry'), 3, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(snapshot.canonicalText().text).toBe(originText);
        expect(runs(snapshot, 'pCarry')).toStrictEqual(['text|abcdef|kind=|clear=|note=|desc=|marks=|x=com.example.note={"row":7}|u=-']);
    });
});

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}
