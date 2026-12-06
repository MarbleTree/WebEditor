// WE-M1.4.3-R1 (F03): resource accounting is complete and predictable growth is refused before allocation.
//
// The inherited charge counted inline occurrences and reconstructed runs but omitted the created paragraph
// record, so the accepted resource table and the implementation disagreed. The charge now follows that table
// exactly: every origin inline occurrence, every reconstructed text run, and the created tail paragraph record.
// Result-node growth is likewise accounted completely - a split that rebuilds a run adds the tail paragraph,
// the reconstructed run AND every mark that run carries, because the accepted canonical walk counts marks -
// and the prediction is checked before the corresponding result structures are allocated. The final canonical
// validation stays mandatory and remains the backstop at the exact allowance.
//
// Relationship of the allowances (documented, never redefined here):
//   maxAffectedOccurrences  occurrences read or created, including the created tail paragraph record
//   maxStructuralChanges    structural nodes the command changes (three for either command)
//   maxAddressCorrections   ID-bearing addresses corrected, bounded by F02 enumeration
//   maxResultNodes          the accepted canonical walk of the published result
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
import { SHAPE_LIMIT_CODE } from '../src/validation/model-shape';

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

describe('the affected-occurrence charge covers the created paragraph record', () => {
    test('an empty paragraph split charges only the created tail record', () => {
        const at = applyTransaction(emptyDoc, [split(addressIn(emptyDoc, 'pE1'), 0, 'pTail')], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(emptyDoc, at)).toBe(1);
    });

    test('a split inside one text run charges the origin run, both halves and the tail record', () => {
        const at = applyTransaction(tiny, [split(addressIn(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));
        const over = applyTransaction(tiny, [split(addressIn(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 3 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    test('a split at a run boundary charges every origin run and the tail record', () => {
        const at = applyTransaction(runsDoc, [split(addressIn(runsDoc, 'pRuns'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));
        const over = applyTransaction(runsDoc, [split(addressIn(runsDoc, 'pRuns'), 2, 'pNew')], settings({ maxAffectedOccurrences: 3 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('a merge charges every occurrence of both paragraphs', () => {
        const at = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxAffectedOccurrences: 2 }));
        const over = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    test('merging an empty paragraph charges only the non-empty side', () => {
        const at = applyTransaction(mixed, [merge(addressIn(mixed, 'pMix'), addressIn(mixed, 'pEmpty'))], settings({ maxAffectedOccurrences: 1 }));
        const over = applyTransaction(mixed, [merge(addressIn(mixed, 'pMix'), addressIn(mixed, 'pEmpty'))], settings({ maxAffectedOccurrences: 0 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.invalid);
        expect(nothingPublished(over)).toBe(true);
    });

    test('merging two empty paragraphs charges no occurrence at all', () => {
        const at = applyTransaction(emptyDoc, [merge(addressIn(emptyDoc, 'pE1'), addressIn(emptyDoc, 'pE2'))], settings({ maxAffectedOccurrences: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(emptyDoc, at)).toBe(-1);
    });
});

describe('result-node growth counts every canonical node', () => {
    test('a split that rebuilds a marked run adds the paragraph, the run and every mark', () => {
        const result = applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(marked, result)).toBe(4);
    });

    test('copied paragraph formatting adds no canonical node', () => {
        const result = applyTransaction(fmtDoc, [split(addressIn(fmtDoc, 'pFmt'), 2, 'pNewFmt')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(fmtDoc, result)).toBe(2);
        expect(result.snapshot === null).toBe(false);
        expect((result.snapshot as Snapshot).canonicalText().text.split('align').length).toBe(3);
    });

    test('a merge shrinks the walk by the retired paragraph only', () => {
        const result = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(growth(tiny, result)).toBe(-1);
    });
});

describe('predictable growth is refused before the result structures exist', () => {
    test('a split one node under the predicted result refuses in preflight', () => {
        const generous = applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], settings({ maxResultNodes: 4096 }));
        const predicted = marked.structuralNodeCount() + growth(marked, generous);

        const preflight = applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], settings({ maxResultNodes: predicted - 1 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);
        expect(preflight.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(preflight)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(preflight.diagnostics[0].message).toContain(String(predicted));
        expect(nothingPublished(preflight)).toBe(true);
    });

    test('at the exact allowance the canonical validation stays the backstop', () => {
        const predicted = marked.structuralNodeCount() + growth(marked, applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], settings({ maxResultNodes: 4096 })));

        const at = applyTransaction(marked, [split(addressIn(marked, 'pMarked'), 2, 'pNew')], settings({ maxResultNodes: predicted }));

        expect(at.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(at)).toBe(SHAPE_LIMIT_CODE);
        expect(nothingPublished(at)).toBe(true);
    });

    test('a merge below its predicted result refuses before concatenation', () => {
        const shrunk = tiny.structuralNodeCount() - 1;

        const preflight = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxResultNodes: shrunk - 1 }));
        const backstop = applyTransaction(tiny, [merge(addressIn(tiny, 'p1'), addressIn(tiny, 'p2'))], settings({ maxResultNodes: shrunk }));

        expect(preflight.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(preflight)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(preflight)).toBe(true);
        expect(backstop.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(backstop)).toBe(SHAPE_LIMIT_CODE);
        expect(nothingPublished(backstop)).toBe(true);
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
