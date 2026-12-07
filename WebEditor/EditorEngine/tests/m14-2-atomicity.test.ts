// WE-M1.4.2: atomicity and canonical preservation.
//
// Every outcome leaves the origin snapshot byte-identical, a failed command publishes neither a
// snapshot nor a mapping, a command list whose later command fails cannot execute a supported prefix, a
// no-change result keeps the origin snapshot identity, and a changed result is canonically valid
// and byte-stable. Nothing the caller owns is modified or frozen by the transaction.
//
// WE-M1.4.5 supersedes one assertion group here. WE-M1.4.2 pinned a multi-command list as refused with
// primitiveUnavailable because atomic multi-command execution did not exist yet; that milestone is now
// implemented, so the group asserts the guarantee it was standing in for instead: a list whose later command
// fails applies nothing at all.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand, SplitBlockCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE, COMMAND_KIND } from '../src/transactions/types';
import { DocumentSelection } from '../src/selection/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

const loaded = loadDocument(source, null);
const made = createSnapshot(loaded.document as DocumentModel, null);

if (!loaded.accepted || !made.ok || made.snapshot === null) {
    throw new Error('the model must be accepted as a snapshot');
}

const snapshot = made.snapshot;

function address(id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address('p1');
const p2 = address('p2');

function canonical(candidate: Snapshot | null): string {
    if (candidate === null) {
        throw new Error('a published snapshot is required to take canonical text from');
    }

    const written = candidate.canonicalText();

    if (!written.ok) {
        throw new Error('the snapshot must serialize: ' + written.text);
    }

    return written.text;
}

function textIn(candidate: Snapshot | null, id: string): string {
    if (candidate === null) {
        throw new Error('a published snapshot is required');
    }

    const found = findById(candidate, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    const read = candidate.inlineContentOf(found.address);

    if (read.status !== 'found') {
        throw new Error('the container ' + id + ' must resolve: ' + read.status);
    }

    let joined = '';

    for (const occurrence of read.occurrences) {
        joined += occurrence.text;
    }

    return joined;
}

function selectionOf(container: SnapshotAddress, anchorOffset: number, focusOffset: number): DocumentSelection {
    return {
        anchor: { container, offset: anchorOffset, affinity: 'downstream' },
        focus: { container, offset: focusOffset, affinity: 'downstream' },
    } as unknown as DocumentSelection;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('the origin snapshot survives every outcome byte-for-byte', () => {
    const before = canonical(snapshot);

    test('an applied transaction leaves the origin untouched', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(canonical(snapshot)).toBe(before);
    });

    test('a refused transaction leaves the origin untouched', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 0, 99) } as unknown as DeleteSelectionCommand], null);

        expect(result.status).not.toBe(TRANSACTION_STATUS.applied);
        expect(canonical(snapshot)).toBe(before);
    });

    test('an invalid transaction leaves the origin untouched', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 99, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(canonical(snapshot)).toBe(before);
    });

    test('a budget refusal leaves the origin untouched', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'abcdefghij' } as unknown as InsertTextCommand], { limits: { maxInsertedCodePoints: 4 } as unknown as Record<string, unknown> });

        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(canonical(snapshot)).toBe(before);
    });
});

