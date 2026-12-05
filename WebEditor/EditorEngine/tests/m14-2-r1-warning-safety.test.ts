// WE-M1.4.2-R1 CP04: a successful text mutation cannot introduce or worsen a tolerated canonical
// condition.
//
// The conclusion is structural, never a diagnostics-list count. `validation.textEmpty` is the only
// canonical warning this mutation can manufacture - it is reported once per zero-length text run - and
// no path in the mutation file builds an empty run, so the mutation proves that the number of zero-length
// text runs in the affected container is unchanged before it publishes. Every other warning the validator
// can raise for inline content depends on fields the mutation never invents: a newly built run is always
// `type: 'text'` with null `x` and `unknown` carriers and marks copied from an existing run. The accepted
// snapshot construction path then refuses whenever the finding run exceeds the inherited allowance, so a
// truncated warning list can never be mistaken for warning safety. Presentation of the warnings attached
// to a successful result stays deferred to WE-M1.4.6.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';

const TEXT_EMPTY_WARNING = 'validation.textEmpty';
const BLOCK_PAYLOAD_INVALID = 'validation.blockPayloadInvalid';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pWarn","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":"abcdef"}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"type":"text","text":"abcdef"}]}' +
    ']}]}';

const manySource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pFour","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":""},{"type":"text","text":"abcdef"}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"type":"text","text":"abcdef"}]}' +
    ']}]}';

const loaded = loadDocument(source, null);
const made = createSnapshot(loaded.document as DocumentModel, null);

if (!loaded.accepted || !made.ok || made.snapshot === null) {
    throw new Error('the model must be accepted as a snapshot');
}

const snapshot = made.snapshot;
const originText = snapshot.canonicalText().text;

const manyLoaded = loadDocument(manySource, null);
const manyMade = createSnapshot(manyLoaded.document as DocumentModel, {
    limits: null,
    wire: null,
    maxDiagnostics: 16,
    revision: null,
});

if (!manyLoaded.accepted || !manyMade.ok || manyMade.snapshot === null) {
    throw new Error('the many-warning origin must be accepted as a snapshot');
}

const manySnapshot = manyMade.snapshot;
const manyOriginText = manySnapshot.canonicalText().text;

