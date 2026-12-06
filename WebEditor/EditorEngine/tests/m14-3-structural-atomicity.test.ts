// WE-M1.4.3: resource accounting and atomicity for the structural commands (AD-S03).
//
// Every allowance is charged in a documented unit before the structure it protects is allocated, and
// the accounting is complete: a split charges every origin occurrence plus every reconstructed text
// run, and its result-node growth is the new paragraph AND the new run, not one node per created
// paragraph. Engine-controlled enumeration (the address-correction preflight) is bounded before a
// single correction record exists. The final canonical validation stays mandatory, so a result that
// violates an inherited model allowance refuses rather than publishing. Every refusal is atomic: no
// snapshot, no mapping, and the origin snapshot stays byte-identical.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SplitBlockCommand, MergeBlocksCommand, TransactionResult } from '../src/transactions/types';
import { TRANSACTION_STATUS, TRANSACTION_CODE } from '../src/transactions/types';
import { SEVERITY_WARNING } from '../src/validation/diagnostics';
import { countShapeNodes } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';
import { TRANSACTION_LIMIT_KEYS } from '../src/transactions/limits';

const tinySource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

const wideSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef"}]},' +
    '{"id":"p4","type":"paragraph","content":[]},' +
    '{"id":"p5","type":"paragraph","content":[{"text":"zz"}]}' +
    ']}]}';

const warnSource = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' +
    '{"id":"p1","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bogus"}]},{"text":"cd"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"type":"text","text":""},{"text":"ef"}]}' +
    ']}]}';

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the document must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const tiny = own(tinySource);
const wide = own(wideSource);
const warned = own(warnSource);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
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

function firstCode(result: { diagnostics: Array<{ code: string }> }): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/**
 * The model nodes the canonical gate charges for a published snapshot. A snapshot does not expose its model, but
 * it does print its canonical form, and canonical byte-stability is separately verified, so re-reading that form
 * and running the gate's own counting traversal measures the node allowance the result really requires without
 * restating any counting rule.
 */
function gateNodes(snapshot: Snapshot): number {
    const canonical = snapshot.canonicalText();

    if (!canonical.ok) {
        throw new Error('a published snapshot must print canonically: ' + JSON.stringify(canonical.diagnostics));
    }

    const reparsed = loadDocument(canonical.text, null);

    if (!reparsed.accepted) {
        throw new Error('the canonical form must be accepted: ' + JSON.stringify(reparsed.diagnostics));
    }

    return countShapeNodes(reparsed.document as DocumentModel, 'Document', defaultModelLimits()).modelNodes;
}

// The accepted validation path re-run over a published snapshot, so a warning the mutation introduced
// or dropped changes the code multiset.
function warningCodes(candidate: Snapshot): string[] {
    const reread = loadDocument(candidate.canonicalText().text, null);

    if (!reread.accepted) {
        throw new Error('a published snapshot must read back as an accepted document');
    }

    const validated = validateDocument(reread.document as DocumentModel, null);

    return validated.diagnostics
        .filter((finding) => finding.severity === SEVERITY_WARNING)
        .map((finding) => finding.code)
        .sort();
}

describe('the affected-occurrence allowance counts every occurrence a split reads or creates', () => {
    // WE-M1.4.3-R1 (F03, finalized by CP02): the charge covers every inline occurrence the command reads or
    // creates plus both paragraph records - the retained origin paragraph and the created tail. The inherited
    // boundary of 4 omitted the retained record, so both assertions move up by one.
    test('a split inside one text run charges the origin run, both reconstructed runs and both paragraph records', () => {
        const at = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 5 }));
        const over = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    // CP02: a boundary split charges 5 - the three origin runs, no created run, and both paragraph records.
    test('a split at a run boundary charges every origin run and both paragraph records', () => {
        const at = applyTransaction(wide, [split(address(wide, 'p3'), 2, 'pNew')], settings({ maxAffectedOccurrences: 5 }));
        const over = applyTransaction(wide, [split(address(wide, 'p3'), 2, 'pNew')], settings({ maxAffectedOccurrences: 4 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    // CP02: a merge charges 4 - one run from each paragraph plus both paragraph records, the retained first and
    // the retired second.
    test('a merge charges every occurrence of both paragraphs and both paragraph records', () => {
        const at = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxAffectedOccurrences: 4 }));
        const over = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxAffectedOccurrences: 3 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });
});

describe('the structural-change allowance counts the nodes a structural command changes', () => {
    test('a split changes three structural nodes and sits at the minimum', () => {
        const at = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxStructuralChanges: 3 }));
        const over = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxStructuralChanges: 2 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('a merge changes three structural nodes and sits at the minimum', () => {
        const at = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxStructuralChanges: 3 }));
        const over = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxStructuralChanges: 2 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });
});

