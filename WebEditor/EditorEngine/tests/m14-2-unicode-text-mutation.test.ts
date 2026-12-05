// WE-M1.4.2: Unicode and grapheme-boundary behaviour of the text mutation primitives.
//
// Offsets are Unicode code points, never UTF-16 units, and an endpoint may only fall on a grapheme
// boundary the accepted segmentation rules already compute. This suite pins BMP, supplementary-plane,
// combining-mark, emoji-modifier, regional-indicator and ZWJ sequences, the refusal of an interior-
// grapheme endpoint, boundaries the mutation itself creates, unpaired-surrogate refusal and the
// absence of any implicit Unicode normalization.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';
import { SELECTION_CODE } from '../src/selection/types';

function paragraph(id: string, text: string): string {
    return '{"id":"' + id + '","type":"paragraph","content":[{"text":' + JSON.stringify(text) + '}]}';
}

function document(text: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + paragraph('p1', text) + ']}]}';
}

function own(text: string): Snapshot {
    const loaded = loadDocument(document(text), null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function textOf(published: Snapshot | null, id: string): string {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const found = findById(published, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    const read = published.inlineContentOf(found.address);

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    let joined = '';

    for (const occurrence of read.occurrences) {
        joined += occurrence.text;
    }

    return joined;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('offsets count code points, not UTF-16 units', () => {
    test('a supplementary-plane character occupies one code point', () => {
        const snapshot = own('\u{1F600}\u{1F601}');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('\u{1F600}X\u{1F601}');
    });

    test('a Korean BMP character occupies one code point', () => {
        const snapshot = own('\uAC55\uD554');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('\uAC55X\uD554');
    });

    test('an astral character advances the offset by one code point', () => {
        const snapshot = own('\u{1F600}');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('\u{1F600}X');
    });
});

describe('an endpoint may only fall on a grapheme boundary', () => {
    test('a combining mark cannot be split from its base', () => {
        const snapshot = own('e\u0301');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('an emoji modifier cannot be split from its base', () => {
        const snapshot = own('\u{1F464}\u{1F3FB}');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('a regional-indicator pair cannot be split', () => {
        const snapshot = own('\u{1F1FA}\u{1F1F8}');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('a ZWJ sequence cannot be split', () => {
        const snapshot = own('\u{1F468}\u200D\u{1F466}');

        const first = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);
        const second = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(first.status).toBe(TRANSACTION_STATUS.refused);
        expect(second.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(first)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(firstCode(second)).toBe(SELECTION_CODE.cursorNotCaret);
    });

    test('the boundaries either side of a cluster accept insertion', () => {
        const snapshot = own('a\u{1F600}b');
        const before = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);
        const after = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream', text: 'Y' } as unknown as InsertTextCommand], null);

        expect(before.status).toBe(TRANSACTION_STATUS.applied);
        expect(after.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(before.snapshot, 'p1')).toBe('aX\u{1F600}b');
        expect(textOf(after.snapshot, 'p1')).toBe('a\u{1F600}Yb');
    });
});

describe('deletion removes whole clusters only', () => {
    test('a whole combining cluster is deleted', () => {
        const snapshot = own('e\u0301X');
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: { anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' } } } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('X');
    });

    test('an endpoint inside the cluster is refused', () => {
        const snapshot = own('e\u0301X');
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: { anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream' } } } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
    });

    test('a flag sequence is one cluster of two code points', () => {
        const snapshot = own('\u{1F1FA}\u{1F1F8}X');
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: { anchor: { container: address(snapshot, 'p1'), offset: 0, affinity: 'downstream' }, focus: { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' } } } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('X');
    });
});

describe('insertion can change the grapheme boundaries of a container', () => {
    test('inserting a combining mark joins it to the preceding base', () => {
        const snapshot = own('eX');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: '\u0301' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('e\u0301X');

        const published = result.snapshot as Snapshot;
        const split = applyTransaction(published, [{ kind: 'insertText', container: address(published, 'p1'), offset: 1, affinity: 'downstream', text: 'Y' } as unknown as InsertTextCommand], null);

        expect(split.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(split)).toBe(SELECTION_CODE.cursorNotCaret);
    });
});

describe('unpaired surrogates are refused', () => {
    test('a lone high surrogate in inserted text is refused', () => {
        const snapshot = own('abc');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: '\uD83D' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.textInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a lone low surrogate in replacement text is refused', () => {
        const snapshot = own('abc');
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: { anchor: { container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream' }, focus: { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' } }, text: '\uDE00' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.textInvalid);
        expect(result.snapshot).toBe(null);
    });
});

describe('no Unicode normalization is performed', () => {
    test('a decomposed sequence survives exactly as supplied', () => {
        const snapshot = own('e\u0301');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream', text: 'a\u0308b' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('e\u0301a\u0308b');
        expect(textOf(result.snapshot, 'p1').normalize('NFC')).not.toBe(textOf(result.snapshot, 'p1'));
    });

    test('a precomposed character is not decomposed', () => {
        const snapshot = own('\u00E9');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address(snapshot, 'p1'), offset: 1, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(textOf(result.snapshot, 'p1')).toBe('\u00E9X');
    });
});
