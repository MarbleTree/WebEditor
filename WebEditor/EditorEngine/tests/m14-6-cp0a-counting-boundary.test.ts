// WE-M1.4.6 (CP0-A): a bounded count has to say whether it stopped.
//
// The working-copy gate compares a tally against an allowance with a greater-than test. A counter that stops at its
// own allowance reports the SAME figure for a model that exactly fits that allowance and for one that overflows it,
// so at the point where the allowance equals the counting boundary an oversized intermediate state is accepted and a
// later command can shrink it back inside the allowance before publication. The approved range for the working-copy
// allowance reaches MODEL_NODE_CEILING and the tally used to be taken under MODEL_NODE_CEILING, so that point is
// reachable by configuration. The correction keeps the two cases apart: the counting allowance is always taken one
// node past the allowance it is compared with, and the gate's own truncation flags are honoured, so a count that
// stopped early is refused as a lower bound rather than read as an exact figure. Legitimate exactly-at-limit models
// still apply, and no inherited allowance is widened.
//
// Every figure below is measured through the engine's own traversals at a small scale; no 100-million-node document
// is allocated. The small pinned boundary reproduces the ceiling-equality configuration exactly, and the ceiling
// itself is checked arithmetically.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SnapshotOptions } from '../src/snapshot/types';
import { ClearMarksCommand, InsertTextCommand, SetMarksCommand, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';
import { countShapeNodes, SHAPE_LIMIT_CODE } from '../src/validation/model-shape';
import { defaultModelLimits, MODEL_NODE_CEILING, ModelLimits } from '../src/validation/limits';
import { createWorkingView } from '../src/transactions/workingState';
import { countingLimitsOf } from '../src/transactions/structuralMutation';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Two plain paragraphs: 6 structures the walk visits, 7 canonical model nodes, no preserved payload.
const plainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);
// Two colour marks, so the canonical count sits three nodes above the structural walk: 10 structures, 13 model nodes.
// This is the fixture that separates "the walk fits" from "the canonical count fits" by more than one node, which is
// what a capped count needs in order to be observable at all.
const twoColourSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abc","marks":[{"type":"color","value":"#FF0000"}]},{"text":"def"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghi","marks":[{"type":"color","value":"#FF0000"}]},{"text":"j"}]}',
);

// A preserved payload bag whose array has `items` numbers in it. The untouched paragraph carries it, so the payload
// charge is present in every state of the transaction, before and after each command.
function bag(items: number): string {
    let out = '{"a":[';

    for (let i = 1; i <= items; i += 1) {
        out += (i === 1 ? '' : ',') + i;
    }

    return out + ']}';
}

function payloadSource(items: number): string {
    return wrap('{"id":"pA","type":"paragraph","content":[{"text":"abcdef","customField":' + bag(items) + '}]},{"id":"pB","type":"paragraph","content":[{"text":"ghij"}]}');
}

function modelOf(source: string): DocumentModel {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    return loaded.document as DocumentModel;
}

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

/** The tally the accepted gate charges under a node allowance, with the CP0-A completeness flags. */
function tally(source: string, allowance: number): { modelNodes: number; payloadNodes: number; modelCountIncomplete: boolean; payloadCountIncomplete: boolean } {
    return countShapeNodes(modelOf(source), 'Document', { ...defaultModelLimits(), maxNodes: allowance });
}

/**
 * The working-state pass over a model, read under a node allowance equal to the working-copy allowance exactly as
 * `execution.ts` hands it, with the counting boundary pinned by the caller. Pinning the boundary at the allowance is
 * the small-scale reproduction of the only production configuration that reaches it: an allowance of MODEL_NODE_CEILING
 * counted under MODEL_NODE_CEILING.
 */
function view(source: string, allowance: number, countingCeiling: number): { ok: boolean; modelNodes: number; payloadNodes: number; countIncomplete: boolean; overBudget: boolean; nodes: number; message: string } {
    const out = createWorkingView(modelOf(source), allowance, { ...defaultModelLimits(), maxNodes: allowance }, 16, countingCeiling);

    return {
        ok: out.ok,
        modelNodes: out.modelNodes,
        payloadNodes: out.payloadNodes,
        countIncomplete: out.countIncomplete,
        overBudget: out.overBudget,
        nodes: out.nodes,
        message: out.diagnostics.length === 0 ? '' : out.diagnostics[0].message,
    };
}

// Command marks carry the in-memory colour shape; the short string form is only valid inside authored JSON.
const colourMark = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(container: SnapshotAddress, offset: number, text: string): InsertTextCommand {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text } as unknown as InsertTextCommand;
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

