// WE-M1.4.1-R1 (M14.1-F06): the empty-transaction lifecycle.
//
// An empty command list is a committed no-change, and it is decided BEFORE the working-copy budget.
// Ownership, settings proof and command-list proof still run, because a transaction that cannot be
// trusted is refused whatever it carries. But an empty transaction copies nothing, so it must not be
// refused for an allowance too small to duplicate the origin document.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, TransactionMapping } from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function insertText(offset: number, text: string): unknown {
    return { kind: 'insertText', container: p1, offset, affinity: 'downstream', text };
}

describe('an empty transaction does not need a budget big enough to duplicate the document', () => {
    test('a working-copy allowance of one node still answers no-change', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxWorkingCopyNodes: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(Object.is(result.snapshot, snapshot)).toBe(true);
        expect(result.commandsApplied).toBe(0);
        expect(isOwnedMapping(result.mapping)).toBe(true);
    });

    test('the identity mapping binds the origin snapshot on both sides', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxWorkingCopyNodes: 1 } });
        const mapping = result.mapping as TransactionMapping;

        expect(mapping.originSnapshotId).toBe(snapshot.identity);
        expect(mapping.resultSnapshotId).toBe(snapshot.identity);
        expect(mapping.steps.length).toBe(0);
        expect(mapping.addressCorrections.length).toBe(0);
        expect(Object.isFrozen(mapping)).toBe(true);
    });

    test('no working copy is allocated, so the origin identity is handed back unchanged', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxWorkingCopyNodes: 1 } });

        expect(Object.is(result.snapshot, snapshot)).toBe(true);

        const printed = snapshot.canonicalText();

        expect(printed.ok).toBe(true);
    });

    test('an empty list with the default settings still answers no-change', () => {
        for (const options of [null, {}, { limits: null }, { limits: { maxWorkingCopyNodes: null } }]) {
            const result = applyTransaction(snapshot, [], options);

            expect(result.status).toBe(TRANSACTION_STATUS.noChange);
            expect(Object.is(result.snapshot, snapshot)).toBe(true);
        }
    });
});

describe('the checks that must still run before the empty-transaction outcome', () => {
    test('an unproven snapshot is refused even for an empty command list', () => {
        const lookAlike = {
            kind: 'snapshot',
            identity: snapshot.identity,
        } as unknown as Snapshot;

        const result = applyTransaction(lookAlike, [], { limits: { maxWorkingCopyNodes: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.unowned);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('malformed settings are refused even for an empty command list', () => {
        const result = applyTransaction(snapshot, [], { limits: { bogus: 1 }, maxWorkingCopyNodes: 1 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.optionsInvalid);
    });

    test('a command list that is not an array is refused even with a tiny budget', () => {
        const result = applyTransaction(snapshot, 'not-an-array', { limits: { maxWorkingCopyNodes: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandListInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a malformed command in an otherwise empty run is refused', () => {
        const result = applyTransaction(snapshot, [null], { limits: { maxWorkingCopyNodes: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
        expect(result.snapshot).toBe(null);
    });

    test('a nonempty command list still charges the working-copy budget', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'q')], { limits: { maxWorkingCopyNodes: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});
