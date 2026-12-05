// WE-M1.4.2-R1 M14.2-F05: the final validation and snapshot-construction path inherits the origin's
// constraints.
//
// A successful mutation must not introduce or worsen a tolerated canonical condition, and a result
// snapshot must not silently widen a limit the origin satisfied. The published snapshot reports its
// depth family only through the combined `depthBound`, so the transaction hands the result the same
// combined bound and the same node allowance the origin was built under; an explicit transaction
// allowance can only tighten that bound, never widen it. A result that would be canonically invalid
// refuses atomically.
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

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pEmpty","type":"paragraph","content":[{"type":"text","text":""}]},' +
    '{"id":"pPlain","type":"paragraph","content":[{"type":"text","text":"abcdef"}]}' +
    ']}]}';

const TEXT_EMPTY_WARNING = 'validation.textEmpty';
const BLOCK_PAYLOAD_INVALID = 'validation.blockPayloadInvalid';
const LIMIT_EXCEEDED = 'validation.limit-exceeded';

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

// The accepted validation path re-run over a published snapshot's canonical text, so a warning the
// result introduced or dropped shows up as a different code multiset.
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

describe('a tolerated warning survives without a new violation', () => {
    test('the origin document carries exactly one tolerated warning', () => {
        expect(warningCodes(snapshot)).toStrictEqual([TEXT_EMPTY_WARNING]);
    });

    test('inserting text into the other paragraph keeps the same warning set', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(warningCodes(published)).toStrictEqual([TEXT_EMPTY_WARNING]);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('the tolerated condition is never worsened by any of the supported commands', () => {
        const before = warningCodes(snapshot).filter((code) => code === TEXT_EMPTY_WARNING).length;

        const insertion = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 0, affinity: 'downstream', text: 'Q' } as unknown as InsertTextCommand], null);
        const deletion = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: ({ anchor: { container: address('pPlain'), offset: 0, affinity: 'downstream' }, focus: { container: address('pPlain'), offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection } as unknown as DeleteSelectionCommand], null);
        const replacement = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: ({ anchor: { container: address('pPlain'), offset: 0, affinity: 'downstream' }, focus: { container: address('pPlain'), offset: 2, affinity: 'downstream' } }) as unknown as DocumentSelection, text: 'ZZ' } as unknown as ReplaceSelectionCommand], null);

        expect(insertion.status).toBe(TRANSACTION_STATUS.applied);
        expect(deletion.status).toBe(TRANSACTION_STATUS.applied);
        expect(replacement.status).toBe(TRANSACTION_STATUS.applied);

        expect(warningCodes(insertion.snapshot as Snapshot).filter((code) => code === TEXT_EMPTY_WARNING).length).toBe(before);
        expect(warningCodes(deletion.snapshot as Snapshot).filter((code) => code === TEXT_EMPTY_WARNING).length).toBe(before);
        expect(warningCodes(replacement.snapshot as Snapshot).filter((code) => code === TEXT_EMPTY_WARNING).length).toBe(before);
    });
});

describe('a result that would be canonically invalid refuses atomically', () => {
    test('emptying a code block refuses rather than publishing an invalid result', () => {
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
});

describe('the limit family the origin was built under is inherited by the result snapshot', () => {
    const customSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}]}]}';
    const customLoaded = loadDocument(customSource, null);
    const customMade = createSnapshot(customLoaded.document as DocumentModel, {
        limits: { maxNodes: 4096, maxBlockDepth: 40, maxListDepth: 4, maxTableDepth: 2 },
        wire: null,
        maxDiagnostics: 8,
        revision: null,
    });

    if (!customLoaded.accepted || !customMade.ok || customMade.snapshot === null) {
        throw new Error('the custom-limit origin must be accepted as a snapshot');
    }

    const customOrigin = customMade.snapshot;
    const customOriginText = customOrigin.canonicalText().text;

    test('the origin reports the custom node allowance and combined depth bound', () => {
        expect(customOrigin.limits.maxNodes).toBe(4096);
        expect(customOrigin.limits.depthBound).toBe(200);
        expect(customOrigin.limits.maxDiagnostics).toBe(8);
    });

    test('the result reports the same combined depth bound and node allowance', () => {
        const found = findById(customOrigin, 'p1', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the container must resolve: ' + found.status);
        }

        const result = applyTransaction(customOrigin, [{ kind: 'insertText', container: found.address, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(published.limits.depthBound).toBe(customOrigin.limits.depthBound);
        expect(published.limits.maxNodes).toBe(customOrigin.limits.maxNodes);
        expect(published.limits.maxDiagnostics).toBe(customOrigin.limits.maxDiagnostics);
    });

    test('a default origin keeps the default combined depth bound', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).limits.depthBound).toBe(snapshot.limits.depthBound);
    });

    test('a transaction allowance can tighten but never widen the inherited node bound', () => {
        const found = findById(customOrigin, 'p1', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the container must resolve: ' + found.status);
        }

        const tightened = applyTransaction(customOrigin, [{ kind: 'insertText', container: found.address, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], { limits: { maxResultNodes: 64 } });

        expect(tightened.status).toBe(TRANSACTION_STATUS.applied);
        expect((tightened.snapshot as Snapshot).limits.maxNodes).toBe(64);

        const widened = applyTransaction(customOrigin, [{ kind: 'insertText', container: found.address, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], { limits: { maxResultNodes: 999999 } });

        expect(widened.status).toBe(TRANSACTION_STATUS.applied);
        expect((widened.snapshot as Snapshot).limits.maxNodes).toBe(4096);
    });

    test('a result over the tightened allowance refuses with no snapshot and no mapping', () => {
        const found = findById(customOrigin, 'p1', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the container must resolve: ' + found.status);
        }

        const over = applyTransaction(customOrigin, [{ kind: 'insertText', container: found.address, offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], { limits: { maxResultNodes: 1 } });

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(LIMIT_EXCEEDED);
        expect(over.snapshot).toBe(null);
        expect(over.mapping).toBe(null);
        expect(customOrigin.canonicalText().text).toBe(customOriginText);
    });
});

describe('failure atomicity under the inherited limits', () => {
    test('the origin snapshot stays byte-identical after every outcome', () => {
        const applied = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
        const refused = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 99, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);
        expect(refused.status).toBe(TRANSACTION_STATUS.invalid);
        expect(snapshot.canonicalText().text).toBe(originText);
    });
});
