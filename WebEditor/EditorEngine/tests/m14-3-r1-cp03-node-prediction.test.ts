// WE-M1.4.3-R1 (CP03): the result-node prediction is exact, and it is exact in the accounting domain the final
// canonical gate enforces.
//
// The inherited prediction grew the structural walk's count, which visits the document, sections, blocks, inline
// occurrences, marks, list items, rows and cells only. The allowance that actually decides a published result is
// the canonical gate's model-node allowance, and that walk is a strict superset: it also charges the document's
// `meta` record, paragraph `format` and `layout` records and their nested indent, spacing and length value records,
// and the registry entries. A prediction built on the narrower domain under-charges a result that copies a
// paragraph's formatting or layout, so the gate - not the preflight - answers, and the preflight's figure is not
// the requirement.
//
// CP03 therefore reuses the gate's own traversal through `countShapeNodes` rather than defining a second counting
// rule. For every shape below the requirement is measured from the applied result through that same helper, and the
// preflight is proved exact at it: one node under refuses before any result structure exists, the requirement itself
// applies, and one node over applies. Final canonical validation stays mandatory and is the authoritative backstop.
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
    MergeBlocksCommand,
    TransactionResult,
} from '../src/transactions/types';
import { countShapeNodes } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';

function wrap(blocks: string, registry?: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + blocks + ']}]' + (registry === undefined ? '' : ',' + registry) + '}';
}

const NUMBERING_REGISTRY = '"numbering":{"n1":{"levels":[{"level":0,"format":"decimal","text":"%1.","start":1}]}},"numberingInstances":{"i1":{"numberingId":"n1"}}';

// One document per shape, so each triple names exactly one rule.
const plainSource = wrap('{"id":"pBare","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}');
const layoutSource = wrap('{"id":"pLay","type":"paragraph","layout":{"width":165,"height":40},"content":[{"text":"abcdef"}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}');
const formatSource = wrap('{"id":"pFmtFull","type":"paragraph","format":{"align":"center","indent":{"firstLine":12},"spacing":{"before":6,"after":6}},"content":[{"text":"abcdef"}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}');
const registrySource = wrap('{"id":"pReg","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}', NUMBERING_REGISTRY);
const quoteSource = wrap('{"id":"q1","type":"blockquote","quoteStyle":"accent","blocks":[{"id":"pQuote","type":"paragraph","content":[{"text":"abcdef"}]}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}');
const cellSource = wrap('{"id":"t1","type":"table","columns":[{"width":165}],"rows":[{"id":"r1","cells":[{"id":"c1","blocks":[{"id":"pCell","type":"paragraph","content":[{"text":"abcdef"}]}]}]}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}');
const listSource = wrap('{"id":"l1","type":"list","ordered":true,"numberingId":"n1","numberingInstanceId":"i1","items":[{"id":"li1","blocks":[{"id":"pNested","type":"paragraph","content":[{"text":"abcdef"}]}]}]},{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}', NUMBERING_REGISTRY);
// Both paragraphs carry the same layout record, which is what makes the merge authorized at all; the retired
// paragraph's layout subtree is the part of the requirement a merge removes.
const mergeLayoutSource = wrap('{"id":"pL1","type":"paragraph","layout":{"width":165,"height":40},"content":[{"text":"ab"}]},{"id":"pL2","type":"paragraph","layout":{"width":165,"height":40},"content":[{"text":"cd"}]}');

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const plain = own(plainSource);
const layoutDoc = own(layoutSource);
const formatDoc = own(formatSource);
const registryDoc = own(registrySource);
const quoteDoc = own(quoteSource);
const cellDoc = own(cellSource);
const listDoc = own(listSource);
const mergeLayoutDoc = own(mergeLayoutSource);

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

