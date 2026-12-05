// WE-M1.4.2: resource budgets for the text mutation primitives.
//
// Each allowance is charged in a documented unit before the structure it protects is allocated:
// maxInsertedCodePoints counts code points of inserted text, maxAffectedOccurrences counts inline
// occurrences read or created, maxStructuralChanges counts text-bearing containers whose content
// collection is rewritten, maxMappingSteps counts executed commands, maxAddressCorrections counts
// address corrections (always zero for these three commands), maxResultNodes bounds the canonical
// node count of the published snapshot and maxWorkingCopyNodes bounds the conservative preflight
// bound of the private copy. A refusal publishes no snapshot and no mapping.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { InsertTextCommand, DeleteSelectionCommand, ReplaceSelectionCommand } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { TRANSACTION_LIMIT_KEYS } from '../src/transactions/limits';
import { DocumentSelection } from '../src/selection/types';
import { SHAPE_LIMIT_CODE } from '../src/validation/model-shape';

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

function selectionOf(anchorOffset: number, focusOffset: number): DocumentSelection {
    return {
        anchor: { container: p1, offset: anchorOffset, affinity: 'downstream' },
        focus: { container: p1, offset: focusOffset, affinity: 'downstream' },
    } as unknown as DocumentSelection;
}

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('the inserted-code-point allowance is charged in code points', () => {
    test('insertion exactly at the allowance executes', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'abcdefghij' } as unknown as InsertTextCommand], settings({ maxInsertedCodePoints: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('one code point over the allowance refuses before allocating', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'abcdefghijk' } as unknown as InsertTextCommand], settings({ maxInsertedCodePoints: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.snapshot).toBe(null);
    });

    test('the allowance counts code points, not UTF-16 units', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: '\u{1F600}\u{1F601}\u{1F602}\u{1F603}\u{1F604}\u{1F605}\u{1F606}\u{1F607}\u{1F608}\u{1F609}' } as unknown as InsertTextCommand], settings({ maxInsertedCodePoints: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the affected-occurrence allowance counts inline occurrences read or created', () => {
    // Splitting one run into a before-slice, the inserted run and an after-slice reads one origin
    // occurrence and creates three, so the command accounts to four affected occurrences.
    test('the bound sits at the exact charge', () => {
        const at = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('one occurrence under the bound refuses before any result node is allocated', () => {
        const over = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 3 }));

        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(over.snapshot).toBe(null);
        expect(over.mapping).toBe(null);
    });

    test('deleting a whole run charges fewer occurrences than splitting one', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(0, 6) } as unknown as DeleteSelectionCommand], settings({ maxAffectedOccurrences: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the structural-change allowance counts rewritten containers', () => {
    test('one container rewrite sits exactly at the minimum allowance', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxStructuralChanges: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('text-run creation alone does not add a structural charge', () => {
        const result = applyTransaction(snapshot, [{ kind: 'replaceSelection', selection: selectionOf(1, 5), text: 'XYZ' } as unknown as ReplaceSelectionCommand], settings({ maxStructuralChanges: 1, maxAffectedOccurrences: 1024 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the mapping-step allowance is charged one step per executed command', () => {
    test('the minimum allowance is exactly the charge a single text command makes', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('a text command never charges the address-correction allowance', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxAddressCorrections: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the result-node allowance bounds the published snapshot', () => {
    test('an allowance that fits the changed document publishes a snapshot', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxResultNodes: 8 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('an allowance below the canonical node count refuses through the accepted validation path', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxResultNodes: 2 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('the allowance sits at the canonical node count of the changed document', () => {
        const at = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxResultNodes: 7 }));
        const over = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxResultNodes: 6 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(over.snapshot).toBe(null);
    });
});

describe('the working-copy allowance is charged before the copy is allocated', () => {
    test('an allowance below the conservative bound refuses without copying', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxWorkingCopyNodes: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(result.snapshot).toBe(null);
    });

    test('an allowance that fits the bound executes', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxWorkingCopyNodes: 64 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the command allowance still refuses an over-long list', () => {
    test('a list longer than the allowance refuses as a whole', () => {
        const commands = [
            { kind: 'insertText', container: p1, offset: 1, affinity: 'downstream', text: 'A' },
            { kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'B' },
        ] as unknown as [InsertTextCommand, InsertTextCommand];

        const result = applyTransaction(snapshot, commands, settings({ maxCommands: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });
});

describe('diagnostics are truncated to the resolved allowance', () => {
    test('a small diagnostic allowance truncates the published list', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: -1, affinity: 'sideways', text: 'X' } as unknown as InsertTextCommand], { maxDiagnostics: 1 });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(1);
        expect(result.truncated).toBe(true);
    });

    test('the same findings fit the default allowance without truncation', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: -1, affinity: 'sideways', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.diagnostics.length).toBe(2);
        expect(result.truncated).toBe(false);
    });

    test('the default allowance reports the refusal without truncation', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 99, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(result.truncated).toBe(false);
    });
});

describe('a budget refusal is atomic', () => {
    const before = snapshot.canonicalText().text;

    test('no snapshot, mapping or partial mutation escapes a budget refusal', () => {
        const result = applyTransaction(snapshot, [{ kind: 'deleteSelection', selection: selectionOf(0, 6) } as unknown as DeleteSelectionCommand], settings({ maxAffectedOccurrences: 1, maxStructuralChanges: 1 }));
        const overBudget = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxAffectedOccurrences: 3 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(overBudget.status).toBe(TRANSACTION_STATUS.refused);
        expect(overBudget.snapshot).toBe(null);
        expect(overBudget.mapping).toBe(null);
        expect(snapshot.canonicalText().text).toBe(before);
    });
});

describe('an allowance outside the accepted shape is a configuration fault', () => {
    test('an unknown limit key is refused with the settings code', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxNotALimit: 4 }));

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).not.toBe('');
    });

    test('a zero allowance is refused rather than treated as unlimited', () => {
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: p1, offset: 2, affinity: 'downstream', text: 'X' } as unknown as InsertTextCommand], settings({ maxInsertedCodePoints: 0 }));

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
    });

    test('every transaction limit key is nameable from the closed vocabulary', () => {
        expect(TRANSACTION_LIMIT_KEYS.length).toBe(8);
    });
});
