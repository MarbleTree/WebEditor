// WE-M1.4.3-R1 (F03, closed by CP02 and CP03): resource accounting is complete and predictable growth is
// refused before allocation.
//
// The inherited charge counted inline occurrences and reconstructed runs but omitted the paragraph records, so
// the accepted resource table and the implementation disagreed. The charge now follows the finalized rule:
//
//   split  affectedOccurrences = content.length + createdRuns + 2   (the retained origin paragraph and the
//                                                              created tail paragraph are the two records)
//   merge  affectedOccurrences = firstBlock.content.length + secondBlock.content.length + 2
//                                                              (the retained first paragraph and the retired second)
//
// `maxStructuralChanges` stays a separate allowance because it measures a different resource dimension - the
// structural nodes the command changes - and the two counts overlap on the same paragraph records.
//
// Result-node growth is predicted in the accounting domain the final canonical gate enforces (CP03), which is
// wider than the structural walk: it also charges the document's `meta` record, paragraph format and block
// layout records and their nested value records, and registry entries. The prediction is checked before the
// corresponding result structures are allocated, and the final canonical validation stays mandatory and is the
// backstop.
//
// Relationship of the allowances (documented, never redefined here):
//   maxAffectedOccurrences  occurrences read or created, including both paragraph records
//   maxStructuralChanges    structural nodes the command changes (three for either command)
//   maxAddressCorrections   ID-bearing addresses corrected, bounded by the F02/CP01 enumeration
//   maxResultNodes          the canonical gate's model-node allowance of the published result
//   maxWorkingCopyNodes     the private working copy, charged before it is allocated
//   inherited model, wire and diagnostic allowances  carried exactly from the origin snapshot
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

const tinySource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';
const emptySource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pE1","type":"paragraph","content":[]},{"id":"pE2","type":"paragraph","content":[]}]}]}';
const mixedSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pMix","type":"paragraph","content":[{"text":"ab"}]},{"id":"pEmpty","type":"paragraph","content":[]}]}]}';
const fmtSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pFmt","type":"paragraph","format":{"align":"left"},"content":[{"text":"abcdef"}]},{"id":"pAfter","type":"paragraph","content":[{"text":"xy"}]}]}]}';
const markedSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pMarked","type":"paragraph","content":[{"text":"abcdef","marks":["bold","italic"]}]},{"id":"pAfter2","type":"paragraph","content":[{"text":"xy"}]}]}]}';
const runsSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pRuns","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef"}]},{"id":"pTailSib","type":"paragraph","content":[{"text":"zz"}]}]}]}';

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const tiny = own(tinySource);
const emptyDoc = own(emptySource);
const mixed = own(mixedSource);
const fmtDoc = own(fmtSource);
const marked = own(markedSource);
const runsDoc = own(runsSource);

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

function growth(before: Snapshot, result: TransactionResult): number {
    if (result.status !== TRANSACTION_STATUS.applied || result.snapshot === null) {
        throw new Error('growth is only measurable for an applied outcome: ' + result.status);
    }

    return result.snapshot.structuralNodeCount() - before.structuralNodeCount();
}

