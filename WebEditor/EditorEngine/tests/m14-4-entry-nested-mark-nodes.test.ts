// WE-M1.4.4 entry correction: the WE-M1.4.3-R1 split prediction accounted for a partitioned text run as
// `1 + marks.length`, which counts the new inline record and its immediate mark records but not the nested
// canonical model records a mark carries - the `ColorValue` behind a `color` or `highlight` mark being the
// authorized case in the pinned model. The correction reuses the accepted `countShapeNodes` helper so the
// prediction charges the whole copied inline subtree, and no second counting definition is introduced.
//
// Every requirement below is measured from the applied result through the canonical gate's own traversal, exactly
// as CP03 does, so the test never restates a counting rule: it names the figure the gate charges and proves the
// preflight agrees with it at allowance minus one, at the allowance and above it.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    TRANSACTION_CODE,
    TRANSACTION_STATUS,
    SplitBlockCommand,
    TransactionResult,
} from '../src/transactions/types';
import { countShapeNodes } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';

function wrap(blocks: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// One document per mark shape. The second paragraph exists so the split has a sibling to shift, which is what
// makes the address-correction path run as well.
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

const unmarkedSource = wrap('{"id":"pU","type":"paragraph","content":[{"text":"abcdef"}]},' + tail);
const simpleMarksSource = wrap('{"id":"pS","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"},{"type":"italic"},{"type":"underline"}]}]},' + tail);
const colorMarksSource = wrap('{"id":"pC","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"},{"type":"color","value":"#FF0000"}]}]},' + tail);
const highlightSource = wrap('{"id":"pH","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"highlight","value":"#00FF00"}]}]},' + tail);
const themeColorSource = wrap('{"id":"pT","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":{"theme":"accent1","tint":0.5}}]}]},' + tail);
// The pinned shape table gives a mark exactly one nested canonical model record, `value: ColorValue`, and only the
// `color` and `highlight` mark types carry it - a run carrying both is warning-bearing and protected, so it can
// never be partitioned. This run therefore carries one colour record alongside three ordinary marks.
const mixedNestedSource = wrap('{"id":"pN","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"color","value":"#123456"},{"type":"link","href":"https://example.test"},{"type":"bold"}]}]},' + tail);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const unmarked = own(unmarkedSource);
const simpleMarks = own(simpleMarksSource);
const colorMarks = own(colorMarksSource);
const highlight = own(highlightSource);
const themeColor = own(themeColorSource);
const mixedNested = own(mixedNestedSource);

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function split(container: SnapshotAddress, offset: number, newId: string): SplitBlockCommand {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId } as unknown as SplitBlockCommand;
}

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/**
 * The exact number of model nodes the canonical gate charges for a published result, measured the accepted way:
 * the snapshot prints its canonical form, that form is re-read, and the gate's own counting traversal runs over
 * it. No counting rule is restated here.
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

describe('the split prediction charges the whole copied inline subtree', () => {
    // The baseline the inherited formula already got right: an unmarked run costs its inline record and nothing
    // below it, so the gate grows by the paragraph record plus that one inline record.
    test('partitioning an unmarked text run grows the gate by two nodes', () => {
        const result = applyTransaction(unmarked, [split(addressIn(unmarked, 'pU'), 2, 'pTailU')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(unmarked)).toBe(2);
    });

    // Still correct under the inherited formula: three ordinary marks carry no nested record, so the run subtree is
    // one inline record plus three mark records.
    test('partitioning a run carrying three simple marks grows the gate by five nodes', () => {
        const result = applyTransaction(simpleMarks, [split(addressIn(simpleMarks, 'pS'), 2, 'pTailS')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(simpleMarks)).toBe(5);
    });

    // The correction itself. `1 + marks.length` charges four nodes for this run subtree; the gate charges five,
    // because the `color` mark carries a ColorValue record that the tail copy duplicates.
    test('partitioning a run carrying a color mark with a ColorValue grows the gate by five nodes', () => {
        const result = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pTailC')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(colorMarks)).toBe(5);
    });

    test('partitioning a run carrying a highlight mark with a ColorValue grows the gate by four nodes', () => {
        const result = applyTransaction(highlight, [split(addressIn(highlight, 'pH'), 2, 'pTailH')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(highlight)).toBe(4);
    });

    // A theme reference written as an object is the same single ColorValue record, so the figure does not depend
    // on the literal spelling the author used.
    test('a color mark written as a theme reference carries one nested record', () => {
        const result = applyTransaction(themeColor, [split(addressIn(themeColor, 'pT'), 2, 'pTailT')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(themeColor)).toBe(4);
    });

    // One inline record, three mark records and one colour record. The inherited formula charged five, missing the
    // colour record even though it counted every mark correctly.
    test('a run carrying a colour record alongside ordinary marks grows the gate by six nodes', () => {
        const result = applyTransaction(mixedNested, [split(addressIn(mixedNested, 'pN'), 2, 'pTailN')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(mixedNested)).toBe(6);
    });
});

describe('the corrected prediction is exact at the allowance', () => {
    /**
     * The CP03 triple, applied to the corrected shapes. The requirement is measured from the applied result, so
     * one node under must refuse with the preflight's own figure naming that same requirement, and the allowance
     * itself and one node over must both apply.
     */
    function expectTriple(origin: Snapshot, id: string, newId: string, label: string): void {
        const generous = applyTransaction(origin, [split(addressIn(origin, id), 2, newId)], settings({ maxResultNodes: 4096 }));

        if (generous.status !== TRANSACTION_STATUS.applied || generous.snapshot === null) {
            throw new Error('the generous allowance must apply for ' + label + ': ' + generous.status + ' ' + JSON.stringify(generous.diagnostics));
        }

        const required = gateNodes(generous.snapshot);

        const below = applyTransaction(origin, [split(addressIn(origin, id), 2, newId)], settings({ maxResultNodes: required - 1 }));
        const exact = applyTransaction(origin, [split(addressIn(origin, id), 2, newId)], settings({ maxResultNodes: required }));
        const above = applyTransaction(origin, [split(addressIn(origin, id), 2, newId)], settings({ maxResultNodes: required + 1 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(below.diagnostics[0].message).toContain('predicted to require ' + required + ' model nodes');
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(above.status).toBe(TRANSACTION_STATUS.applied);
    }

    test('a partitioned coloured run refuses one node under the requirement', () => {
        expectTriple(colorMarks, 'pC', 'pTailC', 'color mark with a ColorValue');
    });

    test('a partitioned highlighted run refuses one node under the requirement', () => {
        expectTriple(highlight, 'pH', 'pTailH', 'highlight mark with a ColorValue');
    });

    test('a partitioned run with a colour record and ordinary marks refuses one node under the requirement', () => {
        expectTriple(mixedNested, 'pN', 'pTailN', 'colour record with ordinary marks');
    });

    test('a partitioned run with three simple marks refuses one node under the requirement', () => {
        expectTriple(simpleMarks, 'pS', 'pTailS', 'three simple marks');
    });
});

describe('the correction refuses predictably and atomically', () => {
    test('the oversized split publishes no snapshot, no mapping and no applied count', () => {
        const generous = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pProbe')], settings({ maxResultNodes: 4096 }));
        const required = gateNodes(generous.snapshot as Snapshot);

        const refused = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pProbe')], settings({ maxResultNodes: required - 1 }));

        expect(nothingPublished(refused)).toBe(true);
        expect(refused.mapping).toBeNull();
        expect(refused.commandsApplied).toBe(0);
    });

    test('the origin snapshot is byte-identical after a predictable refusal', () => {
        const before = colorMarks.canonicalText();
        const generous = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pProbe')], settings({ maxResultNodes: 4096 }));
        const required = gateNodes(generous.snapshot as Snapshot);

        applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pProbe')], settings({ maxResultNodes: required - 1 }));
        const after = colorMarks.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(before.text);
    });

    test('the origin snapshot is byte-identical after the split applies', () => {
        const before = highlight.canonicalText();

        const result = applyTransaction(highlight, [split(addressIn(highlight, 'pH'), 2, 'pTailH')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const after = highlight.canonicalText();

        expect(after.ok).toBe(true);
        expect(after.text).toBe(before.text);
    });

    // The published result must be a distinct owned snapshot even though the correction only changes a prediction.
    test('the corrected split still publishes a distinct owned result snapshot', () => {
        const result = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pTailC')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.snapshot).not.toBeNull();
        expect(result.snapshot).not.toBe(colorMarks);
        expect(result.mapping).not.toBeNull();
    });
});

describe('shared mark objects are counted by occurrence, not by identity', () => {
    // The split partitions a run with a shallow copy, so the head and the tail hold the same mark objects. The
    // accepted gate treats a value that merely appears twice as shared rather than cyclic, so it charges the
    // subtree once per occurrence position - which is exactly what the corrected prediction relies on.
    test('sharing one marks array between two runs does not reduce the gate count', () => {
        const separate = loadDocument(wrap('{"id":"pA","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"}]},{"text":"cd","marks":[{"type":"color","value":"#FF0000"}]}]}'), null);
        const shared = loadDocument(wrap('{"id":"pA","type":"paragraph","content":[{"text":"ab","marks":[{"type":"color","value":"#FF0000"}]},{"text":"cd","marks":[{"type":"color","value":"#FF0000"}]}]}'), null);

        if (!separate.accepted || !shared.accepted) {
            throw new Error('both documents must be accepted');
        }

        const sharedModel = shared.document as DocumentModel;
        const sharedContent = sharedModel.sections[0].blocks[0].content;
        sharedContent[1].marks = sharedContent[0].marks;

        expect(countShapeNodes(separate.document as DocumentModel, 'Document', defaultModelLimits()).modelNodes)
            .toBe(countShapeNodes(sharedModel, 'Document', defaultModelLimits()).modelNodes);
    });

    // The consequence in the real path: the two halves of a partitioned coloured run each cost a colour record,
    // so the growth is the full subtree even though the two halves share every mark object.
    test('the two halves of a partitioned coloured run each cost a colour record', () => {
        const result = applyTransaction(colorMarks, [split(addressIn(colorMarks, 'pC'), 2, 'pTailC')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const canonical = (result.snapshot as Snapshot).canonicalText();
        const markOccurrences = canonical.text.split('"color"').length - 1;
        const colourLiterals = canonical.text.split('"#FF0000"').length - 1;

        expect(markOccurrences).toBe(2);
        expect(colourLiterals).toBe(2);
    });
});
