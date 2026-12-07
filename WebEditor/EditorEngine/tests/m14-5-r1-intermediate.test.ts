// WE-M1.4.5-R1 (F04): the private working state is bounded in the SAME canonical model-node domain the accepted
// counting definition uses, not merely by the structural walk that builds its resolution indexes. A model can hold
// fewer structures than the working-copy allowance while holding more canonical model nodes than it - the difference
// being the document's `meta` record, paragraph format and layout records, nested mark-value records and registry
// entries - so an intermediate state could otherwise grow past the allowance and be concealed by a later command
// that shrinks it again. Every rebuild between commands is checked, and the final canonical validation stays the
// backstop for the published result rather than the only check.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SnapshotOptions } from '../src/snapshot/types';
import { ClearMarksCommand, InsertTextCommand, ReplaceSelectionCommand, SetMarksCommand, SplitBlockCommand, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';
import { countShapeNodes, SHAPE_LIMIT_CODE } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';
import { walkStructure } from '../src/traversal/walker';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Two plain paragraphs. A colour mark over part of the first one splits its run in three and adds a mark record
// plus a nested colour value record, which is the smallest intermediate growth that the structural walk under-counts.
const plainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);
// The same document with the second paragraph's run already bold, so clearing that mark makes the two runs equivalent
// and normalization merges them: the peak is intermediate and the result is smaller than the peak.
const boldTailSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"abcd","marks":[{"type":"bold"}]},{"text":"efgh"}]}',
);

function own(source: string, limits?: Record<string, number>): Snapshot {
    const loaded = loadDocument(source, null);
    const options: Record<string, unknown> = {};

    if (limits !== undefined) {
        options.limits = limits;
    }

    const made = createSnapshot(loaded.document as DocumentModel, options as unknown as SnapshotOptions);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const boldTail = own(boldTailSource);
// A snapshot whose inherited run allowance is 6 code points, so an intermediate run of seven is a semantic violation
// the published result would not have carried.
const runBound = own(boldTailSource, { maxTextRunCodePoints: 6 });

const colour = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function setMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        marks,
    } as unknown as ClearMarksCommand;
}

function insertText(container: SnapshotAddress, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
}

function splitBlock(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SplitBlockCommand;
}

function replaceRange(container: SnapshotAddress, first: number, second: number, text: string): ReplaceSelectionCommand {
    return {
        kind: 'replaceSelection',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        text,
    } as unknown as ReplaceSelectionCommand;
}

