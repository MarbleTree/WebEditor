// WE-M1.4.6 (O02): every consumer of a bounded count has to be able to tell a complete figure from a capped one.
//
// CP0-A fixed the intermediate working-copy gate. The audit this file accompanies covers the remaining consumers
// of `countShapeNodes`: the structural split prediction, the structural merge prediction, the mark-mutation
// prediction, the nested formatting and mark-value subtree costs they add, and the preserved-payload counter each
// of them also charges. The audit's conclusion is that an incomplete count cannot reach a resource-safety decision
// at any of those sites, for two reasons that hold together:
//
//   1. each site counts the private working copy at the moment a command is about to run against it, and that model
//      has just passed the CP0-A working-view gate, which counts it under a boundary strictly above the allowance
//      it is compared with and refuses a count that stopped early; and
//   2. each site takes its own tally under `max(modelLimits.maxNodes, MODEL_NODE_CEILING)`, while the allowance it
//      compares the figure with is the effective result allowance, which is clamped to the origin snapshot's own
//      allowance and therefore can never exceed MODEL_NODE_CEILING.
//
// So the figure a prediction reads is always the model's true size. What this file proves is the observable half
// of that guarantee: a prediction refusal names the model's real requirement even when that requirement sits above
// the allowance, which is the case a counter capped at its own allowance would get wrong - it would report a figure
// at or under the allowance, the greater-than comparison would pass, and only the final canonical gate, which a
// later command can shrink away, would answer. Legitimate exactly-at-limit models still apply. No prediction
// mechanism is redesigned here, and no inherited allowance is widened.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    DeleteSelectionCommand,
    MergeBlocksCommand,
    SetMarksCommand,
    SplitBlockCommand,
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    TransactionResult,
} from '../src/transactions/types';
import { countShapeNodes } from '../src/validation/model-shape';
import { defaultModelLimits, MODEL_NODE_CEILING, ModelLimits } from '../src/validation/limits';
import { countingLimitsOf } from '../src/transactions/structuralMutation';
import { transactionLimitsOf } from '../src/transactions/limits';
import { createWorkingView } from '../src/transactions/workingState';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Two plain paragraphs: 7 canonical model nodes, 6 structures, no preserved payload.
const plainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);
// Two colour marks, so the canonical count sits above the structural walk: 11 structures, 13 model nodes. This is
// the fixture in which the walk fits an allowance the canonical count does not.
const twoColourSource = wrap(
    '{"id":"pA","type":"paragraph","content":[{"text":"abc","marks":[{"type":"color","value":"#FF0000"}]},{"text":"def"}]},' +
    '{"id":"pB","type":"paragraph","content":[{"text":"ghi","marks":[{"type":"color","value":"#FF0000"}]},{"text":"j"}]}',
);
// Twenty plain paragraphs, so a prediction requirement sits far above an allowance that is itself far above the
// structural walk of the same document. Every prediction test below uses this shape.
function wideSource(paragraphs: number): string {
    const blocks: string[] = [];

    for (let i = 1; i <= paragraphs; i += 1) {
        blocks.push('{"id":"p' + i + '","type":"paragraph","content":[{"text":"abcdefghij"}]}');
    }

    return wrap(blocks.join(','));
}

// The paragraph being split carries a format record (with an indent and a spacing record) and a layout record (with
// two length values). A split deep-copies both subtrees into the tail, so the requirement grows by far more than the
// single paragraph record a split of an unformatted paragraph costs.
const formattedWide = wideSource(20).replace(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdefghij"}]}',
    '{"id":"p1","type":"paragraph","format":{"align":"center","indent":{"firstLine":12},"spacing":{"before":6,"after":6}},"layout":{"width":165,"height":40},"content":[{"text":"abcdefghij"}]}',
);
// A preserved payload bag whose array holds `items` numbers, carried by the first run of the first paragraph, which
// holds a second run so that offset 3 is a run boundary: a split there copies no run subtree, which keeps the model
// figure at origin + 1 and lets the payload counter's own figure be observed on its own.
function bag(items: number): string {
    let out = '{"a":[';

    for (let i = 1; i <= items; i += 1) {
        out += (i === 1 ? '' : ',') + i;
    }

    return out + ']}';
}

