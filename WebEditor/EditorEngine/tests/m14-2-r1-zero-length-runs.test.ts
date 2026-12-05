// WE-M1.4.2-R1 M14.2-F04: tolerated zero-length text runs survive a text mutation.
//
// The accepted reader tolerates a zero-length text run and reports the `validation.textEmpty` warning
// for it. Such a run contributes no logical length, so a half-open interval never selects it, the
// mutation keeps it verbatim, and it is never re-created. It is also a barrier for local normalization:
// absorbing it would silently repair an unrelated tolerated condition, so the warning count stays the
// same across a successful mutation. Nothing here repairs an unrelated canonical warning and nothing
// manufactures a new empty run.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';

const TEXT_EMPTY_WARNING = 'validation.textEmpty';
const BLOCK_PAYLOAD_INVALID = 'validation.blockPayloadInvalid';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pLeading","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":"abc"}]},' +
    '{"id":"pTrailing","type":"paragraph","content":[{"type":"text","text":"abc"},{"type":"text","text":""}]},' +
    '{"id":"pConsecutive","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":"abc"}]},' +
    '{"id":"pBetween","type":"paragraph","content":[{"type":"text","text":"ab","marks":[{"type":"bold"}]},{"type":"text","text":""},{"type":"text","text":"cd","marks":[{"type":"italic"}]}]},' +
    '{"id":"pAtBoundary","type":"paragraph","content":[{"type":"text","text":"ab"},{"type":"text","text":""},{"type":"text","text":"cd"}]},' +
    '{"id":"pInsideRange","type":"paragraph","content":[{"type":"text","text":"ab"},{"type":"text","text":""},{"type":"text","text":"cd"}]}' +
    ']}]}';

const loaded = loadDocument(source, null);
const made = createSnapshot(loaded.document as DocumentModel, null);

if (!loaded.accepted || !made.ok || made.snapshot === null) {
    throw new Error('the model must be accepted as a snapshot');
}

const snapshot = made.snapshot;
const originText = snapshot.canonicalText().text;

function address(id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function contentOf(published: Snapshot, id: string): unknown[] {
    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        const blocks = (section as { blocks?: unknown[] }).blocks === undefined ? [] : (section as { blocks: unknown[] }).blocks;

        for (const block of blocks) {
            const record = block as { id?: string; content?: unknown[] };

            if (record.id === id && Array.isArray(record.content)) {
                return record.content as unknown[];
            }
        }
    }

    throw new Error('the container ' + id + ' must survive into the published snapshot');
}

function runTexts(published: Snapshot, id: string): string[] {
    return contentOf(published, id).map((item) => {
        const run = item as { text?: string };

        return run.text === undefined ? '' : run.text;
    });
}

function markNames(run: unknown): string[] {
    const marks = (run as { marks?: unknown[] }).marks === undefined ? [] : (run as { marks: unknown[] }).marks;

    return marks.map((mark) => {
        if (typeof mark === 'string') {
            return mark;
        }

        return (mark as { type?: string }).type === undefined ? '' : (mark as { type: string }).type;
    });
}

function emptyRunCount(published: Snapshot): number {
    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };
    let count = 0;

    for (const section of document.sections) {
        const blocks = (section as { blocks?: unknown[] }).blocks === undefined ? [] : (section as { blocks: unknown[] }).blocks;

        for (const block of blocks) {
            const content = (block as { content?: unknown[] }).content === undefined ? [] : (block as { content: unknown[] }).content;

            for (const item of content) {
                const run = item as { text?: string };

                if (run.text === undefined || run.text === '') {
                    count += 1;
                }
            }
        }
    }

    return count;
}

function textEmptyWarnings(published: Snapshot): number {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    const validated = validateDocument(reread.document as DocumentModel, null);

    return validated.diagnostics.filter((finding) => finding.code === TEXT_EMPTY_WARNING).length;
}

describe('leading empty runs are preserved', () => {
    test('insertion at the container start keeps the leading empty run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pLeading'), offset: 0, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pLeading');

        expect(texts).toHaveLength(2);
        expect(texts[0]).toBe('');
        expect(texts[1]).toBe('XYabc');
    });

    test('insertion after the leading empty run keeps it in place', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pLeading'), offset: 1, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pLeading');

        expect(texts[0]).toBe('');
        expect(texts.filter((text) => text === '')).toHaveLength(1);
    });
});

