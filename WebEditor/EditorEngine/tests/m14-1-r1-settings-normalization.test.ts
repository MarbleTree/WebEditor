// WE-M1.4.1-R1 (M14.1-F02): transaction settings are proved, then normalized, then consumed.
//
// The order the corrective patch pins is: outer option record shape, then the nested wire and
// transaction-limit record shapes, then the permitted field values, then normalization into engine-owned
// records, then resolution of the effective allowances, and only normalized settings are consumed
// afterwards. A nested allowance is never resolved before its shape is proved, a record whose shape
// failed is never read again, and a caller record an accessor could answer differently from is read
// exactly once, so no later step can re-decide a budget under a different reading of the same record.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS } from '../src/transactions/types';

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

const oneCommand = [insertText(1, 'q')];
const threeCommands = [insertText(1, 'q'), insertText(2, 'q'), insertText(3, 'q')];

describe('a malformed nested wire record is refused before its values are read', () => {
    test('an unknown wire allowance is refused', () => {
        const result = applyTransaction(snapshot, oneCommand, { wire: { bogus: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
    });

    test('a wire record that is an array, a string or a class instance is refused', () => {
        class Fabricated {}

        for (const malformed of [[], 'wire', new Fabricated()]) {
            const result = applyTransaction(snapshot, oneCommand, { wire: malformed });

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
        }
    });

    test('an omitted or null wire record keeps the defaults', () => {
        for (const options of [{}, { wire: null }, null]) {
            const result = applyTransaction(snapshot, [], options);

            expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        }
    });
});

describe('a malformed nested transaction-limit record is refused before its values are read', () => {
    test('an unknown transaction allowance is refused', () => {
        const result = applyTransaction(snapshot, oneCommand, { limits: { bogus: 5 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
    });

    test('a limit record that is not a plain record is refused', () => {
        class Fabricated {}

        for (const malformed of [[], 'limits', new Fabricated()]) {
            const result = applyTransaction(snapshot, oneCommand, { limits: malformed });

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
        }
    });

    test('a shape failure stops the record from being consumed for its values', () => {
        const result = applyTransaction(snapshot, oneCommand, { limits: { bogus: 5, maxCommands: 0 } });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
        expect(result.diagnostics.length).toBe(1);
    });

    test('an omitted or null limit record keeps the defaults', () => {
        for (const options of [{}, { limits: null }, null]) {
            const result = applyTransaction(snapshot, [], options);

            expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        }
    });
});

describe('unknown option keys and invalid allowance values are refused', () => {
    test('an unknown outer option is refused', () => {
        const result = applyTransaction(snapshot, oneCommand, { oops: 1 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.optionsInvalid);
    });

    test('a non-record option value is refused', () => {
        for (const options of [2.5, 'limits', []]) {
            const result = applyTransaction(snapshot, oneCommand, options);

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.optionsInvalid);
        }
    });

    test('numeric allowances outside their documented range are refused', () => {
        for (const limits of [{ maxCommands: 0 }, { maxCommands: 5000 }, { maxWorkingCopyNodes: 2.5 }, { maxWorkingCopyNodes: '2' }]) {
            const result = applyTransaction(snapshot, oneCommand, { limits });

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
        }
    });

    test('an explicit null allowance means the default rather than a refusal', () => {
        const result = applyTransaction(snapshot, [], { limits: { maxCommands: null, maxWorkingCopyNodes: null } });

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });

    test('the diagnostic budget and the revision are proved too', () => {
        for (const options of [{ maxDiagnostics: 0 }, { maxDiagnostics: 4096 }, { revision: -1 }, { revision: 1.5 }]) {
            const result = applyTransaction(snapshot, oneCommand, options);

            expect(result.status).toBe(TRANSACTION_STATUS.invalid);
            expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
        }
    });
});

describe('null-prototype settings records are accepted per the documented policy', () => {
    test('a null-prototype option record with a null-prototype limit record is accepted', () => {
        const options = Object.create(null) as unknown as Record<string, unknown>;
        const limits = Object.create(null) as unknown as Record<string, unknown>;

        limits.maxCommands = 2;
        options.limits = limits;

        const result = applyTransaction(snapshot, threeCommands, options);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('the same record shape with a sufficient allowance reaches the primitive refusal', () => {
        const options = Object.create(null) as unknown as Record<string, unknown>;
        const limits = Object.create(null) as unknown as Record<string, unknown>;

        limits.maxCommands = 3;
        options.limits = limits;

        const result = applyTransaction(snapshot, threeCommands, options);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.primitiveUnavailable);
    });
});

describe('the engine consumes its own normalized settings, never the caller record again', () => {
    test('each supplied allowance is read exactly once during normalization', () => {
        let reads = 0;

        const watched: Record<string, unknown> = {
            get maxCommands(): number {
                reads += 1;

                return 3;
            },
        };

        const result = applyTransaction(snapshot, threeCommands, { limits: watched });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.primitiveUnavailable);
        expect(reads).toBe(1);
    });

    test('mutating the caller record while it is being copied cannot change the run', () => {
        const tricky: Record<string, unknown> = {
            maxCommands: 3,
            get maxInsertedCodePoints(): number {
                tricky.maxCommands = 1;

                return 1000000;
            },
        };

        const result = applyTransaction(snapshot, threeCommands, { limits: tricky });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.primitiveUnavailable);
        expect(tricky.maxCommands).toBe(1);
    });

    test('the caller record is left unfrozen and writable after the transaction', () => {
        const limits: Record<string, unknown> = { maxCommands: 3 };
        const options: Record<string, unknown> = { limits };

        const result = applyTransaction(snapshot, threeCommands, options);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.primitiveUnavailable);
        expect(Object.isFrozen(options)).toBe(false);
        expect(Object.isFrozen(limits)).toBe(false);

        limits.maxCommands = 1;

        expect(Object.isFrozen(limits)).toBe(false);
    });
});