function payloadSource(items: number): string {
    return wrap(
        '{"id":"pA","type":"paragraph","content":[{"text":"abc","customField":' + bag(items) + '},{"text":"def"}]},' +
        '{"id":"pB","type":"paragraph","content":[{"text":"ghij"}]}',
    );
}

function modelOf(source: string): DocumentModel {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    return loaded.document as DocumentModel;
}

function own(source: string, maxNodes: number): Snapshot {
    const made = createSnapshot(modelOf(source), {
        limits: { maxNodes, maxBlockDepth: 24 },
        wire: { maxNestingDepth: 32 },
        maxDiagnostics: 16,
        revision: null,
    } as never);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

function addressIn(snapshot: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function split(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SplitBlockCommand;
}

function merge(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
}

function remove(container: SnapshotAddress, first: number, second: number): DeleteSelectionCommand {
    return {
        kind: 'deleteSelection',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
    } as unknown as DeleteSelectionCommand;
}

function setColour(container: SnapshotAddress, first: number, second: number): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: { anchor: { container, offset: first, affinity: 'downstream' }, focus: { container, offset: second, affinity: 'downstream' } },
        marks: [{ type: 'color', style: '', double: false, href: '', title: '', target: '', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 }, styleId: null, description: '' }],
    } as unknown as SetMarksCommand;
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

function appliedSnapshot(result: TransactionResult, label: string): Snapshot {
    if (result.status !== TRANSACTION_STATUS.applied || result.snapshot === null) {
        throw new Error('the generous allowance must apply for ' + label + ': ' + result.status + ' ' + JSON.stringify(result.diagnostics));
    }

    return result.snapshot;
}

/**
 * The exact number of model nodes the canonical gate charges for a published result. The snapshot prints its
 * canonical form and canonical byte-stability is separately verified, so re-reading that form and running the
 * gate's own counting traversal measures the requirement without restating any counting rule here.
 */
function gateNodes(snapshot: Snapshot): number {
    const canonical = snapshot.canonicalText();

    if (!canonical.ok) {
        throw new Error('the result must print canonically: ' + JSON.stringify(canonical.diagnostics));
    }

    const reparsed = loadDocument(canonical.text, null);

    if (!reparsed.accepted) {
        throw new Error('the canonical form must be accepted: ' + JSON.stringify(reparsed.diagnostics));
    }

    return countShapeNodes(reparsed.document as DocumentModel, 'Document', defaultModelLimits()).modelNodes;
}

function tallyOf(source: string): { modelNodes: number; payloadNodes: number } {
    const tally = countShapeNodes(modelOf(source), 'Document', defaultModelLimits());

    return { modelNodes: tally.modelNodes, payloadNodes: tally.payloadNodes };
}