describe('the mapping-step allowance counts the one step a structural command publishes', () => {
    test('one step is the minimum for either command', () => {
        const at = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxMappingSteps: 1 }));
        const over = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxMappingSteps: 0 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.settingsInvalid);
        expect(nothingPublished(over)).toBe(true);
    });

    test('a merge publishes one step too', () => {
        const at = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxMappingSteps: 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('the address-correction allowance bounds enumeration before allocation', () => {
    test('a merge that corrects three siblings sits at the allowance', () => {
        const at = applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p2'))], settings({ maxAddressCorrections: 3 }));
        const over = applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p2'))], settings({ maxAddressCorrections: 2 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect((at.snapshot as Snapshot).canonicalText().text).not.toBe(wide.canonicalText().text);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });

    test('a zero allowance is a configuration fault rather than unlimited work', () => {
        const over = applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p2'))], settings({ maxAddressCorrections: 0 }));

        expect(over.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.settingsInvalid);
        expect(nothingPublished(over)).toBe(true);
    });
});

describe('result-node growth is complete rather than one node per created paragraph', () => {
    // CP03: the allowance that binds a published result is the canonical gate's model-node allowance, which is
    // wider than the structural walk's count. The boundary assertions below therefore measure the requirement
    // through the gate's own counting traversal, while the growth assertions keep reporting the walk, which is
    // the figure the snapshot itself publishes.
    test('a split that rebuilds a run grows the walk by two nodes and the gate by two nodes', () => {
        const generous = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxResultNodes: 4096 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);

        const published = generous.snapshot as Snapshot;
        const grown = published.structuralNodeCount();
        const required = gateNodes(published);

        expect(grown - tiny.structuralNodeCount()).toBe(2);
        expect(required - gateNodes(tiny)).toBe(2);

        const at = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxResultNodes: required }));
        const over = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxResultNodes: required - 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(over.diagnostics[0].message).toContain('predicted to require ' + required + ' model nodes');
        expect(nothingPublished(over)).toBe(true);
    });

    test('a split at a run boundary grows the walk by one node and the gate by one node', () => {
        const generous = applyTransaction(wide, [split(address(wide, 'p3'), 2, 'pNew')], settings({ maxResultNodes: 4096 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);

        const published = generous.snapshot as Snapshot;
        const grown = published.structuralNodeCount();
        const required = gateNodes(published);

        expect(grown - wide.structuralNodeCount()).toBe(1);
        expect(required - gateNodes(wide)).toBe(1);

        const at = applyTransaction(wide, [split(address(wide, 'p3'), 2, 'pNew')], settings({ maxResultNodes: required }));
        const over = applyTransaction(wide, [split(address(wide, 'p3'), 2, 'pNew')], settings({ maxResultNodes: required - 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
    });

    test('a merge shrinks the result rather than growing it', () => {
        const generous = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxResultNodes: 4096 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);

        const published = generous.snapshot as Snapshot;
        const shrunk = published.structuralNodeCount();
        const required = gateNodes(published);

        expect(tiny.structuralNodeCount() - shrunk).toBe(1);
        expect(gateNodes(tiny) - required).toBe(1);

        const at = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxResultNodes: required }));
        const over = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], settings({ maxResultNodes: required - 1 }));

        expect(at.status).toBe(TRANSACTION_STATUS.applied);
        expect(over.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(over)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(over)).toBe(true);
    });
});

describe('the working-copy allowance is charged before the private copy is allocated', () => {
    const bound = tiny.structuralNodeCount();

    test('an allowance one under the preflight bound refuses without copying', () => {
        const result = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxWorkingCopyNodes: bound }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an allowance at the bound reaches execution', () => {
        const result = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], settings({ maxWorkingCopyNodes: bound + 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });
});