describe('trailing and consecutive empty runs are preserved', () => {
    test('insertion at the container end keeps the trailing empty run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pTrailing'), offset: 3, affinity: 'upstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pTrailing');

        expect(texts).toHaveLength(3);
        expect(texts[0]).toBe('abc');
        expect(texts[1]).toBe('');
        expect(texts[2]).toBe('XY');
    });

    test('two consecutive empty runs stay two runs', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pConsecutive'), offset: 0, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pConsecutive');

        expect(texts).toHaveLength(3);
        expect(texts[0]).toBe('');
        expect(texts[1]).toBe('');
        expect(texts[2]).toBe('XYabc');
    });
});

describe('an empty run between differently formatted runs stays a barrier', () => {
    test('insertion at the caret after the formatted run keeps the empty run apart from both', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pBetween'), offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pBetween');

        expect(texts).toHaveLength(3);
        expect(texts[0]).toBe('ab');
        expect(texts[1]).toBe('');
        expect(texts[2]).toBe('XYcd');
    });

    test('the affinity-selected neighbour past the empty run supplies the inherited marks', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pBetween'), offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const content = contentOf(result.snapshot as Snapshot, 'pBetween');

        expect(markNames(content[0])).toStrictEqual(['bold']);
        expect(markNames(content[1])).toStrictEqual([]);
        expect(markNames(content[2])).toStrictEqual(['italic']);
    });

    test('the upstream caret inherits nothing across the empty run and stays a run of its own', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pBetween'), offset: 2, affinity: 'upstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pBetween');

        expect(texts).toHaveLength(4);
        expect(texts).toStrictEqual(['ab', '', 'XY', 'cd']);
    });
});

describe('empty runs at insertion and deletion boundaries', () => {
    test('insertion at the boundary before an empty run keeps the run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pAtBoundary'), offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pAtBoundary');

        expect(texts).toHaveLength(3);
        expect(texts[0]).toBe('ab');
        expect(texts[1]).toBe('');
        expect(texts[2]).toBe('XYcd');
    });

    test('deletion starting at the boundary after an empty run keeps the run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pAtBoundary'), offset: 2, affinity: 'downstream' }, focus: { container: address('pAtBoundary'), offset: 4, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pAtBoundary');

        expect(texts).toHaveLength(2);
        expect(texts[0]).toBe('ab');
        expect(texts[1]).toBe('');
    });

    test('deletion ending at the boundary before an empty run keeps the run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pAtBoundary'), offset: 0, affinity: 'downstream' }, focus: { container: address('pAtBoundary'), offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pAtBoundary');

        expect(texts).toHaveLength(2);
        expect(texts[0]).toBe('');
        expect(texts[1]).toBe('cd');
    });
});

describe('an empty run inside a nonempty selected range is preserved', () => {
    test('deleting the whole container leaves the tolerated empty run and no other content', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pInsideRange'), offset: 0, affinity: 'downstream' }, focus: { container: address('pInsideRange'), offset: 4, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const texts = runTexts(result.snapshot as Snapshot, 'pInsideRange');

        expect(texts).toHaveLength(1);
        expect(texts[0]).toBe('');
    });
});

describe('no mutation repairs an unrelated warning or manufactures an empty run', () => {
    test('the tolerated textEmpty warning count is unchanged by a successful mutation', () => {
        const before = textEmptyWarnings(snapshot);

        expect(before).toBe(emptyRunCount(snapshot));
        expect(before).toBeGreaterThan(0);

        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pAtBoundary'), offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(textEmptyWarnings(published)).toBe(before);
        expect(emptyRunCount(published)).toBe(emptyRunCount(snapshot));
    });

    test('a mutation that would empty a code block refuses rather than inserting a placeholder run', () => {
        const codeSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"c1","type":"code","content":[{"text":"ab"}]}]}]}';
        const codeLoaded = loadDocument(codeSource, null);
        const codeMade = createSnapshot(codeLoaded.document as DocumentModel, null);

        if (!codeLoaded.accepted || !codeMade.ok || codeMade.snapshot === null) {
            throw new Error('the code document must be accepted as a snapshot');
        }

        const codeSnapshot = codeMade.snapshot;
        const codeOriginText = codeSnapshot.canonicalText().text;
        const found = findById(codeSnapshot, 'c1', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the code block must resolve: ' + found.status);
        }

        const result = applyTransaction(codeSnapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: found.address, offset: 0, affinity: 'downstream' }, focus: { container: found.address, offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(BLOCK_PAYLOAD_INVALID);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(codeSnapshot.canonicalText().text).toBe(codeOriginText);
    });

    test('the origin snapshot stays byte-identical after every outcome', () => {
        const applied = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pLeading'), offset: 0, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
        const refused = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pAtBoundary'), offset: 9, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);
        expect(refused.status).toBe(TRANSACTION_STATUS.invalid);
        expect(snapshot.canonicalText().text).toBe(originText);
    });
});
