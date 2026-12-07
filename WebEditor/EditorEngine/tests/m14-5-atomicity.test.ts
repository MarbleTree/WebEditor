// WE-M1.4.5: atomicity and cumulative resource accounting for a multi-command transaction.
//
// The transaction is all-or-nothing: a command that fails aborts the whole list, discards the private working
// copy, and publishes neither a snapshot nor a mapping, so a successful earlier command can never escape on its
// own. The eight accepted allowances stay the public family and are charged across the whole transaction rather
// than reset per command, and the working-copy allowance bounds the largest intermediate model rather than the
// sum of every model the transaction passed through.
//
// Every boundary below is the accepted triple: one under the requirement refuses with the preflight naming that
// requirement, the requirement itself applies, and one over it applies.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

const threeSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}',
);

// A paragraph whose only run carries a revision-family mark, so every mutation that would touch it is refused
// by the shared protection policy the WE-M1.4.4-R1 entry correction established.
const protectedSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"comment"}]}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

// The accepted snapshot option proof takes the model and wire limit families and the diagnostic budget as one
// options record, so an unset member is omitted rather than handed in as null.
function ownWithLimits(source: string, limits: Record<string, number>, maxDiagnostics: number): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, { limits, maxDiagnostics } as never);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const three = own(threeSource);
const protectedOrigin = own(protectedSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function positionAt(container: SnapshotAddress, offset: number, affinity: string): unknown {
    return { container, offset, affinity };
}

function selectionBetween(container: SnapshotAddress, first: number, second: number): unknown {
    return { anchor: positionAt(container, first, 'downstream'), focus: positionAt(container, second, 'downstream') };
}

function insertText(snapshotToRead: Snapshot, id: string, offset: number, text: string, affinity: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshotToRead, id), offset, affinity, text };
}

function deleteRange(snapshotToRead: Snapshot, id: string, first: number, second: number): unknown {
    return { kind: 'deleteSelection', selection: selectionBetween(addressIn(snapshotToRead, id), first, second) };
}