/**
 * The exact number of model nodes the canonical gate charges for a published result. A snapshot does not hand
 * out its model, but it does print its canonical form, and canonical byte-stability is separately verified for
 * this engine, so re-reading that form and running the gate's own counting traversal measures the node
 * allowance the result really requires without restating any counting rule.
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
 * The CP03 triple for one shape: one node under the requirement refuses in preflight, the requirement itself
 * applies, and one node over the requirement applies. The requirement is measured from the applied result, so
 * the test never restates the counting rule; the refusal message naming the same figure is what proves the
 * prediction agrees with the canonical gate rather than refusing for some other reason. A command is built
 * per-snapshot because a structural address carries the identity of the snapshot it was resolved against.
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

describe('the affected-occurrence charge covers the created paragraph record', () => {
    // CP02: an empty paragraph split charges 2. There is no inline occurrence at all, but the command still
    // touches both paragraph records - the retained origin paragraph and the created tail - which the inherited
    // expectation of 1 omitted.
    test('an empty paragraph split charges both paragraph records', () => {
        const at = applyTransaction(emptyDoc, [split(addressIn(emptyDoc, 'pE1'), 0, 'pTail')], settings({ maxAffectedOccurrences: 2 }));
        const over = applyTransaction(emptyDoc, [split(addressIn(emptyDoc, 'pE1'), 0, 'pTail')], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(emptyDoc, at)).toBe(1);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    // CP02: a split inside one text run charges 5 - the one origin run, the two runs it is partitioned into, and
    // both paragraph records. The inherited 4/3 pair counted the created tail only.
    test('a split inside one text run charges the origin run, both halves and both paragraph records', () => {
        const at = applyTransaction(tiny, [split(addressIn(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 5 }));
        const over = applyTransaction(tiny, [split(addressIn(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    // CP02: a boundary split charges 5 - the three origin runs, no created run (the runs are re-hosted, not
    // rebuilt), and both paragraph records.
    test('a split at a run boundary charges every origin run and both paragraph records', () => {
        const at = applyTransaction(runsDoc, [split(addressIn(runsDoc, 'pRuns'), 2, 'pNew')], settings({ maxAffectedOccurrences: 5 }));
        const over = applyTransaction(runsDoc, [split(addressIn(runsDoc, 'pRuns'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    // CP02: a merge of two single-run paragraphs charges 4 - one run from each paragraph plus both paragraph
    // records, the retained first and the retired second.
    test('a merge charges every occurrence of both paragraphs and both paragraph records', () => {
        const at = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxAffectedOccurrences: 4 }));
        const over = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxAffectedOccurrences: 3 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    // CP02: merging an empty paragraph into a one-run paragraph charges 3 - the one run plus both paragraph
    // records. A zero allowance is still a settings fault rather than a budget refusal, so that inherited
    // expectation is kept alongside the new one-below case.
    test('merging an empty paragraph charges the non-empty side and both paragraph records', () => {
        const at = applyTransaction(mixed, [merge(addressIn(mixed, 'pMix'), addressIn(mixed, 'pEmpty'))], settings({ maxAffectedOccurrences: 3 }));
        const over = applyTransaction(mixed, [merge(addressIn(mixed, 'pMix'), addressIn(mixed, 'pEmpty'))], settings({ maxAffectedOccurrences: 2 }));
        const zero = applyTransaction(mixed, [merge(addressIn(mixed, 'pMix'), addressIn(mixed, 'pEmpty'))], settings({ maxAffectedOccurrences: 0 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
        expect(zero.status).toBe(TRANSACTION_STATUS.invalid);
        expect(nothingPublished(zero)).toBe(true);
    });

    // CP02: merging two empty paragraphs charges 2 - no inline occurrence, but both paragraph records.
    test('merging two empty paragraphs charges both paragraph records', () => {
        const at = applyTransaction(emptyDoc, [merge(addressIn(emptyDoc, 'pE1'), addressIn(emptyDoc, 'pE2'))], settings({ maxAffectedOccurrences: 2 }));
        const over = applyTransaction(emptyDoc, [merge(addressIn(emptyDoc, 'pE1'), addressIn(emptyDoc, 'pE2'))], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(emptyDoc, at)).toBe(-1);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });
});

describe('structural-walk growth counts every node the walk visits', () => {
    test('a split that rebuilds a marked run adds the paragraph, the run and every mark', () => {
        const result = applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(marked, result)).toBe(4);
    });

    // CP03 wording correction: this figure is the *structural walk's* count, which never visits a paragraph's
    // format subtree at all. The canonical gate's own count does charge that subtree, and the CP03 tests below
    // measure the difference; the allowance that binds a published result is the gate's, not the walk's.
    test('copied paragraph formatting adds no structural-walk node', () => {
        const result = applyTransaction(fmtDoc, [split(addressIn(fmtDoc, 'pFmt'), 2, 'pNewFmt')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(fmtDoc, result)).toBe(2);
        expect(result.snapshot === null).toBe(false);
        expect((result.snapshot as Snapshot).canonicalText().text.split('align').length).toBe(3);
    });

    test('a merge shrinks the structural walk by the retired paragraph only', () => {
        const result = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(tiny, result)).toBe(-1);
    });
});

describe('the result-node prediction agrees with the canonical gate', () => {
    // CP03: for each shape the requirement is measured from the applied result through the gate's own counting
    // traversal, and the preflight is proved exact - one node under refuses before any result structure exists,
    // the requirement itself applies, and one node over applies.
    test('an empty paragraph split', () => {
        expectPredictionTriple(emptyDoc, (origin) => [split(addressIn(origin, 'pE1'), 0, 'pTail')], 'empty split');
    });

    test('a split at a run boundary', () => {
        expectPredictionTriple(runsDoc, (origin) => [split(addressIn(origin, 'pRuns'), 2, 'pNew')], 'boundary split');
    });

    test('a split inside an unmarked text run', () => {
        expectPredictionTriple(tiny, (origin) => [split(addressIn(origin, 'p1'), 2, 'pNew')], 'unmarked straddling run');
    });

    test('a split inside a run carrying several marks', () => {
        expectPredictionTriple(marked, (origin) => [split(addressIn(origin, 'pMarked'), 2, 'pNew')], 'multi-mark straddling run');
    });

    test('a split whose tail copies paragraph formatting', () => {
        expectPredictionTriple(fmtDoc, (origin) => [split(addressIn(origin, 'pFmt'), 2, 'pNewFmt')], 'format copy');
    });

    test('a merge of an empty and a non-empty paragraph', () => {
        expectPredictionTriple(mixed, (origin) => [merge(addressIn(origin, 'pMix'), addressIn(origin, 'pEmpty'))], 'merge of empty and non-empty');
    });

    test('a merge of two single-run paragraphs', () => {
        expectPredictionTriple(tiny, (origin) => [merge(addressIn(origin, 'p1'), addressIn(origin, 'p2'))], 'merge of two single-run paragraphs');
    });

    // The final canonical validation stays the authoritative backstop: at the exact requirement the gate itself
    // accepts the result, which is only possible because the gate - not the preflight - is what decides the
    // published document. A refusal one node below is attributed to the preflight by its own message, and the
    // gate's own refusal code is still exercised by the text-command budget suite.
    test('the gate accepts a result at exactly its allowance', () => {
        const origin = marked;
        const command = (snapshot: Snapshot) => [split(addressIn(snapshot, 'pMarked'), 2, 'pNew')];
        const required = gateNodes((applyTransaction(origin, command(origin), settings({ maxResultNodes: 4096 })) as TransactionResult).snapshot as Snapshot);

        const at = applyTransaction(origin, command(origin), settings({ maxResultNodes: required }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(at.snapshot as Snapshot)).toBe(required);
        expect((at.snapshot as Snapshot).limits.maxNodes).toBe(required);
    });
});

describe('inherited allowances stay exact on the structural path', () => {
    const made = createSnapshot(loadDocument(runsSource, null).document as DocumentModel, {
        limits: { maxNodes: 64, maxBlockDepth: 24 },
        wire: { maxNestingDepth: 32 },
        maxDiagnostics: 16,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the custom origin must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    const origin = made.snapshot;

    test('the result reports the inherited node and diagnostic allowances', () => {
        const result = applyTransaction(origin, [split(addressIn(origin, 'pRuns'), 2, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).limits.maxNodes).toBe(64);
        expect((result.snapshot as Snapshot).limits.maxDiagnostics).toBe(16);
    });

    test('a transaction allowance tightens the inherited node allowance and never widens it', () => {
        const tightened = applyTransaction(origin, [split(addressIn(origin, 'pRuns'), 2, 'pNew')], settings({ maxResultNodes: 12 }));

        expect(tightened.status).toBe(TRANSACTION_STATUS.applied);
        expect((tightened.snapshot as Snapshot).limits.maxNodes).toBe(12);
    });
});

// CP02: the lower bound on the charge is computable from the paragraph's own run count, so an oversized inline
// collection must be refused without a partition pass and without a relocation pass. The fixture proves both halves
// of that claim: with a generous allowance the relocation policy decides about the opaque occurrence in the tail,
// which shows there really is a downstream scan to skip; with a tight allowance the charge decides first, and it
// names the lower bound (runs + 2) rather than the exact charge, which shows the partition never ran.
const oversizedSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pBig","type":"paragraph","content":[{"text":"ab"},{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"},{"text":"ef"},{"text":"gh"},{"text":"ij"}]},{"id":"pAfterBig","type":"paragraph","content":[{"text":"zz"}]}]}]}';
const oversized = own(oversizedSource);
// The merge counterpart: the unauthorized occurrence has to sit in the retired paragraph, because a merge re-hosts
// the second paragraph's occurrences and leaves the retained first paragraph's collection untouched.
const oversizedMergeSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"pM1","type":"paragraph","content":[{"text":"ab"}]},{"id":"pM2","type":"paragraph","content":[{"type":"opaque","kind":"wordart","description":"kept"},{"text":"cd"},{"text":"ef"},{"text":"gh"},{"text":"ij"},{"text":"kl"}]}]}]}';
const oversizedMerge = own(oversizedMergeSource);

describe('an oversized inline collection is refused before any scanning', () => {
    test('the relocation policy still decides when the allowance is generous', () => {
        const result = applyTransaction(oversized, [split(addressIn(oversized, 'pBig'), 2, 'pNewBig')], settings({ maxAffectedOccurrences: 20 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('kind opaque');
    });

    test('the charge decides first when the allowance is tight', () => {
        // Six inline occurrences, so even a split on a boundary between whole runs would affect at least eight
        // occurrences. The refusal names that floor, not the exact charge, and it arrives before the tail's opaque
        // occurrence is ever considered.
        const result = applyTransaction(oversized, [split(addressIn(oversized, 'pBig'), 2, 'pNewBig')], settings({ maxAffectedOccurrences: 7 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.diagnostics[0].message).toContain('already holds 6 inline occurrences');
        expect(result.diagnostics[0].message).toContain('at least 8');
        expect(result.diagnostics[0].message).toContain('before scanning the occurrence partition');
        expect(nothingPublished(result)).toBe(true);
    });

    test('the same split sits at the lower bound and reaches the relocation policy', () => {
        const result = applyTransaction(oversized, [split(addressIn(oversized, 'pBig'), 2, 'pNewBig')], settings({ maxAffectedOccurrences: 8 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(result.diagnostics[0].message).toContain('kind opaque');
    });

    // A merge has no partition pass at all, but its charge is equally computable from two collection lengths, so
    // it is charged before the relocation scan of the retired paragraph's occurrences.
    test('a merge charges before scanning the retired paragraph', () => {
        const generous = applyTransaction(oversizedMerge, [merge(addressIn(oversizedMerge, 'pM1'), addressIn(oversizedMerge, 'pM2'))], settings({ maxAffectedOccurrences: 20 }));
        const tight = applyTransaction(oversizedMerge, [merge(addressIn(oversizedMerge, 'pM1'), addressIn(oversizedMerge, 'pM2'))], settings({ maxAffectedOccurrences: 8 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(generous)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(generous.diagnostics[0].message).toContain('kind opaque');
        expect(tight.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(tight)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(tight.diagnostics[0].message).toContain('re-host 9 occurrences');
        expect(nothingPublished(tight)).toBe(true);
    });
});

describe('every accounting refusal stays atomic', () => {
    const before: Array<[Snapshot, string]> = [
        [tiny, tiny.canonicalText().text],
        [emptyDoc, emptyDoc.canonicalText().text],
        [marked, marked.canonicalText().text],
        [runsDoc, runsDoc.canonicalText().text],
    ];

    test('the origin snapshots stay byte-identical after accounting refusals', () => {
        applyTransaction(tiny, [split(addressIn(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 3 }));
        applyTransaction(runsDoc, [split(addressIn(runsDoc, 'pRuns'), 2, 'pNew')], settings({ maxAffectedOccurrences: 3 }));
        applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], settings({ maxResultNodes: 1 }));
        applyTransaction(emptyDoc, [merge(addressIn(emptyDoc, 'pE1'), addressIn(emptyDoc, 'pE2'))], settings({ maxAffectedOccurrences: 0 }));

        for (const [snapshot, text] of before) {
            expect(snapshot.canonicalText().text).toBe(text);
        }
    });
});