describe('a failed command publishes neither a snapshot nor a mapping', () => {
    test('a refusal publishes nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 0, 99) } as unknown as DeleteSelectionCommand], null);

        expect(result.status).not.toBe(TRANSACTION_STATUS.applied);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.commandsApplied).toBe(0);
    });

    test('an invalid command publishes nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: selectionOf(p1, 1, 2), text: '\uD83D' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.commandsApplied).toBe(0);
    });

    test('a budget refusal publishes nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'abcdefghij' } as unknown as InsertTextCommand], { limits: { maxInsertedCodePoints: 4 } as unknown as Record<string, unknown> });

        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('a multi-command list cannot execute a supported prefix when a later command fails', () => {
    // WE-M1.4.5: these three cases replace the WE-M1.4.2 assertions that a multi-command list refused as a whole
    // with primitiveUnavailable. Multi-command execution is authorized now, so the prefix question is answered
    // directly: the earlier command's change is discarded when a later command refuses.
    test('an insertion does not escape when a later structural command is refused', () => {
        const result = applyTransaction(snapshot, [
            { kind: COMMAND_KIND.insertText, container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand,
            { kind: COMMAND_KIND.splitBlock, container: p1, offset: 2, affinity: 'downstream', newId: 'p2' } as unknown as SplitBlockCommand,
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.identityInvalid);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.commandsApplied).toBe(0);
        expect(textIn(snapshot, 'p1')).toBe('abcdef');
    });

    test('an insertion does not escape when a later command exhausts the mapping-step allowance', () => {
        const result = applyTransaction(snapshot, [
            { kind: COMMAND_KIND.insertText, container: p1, offset: 1, affinity: 'downstream', text: 'A' } as unknown as InsertTextCommand,
            { kind: COMMAND_KIND.insertText, container: p1, offset: 2, affinity: 'downstream', text: 'B' } as unknown as InsertTextCommand,
        ], { limits: { maxMappingSteps: 1 } as unknown as Record<string, unknown> });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.commandsApplied).toBe(0);
        expect(textIn(snapshot, 'p1')).toBe('abcdef');
    });

    test('an insertion does not escape when a later mark command is refused', () => {
        const result = applyTransaction(snapshot, [
            { kind: COMMAND_KIND.insertText, container: p1, offset: 1, affinity: 'downstream', text: 'A' } as unknown as InsertTextCommand,
            { kind: 'setMarks', selection: selectionOf(p1, 1, 2), marks: [{ type: 'strong' }] } as unknown as InsertTextCommand,
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(result.snapshot).toBe(null);
        expect(textIn(snapshot, 'p1')).toBe('abcdef');
    });
});

describe('a no-change result keeps the origin snapshot identity', () => {
    test('empty inserted text answers no-change with the origin object', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: '' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(snapshot);
        expect(result.commandsApplied).toBe(0);
    });

    test('a collapsed deletion answers no-change with the origin object', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(p1, 3, 3) } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(snapshot);
        expect(result.commandsApplied).toBe(0);
    });

    test('a replacement that rewrites identical text answers no-change', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: selectionOf(p1, 0, 2), text: 'ab' } as unknown as ReplaceSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot).toBe(snapshot);
        expect(result.commandsApplied).toBe(0);
    });
});

describe('a changed result is canonically valid and byte-stable', () => {
    test('the published result reloads as an accepted document', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
        const written = canonical(result.snapshot);
        const reloaded = loadDocument(written, null);

        expect(reloaded.accepted).toBe(true);
    });

    test('the result reloads back to the same canonical bytes', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: selectionOf(p1, 1, 4), text: 'XYZ' } as unknown as ReplaceSelectionCommand], null);
        const written = canonical(result.snapshot);
        const rebuilt = createSnapshot(loadDocument(written, null).document as DocumentModel, null);

        expect(rebuilt.ok).toBe(true);
        expect(canonical(rebuilt.snapshot as Snapshot)).toBe(written);
    });

    test('repeating the same transaction answers byte-identically', () => {
        const first = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);
        const second = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(canonical(first.snapshot)).toBe(canonical(second.snapshot));
    });

    test('unrelated content is untouched by an edit in another container', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' } as unknown as InsertTextCommand], null);

        expect(textIn(result.snapshot, 'p2')).toBe('ghij');
        expect(textIn(snapshot, 'p1')).toBe('abcdef');
    });
});

describe('no caller-owned object is modified or frozen', () => {
    test('the caller command object survives unchanged and unfrozen', () => {
        const command = { kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'XY' };
        const commands = [command];
        const settings = { limits: { maxInsertedCodePoints: 64 } as unknown as Record<string, unknown> };
        const before = JSON.stringify(command);

        const result = applyTransaction(snapshot, commands, settings);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(JSON.stringify(command)).toBe(before);
        expect(Object.isFrozen(command)).toBe(false);
        expect(Object.isFrozen(commands)).toBe(false);
        expect(Object.isFrozen(settings)).toBe(false);
        expect(commands.length).toBe(1);
    });

    test('a caller position nested inside a command survives unchanged and unfrozen', () => {
        const anchor = { container: p1, offset: 2, affinity: 'downstream' };
        const selection = { anchor, focus: { container: p1, offset: 4, affinity: 'downstream' } };
        const before = JSON.stringify(selection);

        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection } as unknown as DeleteSelectionCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(JSON.stringify(selection)).toBe(before);
        expect(Object.isFrozen(selection)).toBe(false);
        expect(Object.isFrozen(anchor)).toBe(false);
    });
});