function splitBlock(snapshotToRead: Snapshot, id: string, offset: number, newId: string): unknown {
    return { kind: 'splitBlock', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', newId };
}

function mergeBlocks(snapshotToRead: Snapshot, first: string, second: string): unknown {
    return { kind: 'mergeBlocks', first: addressIn(snapshotToRead, first), second: addressIn(snapshotToRead, second) };
}

function setBold(snapshotToRead: Snapshot, id: string, first: number, second: number): unknown {
    return { kind: 'setMarks', selection: selectionBetween(addressIn(snapshotToRead, id), first, second), marks: [{ type: 'bold' }] };
}

function clearBold(snapshotToRead: Snapshot, id: string, first: number, second: number): unknown {
    return { kind: 'clearMarks', selection: selectionBetween(addressIn(snapshotToRead, id), first, second), marks: [{ type: 'bold' }] };
}

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function firstMessage(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].message;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

function stepsOf(result: TransactionResult): unknown[] {
    const mapping = result.mapping as { steps?: unknown[] } | null;

    if (mapping === null || mapping.steps === undefined) {
        throw new Error('a changed outcome must publish a mapping with steps');
    }

    return mapping.steps;
}

describe('a multi-command transaction is all-or-nothing', () => {
    test('a failure in the first command publishes nothing', () => {
        const originBytes = three.canonicalText().text;
        const result = applyTransaction(three, [
            insertText(three, 'p1', 99, 'X', 'downstream'),
            insertText(three, 'p2', 2, 'Y', 'downstream'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe('selection.offsetInvalid');
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(three.canonicalText().text).toBe(originBytes);
    });

    test('a failure in a middle command discards the earlier command that succeeded', () => {
        // The first command alone applies, which is what makes this an atomicity case rather than a validation
        // case: the earlier work is real, and it is still discarded.
        const alone = applyTransaction(three, [setBold(three, 'p2', 1, 3)], null);
        expect(alone.status).toBe(TRANSACTION_STATUS.applied);

        const originBytes = three.canonicalText().text;
        const result = applyTransaction(three, [
            setBold(three, 'p2', 1, 3),
            insertText(three, 'p1', 99, 'Y', 'downstream'),
            setBold(three, 'p3', 1, 3),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe('selection.offsetInvalid');
        expect(nothingPublished(result)).toBe(true);
        expect(three.canonicalText().text).toBe(originBytes);
    });

    test('a failure in the final command discards every earlier command', () => {
        const result = applyTransaction(three, [
            insertText(three, 'p1', 2, 'X', 'downstream'),
            setBold(three, 'p2', 1, 3),
            deleteRange(three, 'p3', 1, 99),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe('selection.offsetInvalid');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a resource refusal after earlier successful commands publishes nothing', () => {
        const result = applyTransaction(three, [
            insertText(three, 'p1', 2, 'X', 'downstream'),
            setBold(three, 'p2', 1, 3),
        ], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a protected-content refusal after an earlier successful command publishes nothing', () => {
        const originBytes = protectedOrigin.canonicalText().text;
        const result = applyTransaction(protectedOrigin, [
            setBold(protectedOrigin, 'p2', 1, 3),
            deleteRange(protectedOrigin, 'p1', 2, 4),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(protectedOrigin.canonicalText().text).toBe(originBytes);
    });

    test('a canonical validation refusal publishes nothing', () => {
        const result = applyTransaction(three, [
            insertText(three, 'p1', 2, 'XY', 'downstream'),
            insertText(three, 'p2', 2, 'ZW', 'downstream'),
        ], settings({ maxResultNodes: 8 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        // The accepted refuse() helper keeps the producer's findings when it has any, so the canonical shape gate
        // reports its own limit code and the transaction layer's contribution is the refused status itself.
        expect(codes(result)).toContain('validation.limit-exceeded');
        expect(firstMessage(result)).toContain('the shape gate stopped at');
        expect(nothingPublished(result)).toBe(true);
    });

    test('no refusal hands out a mapping a caller could use', () => {
        const refusals: TransactionResult[] = [
            applyTransaction(three, [insertText(three, 'p1', 99, 'X', 'downstream')], null),
            applyTransaction(three, [setBold(three, 'p2', 1, 3), insertText(three, 'p1', 99, 'Y', 'downstream')], null),
            applyTransaction(three, [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3)], settings({ maxMappingSteps: 1 })),
            applyTransaction(protectedOrigin, [setBold(protectedOrigin, 'p2', 1, 3), deleteRange(protectedOrigin, 'p1', 2, 4)], null),
        ];

        for (const refusal of refusals) {
            expect(refusal.mapping).toBe(null);
            expect(isOwnedMapping(refusal.mapping as unknown)).toBe(false);
        }
    });

    test('the origin keeps its exact bytes under both success and refusal', () => {
        const before = three.canonicalText().text;

        applyTransaction(three, [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3)], null);
        applyTransaction(three, [insertText(three, 'p1', 99, 'X', 'downstream')], null);
        applyTransaction(three, [setBold(three, 'p2', 1, 3)], settings({ maxAffectedOccurrences: 1 }));
        applyTransaction(three, [splitBlock(three, 'p1', 2, 'pT'), mergeBlocks(three, 'p2', 'p3')], settings({ maxWorkingCopyNodes: 9 }));

        expect(three.canonicalText().text).toBe(before);
    });

    test('a successful transaction publishes exactly one snapshot, never an intermediate one', () => {
        const result = applyTransaction(three, [
            insertText(three, 'p1', 2, 'X', 'downstream'),
            setBold(three, 'p2', 1, 3),
            splitBlock(three, 'p1', 4, 'pT'),
            mergeBlocks(three, 'p2', 'p3'),
        ], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(4);
        expect(result.snapshot !== null).toBe(true);
        expect(stepsOf(result).length).toBe(4);

        const published = result.snapshot as Snapshot;
        const mapping = result.mapping as { resultSnapshotId?: string };

        // One committed result for four commands: the mapping names the same single snapshot the outcome
        // published, so there is no intermediate identity a caller could reach.
        expect(published.identity).not.toBe(three.identity);
        expect(mapping.resultSnapshotId).toBe(published.identity);
    });

    test('an oversized intermediate model refuses even though a later command would shrink it', () => {
        // The split leaves four paragraphs in the private working copy and the merge takes it back to three. The
        // working-copy allowance is a size bound on the intermediate state, so the peak is what matters.
        // WE-M1.4.5-R1 (F04): the bound is now stated in the canonical model-node domain the accepted counting
        // definition uses, which charges the `meta` record the structural walk omits. The four-paragraph peak holds
        // 11 model nodes where its structural walk counted 10, so the boundary moves from 10 to 11.
        const peak = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pT'), mergeBlocks(three, 'p2', 'p3')], settings({ maxWorkingCopyNodes: 10 }));
        const room = applyTransaction(three, [splitBlock(three, 'p1', 2, 'pT'), mergeBlocks(three, 'p2', 'p3')], settings({ maxWorkingCopyNodes: 11 }));

        expect(peak.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(peak)).toContain('the working document holds more canonical model nodes than the working-copy allowance permits');
        expect(nothingPublished(peak)).toBe(true);
        expect(room.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the transaction allowances accumulate rather than reset', () => {
    test('the command allowance covers the whole list, at its boundary and beyond', () => {
        const commands = [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3), mergeBlocks(three, 'p2', 'p3')];

        const exact = applyTransaction(three, commands, settings({ maxCommands: 3 }));
        const below = applyTransaction(three, commands, settings({ maxCommands: 2 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(3);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(below)).toContain('names 3 commands, more than the 2 allowed');
    });

    test('the inserted-text allowance is the sum over every command', () => {
        const commands = [insertText(three, 'p1', 2, 'XY', 'downstream'), insertText(three, 'p2', 2, 'ZW', 'downstream')];

        const exact = applyTransaction(three, commands, settings({ maxInsertedCodePoints: 4 }));
        const below = applyTransaction(three, commands, settings({ maxInsertedCodePoints: 3 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(below)).toContain('before any working copy exists');
    });

    test('the affected-occurrence allowance is the sum over every command', () => {
        const commands = [setBold(three, 'p1', 1, 3), setBold(three, 'p2', 1, 3)];

        const exact = applyTransaction(three, commands, settings({ maxAffectedOccurrences: 8 }));
        const below = applyTransaction(three, commands, settings({ maxAffectedOccurrences: 7 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        // The refusal names the second command's requirement against what the first command left, which is only
        // observable because the allowance was not reset.
        expect(firstMessage(below)).toContain('more than the 3 the affected-occurrence allowance permits');
    });

    test('the structural-change allowance is the sum over every command', () => {
        const commands = [splitBlock(three, 'p1', 2, 'pT'), splitBlock(three, 'p2', 2, 'pU')];

        const exact = applyTransaction(three, commands, settings({ maxStructuralChanges: 6 }));
        const below = applyTransaction(three, commands, settings({ maxStructuralChanges: 5 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('the split would change 3 structural nodes, more than the 2');
    });

    test('the mapping-step allowance is the sum over every command', () => {
        const commands = [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3)];

        const exact = applyTransaction(three, commands, settings({ maxMappingSteps: 2 }));
        const below = applyTransaction(three, commands, settings({ maxMappingSteps: 1 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(stepsOf(exact).length).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        // WE-M1.4.5-R1 (F05-B): the second command's plan proves it changes canonical content, so the exhausted
        // mapping-step allowance now refuses inside the mark primitive before any run is rebuilt. The refusal names
        // that earlier point; the transaction-level check stays as the backstop behind it.
        expect(firstMessage(below)).toContain('already spent the whole mapping-step allowance');
    });

    test('the address-correction allowance is the sum over every command', () => {
        const commands = [splitBlock(three, 'p1', 2, 'pT'), splitBlock(three, 'p2', 2, 'pU')];

        const exact = applyTransaction(three, commands, settings({ maxAddressCorrections: 3 }));
        const below = applyTransaction(three, commands, settings({ maxAddressCorrections: 2 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('bounded enumeration stopped after visiting 1 ID-bearing occurrences');
    });

    test('an allowance that fits each command alone does not fit the pair', () => {
        const commands = [setBold(three, 'p1', 1, 3), setBold(three, 'p2', 1, 3)];

        for (const command of commands) {
            const alone = applyTransaction(three, [command], settings({ maxAffectedOccurrences: 4 }));
            expect(alone.status).toBe(TRANSACTION_STATUS.applied);
        }

        const pair = applyTransaction(three, commands, settings({ maxAffectedOccurrences: 4 }));
        expect(pair.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(pair)).toBe(true);
    });

    test('repeated work on the same occurrence is charged again', () => {
        // Both commands rewrite the same run of p1: the second one is not free because the first already touched
        // it, and the transaction really does that work twice.
        const commands = [setBold(three, 'p1', 1, 3), clearBold(three, 'p1', 1, 3)];

        const exact = applyTransaction(three, commands, settings({ maxAffectedOccurrences: 8 }));
        const below = applyTransaction(three, commands, settings({ maxAffectedOccurrences: 7 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('more than the 3 the affected-occurrence allowance permits');
    });

    test('a command that changes nothing consumes no mapping step', () => {
        const commands = [
            insertText(three, 'p1', 2, 'X', 'downstream'),
            setBold(three, 'p2', 1, 3),
            setBold(three, 'p2', 1, 3),
        ];

        const result = applyTransaction(three, commands, settings({ maxMappingSteps: 2 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(stepsOf(result).length).toBe(2);
    });

    test('multiple structural correction stages are charged even where composition absorbs them', () => {
        // Two splits each enumerate corrections for the siblings that move. The published mapping composes them
        // into two records, but the transaction paid for both stages, and the allowance proves that.
        const commands = [splitBlock(three, 'p1', 2, 'pT'), splitBlock(three, 'p2', 2, 'pU')];
        const result = applyTransaction(three, commands, null);
        const mapping = result.mapping as { addressCorrections?: unknown[] } | null;

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(mapping !== null).toBe(true);
        expect((mapping as { addressCorrections: unknown[] }).addressCorrections.length).toBe(2);

        const tight = applyTransaction(three, commands, settings({ maxAddressCorrections: 2 }));
        expect(tight.status).toBe(TRANSACTION_STATUS.refused);
    });

    test('the node allowances are size bounds rather than sums of every model size', () => {
        // The peak working copy is larger than both the origin and the result, so a bound that fits the result
        // still refuses on the peak; a bound that fits the peak applies even though two models were materialized.
        // WE-M1.4.5-R1 (F04): the peak is measured in canonical model nodes, so 10 is one short of the 11 the
        // four-paragraph peak actually holds and 11 is the exact bound.
        const commands = [splitBlock(three, 'p1', 2, 'pT'), mergeBlocks(three, 'p2', 'p3')];

        const peak = applyTransaction(three, commands, settings({ maxWorkingCopyNodes: 10 }));
        const room = applyTransaction(three, commands, settings({ maxWorkingCopyNodes: 11 }));
        const resultRoom = applyTransaction(three, commands, settings({ maxResultNodes: 20 }));

        expect(peak.status).toBe(TRANSACTION_STATUS.refused);
        expect(room.status).toBe(TRANSACTION_STATUS.applied);
        expect(resultRoom.status).toBe(TRANSACTION_STATUS.applied);
        // Two models were materialized and the allowance was charged against each one's own size, never against
        // their sum: an allowance of 11 covers both separately and refuses only on the peak.
        expect(firstMessage(peak)).toContain('the working document holds more canonical model nodes than the working-copy allowance permits');
    });

    test('planning stays bounded and refuses before the oversized allocation exists', () => {
        const result = applyTransaction(three, [setBold(three, 'p1', 1, 3)], settings({ maxAffectedOccurrences: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('planning stops at this point, so no result run, no normalized collection and no result node is allocated');
    });

    test('a predictable refusal happens before the corresponding oversized materialization', () => {
        // The third mark command is predicted to need 15 model nodes against an allowance of 12, so the transaction
        // refuses at the preflight rather than building the document and letting the final gate reject it.
        const result = applyTransaction(three, [
            setBold(three, 'p1', 1, 3),
            setBold(three, 'p2', 1, 3),
            setBold(three, 'p3', 1, 3),
        ], settings({ maxResultNodes: 12 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('is predicted to require 15 model nodes');
        expect(firstMessage(result)).toContain('the final canonical gate would have refused the same result');
        expect(nothingPublished(result)).toBe(true);
    });

    test('the inherited settings constraints still refuse a malformed allowance on a multi-command list', () => {
        const commands = [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3)];

        const overCeiling = applyTransaction(three, commands, settings({ maxCommands: 5000 }));
        const unknown = applyTransaction(three, commands, { limits: { maxNotAnAllowance: 1 } } as unknown);

        expect(overCeiling.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(overCeiling)).toBe('validation.settingsInvalid');
        expect(unknown.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(unknown)).toBe('validation.settingsInvalid');
    });
});

describe('a refused transaction leaves the origin exactly as it was', () => {
    test('the same failing list fails the same way twice', () => {
        const commands = [setBold(three, 'p2', 1, 3), insertText(three, 'p1', 99, 'Y', 'downstream')];

        const first = applyTransaction(three, commands, null);
        const second = applyTransaction(three, commands, null);

        expect(first.status).toBe(second.status);
        expect(first.diagnostics.map((finding) => finding.code)).toEqual(second.diagnostics.map((finding) => finding.code));
        expect(first.diagnostics.map((finding) => finding.message)).toEqual(second.diagnostics.map((finding) => finding.message));
    });

    test('a later transaction from the same origin is unaffected by an earlier refusal', () => {
        const commands = [insertText(three, 'p1', 2, 'X', 'downstream'), setBold(three, 'p2', 1, 3)];

        applyTransaction(three, [insertText(three, 'p1', 99, 'X', 'downstream')], null);
        const afterRefusal = applyTransaction(three, commands, null);
        const fresh = applyTransaction(three, commands, null);

        expect(afterRefusal.status).toBe(TRANSACTION_STATUS.applied);
        expect(fresh.status).toBe(TRANSACTION_STATUS.applied);
        expect((afterRefusal.snapshot as Snapshot).canonicalText().text).toBe((fresh.snapshot as Snapshot).canonicalText().text);
    });

    test('a refusal never mutates the origin snapshot in place', () => {
        const before = protectedOrigin.canonicalText().text;

        applyTransaction(protectedOrigin, [deleteRange(protectedOrigin, 'p1', 2, 4)], null);
        applyTransaction(protectedOrigin, [splitBlock(protectedOrigin, 'p1', 2, 'pT')], null);
        applyTransaction(protectedOrigin, [setBold(protectedOrigin, 'p1', 2, 4)], null);

        expect(protectedOrigin.canonicalText().text).toBe(before);
        expect(protectedOrigin.canonicalText().text).toContain('"comment"');
    });
});

describe('the inherited model, wire and diagnostic constraints still apply to a multi-command transaction', () => {
    // A two-paragraph document built under a deliberately narrow snapshot option set, so the inherited families
    // differ from the defaults and a transaction can be proved to inherit rather than replace them.
    const pairSource = wrap(
        '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
        '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
    );
    const customOrigin = ownWithLimits(pairSource, { maxNodes: 4096, maxBlockDepth: 40, maxListDepth: 4, maxTableDepth: 2 }, 8);

    test('a transaction allowance can tighten but never widen the inherited node allowance', () => {
        const commands = [insertText(customOrigin, 'p1', 2, 'XY', 'downstream'), setBold(customOrigin, 'p2', 1, 3)];

        const widened = applyTransaction(customOrigin, commands, settings({ maxResultNodes: 999999 }));
        const tightened = applyTransaction(customOrigin, commands, settings({ maxResultNodes: 64 }));

        expect(widened.status).toBe(TRANSACTION_STATUS.applied);
        expect((widened.snapshot as Snapshot).limits.maxNodes).toBe(4096);
        expect(tightened.status).toBe(TRANSACTION_STATUS.applied);
        expect((tightened.snapshot as Snapshot).limits.maxNodes).toBe(64);
    });

    test('the origin own node allowance bounds the result however large the transaction allowance asks for', () => {
        // The result of an insert plus a split needs 9 model nodes. An origin allowed only 8 refuses even though the
        // caller asked for a far larger result allowance, because the accepted resolution takes the smaller figure.
        const tight = ownWithLimits(pairSource, { maxNodes: 8, maxBlockDepth: 24, maxListDepth: 4, maxTableDepth: 2 }, 8);
        const commands = [insertText(tight, 'p1', 2, 'XY', 'downstream'), splitBlock(tight, 'p2', 2, 'pT')];

        const refused = applyTransaction(tight, commands, settings({ maxResultNodes: 999999 }));
        const allowed = applyTransaction(tight, [insertText(tight, 'p1', 2, 'XY', 'downstream')], settings({ maxResultNodes: 999999 }));

        expect(refused.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(refused)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(refused)).toContain('more than the 8 the result model may hold');
        expect(nothingPublished(refused)).toBe(true);
        expect(allowed.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('the result keeps the origin diagnostic allowance and the combined depth bound', () => {
        const commands = [insertText(customOrigin, 'p1', 2, 'XY', 'downstream'), setBold(customOrigin, 'p2', 1, 3)];
        const result = applyTransaction(customOrigin, commands, null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(published.limits.maxDiagnostics).toBe(8);
        expect(published.limits.depthBound).toBe(customOrigin.limits.depthBound);
    });

    test('a narrowed wire allowance refuses the whole transaction before any command runs', () => {
        const commands = [insertText(three, 'p1', 2, 'XY', 'downstream'), setBold(three, 'p2', 1, 3)];
        const result = applyTransaction(three, commands, { wire: { maxEncodedBytes: 1 } } as unknown);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(codes(result)).toContain('json.oversized');
        expect(nothingPublished(result)).toBe(true);
    });
});