describe('a working-copy gate figure is the model\'s true size, not its allowance', () => {
    // The gate is what keeps every later figure complete, and CP0-A's own boundary file proves its figure is exact
    // rather than capped. What matters for the audit is the consequence downstream: an allowance equal to the model's
    // own count is accepted, so the exactness is not bought by rejecting legitimate exactly-at-limit models.
    const roomy = own(twoColourSource, 64);

    test('a model exactly at the working-copy allowance still proceeds', () => {
        const exact = own(twoColourSource, 13);
        const result = applyTransaction(exact, [remove(addressIn(exact, 'pA'), 0, 1)], settings({ maxWorkingCopyNodes: 13 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(nothingPublished(result)).toBe(false);
    });

    test('an allowance below the model is refused before any command runs against a copy', () => {
        const result = applyTransaction(roomy, [split(addressIn(roomy, 'pA'), 3, 'pGateFigure')], settings({ maxWorkingCopyNodes: 12 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('the split prediction reports a true requirement', () => {
    const wide = own(wideSource(20), 4096);
    const formatted = own(formattedWide, 4096);

    test('a requirement above the allowance is named in full', () => {
        const generous = appliedSnapshot(applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTailFar')], settings({ maxResultNodes: 4096 })), 'the wide split');
        const required = gateNodes(generous);
        const far = applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTailFar')], settings({ maxResultNodes: required - 3 }));

        expect(far.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(far)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(far)).toContain('predicted to require ' + required + ' model nodes, more than the ' + (required - 3));
        expect(nothingPublished(far)).toBe(true);
    });

    test('the copied format and layout subtrees are charged inside that requirement', () => {
        // A split of an unformatted paragraph costs one paragraph record. A split of a paragraph carrying a format
        // record and a layout record also copies both subtrees into the tail, so its requirement grows by far more.
        // The comparison is between two requirements measured on the same shape, so it does not restate any counting
        // rule, and the refusal has to name the larger figure rather than a figure capped at the allowance.
        const plainRequired = gateNodes(appliedSnapshot(applyTransaction(wide, [split(addressIn(wide, 'p1'), 2, 'pTailPlain')], settings({ maxResultNodes: 4096 })), 'the plain split'));
        const originPlain = tallyOf(wideSource(20)).modelNodes;
        const originFormatted = tallyOf(formattedWide).modelNodes;
        const formattedRequired = gateNodes(appliedSnapshot(applyTransaction(formatted, [split(addressIn(formatted, 'p1'), 2, 'pTailFmt')], settings({ maxResultNodes: 4096 })), 'the formatted split'));

        expect(originFormatted - originPlain).toBe(9);
        expect(formattedRequired - plainRequired).toBeGreaterThan(10);

        const far = applyTransaction(formatted, [split(addressIn(formatted, 'p1'), 2, 'pTailFmt')], settings({ maxResultNodes: formattedRequired - 3 }));
        expect(far.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(far)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(far)).toContain('predicted to require ' + formattedRequired + ' model nodes, more than the ' + (formattedRequired - 3));
        expect(nothingPublished(far)).toBe(true);
    });
});

describe('the merge prediction reports a true figure', () => {
    const wide = own(wideSource(20), 4096);

    test('a merge result above the allowance is named in full', () => {
        const generous = appliedSnapshot(applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings({ maxResultNodes: 4096 })), 'the wide merge');
        const required = gateNodes(generous);
        const far = applyTransaction(wide, [merge(addressIn(wide, 'p1'), addressIn(wide, 'p2'))], settings({ maxResultNodes: required - 3 }));

        expect(far.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(far)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(far)).toContain('predicted to require ' + required + ' model nodes, more than the ' + (required - 3));
        expect(nothingPublished(far)).toBe(true);
    });
});

describe('the mark prediction reports a true figure', () => {
    const wide = own(wideSource(20), 4096);

    test('the post-normalization requirement above the allowance is named in full', () => {
        const generous = appliedSnapshot(applyTransaction(wide, [setColour(addressIn(wide, 'p1'), 1, 3)], settings({ maxResultNodes: 4096 })), 'the colour command');
        const required = gateNodes(generous);
        const far = applyTransaction(wide, [setColour(addressIn(wide, 'p1'), 1, 3)], settings({ maxResultNodes: required - 3 }));

        expect(far.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(far)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(far)).toContain('predicted to require ' + required + ' model nodes after local normalization, more than the ' + (required - 3));
        expect(nothingPublished(far)).toBe(true);
    });

    test('a nested mark value record is charged inside that figure', () => {
        // A `color` mark carries a ColorValue record, which the gate charges as a node of its own, so the figure the
        // refusal names has to include it: counting only the immediate mark record would under-predict and let an
        // over-budget result reach the final gate instead of the preflight.
        const shrunk = appliedSnapshot(applyTransaction(wide, [remove(addressIn(wide, 'p1'), 5, 6)], settings({ maxResultNodes: 4096 })), 'the shrinking command');
        const marked = appliedSnapshot(applyTransaction(wide, [setColour(addressIn(wide, 'p1'), 0, 10)], settings({ maxResultNodes: 4096 })), 'the whole-run colour command');

        expect(gateNodes(marked)).toBe(gateNodes(shrunk) + 2);

        const far = applyTransaction(wide, [setColour(addressIn(wide, 'p1'), 0, 10)], settings({ maxResultNodes: gateNodes(marked) - 3 }));
        expect(firstMessage(far)).toContain('predicted to require ' + gateNodes(marked) + ' model nodes after local normalization');
    });
});

describe('the preserved payload counter stays independent at the prediction sites', () => {
    // The payload charge is deliberately far larger than the model charge, so an allowance equal to the model
    // requirement passes the model comparison and still leaves the payload figure over. A payload counter capped at
    // its allowance would report a figure at or under the allowance, the comparison would pass, and the over-run
    // would reach the final gate instead of the preflight.
    const heavy = own(payloadSource(20), 4096);
    const charges = tallyOf(payloadSource(20));

    test('the fixture separates the two counting domains', () => {
        expect(charges.payloadNodes).toBeGreaterThan(charges.modelNodes + 4);
    });

    test('a split reports the payload over-run with its true figure', () => {
        const generous = appliedSnapshot(applyTransaction(heavy, [split(addressIn(heavy, 'pA'), 3, 'pTailPayload')], settings({ maxResultNodes: 4096 })), 'the payload split');
        const required = gateNodes(generous);
        const result = applyTransaction(heavy, [split(addressIn(heavy, 'pA'), 3, 'pTailPayload')], settings({ maxResultNodes: required }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('already carries ' + charges.payloadNodes + ' payload nodes, more than the ' + required);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a merge reports the same payload over-run with its true figure', () => {
        const generous = appliedSnapshot(applyTransaction(heavy, [merge(addressIn(heavy, 'pA'), addressIn(heavy, 'pB'))], settings({ maxResultNodes: 4096 })), 'the payload merge');
        const required = gateNodes(generous);
        const result = applyTransaction(heavy, [merge(addressIn(heavy, 'pA'), addressIn(heavy, 'pB'))], settings({ maxResultNodes: required }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('already carries ' + charges.payloadNodes + ' payload nodes, more than the ' + required);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a mark command reports the same payload over-run with its true figure', () => {
        // The command targets the run that carries no bag, so the payload charge the prediction reads is still the
        // working copy's own figure.
        const generous = appliedSnapshot(applyTransaction(heavy, [setColour(addressIn(heavy, 'pB'), 0, 4)], settings({ maxResultNodes: 4096 })), 'the payload mark command');
        const required = gateNodes(generous);
        const result = applyTransaction(heavy, [setColour(addressIn(heavy, 'pB'), 0, 4)], settings({ maxResultNodes: required }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('already carries ' + charges.payloadNodes + ' payload nodes, more than the ' + required);
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('the counting boundary can never sit at or below the allowance it is compared with', () => {
    test('the prediction traversal counts at the contract ceiling for every allowed allowance', () => {
        for (const allowance of [1, 2, 64, 65536, MODEL_NODE_CEILING]) {
            const limits: ModelLimits = { ...defaultModelLimits(), maxNodes: allowance };
            const counting = countingLimitsOf(limits);

            expect(counting.maxNodes).toBe(MODEL_NODE_CEILING);
            expect(counting.maxNodes >= allowance).toBe(true);
        }
    });

    test('a transaction node allowance is clamped to the origin snapshot allowance', () => {
        const widened = transactionLimitsOf({ maxWorkingCopyNodes: MODEL_NODE_CEILING + 1024, maxResultNodes: MODEL_NODE_CEILING + 1024 } as never, 4096);

        expect(widened.maxWorkingCopyNodes).toBe(4096);
        expect(widened.maxResultNodes).toBe(4096);
    });

    test('an origin snapshot allowance above the contract ceiling is refused, not accepted', () => {
        const made = createSnapshot(modelOf(plainSource), {
            limits: { maxNodes: MODEL_NODE_CEILING + 1024, maxBlockDepth: 24 },
            wire: { maxNestingDepth: 32 },
            maxDiagnostics: 16,
            revision: null,
        } as never);

        expect(made.ok).toBe(false);
    });

    test('the working-view gate keeps its boundary above a ceiling-equal allowance', () => {
        // With the allowance at the contract ceiling the internal boundary is one node past it, which is the
        // configuration in which a capped count and an exact count used to be indistinguishable.
        const outcome = createWorkingView(modelOf(plainSource), MODEL_NODE_CEILING, defaultModelLimits(), 16);

        expect(outcome.ok).toBe(true);
        expect(outcome.countIncomplete).toBe(false);
        expect(outcome.modelNodes).toBe(7);
        expect(outcome.payloadNodes).toBe(0);
    });
});