function address(id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function addressIn(published: Snapshot, id: string): SnapshotAddress {
    const found = findById(published, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

// The warning multiset of a published snapshot, re-read through the accepted validation path. The
// comparison below is always the sorted multiset, never a total count, so a warning that was traded for a
// different one would still show up.
function warningCodes(published: Snapshot): string[] {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    const validated = validateDocument(reread.document as DocumentModel, null);

    return validated.diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

function truncatedWarningRun(published: Snapshot): boolean {
    const reread = loadDocument(published.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    return validateDocument(reread.document as DocumentModel, null).truncated;
}

// The container's inline collection as the canonical writer prints it, so the evidence is about the
// occurrences themselves rather than about any warning the engine happens to report.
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

    throw new Error('the container ' + id + ' must survive in the published snapshot');
}

// The accepted writer omits a zero-length `text` member, so an empty run prints as {"type":"text"}.
function emptyRunCount(items: unknown[]): number {
    let count = 0;

    for (const item of items) {
        const record = item as { type?: string; text?: string };

        if (record.type === 'text' && (record.text === undefined || record.text === '')) {
            count += 1;
        }
    }

    return count;
}

describe('the warning multiset is read through the accepted validation path', () => {
    test('the origin reports its tolerated warnings', () => {
        expect(warningCodes(snapshot)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
    });

    test('the origin warning run is reported completely', () => {
        expect(truncatedWarningRun(snapshot)).toBe(false);
    });
});

describe('a supported mutation preserves the exact warning multiset', () => {
    test('insertion inside the nonempty run preserves the multiset', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pWarn'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
        expect(emptyRunCount(contentOf(published, 'pWarn'))).toBe(2);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('partial deletion preserves the multiset', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pWarn'), offset: 1, affinity: 'downstream' }, focus: { container: address('pWarn'), offset: 4, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
        expect(emptyRunCount(contentOf(published, 'pWarn'))).toBe(2);
    });

    test('replacement preserves the multiset', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: ({ anchor: { container: address('pWarn'), offset: 2, affinity: 'downstream' }, focus: { container: address('pWarn'), offset: 5, affinity: 'downstream' } }) as unknown as DocumentSelection, text: 'ZZ' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
        expect(emptyRunCount(contentOf(published, 'pWarn'))).toBe(2);
    });

    test('the tolerated zero-length runs survive as normalization barriers', () => {
        const published = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pWarn'), offset: 0, affinity: 'downstream', text: 'Q' } as unknown as InsertTextCommand], null).snapshot as Snapshot;

        const items = contentOf(published, 'pWarn');

        expect(emptyRunCount(items)).toBe(2);
        expect(items[0]).toStrictEqual({ type: 'text' });
        expect(items[1]).toStrictEqual({ type: 'text' });
    });
});

describe('no supported mutation can manufacture a new warning', () => {
    test('inserting empty text is a no-change and adds no empty run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pWarn'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(snapshot);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
        expect(emptyRunCount(contentOf(published, 'pWarn'))).toBe(2);
    });

    test('deleting a whole run leaves no new empty run', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pWarn'), offset: 0, affinity: 'downstream' }, focus: { container: address('pWarn'), offset: 6, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING, TEXT_EMPTY_WARNING]);
        expect(emptyRunCount(contentOf(published, 'pWarn'))).toBe(2);
    });

    test('emptying a code block still refuses through the accepted validation path', () => {
        const codeSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"c1","type":"code","content":[{"type":"text","text":"ab"}]}]}]}';
        const codeLoaded = loadDocument(codeSource, null);
        const codeMade = createSnapshot(codeLoaded.document as DocumentModel, null);

        if (!codeLoaded.accepted || !codeMade.ok || codeMade.snapshot === null) {
            throw new Error('the code document must be accepted as a snapshot');
        }

        const codeSnapshot = codeMade.snapshot;
        const codeOriginText = codeSnapshot.canonicalText().text;
        const codeAddress = addressIn(codeSnapshot, 'c1');
        const result = applyTransaction(codeSnapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: codeAddress, offset: 0, affinity: 'downstream' }, focus: { container: codeAddress, offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(BLOCK_PAYLOAD_INVALID);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(codeSnapshot.canonicalText().text).toBe(codeOriginText);
    });
});

describe('diagnostic truncation cannot establish warning safety', () => {
    test('a snapshot cannot be built when the warning run exceeds the allowance', () => {
        const cramped = createSnapshot(manyLoaded.document as DocumentModel, {
            limits: null,
            wire: null,
            maxDiagnostics: 2,
            revision: null,
        });

        expect(cramped.ok).toBe(false);
        expect(cramped.truncated).toBe(true);
        expect(cramped.snapshot).toBe(null);
    });

    test('the transaction refuses rather than publishing a snapshot with a truncated warning run', () => {
        const result = applyTransaction(manySnapshot, [{ kind: 'insertText', container: addressIn(manySnapshot, 'pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], { maxDiagnostics: 2 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(2);
        expect(result.diagnostics.every((finding) => finding.code === TEXT_EMPTY_WARNING)).toBe(true);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(manySnapshot.canonicalText().text).toBe(manyOriginText);
    });

    test('the same command succeeds under the inherited allowance', () => {
        const result = applyTransaction(manySnapshot, [{ kind: 'insertText', container: addressIn(manySnapshot, 'pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([
            TEXT_EMPTY_WARNING,
            TEXT_EMPTY_WARNING,
            TEXT_EMPTY_WARNING,
            TEXT_EMPTY_WARNING,
        ]);
        expect(truncatedWarningRun(published)).toBe(false);
        expect(emptyRunCount(contentOf(published, 'pFour'))).toBe(4);
    });
});

describe('a warning-policy refusal publishes neither result nor mapping', () => {
    test('the origin stays byte-identical across the refusal', () => {
        const refused = applyTransaction(manySnapshot, [{ kind: 'insertText', container: addressIn(manySnapshot, 'pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], { maxDiagnostics: 2 });

        expect(refused.snapshot).toBe(null);
        expect(refused.mapping).toBe(null);
        expect(manySnapshot.canonicalText().text).toBe(manyOriginText);
    });
});