const plain = own(plainSource);
const twoColour = own(twoColourSource);
// The payload documents whose preserved payload charges are 9 and 10 canonical payload nodes respectively.
const payloadNine = own(payloadSource(7));
const payloadTen = own(payloadSource(8));
// The same small document whose snapshot node allowance is the contract's node ceiling, which is the configuration in
// which the working-copy allowance equals the counting boundary.
const ceilingAllowance = own(plainSource, { maxNodes: MODEL_NODE_CEILING });

const LOWER_BOUND = 'The count stopped at its own boundary, so the figure above is a lower bound and the model is larger still.';

describe('a bounded count reports whether it stopped early', () => {
    test('a count that reaches its allowance exactly is complete', () => {
        // 7 canonical model nodes counted under an allowance of 7: the figure is the model's own count, and neither
        // counter says it stopped.
        const exact = tally(plainSource, 7);

        expect(exact.modelNodes).toBe(7);
        expect(exact.payloadNodes).toBe(0);
        expect(exact.modelCountIncomplete).toBe(false);
        expect(exact.payloadCountIncomplete).toBe(false);
    });

    test('a count that runs into its allowance is a lower bound and is marked as one', () => {
        const capped = tally(plainSource, 6);

        expect(capped.modelNodes).toBe(6);
        expect(capped.modelCountIncomplete).toBe(true);
        expect(capped.payloadCountIncomplete).toBe(false);
    });

    test('the preserved payload counter reports its own truncation independently of the model counter', () => {
        // The payload charge of this document is 9 nodes while its model charge is only 7, so an allowance of 8 leaves
        // the model counter complete and truncates the payload counter. The two signals are separate halves of the
        // guarantee: a caller cannot infer payload completeness from a model figure.
        const exact = tally(payloadSource(7), 9);
        const capped = tally(payloadSource(7), 8);

        expect(exact.payloadNodes).toBe(9);
        expect(exact.modelNodes).toBe(7);
        expect(exact.payloadCountIncomplete).toBe(false);
        expect(exact.modelCountIncomplete).toBe(false);

        expect(capped.payloadNodes).toBe(8);
        expect(capped.payloadCountIncomplete).toBe(true);
        expect(capped.modelCountIncomplete).toBe(false);
    });

    test('an exact payload allowance and a payload allowance plus one are distinguishable', () => {
        const exact = tally(payloadSource(9), 11);
        const over = tally(payloadSource(9), 10);

        expect(exact.payloadNodes).toBe(11);
        expect(exact.payloadCountIncomplete).toBe(false);
        expect(over.payloadNodes).toBe(10);
        expect(over.payloadCountIncomplete).toBe(true);
    });
});

