// WE-M1.4.2-R1 CP01: protected metadata cannot be silently invalidated.
//
// A text run is protected when it carries opaque or unknown metadata, either in its own extension
// carrier / unknown payload bags or inside one of its inline marks. Until explicit semantic
// partitioning rules are authorized for that metadata (architectural answer 1: conservative refusal
// is the current policy), a protected run may only be kept whole and untouched. It may not be
// modified, split, removed, merged with another occurrence, or used as a formatting-inheritance
// source when its payload is opaque. Insertion at a valid boundary next to a protected run stays
// supported, because the protected occurrence itself never enters the affected window.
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

// customField is not a canonical inline field, so the accepted reader files it in the run's unknown
// payload bag; a mark carrying the same field files it in the mark's own unknown bag.
const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pUnknown","type":"paragraph","content":[{"text":"abcdef","customField":7}]},' +
    '{"id":"pPairUnknown","type":"paragraph","content":[{"text":"abcd","customField":7},{"text":"ef","customField":7}]},' +
    '{"id":"pMarkOpaque","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold","customField":7}]}]},' +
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

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

// Every refusal in this suite must leave the origin byte-identical, so the refusals are collected
// and checked once against the origin's canonical text.
const refusals: { name: string; run: () => TransactionResult }[] = [
    {
        name: 'prefix deletion of a run carrying an unknown payload',
        run: () => applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pUnknown'), 0, 2)], null),
    },
    {
        name: 'suffix deletion of a run carrying an unknown payload',
        run: () => applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pUnknown'), 4, 6)], null),
    },
    {
        name: 'partial replacement leaving one surviving slice of a protected run',
        run: () => applyTransaction(snapshot, [replaceSelection(address(snapshot, 'pUnknown'), 1, 3, 'Q')], null),
    },
    {
        name: 'deletion of all the text of a protected run',
        run: () => applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pUnknown'), 0, 6)], null),
    },
    {
        name: 'insertion inside a protected run',
        run: () => applyTransaction(snapshot, [insertText(address(snapshot, 'pUnknown'), 3, 'downstream', 'XY')], null),
    },
    {
        name: 'partial deletion of a run whose mark carries an opaque payload',
        run: () => applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pMarkOpaque'), 0, 2)], null),
    },
    {
        name: 'insertion inside a run whose mark carries an opaque payload',
        run: () => applyTransaction(snapshot, [insertText(address(snapshot, 'pMarkOpaque'), 3, 'downstream', 'XY')], null),
    },
];

describe('a protected text run cannot be modified, split or removed', () => {
    for (const refusal of refusals) {
        test(refusal.name + ' refuses with transaction.resultInvalid', () => {
            const result = refusal.run();

            expect(result.status).toBe(TRANSACTION_STATUS.refused);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
            expect(result.snapshot).toBeNull();
            expect(result.mapping).toBeNull();
        });
    }

    test('the origin snapshot stays byte-identical after every refusal', () => {
        for (const refusal of refusals) {
            refusal.run();
        }

        expect(snapshot.canonicalText().text).toBe(originText);
        expect(runs(snapshot, 'pUnknown')).toStrictEqual(['text|abcdef|kind=|clear=|note=|desc=|marks=|x=-|u=customField=7']);
        expect(runs(snapshot, 'pMarkOpaque')).toStrictEqual(['text|abcdef|kind=|clear=|note=|desc=|marks=bold/-/-/u|x=-|u=-']);
    });
});

describe('protected runs stay merge barriers', () => {
    test('two runs carrying equivalent unknown payloads refuse to merge', () => {
        const result = applyTransaction(snapshot, [deleteSelection(address(snapshot, 'pPairUnknown'), 2, 4)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('a protected neighbour of a created run is not absorbed', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pUnknown'), 6, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pUnknown')).toStrictEqual([
            'text|abcdef|kind=|clear=|note=|desc=|marks=|x=-|u=customField=7',
            'text|XY|kind=|clear=|note=|desc=|marks=|x=-|u=-',
        ]);
    });

    test('insertion at the start of a protected run keeps the payload exactly once', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pUnknown'), 0, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pUnknown')).toStrictEqual([
            'text|XY|kind=|clear=|note=|desc=|marks=|x=-|u=-',
            'text|abcdef|kind=|clear=|note=|desc=|marks=|x=-|u=customField=7',
        ]);
    });
});

describe('an opaque mark payload is not an inheritance source', () => {
    test('insertion at the end of a mark-payload run inherits no marks', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pMarkOpaque'), 6, 'downstream', 'XY')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pMarkOpaque')).toStrictEqual([
            'text|abcdef|kind=|clear=|note=|desc=|marks=bold/-/-/u|x=-|u=-',
            'text|XY|kind=|clear=|note=|desc=|marks=|x=-|u=-',
        ]);
    });

    test('a plain neighbour still supplies inherited marks', () => {
        const result = applyTransaction(snapshot, [insertText(address(snapshot, 'pPlain'), 4, 'downstream', 'Z')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(runs(changed(result), 'pPlain')).toStrictEqual(['text|keepZ|kind=|clear=|note=|desc=|marks=|x=-|u=-']);
    });
});