describe('an inherited model allowance the origin satisfied still bounds the result', () => {
    const built = createSnapshot(loadDocument(tinySource, null).document as DocumentModel, { limits: { maxTextRunCodePoints: 6 }, wire: null, maxDiagnostics: 64, revision: null });

    if (!built.ok || built.snapshot === null) {
        throw new Error('the origin must satisfy the inherited text-run allowance');
    }

    const origin = built.snapshot;

    test('merging two paragraphs never concatenates their runs, so the inherited allowance stays satisfied', () => {
        const merged = applyTransaction(origin, [merge(address(origin, 'p1'), address(origin, 'p2'))], null);

        expect(merged.status).toBe(TRANSACTION_STATUS.applied);

        const published = merged.snapshot as Snapshot;
        const found = findById(published, 'p1', null);

        if (found.status !== 'found' || found.address === null) {
            throw new Error('the merged paragraph must resolve: ' + found.status);
        }

        const read = published.inlineContentOf(found.address);

        if (read.status !== 'found') {
            throw new Error('the merged paragraph must answer for its inline content: ' + read.status);
        }

        expect(read.occurrences.length).toBe(2);
        expect(read.occurrences[0].text.length).toBe(6);
        expect(read.occurrences[1].text.length).toBe(4);
    });

    test('a split that keeps every run inside the allowance applies', () => {
        const result = applyTransaction(origin, [split(address(origin, 'p1'), 3, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.snapshot as Snapshot).limits.maxNodes).toBe(origin.limits.maxNodes);
    });
});

describe('custom inherited model, wire and diagnostic limits reach the structural path', () => {
    const made = createSnapshot(loadDocument(wideSource, null).document as DocumentModel, {
        limits: { maxNodes: 64, maxBlockDepth: 24 },
        wire: { maxNestingDepth: 32 },
        maxDiagnostics: 16,
        revision: null,
    });

    if (!made.ok || made.snapshot === null) {
        throw new Error('the custom origin must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    const origin = made.snapshot;

    test('the result reports the inherited node allowance and diagnostic allowance', () => {
        const result = applyTransaction(origin, [split(address(origin, 'p1'), 2, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(published.limits.maxNodes).toBe(64);
        expect(published.limits.maxDiagnostics).toBe(16);
        expect(published.limits.depthBound).toBe(origin.limits.depthBound);
    });

    test('a transaction allowance tightens the inherited node allowance but never widens it', () => {
        const generous = applyTransaction(origin, [split(address(origin, 'p1'), 2, 'pNew')], settings({ maxResultNodes: 4096 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);

        const grown = (generous.snapshot as Snapshot).structuralNodeCount();
        const tightened = applyTransaction(origin, [split(address(origin, 'p1'), 2, 'pNew')], settings({ maxResultNodes: grown + 1 }));
        const widened = applyTransaction(origin, [split(address(origin, 'p1'), 2, 'pNew')], settings({ maxResultNodes: 4096 }));

        expect(tightened.status).toBe(TRANSACTION_STATUS.applied);
        expect(widened.status).toBe(TRANSACTION_STATUS.applied);
        expect((widened.snapshot as Snapshot).limits.maxNodes).toBe(64);
    });

    test('every transaction limit key is nameable from the closed vocabulary', () => {
        expect(TRANSACTION_LIMIT_KEYS.length).toBe(8);
    });
});

describe('warning safety holds across structural mutation', () => {
    const before = warningCodes(warned);

    test('the origin carries a tolerated mark warning and an empty-run warning', () => {
        expect(before).toStrictEqual(['validation.markUnknown', 'validation.markUnknown', 'validation.textEmpty']);
    });

    test('a merge that concatenates without partitioning preserves the warning set', () => {
        const result = applyTransaction(warned, [merge(address(warned, 'p1'), address(warned, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual(before);
    });

    test('a split that rebuilds a safe run preserves the warning set', () => {
        const result = applyTransaction(warned, [split(address(warned, 'p2'), 1, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(warningCodes(result.snapshot as Snapshot)).toStrictEqual(before);
    });

    test('a split that would partition a warning-bearing run refuses rather than duplicating it', () => {
        const result = applyTransaction(warned, [split(address(warned, 'p1'), 1, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(warningCodes(warned)).toStrictEqual(before);
    });
});

describe('diagnostic truncation never establishes false safety', () => {
    test('a malformed command truncated to one finding still refuses', () => {
        const result = applyTransaction(tiny, [{ kind: 'splitBlock', container: address(tiny, 'p1'), offset: -1, affinity: 'sideways', newId: 'pNew' } as unknown as SplitBlockCommand], { maxDiagnostics: 1 });

        expect(result.status).not.toBe(TRANSACTION_STATUS.applied);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
        expect(result.diagnostics.length).toBe(1);
        expect(result.truncated).toBe(true);
    });

    test('the same findings fit the default allowance without truncation', () => {
        const result = applyTransaction(tiny, [{ kind: 'splitBlock', container: address(tiny, 'p1'), offset: -1, affinity: 'sideways', newId: 'pNew' } as unknown as SplitBlockCommand], null);

        expect(result.status).not.toBe(TRANSACTION_STATUS.applied);
        expect(result.truncated).toBe(false);
    });
});

describe('failure stays atomic across every structural refusal', () => {
    const tinyBefore = tiny.canonicalText().text;
    const wideBefore = wide.canonicalText().text;
    const warnBefore = warned.canonicalText().text;

    test('a budget refusal publishes nothing', () => {
        const result = applyTransaction(wide, [split(address(wide, 'p1'), 2, 'pNew')], settings({ maxStructuralChanges: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a protected or warning-bearing refusal publishes nothing', () => {
        const result = applyTransaction(warned, [split(address(warned, 'p1'), 1, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a metadata or attachment refusal publishes nothing', () => {
        const carrier = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab","x":{"com.example.note":{"xml":"<note/>"}}},{"text":"cd"}]}]}]}');
        const result = applyTransaction(carrier, [split(address(carrier, 'p1'), 1, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an adjacency refusal publishes nothing', () => {
        const result = applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p3'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('an identity refusal publishes nothing', () => {
        const result = applyTransaction(wide, [split(address(wide, 'p1'), 2, 'p2')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('a caret refusal publishes nothing', () => {
        const result = applyTransaction(wide, [split(address(wide, 'p1'), 1, 'pNew')], settings({ maxAffectedOccurrences: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(result)).toBe(true);
    });

    test('the origin snapshots stay byte-identical after every refusal', () => {
        applyTransaction(wide, [split(address(wide, 'p1'), 2, 'pNew')], settings({ maxStructuralChanges: 1 }));
        applyTransaction(warned, [split(address(warned, 'p1'), 1, 'pNew')], null);
        applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p3'))], null);
        applyTransaction(wide, [split(address(wide, 'p1'), 2, 'p2')], null);

        expect(wide.canonicalText().text).toBe(wideBefore);
        expect(warned.canonicalText().text).toBe(warnBefore);
        expect(tiny.canonicalText().text).toBe(tinyBefore);
    });
});

describe('a successful structural command leaves the origin untouched and is deterministic', () => {
    const before = tiny.canonicalText().text;

    test('an applied split leaves the origin byte-identical', () => {
        const result = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(tiny.canonicalText().text).toBe(before);
        expect(result.snapshot === null).toBe(false);
    });

    test('an applied merge leaves the origin byte-identical', () => {
        const result = applyTransaction(tiny, [merge(address(tiny, 'p1'), address(tiny, 'p2'))], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(tiny.canonicalText().text).toBe(before);
    });

    test('the same command twice produces byte-identical canonical output', () => {
        const first = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], null);
        const second = applyTransaction(tiny, [split(address(tiny, 'p1'), 2, 'pNew')], null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((first.snapshot as Snapshot).canonicalText().text).toBe((second.snapshot as Snapshot).canonicalText().text);
    });

    test('a published result re-reads as the same canonical document', () => {
        const result = applyTransaction(wide, [merge(address(wide, 'p1'), address(wide, 'p2'))], null);
        const published = result.snapshot as Snapshot;
        const reread = loadDocument(published.canonicalText().text, null);
        const again = createSnapshot(reread.document as DocumentModel, null);

        expect(reread.accepted).toBe(true);
        expect(again.ok).toBe(true);
        expect((again.snapshot as Snapshot).canonicalText().text).toBe(published.canonicalText().text);
    });
});
