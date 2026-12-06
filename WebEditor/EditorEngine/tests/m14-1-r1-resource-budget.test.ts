// WE-M1.4.1-R1 (M14.1-F05): the resource-budget foundation.
//
// The budgets are charged before anything expensive happens: an over-budget command list is refused
// before any command is copied, the inserted-text allowance is charged while the list walks and the
// count stops as soon as the allowance is passed, an obviously oversized string is refused without a
// character scan, a mark-request list is bounded before any mark is copied, and the diagnostic run a
// refusal carries is bounded by the resolved maxDiagnostics allowance. No budget refusal publishes a
// partial result, a mapping or a working copy.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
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

function setMarks(count: number): unknown {
    const marks: unknown[] = [];

    for (let index = 0; index < count; index += 1) {
        marks.push({ type: 'color', value: null });
    }

    return {
        kind: 'setMarks',
        selection: {
            anchor: { container: p1, offset: 1, affinity: 'downstream' },
            focus: { container: p1, offset: 3, affinity: 'downstream' },
        },
        marks,
    };
}

function nothingRefused(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null && result.commandsApplied === 0;
}

describe('the inserted-text allowance is charged exactly and stops early', () => {
    test('an insertion exactly at the allowance is accepted', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'abc')], { limits: { maxInsertedCodePoints: 3 } });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('one code point beyond the allowance is refused', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'abcd')], { limits: { maxInsertedCodePoints: 3 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingRefused(result)).toBe(true);
    });

    test('astral characters count as one code point each', () => {
        const pair = '\uD83D\uDE00\uD83D\uDE00';
        const triple = pair + '\uD83D\uDE00';

        const exact = applyTransaction(snapshot, [insertText(1, pair)], { limits: { maxInsertedCodePoints: 2 } });

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(1);

        const over = applyTransaction(snapshot, [insertText(1, triple)], { limits: { maxInsertedCodePoints: 2 } });

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingRefused(over)).toBe(true);
    });

    test('an obviously oversized string is refused without a character scan', () => {
        const huge = 'a'.repeat(200000);
        const result = applyTransaction(snapshot, [insertText(1, huge)], { limits: { maxInsertedCodePoints: 3 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingRefused(result)).toBe(true);
    });

    test('an oversized string is refused on the budget rather than on its characters', () => {
        const huge = 'a'.repeat(200000) + '\uD800';
        const result = applyTransaction(snapshot, [insertText(1, huge)], { limits: { maxInsertedCodePoints: 3 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('a short string carrying a lone surrogate is still refused on its characters', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'a\uD800b')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.textInvalid);
    });

    test('the allowance is shared across the commands in one transaction', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'abc'), insertText(2, 'd')], { limits: { maxInsertedCodePoints: 3 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingRefused(result)).toBe(true);
    });
});

describe('nested mark-request normalization is bounded', () => {
    test('a mark list past the module ceiling is refused before any mark is copied', () => {
        const result = applyTransaction(snapshot, [setMarks(1025)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(nothingRefused(result)).toBe(true);
    });

    test('a mark list at the ceiling is normalized', () => {
        const result = applyTransaction(snapshot, [setMarks(1024)], null);

        // WE-M1.4.4 assertion correction: the list is normalized in full and reaches the mark-semantics proof,
        // which refuses the null colour payload. Reaching that proof is the evidence that the ceiling itself
        // was normalized rather than refused as oversized.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });
});

describe('diagnostic accumulation is bounded by the resolved allowance', () => {
    test('a command carrying many unknown fields emits at most the diagnostic budget', () => {
        const noisy: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: 'downstream',
            text: 'q',
        };

        for (let index = 0; index < 40; index += 1) {
            noisy['unknown' + index] = index;
        }

        const result = applyTransaction(snapshot, [noisy], { maxDiagnostics: 2 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(2);
        expect(result.truncated).toBe(true);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('the default budget bounds a long run of findings too', () => {
        const noisy: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: 'downstream',
            text: 'q',
        };

        for (let index = 0; index < 1200; index += 1) {
            noisy['unknown' + index] = index;
        }

        const result = applyTransaction(snapshot, [noisy], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(1024);
        expect(result.truncated).toBe(true);
    });
});

describe('the working-copy accounting is a documented conservative bound', () => {
    const loaded = loadDocument(source, null);
    const canonicalNodes = loaded.nodeCount;
    const bound = snapshot.structuralNodeCount() + 1;

    test('the bound is at or above the canonical model-node count', () => {
        expect(canonicalNodes).toBeGreaterThan(0);
        expect(bound).toBeGreaterThan(canonicalNodes);
    });

    test('an allowance at the canonical count is refused at the preflight', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'q')], { limits: { maxWorkingCopyNodes: canonicalNodes } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(nothingRefused(result)).toBe(true);
    });

    test('an allowance at the bound reaches execution', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'q')], { limits: { maxWorkingCopyNodes: bound } });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('a wider allowance is narrowed to the snapshot allowance', () => {
        const result = applyTransaction(snapshot, [insertText(1, 'q')], { limits: { maxWorkingCopyNodes: 100000000 } });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });
});

describe('a budget refusal publishes nothing partial', () => {
    test('no snapshot, no mapping and no commands applied escape a budget refusal', () => {
        const overBudget = applyTransaction(snapshot, [insertText(1, 'abcd')], { limits: { maxInsertedCodePoints: 3 } });
        const copyBudget = applyTransaction(snapshot, [insertText(1, 'q')], { limits: { maxWorkingCopyNodes: 1 } });
        const commandBudget = applyTransaction(snapshot, [insertText(1, 'q'), insertText(2, 'q')], { limits: { maxCommands: 1 } });

        expect(nothingRefused(overBudget)).toBe(true);
        expect(nothingRefused(copyBudget)).toBe(true);
        expect(nothingRefused(commandBudget)).toBe(true);
        expect(isOwnedMapping(commandBudget.mapping)).toBe(false);
    });
});
