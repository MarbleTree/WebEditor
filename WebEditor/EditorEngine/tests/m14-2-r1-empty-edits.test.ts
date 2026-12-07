// WE-M1.4.2-R1 M14.2-F03: a logically empty text edit is committed before any run is rebuilt.
//
// Once ownership, command shape, target container and the endpoint preconditions have been proved
// against the origin snapshot, a command that removes nothing and inserts nothing cannot alter
// canonical content. Committing it there means no working copy is acquired, no text run is
// reconstructed, no normalization runs and no budget is charged, so the original snapshot identity
// is preserved exactly and an identity mapping is published. The preconditions still refuse: an
// interior-grapheme caret, a malformed endpoint, a foreign address and an unsupported command all
// keep their accepted outcome.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand, TransactionResult, TransactionMapping } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { DocumentSelection, SELECTION_CODE } from '../src/selection/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"pPlain","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"pMark","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' +
    '{"id":"pCarry","type":"paragraph","content":[{"text":"abcdef","x":{"com.example.note":{"xml":"<note/>"}}}]},' +
    '{"id":"pPair","type":"paragraph","content":[{"text":"ab"},{"text":"cd"}]},' +
    '{"id":"pGrapheme","type":"paragraph","content":[{"text":"a\u0301b"}]},' +
    '{"id":"pEmoji","type":"paragraph","content":[{"text":"\uD83D\uDC68\u200D\uD83D\uDC68"}]}' +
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

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function caret(container: SnapshotAddress, offset: number, affinity: string): DocumentSelection {
    return {
        anchor: { container, offset, affinity },
        focus: { container, offset, affinity },
    } as unknown as DocumentSelection;
}

function caretMixedAffinities(container: SnapshotAddress, offset: number, anchorAffinity: string, focusAffinity: string): DocumentSelection {
    return {
        anchor: { container, offset, affinity: anchorAffinity },
        focus: { container, offset, affinity: focusAffinity },
    } as unknown as DocumentSelection;
}