function merge(first: SnapshotAddress, second: SnapshotAddress): MergeBlocksCommand {
    return { kind: 'mergeBlocks', first, second } as unknown as MergeBlocksCommand;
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
 * The exact number of model nodes the canonical gate charges for a published result. A snapshot does not hand out
 * its model, but it does print its canonical form, and canonical byte-stability is separately verified for this
 * engine, so re-reading that form and running the gate's own counting traversal measures the node allowance the
 * result really requires without restating any counting rule.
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

/**
 * The CP03 triple for one shape. The requirement is measured from the applied result, so the test never restates
 * the counting rule; the refusal message naming the same figure is what proves the prediction agrees with the
 * canonical gate rather than refusing for some other reason. A command is built per-snapshot because a structural
 * address carries the identity of the snapshot it was resolved against.
 */
function expectPredictionTriple(origin: Snapshot, command: (origin: Snapshot) => unknown[], label: string): void {
    const generous = applyTransaction(origin, command(origin), settings({ maxResultNodes: 4096 }));

    if (generous.status !== TRANSACTION_STATUS.applied || generous.snapshot === null) {
        throw new Error('the generous allowance must apply for ' + label + ': ' + generous.status + ' ' + JSON.stringify(generous.diagnostics));
    }

    const required = gateNodes(generous.snapshot);

    const below = applyTransaction(origin, command(origin), settings({ maxResultNodes: required - 1 }));
    const exact = applyTransaction(origin, command(origin), settings({ maxResultNodes: required }));
    const above = applyTransaction(origin, command(origin), settings({ maxResultNodes: required + 1 }));

    expect(below.status).toBe(TRANSACTION_STATUS.refused);
    expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
    expect(below.diagnostics[0].message).toContain('predicted to require ' + required + ' model nodes');
    expect(nothingPublished(below)).toBe(true);
    expect(exact.status).toBe(TRANSACTION_STATUS.applied);
    expect(above.status).toBe(TRANSACTION_STATUS.applied);
}

describe('the result-node prediction is exact for every required shape', () => {
    test('a split whose tail copies a block layout record', () => {
        expectPredictionTriple(layoutDoc, (origin) => [split(addressIn(origin, 'pLay'), 2, 'pTailLay')], 'layout copy');
    });

    test('a split whose tail copies a format record with nested value records', () => {
        expectPredictionTriple(formatDoc, (origin) => [split(addressIn(origin, 'pFmtFull'), 2, 'pTailFmt')], 'format copy with indent and spacing');
    });

    test('a split in a document carrying applicable registry records', () => {
        expectPredictionTriple(registryDoc, (origin) => [split(addressIn(origin, 'pReg'), 2, 'pTailReg')], 'registry records');
    });

    test('a split of a paragraph nested inside a blockquote', () => {
        expectPredictionTriple(quoteDoc, (origin) => [split(addressIn(origin, 'pQuote'), 2, 'pTailQuote')], 'nested paragraph in a blockquote');
    });

    test('a split of a paragraph nested inside a table cell', () => {
        expectPredictionTriple(cellDoc, (origin) => [split(addressIn(origin, 'pCell'), 2, 'pTailCell')], 'nested paragraph in a table cell');
    });

    test('a split of a paragraph nested inside a list item whose list names registry records', () => {
        expectPredictionTriple(listDoc, (origin) => [split(addressIn(origin, 'pNested'), 2, 'pTailList')], 'nested paragraph in a numbered list item');
    });

    test('a merge that retires a paragraph carrying a layout record', () => {
        expectPredictionTriple(mergeLayoutDoc, (origin) => [merge(addressIn(origin, 'pL1'), addressIn(origin, 'pL2'))], 'merge retiring a layout subtree');
    });

    // The prediction must not be exact only where the two domains agree: on a bare paragraph the gate charges one
    // node the structural walk never visits, and the preflight still matches the gate.
    test('a split of a bare paragraph in the smallest document', () => {
        expectPredictionTriple(plain, (origin) => [split(addressIn(origin, 'pBare'), 2, 'pTailPlain')], 'bare paragraph split');
    });
});

describe('format, layout and registry records are nodes under the accepted walk', () => {
    // Source evidence rather than assertion of a rule: each pair differs by exactly one record, so the difference
    // in the gate's own count is that record's subtree, and the unchanged structural-walk count shows the walk
    // never visits it. These are the figures the CP03 prediction has to charge and the inherited one did not.
    const layoutSubtree = gateNodes(layoutDoc) - gateNodes(plain);
    const formatSubtree = gateNodes(formatDoc) - gateNodes(plain);
    const registrySubtree = gateNodes(registryDoc) - gateNodes(plain);

    test('a block layout record with two length values costs three gate nodes and no walk node', () => {
        expect(layoutSubtree).toBe(3);
        expect(layoutDoc.structuralNodeCount()).toBe(plain.structuralNodeCount());
    });

    test('a format record with an indent and a spacing record costs six gate nodes and no walk node', () => {
        expect(formatSubtree).toBe(6);
        expect(formatDoc.structuralNodeCount()).toBe(plain.structuralNodeCount());
    });

    test('a numbering definition with one level and one instance costs three gate nodes and no walk node', () => {
        expect(registrySubtree).toBe(3);
        expect(registryDoc.structuralNodeCount()).toBe(plain.structuralNodeCount());
    });

    // The consequence, measured: a split that copies a layout record grows the walk by two and the gate by five,
    // so an allowance set from the walk figure would let an over-budget result reach the gate.
    test('a layout copy grows the gate by more than the walk', () => {
        const result = applyTransaction(layoutDoc, [split(addressIn(layoutDoc, 'pLay'), 2, 'pTailLay')], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).structuralNodeCount() - layoutDoc.structuralNodeCount()).toBe(2);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(layoutDoc)).toBe(5);
    });

    // A merge removes the retired paragraph's layout subtree as well as the paragraph record, which the structural
    // walk figure cannot express at all: the walk shrinks by one.
    test('a merge retires the paragraph record and its layout subtree', () => {
        const result = applyTransaction(mergeLayoutDoc, [merge(addressIn(mergeLayoutDoc, 'pL1'), addressIn(mergeLayoutDoc, 'pL2'))], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).structuralNodeCount() - mergeLayoutDoc.structuralNodeCount()).toBe(-1);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(mergeLayoutDoc)).toBe(-4);
    });
});