describe('the counting allowance is always above the allowance the figure is compared with', () => {
    test('the prediction sites keep counting under the contract ceiling', () => {
        // The default is unchanged, so the WE-M1.4.4 node-prediction sites count exactly as they did before CP0-A.
        const raised = countingLimitsOf(defaultModelLimits());

        expect(raised.maxNodes).toBe(MODEL_NODE_CEILING);
        expect(raised.maxTextRunCodePoints).toBe(defaultModelLimits().maxTextRunCodePoints);
        expect(raised.maxInlineExtensionBytes).toBe(defaultModelLimits().maxInlineExtensionBytes);
        expect(raised.maxResourceInlineBytes).toBe(defaultModelLimits().maxResourceInlineBytes);
        expect(raised.maxBlockDepth).toBe(defaultModelLimits().maxBlockDepth);
    });

    test('no allowance is widened beyond the boundary the caller asked to count under', () => {
        const narrowed = countingLimitsOf({ ...defaultModelLimits(), maxNodes: 9 }, 10);

        expect(narrowed.maxNodes).toBe(10);
        expect(narrowed.maxTextRunCodePoints).toBe(defaultModelLimits().maxTextRunCodePoints);
        expect(narrowed.maxInlineExtensionBytes).toBe(defaultModelLimits().maxInlineExtensionBytes);
    });

    test('at the ceiling-equality configuration the count is taken one node past the allowance', () => {
        // The production boundary CP0-A exists for: an allowance that equals MODEL_NODE_CEILING, which the approved
        // range permits and which the working-copy budget inherits from the origin snapshot. Counting under the
        // allowance itself would cap both an exact and an oversized model at the same figure, so the boundary the
        // working-state pass uses is one node past it. Checked arithmetically rather than by allocating a document
        // with a hundred million nodes.
        const atCeiling: ModelLimits = { ...defaultModelLimits(), maxNodes: MODEL_NODE_CEILING };
        const boundary = countingLimitsOf(atCeiling, MODEL_NODE_CEILING);
        const lifted = countingLimitsOf(atCeiling, MODEL_NODE_CEILING + 1);

        expect(atCeiling.maxNodes).toBe(MODEL_NODE_CEILING);
        expect(boundary.maxNodes).toBe(MODEL_NODE_CEILING);
        expect(lifted.maxNodes).toBe(MODEL_NODE_CEILING + 1);
        expect(lifted.maxNodes > atCeiling.maxNodes).toBe(true);
    });

    test('a snapshot may legitimately carry a node allowance equal to the counting ceiling', () => {
        // The source-level reachability premise: the approved range for the allowance is inclusive of the ceiling, and
        // the working-copy budget inherits it, so the ambiguous configuration is not hypothetical.
        const result = applyTransaction(ceilingAllowance, [insertText(addressIn(ceilingAllowance, 'p2'), 1, 'X')], settings({ maxWorkingCopyNodes: MODEL_NODE_CEILING }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });
});

describe('the working-copy gate distinguishes exact from exceeded at the ambiguous boundary', () => {
    test('an exactly-at-limit model applies when the boundary equals the allowance', () => {
        // Model nodes: 7 against an allowance of 7 counted under a boundary of 7. This is the case CP0-A must not
        // break by rejecting every exactly-at-limit model.
        const exact = view(plainSource, 7, 7);

        expect(exact.ok).toBe(true);
        expect(exact.modelNodes).toBe(7);
        expect(exact.countIncomplete).toBe(false);
        expect(exact.overBudget).toBe(false);
    });

    test('an exactly-at-limit model applies when the canonical count exceeds the walk', () => {
        // 13 canonical model nodes against 10 structures, allowance 13, boundary pinned at 13: the state fits exactly
        // and the gate says so rather than stopping at the boundary.
        const exact = view(twoColourSource, 13, 13);

        expect(exact.ok).toBe(true);
        expect(exact.modelNodes).toBe(13);
        expect(exact.nodes).toBe(10);
        expect(exact.countIncomplete).toBe(false);
    });

    test('an allowance plus one is refused with the true figure, not a capped one', () => {
        // 13 model nodes against an allowance of 12 whose boundary is pinned at 12. A counter that stopped at 12 would
        // report 12 and be indistinguishable from an exactly-at-limit state; the lifted boundary reports 13.
        const over = view(twoColourSource, 12, 12);

        expect(over.ok).toBe(false);
        expect(over.modelNodes).toBe(13);
        expect(over.countIncomplete).toBe(false);
        expect(over.message).toContain('13 canonical model nodes and 0 preserved payload nodes against an allowance of 12, where the structural walk alone visited only 10 structures');
        expect(over.message).not.toContain(LOWER_BOUND);
    });

    test('a count that cannot reach past its own boundary is refused as a lower bound', () => {
        // 13 model nodes against an allowance of 11: even the lifted boundary of 12 stops short, so the figure is a
        // lower bound. The refusal is the same refusal either way, which is the point - an incomplete count can never
        // be read as an exact one.
        const capped = view(twoColourSource, 11, 11);

        expect(capped.ok).toBe(false);
        expect(capped.modelNodes).toBe(12);
        expect(capped.countIncomplete).toBe(true);
        expect(capped.message).toContain(LOWER_BOUND);
    });

    test('an exactly-at-limit preserved payload applies when the boundary equals the allowance', () => {
        const exact = view(payloadSource(7), 9, 9);

        expect(exact.ok).toBe(true);
        expect(exact.payloadNodes).toBe(9);
        expect(exact.modelNodes).toBe(7);
        expect(exact.countIncomplete).toBe(false);
    });

    test('a preserved payload one node over the allowance is refused with the true figure', () => {
        const over = view(payloadSource(8), 9, 9);

        expect(over.ok).toBe(false);
        expect(over.payloadNodes).toBe(10);
        expect(over.countIncomplete).toBe(false);
        expect(over.message).toContain('7 canonical model nodes and 10 preserved payload nodes against an allowance of 9, where the structural walk alone visited only 6 structures');
        expect(over.message).not.toContain(LOWER_BOUND);
    });

    test('a preserved payload the boundary cannot reach is refused as a lower bound', () => {
        const capped = view(payloadSource(9), 9, 9);

        expect(capped.ok).toBe(false);
        expect(capped.payloadNodes).toBe(10);
        expect(capped.countIncomplete).toBe(true);
        expect(capped.message).toContain(LOWER_BOUND);
    });

    test('the same document counted under the contract ceiling reports its true payload figure', () => {
        // The boundary only caps what exceeds it: with the ceiling above the model, the same state reports 11 payload
        // nodes and no incompleteness, so the flag is a property of the count, not of the document.
        const ceiling = view(payloadSource(9), 9, MODEL_NODE_CEILING);

        expect(ceiling.ok).toBe(false);
        expect(ceiling.payloadNodes).toBe(11);
        expect(ceiling.countIncomplete).toBe(false);
    });

    test('a successful working view never reports an incomplete count', () => {
        const out = createWorkingView(modelOf(twoColourSource), 4096, defaultModelLimits(), 16);

        expect(out.ok).toBe(true);
        expect(out.view).not.toBeNull();
        expect(out.countIncomplete).toBe(false);
        expect(out.modelNodes).toBe(13);
        expect(out.diagnostics).toHaveLength(0);
    });
});

describe('a transaction refuses an oversized intermediate state before a later command can conceal it', () => {
    test('an origin state over the working-copy allowance refuses before any command executes', () => {
        // The private copy is itself gate-checked under the working-copy allowance, so an origin state that already
        // exceeds it is refused on the copy rather than on a rebuilt working view. Either way the answer is a refusal:
        // a gate that stops at its allowance never reports that as acceptance.
        const before = twoColour.canonicalText().text;
        const result = applyTransaction(twoColour, [insertText(addressIn(twoColour, 'p2'), 1, 'X'), insertText(addressIn(twoColour, 'p2'), 2, 'Y')], settings({ maxWorkingCopyNodes: 12 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(result)).toContain('the model exceeds the configured node budget');
        expect(firstMessage(result)).not.toContain(LOWER_BOUND);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(twoColour.canonicalText().text).toBe(before);
    });

    test('the same transaction applies at the exact allowance', () => {
        const result = applyTransaction(twoColour, [insertText(addressIn(twoColour, 'p2'), 1, 'X'), insertText(addressIn(twoColour, 'p2'), 2, 'Y')], settings({ maxWorkingCopyNodes: 13 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(result.snapshot).not.toBeNull();
        expect(result.mapping).not.toBeNull();
    });

    test('an exactly-at-limit preserved payload applies across two commands', () => {
        const result = applyTransaction(payloadNine, [insertText(addressIn(payloadNine, 'pB'), 1, 'X'), insertText(addressIn(payloadNine, 'pB'), 2, 'Y')], settings({ maxWorkingCopyNodes: 9 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
    });

    test('a preserved payload one node over the allowance refuses although every command is legal', () => {
        const result = applyTransaction(payloadTen, [insertText(addressIn(payloadTen, 'pB'), 1, 'X'), insertText(addressIn(payloadTen, 'pB'), 2, 'Y')], settings({ maxWorkingCopyNodes: 9 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(result)).toContain('a preserved payload is larger or deeper than the configured allowance permits');
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
    });

    test('intermediate growth a later command would shrink still refuses at the true figure', () => {
        // The colour mark splits a run and adds a nested mark value, so the peak is 11 canonical nodes where the walk
        // sees only 9 structures; clearing the mark afterwards would leave the origin's 7. The peak is what is charged,
        // and it is charged as its real size rather than as a figure capped at the allowance.
        const result = applyTransaction(plain, [setMarks(addressIn(plain, 'p1'), 1, 3, [colourMark]), clearMarks(addressIn(plain, 'p1'), 1, 3, [colourMark])], settings({ maxWorkingCopyNodes: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SHAPE_LIMIT_CODE);
        expect(firstMessage(result)).toContain('11 canonical model nodes');
        expect(firstMessage(result)).toContain('against an allowance of 10');
        expect(firstMessage(result)).not.toContain(LOWER_BOUND);
        // The refusal is raised while rebuilding the resolution surface for command 2, so the first command had
        // already mutated the private copy. The published answer still reports nothing applied and publishes nothing,
        // which is the atomicity guarantee: a concealed intermediate violation cannot leave a partial transaction behind.
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a working copy too small for the origin content is refused before any copy is allocated', () => {
        const result = applyTransaction(twoColour, [insertText(addressIn(twoColour, 'p2'), 1, 'X')], settings({ maxWorkingCopyNodes: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(nothingPublished(result)).toBe(true);
    });

    test('the final-result allowance stays independent of the working-copy allowance', () => {
        const below = applyTransaction(twoColour, [insertText(addressIn(twoColour, 'p2'), 1, 'X')], settings({ maxWorkingCopyNodes: 4096, maxResultNodes: 12 }));
        const exact = applyTransaction(twoColour, [insertText(addressIn(twoColour, 'p2'), 1, 'X')], settings({ maxWorkingCopyNodes: 4096, maxResultNodes: 13 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(SHAPE_LIMIT_CODE);
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
    });
});