describe('empty insertion at start, middle and end', () => {
    test('empty insertion at the container start keeps the original snapshot identity', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 0, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
        expect(result.mapping).toBeDefined();
        expect((result.mapping as TransactionMapping).steps).toHaveLength(0);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('empty insertion in the middle keeps the original snapshot identity', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('empty insertion at the container end keeps the original snapshot identity', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 6, affinity: 'upstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });
});

describe('empty insertion inside a formatted or metadata-bearing run', () => {
    test('empty insertion inside a marked run is a no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pMark'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    // The run carries an extension carrier, so an insertion that would split it refuses; an insertion
    // of nothing does not split it and must not refuse.
    test('empty insertion inside a carrier-bearing run is a no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pCarry'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('inserting real text into that same run still refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pCarry'), offset: 3, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.snapshot).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('empty insertion between two equivalent runs merges nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPair'), offset: 2, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
        expect(snapshot.canonicalText().text).toBe(originText);
    });
});

describe('collapsed deletion and collapsed replacement', () => {
    test('a collapsed selection inside a run is a no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: caret(address('pPlain'), 3, 'downstream') } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a collapsed selection whose endpoints differ only in affinity is a no-change', () => {
        const selection = caretMixedAffinities(address('pPlain'), 3, 'upstream', 'downstream');
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a collapsed replacement with empty text is a no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: caret(address('pMark'), 3, 'downstream'), text: '' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a collapsed replacement with real text still inserts', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: caret(address('pMark'), 3, 'downstream'), text: 'Q' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.snapshot === snapshot).toBe(false);
    });
});

describe('an established no-change needs no working copy and charges no budget', () => {
    test('a restrictive affected-occurrence allowance still accepts an empty edit', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 1, maxStructuralChanges: 1, maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    // The empty edit is committed before the working-copy budget is charged, so a copy too small to
    // hold the origin cannot turn a provably empty edit into a refusal. This is the accepted
    // weakening recorded in the transaction contract: the working copy is an engine invariant, never
    // caller data, and the command cannot alter content whatever the copy.
    test('a working-copy allowance below the origin bound still accepts an empty edit', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], settings({ maxWorkingCopyNodes: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a restrictive allowance still accepts an empty collapsed deletion', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: caret(address('pPlain'), 3, 'downstream') } as unknown as DeleteSelectionCommand], settings({ maxWorkingCopyNodes: 1, maxAffectedOccurrences: 1, maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('a restrictive allowance still accepts an empty collapsed replacement', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: caret(address('pPlain'), 3, 'downstream'), text: '' } as unknown as ReplaceSelectionCommand], settings({ maxWorkingCopyNodes: 1, maxAffectedOccurrences: 1, maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });

    test('the same restrictive copy allowance still refuses a real deletion', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: { anchor: { container: address('pPlain'), offset: 2, affinity: 'downstream' }, focus: { container: address('pPlain'), offset: 4, affinity: 'downstream' } } } as unknown as DeleteSelectionCommand], settings({ maxWorkingCopyNodes: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(result.snapshot).toBe(null);
    });
});

describe('WE-M1.4.2-R1 CP02: an empty edit must prove its caret before answering no-change', () => {
    // A collapsed selection compares the two endpoints, so a caret sitting inside a combining-character
    // grapheme collapses perfectly and is still an interior-grapheme position. The empty-edit predicate
    // must prove the endpoint against the origin story, and the accepted typed refusal must survive.
    test('a collapsed deletion inside a combining-character grapheme refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: caret(address('pGrapheme'), 1, 'downstream') } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('an empty replacement inside a combining-character grapheme refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: caret(address('pGrapheme'), 1, 'downstream'), text: '' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    // A couple emoji is one grapheme cluster spanning three code points, so the container's logical
    // length is three and only the endpoints 0 and 3 are caret-valid positions.
    test('a collapsed deletion inside an emoji ZWJ sequence refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: caret(address('pEmoji'), 2, 'downstream') } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('an empty replacement inside an emoji ZWJ sequence refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: caret(address('pEmoji'), 2, 'downstream'), text: '' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    // The endpoints of a valid collapsed selection may differ only in affinity, which is a caret-valid
    // position; the caret proof must not refuse it.
    test('a collapsed selection whose endpoint affinities differ is a no-change', () => {
        const selection = caretMixedAffinities(address('pPlain'), 3, 'upstream', 'downstream');
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection, text: '' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    // A caret on a grapheme boundary of the emoji container is still valid, so the empty edit stays a
    // no-change and keeps the origin identity.
    test('an empty edit at the edge of an emoji cluster is a no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: caret(address('pEmoji'), 3, 'upstream') } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(snapshot);
    });
});

describe('empty edits cannot bypass endpoint or address preconditions', () => {
    test('an interior-grapheme caret with empty text still refuses', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pGrapheme'), offset: 1, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(snapshot.canonicalText().text).toBe(originText);
    });

    test('a negative offset is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: -1, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an offset past the container is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('pPlain'), offset: 7, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('an address from another snapshot is refused', () => {
        const other = createSnapshot(loadDocument(source, null).document as DocumentModel, null);

        if (!other.ok || other.snapshot === null) {
            throw new Error('the other origin must be accepted as a snapshot');
        }

        const found = findById(other.snapshot, 'pPlain', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the other origin must resolve the container: ' + found.status);
        }

        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: found.address, offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.mismatch);
        expect(result.snapshot).toBe(null);
    });

    test('a container outside the coverage matrix is refused', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: address('s1'), offset: 0, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.containerNotTextBearing);
        expect(result.snapshot).toBe(null);
    });

    // WE-M1.4.5: the caret-proven empty-edit short-circuit is a single-command fast path. Inside a longer list the
    // empty edit is simply a command that changes nothing: it contributes no step and no commandsApplied count, and
    // the list still executes the real change against one private working copy.
    test('an empty edit inside a longer list changes nothing of its own', () => {
        const result = applyTransaction(snapshot, [
            { kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: '' } as unknown as InsertTextCommand,
            { kind: 'insertText', container: address('pPlain'), offset: 3, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand,
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(result.snapshot === null).toBe(false);
        expect(result.snapshot === snapshot).toBe(false);
    });
});