describe('custom inherited model constraints drive the prediction', () => {
    // The origin snapshot is created under an inherited model allowance of its own. The result must carry that
    // allowance, and the preflight must be exact against it with no transaction override at all.
    // The split's requirement is two nodes above the origin's own count, so an inherited allowance of origin + 2
    // sits exactly at the requirement and origin + 1 is one node short of it.
    const inheritedRequirement = gateNodes(plain);
    const made = createSnapshot(loadDocument(plainSource, null).document as DocumentModel, {
        limits: { maxNodes: inheritedRequirement + 2, maxBlockDepth: 24 },
        wire: { maxNestingDepth: 32 },
        maxDiagnostics: 16,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the custom origin must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    const origin = made.snapshot;

    test('an inherited allowance at exactly the requirement is carried by the published result', () => {
        const result = applyTransaction(origin, [split(addressIn(origin, 'pBare'), 2, 'pTailInherited')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).limits.maxNodes).toBe(inheritedRequirement + 2);
        expect(gateNodes(result.snapshot as Snapshot)).toBe(inheritedRequirement + 2);
    });

    // An origin whose inherited allowance is one node short of what the split needs refuses in preflight, which
    // is only observable because the prediction is expressed in the gate's domain: the structural-walk figure
    // would fit inside this allowance and let an over-budget result reach the gate instead.
    test('an inherited allowance one node short refuses before allocation', () => {
        const tight = createSnapshot(loadDocument(plainSource, null).document as DocumentModel, {
            limits: { maxNodes: inheritedRequirement + 1, maxBlockDepth: 24 },
            wire: { maxNestingDepth: 32 },
            maxDiagnostics: 16,
            revision: null,
        });

        if (!tight.ok || tight.snapshot === null) {
            throw new Error('the tighter origin must still be accepted as a snapshot: ' + JSON.stringify(tight.diagnostics));
        }

        const result = applyTransaction(tight.snapshot, [split(addressIn(tight.snapshot, 'pBare'), 2, 'pTailTight')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.diagnostics[0].message).toContain(`predicted to require ${inheritedRequirement + 2} model nodes, more than the ${inheritedRequirement + 1}`);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a transaction allowance tightens the inherited allowance and the prediction follows', () => {
        const tightened = applyTransaction(origin, [split(addressIn(origin, 'pBare'), 2, 'pTailTightened')], settings({ maxResultNodes: inheritedRequirement + 1 }));
        const atAllowance = applyTransaction(origin, [split(addressIn(origin, 'pBare'), 2, 'pTailTightened')], settings({ maxResultNodes: inheritedRequirement + 2 }));

        expect(tightened.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(tightened)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(tightened)).toBe(true);
        expect(atAllowance.status).toBe(TRANSACTION_STATUS.applied);
        expect((atAllowance.snapshot as Snapshot).limits.maxNodes).toBe(inheritedRequirement + 2);
    });

    // The backstop stays authoritative: at exactly its allowance the canonical gate itself accepts the result, so
    // the published document is decided by validation and not by the prediction.
    test('the canonical gate accepts a result at exactly its allowance', () => {
        const result = applyTransaction(origin, [split(addressIn(origin, 'pBare'), 2, 'pTailBackstop')], settings({ maxResultNodes: inheritedRequirement + 2 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot)).toBe(inheritedRequirement + 2);
        expect((result.snapshot as Snapshot).limits.maxNodes).toBe(inheritedRequirement + 2);
    });
});

describe('a prediction refusal stays atomic', () => {
    const before: Array<[Snapshot, string]> = [
        [plain, plain.canonicalText().text],
        [layoutDoc, layoutDoc.canonicalText().text],
        [formatDoc, formatDoc.canonicalText().text],
        [registryDoc, registryDoc.canonicalText().text],
        [quoteDoc, quoteDoc.canonicalText().text],
        [cellDoc, cellDoc.canonicalText().text],
        [listDoc, listDoc.canonicalText().text],
        [mergeLayoutDoc, mergeLayoutDoc.canonicalText().text],
    ];

    test('every origin snapshot stays byte-identical across prediction refusals', () => {
        applyTransaction(layoutDoc, [split(addressIn(layoutDoc, 'pLay'), 2, 'pNope1')], settings({ maxResultNodes: 3 }));
        applyTransaction(formatDoc, [split(addressIn(formatDoc, 'pFmtFull'), 2, 'pNope2')], settings({ maxResultNodes: 3 }));
        applyTransaction(registryDoc, [split(addressIn(registryDoc, 'pReg'), 2, 'pNope3')], settings({ maxResultNodes: 3 }));
        applyTransaction(quoteDoc, [split(addressIn(quoteDoc, 'pQuote'), 2, 'pNope4')], settings({ maxResultNodes: 3 }));
        applyTransaction(cellDoc, [split(addressIn(cellDoc, 'pCell'), 2, 'pNope5')], settings({ maxResultNodes: 3 }));
        applyTransaction(listDoc, [split(addressIn(listDoc, 'pNested'), 2, 'pNope6')], settings({ maxResultNodes: 3 }));
        applyTransaction(mergeLayoutDoc, [merge(addressIn(mergeLayoutDoc, 'pL1'), addressIn(mergeLayoutDoc, 'pL2'))], settings({ maxResultNodes: 3 }));

        for (const [snapshot, text] of before) {
            expect(snapshot.canonicalText().text).toBe(text);
        }
    });
});