function settings(limits: Record<string, number>): unknown {
    return { limits };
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

/** The two counts the working-state pass charges, measured through the engine's own traversals. */
function countsOf(source: string): { walk: number; modelNodes: number; payloadNodes: number } {
    const model = loadDocument(source, null).document as DocumentModel;
    const walked = walkStructure(model, 4096, 'measure');
    const tally = countShapeNodes(model, 'Document', defaultModelLimits());

    return { walk: walked.nodes.length, modelNodes: tally.modelNodes, payloadNodes: tally.payloadNodes };
}

function canonicalOf(snapshot: Snapshot): string {
    return snapshot.canonicalText().text;
}

describe('the working-copy allowance is stated in the canonical model-node domain', () => {
    test('the origin document already counts more canonical nodes than structures', () => {
        // The measurement the rest of this file depends on: the accepted gate charges the document's `meta` record,
        // which the structural walk does not visit, so the two counters differ before a command runs at all.
        const measured = countsOf(plainSource);

        expect(measured.walk).toBe(6);
        expect(measured.modelNodes).toBe(7);
        expect(measured.payloadNodes).toBe(0);
    });

    test('an intermediate state whose canonical count exceeds the allowance refuses although its walk fits', () => {
        // The colour mark leaves three runs, one mark record and one nested colour value: 9 structures, 11 canonical
        // model nodes. An allowance of 9 satisfies the walk and the conservative pre-copy bound and still fails the
        // accepted canonical count, which is the F04 refusal path.
        const peak = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 9 }));

        expect(peak.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(peak)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(peak)).toContain('the working document holds more canonical model nodes than the working-copy allowance permits');
        expect(firstMessage(peak)).toContain('11 canonical model nodes and 0 preserved payload nodes against an allowance of 9, where the structural walk alone visited only 9 structures');
        expect(nothingPublished(peak)).toBe(true);
    });

    test('a nested mark-value record is what pushes the intermediate state past the allowance', () => {
        // The same partition with an ordinary mark adds one canonical node where the walk also gains one, so the
        // boundary sits one node lower than the colour case: 10 refuses, 10 applies.
        const boldBelow = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [{ type: 'bold' }]), clearMarks(addressIn(plain, 'p1'), 1, 3, [{ type: 'bold' }])], settings({ maxWorkingCopyNodes: 9 }));
        const boldExact = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [{ type: 'bold' }]), clearMarks(addressIn(plain, 'p1'), 1, 3, [{ type: 'bold' }])], settings({ maxWorkingCopyNodes: 10 }));
        const colourBelow = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 10 }));
        const colourExact = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 11 }));

        expect(boldBelow.status).toBe(TRANSACTION_STATUS.refused);
        expect(boldExact.status).toBe(TRANSACTION_STATUS.applied);
        expect(colourBelow.status).toBe(TRANSACTION_STATUS.refused);
        expect(colourExact.status).toBe(TRANSACTION_STATUS.applied);
        expect(firstMessage(colourBelow)).toContain('11 canonical model nodes and 0 preserved payload nodes against an allowance of 10');
    });

    test('the exact intermediate allowance applies and one node beyond refuses', () => {
        const room = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 11 }));
        const over = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 10 }));

        expect(room.status).toBe(TRANSACTION_STATUS.applied);
        expect(room.commandsApplied).toBe(2);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(over)).toBe(true);
    });

    test('an intermediate peak a later command would shrink still refuses', () => {
        // Clearing the bold mark merges the two runs back into one, so the published result is smaller than the
        // intermediate peak the split produced. The peak is what the allowance measures.
        const peak = applyTransaction(boldTail, [setMarks(addressIn(boldTail, 'p2'), 0, 8, [colour]), clearMarks(addressIn(boldTail, 'p2'), 0, 8, [colour])], settings({ maxWorkingCopyNodes: 12 }));
        const room = applyTransaction(boldTail, [setMarks(addressIn(boldTail, 'p2'), 0, 8, [colour]), clearMarks(addressIn(boldTail, 'p2'), 0, 8, [colour])], settings({ maxWorkingCopyNodes: 13 }));

        expect(peak.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(peak)).toContain('the working document holds more canonical model nodes than the working-copy allowance permits');
        expect(room.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('every intermediate state is bounded, not only the first one', () => {
        // The split leaves the state after command 1 at 9 canonical nodes, well inside the allowance; the colour mark
        // is what crosses it, which is only observable because the view is rebuilt and re-measured after each changing
        // command. The peak is 13 canonical nodes against a structural walk of only 11, so an allowance of 12 satisfies
        // the walk and still refuses.
        const below = applyTransaction(plain, [splitBlock(addressIn(plain, 'p2'), 2, 'pT'), setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 12 }));
        const exact = applyTransaction(plain, [splitBlock(addressIn(plain, 'p2'), 2, 'pT'), setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 13 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('13 canonical model nodes and 0 preserved payload nodes against an allowance of 12, where the structural walk alone visited only 11 structures');
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(3);
    });

    test('the refusal happens before the next command materializes anything', () => {
        const before = canonicalOf(plain);
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour]), splitBlock(addressIn(plain, 'p1'), 2, 'pT')], settings({ maxWorkingCopyNodes: 9 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(plain)).toBe(before);
        // The fault is the intermediate state, not the second command: the split's own coordinates and budgets were
        // never re-resolved, so no oversized materialization was paid for.
        expect(firstMessage(result)).toContain('refuses before executing another command against an oversized intermediate state');
    });
});

describe('intermediate semantic constraints are enforced on the working state', () => {
    test('a run normalization leaves longer than the inherited allowance refuses even though a later split repairs it', () => {
        // Clearing the bold mark makes the two runs equivalent, so normalization concatenates them into an eight
        // code-point run in the intermediate state. The following split would leave two four-code-point runs, which
        // is what the final validation alone would have accepted.
        const result = applyTransaction(runBound, [clearMarks(addressIn(runBound, 'p2'), 0, 8, [{ type: 'bold' }]), splitBlock(addressIn(runBound, 'p2'), 4, 'pT')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(result)).toContain('holds a text run longer than the inherited run allowance permits');
        expect(firstMessage(result)).toContain('8 code points against an allowance of 6');
        expect(nothingPublished(result)).toBe(true);
    });

    test('text growth that stays inside the inherited run allowance across commands applies', () => {
        // Both commands carry origin coordinates, so the second one names origin offset 3 of the run it still sees;
        // the intermediate run after command 1 is five code points and the final run is six, both inside the allowance.
        const result = applyTransaction(runBound, [insertText(addressIn(runBound, 'p2'), 1, 'X'), insertText(addressIn(runBound, 'p2'), 3, 'Y')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
    });

    test('an intermediate run an insertion pushes past the allowance refuses before a later deletion could repair it', () => {
        // The replacement would leave a short run, but it never runs: the state command 1 produced already holds a
        // seven-code-point run against the inherited allowance of six, and that is what the working-state pass charges.
        const result = applyTransaction(runBound, [insertText(addressIn(runBound, 'p2'), 1, 'XYZ'), replaceRange(addressIn(runBound, 'p2'), 1, 7, 'c')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(result)).toContain('7 code points against an allowance of 6');
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('the final result allowance stays independent of the working-copy allowance', () => {
    test('a result over the result-node allowance refuses although every intermediate state fits', () => {
        const below = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 4096, maxResultNodes: 10 }));
        const exact = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 4096, maxResultNodes: 11 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('a working copy too small for the origin content is refused before any copy is allocated', () => {
        // The conservative pre-copy bound is structuralNodeCount + 1, so this is the documented remaining conservative
        // limit: it can price one node more than the origin's own canonical count.
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colour])], settings({ maxWorkingCopyNodes: 6 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(firstMessage(result)).toContain('the refusal happens before any copy is allocated');
        expect(nothingPublished(result)).toBe(true);
    });
});
