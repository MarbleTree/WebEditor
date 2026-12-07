// WE-M1.4.4: resource accounting, bounded normalization and atomicity for `setMarks` and `clearMarks`.
//
// The mark primitive charges every allowance it reads inside its plan, before a single result node exists, and
// predicts result-node growth through the accepted canonical shape gate - the same mechanism the WE-M1.4.3-R1
// entry correction established - so a nested mark-value record such as the `ColorValue` behind a `color` mark is
// part of the charge rather than an afterthought the final validation would have to catch.
//
// The boundary evidence below is the accepted triple: one under the requirement refuses with the preflight naming
// that requirement, the requirement itself applies, and one over it applies. Nothing published on a refusal, the
// origin snapshot stays byte-identical under both outcomes, and the same command from the same origin always prints
// the same bytes.
import { describe, test, expect } from 'vitest';

import { loadDocument, validateDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SnapshotOptions } from '../src/snapshot/types';
import { ClearMarksCommand, SetMarksCommand, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';
import { countShapeNodes } from '../src/validation/model-shape';
import { defaultModelLimits } from '../src/validation/limits';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// One ordinary run, so a partition is the smallest case: the window is one run and the command rebuilds three.
const singleSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail);
// A run that already carries a mark, so a partition plus an added mark can be charged together.
const boldSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"bold"}]}]},' + tail);
// Eight ordinary runs, so a selection can be charged for every run it walks.
const manySource = wrap('{"id":"pM","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef"},{"text":"gh"},{"text":"ij"},{"text":"kl"},{"text":"mn"},{"text":"op"}]},' + tail);
// A run whose mark is cleared so it becomes equivalent to its neighbours: this is what makes local normalization
// actually merge, and therefore what makes its inspection charge observable.
const chainSource = wrap('{"id":"pC","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"},{"text":"gh"}]},' + tail);
// A zero-length run between an ordinary run and the run the command clears, which normalization must not cross.
const barrierSource = wrap('{"id":"pB","type":"paragraph","content":[{"text":"ab"},{"type":"text","text":""},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"}]},' + tail);
// A single run far longer than the occurrence allowance, so the charge can be proved to count occurrences and
// never characters.
const longSource = wrap('{"id":"pL","type":"paragraph","content":[{"text":"' + 'a'.repeat(1200) + '"}]},' + tail);

function own(source: string, limits?: { maxNodes?: number; maxBlockDepth?: number; maxListDepth?: number; maxTableDepth?: number }, maxDiagnostics?: number): Snapshot {
    const loaded = loadDocument(source, null);
    const options: Record<string, unknown> = {};

    // The accepted snapshot option proof refuses an allowance it cannot read, so an unset member is omitted
    // rather than handed in as null.
    if (limits !== undefined) {
        options.limits = limits;
    }

    if (maxDiagnostics !== undefined) {
        options.maxDiagnostics = maxDiagnostics;
    }

    const made = createSnapshot(loaded.document as DocumentModel, options as unknown as SnapshotOptions);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics) + ' / ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

const single = own(singleSource);
const boldRun = own(boldSource);
const manyRuns = own(manySource);
const chain = own(chainSource);
const barrier = own(barrierSource);
const long = own(longSource);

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

function settings(limits: Record<string, number>): unknown {
    return { limits };
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/** The container's inline collection exactly as the canonical writer prints it, carriers and all. */
function contentOf(published: Snapshot | null, id: string): unknown[] {
    if (published === null) {
        throw new Error('a changed outcome must publish a snapshot');
    }

    const document = JSON.parse(published.canonicalText().text) as { sections: unknown[] };

    for (const section of document.sections) {
        for (const block of (section as { blocks: unknown[] }).blocks) {
            const record = block as { id?: string; content?: unknown[] };

            if (record.id === id) {
                return record.content as unknown[];
            }
        }
    }

    throw new Error('the container ' + id + ' is not in the published document');
}

/**
 * The exact number of model nodes the canonical gate charges for a snapshot, measured the accepted way: the
 * snapshot prints its canonical form, that form is re-read, and the gate's own counting traversal runs over it.
 * No counting rule is restated here, which is what makes the preflight comparison below a check rather than a
 * restatement.
 */
function gateNodes(snapshot: Snapshot): number {
    const canonical = snapshot.canonicalText();

    if (!canonical.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(canonical.diagnostics));
    }

    const reparsed = loadDocument(canonical.text, null);

    if (!reparsed.accepted) {
        throw new Error('the canonical form must be accepted: ' + JSON.stringify(reparsed.diagnostics));
    }

    return countShapeNodes(reparsed.document as DocumentModel, 'Document', defaultModelLimits()).modelNodes;
}

/**
 * The accepted boundary triple for one allowance. `required` is the figure the primitive itself reports when the
 * allowance is too small, so the test never restates the counting rule: it proves the refusal is exact, that the
 * requirement applies, and that one more also applies.
 */
function expectOccurrenceTriple(origin: Snapshot, id: string, command: SetMarksCommand | ClearMarksCommand, required: number): void {
    const below = applyTransaction(origin, [command], settings({ maxAffectedOccurrences: required - 1 }));
    const exact = applyTransaction(origin, [command], settings({ maxAffectedOccurrences: required }));
    const above = applyTransaction(origin, [command], settings({ maxAffectedOccurrences: required + 1 }));

    expect(below.status).toBe(TRANSACTION_STATUS.refused);
    expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
    expect(below.diagnostics[0].message).toContain('read or reconstruct ' + required + ' inline occurrences');
    expect(nothingPublished(below)).toBe(true);
    expect(exact.status).toBe(TRANSACTION_STATUS.applied);
    expect(above.status).toBe(TRANSACTION_STATUS.applied);
}

describe('the affected-occurrence allowance charges every occurrence a mark command reads or rebuilds', () => {
    // The smallest partition: one origin run in the window, three runs rebuilt, and no neighbour exists on either
    // side because the container holds a single run.
    test('a partitioned run charges four occurrences', () => {
        expectOccurrenceTriple(single, 'p1', setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]), 4);
    });

    test('a fully covered middle run also charges its two normalization neighbours', () => {
        // Offsets 4..6 cover the third run of `manySource` exactly, so the window is one run and one run is
        // rebuilt; the runs on either side are charged because normalization may inspect them.
        expectOccurrenceTriple(manyRuns, 'pM', setMarks(addressIn(manyRuns, 'pM'), 4, 6, [{ type: 'bold' }]), 4);
    });

    test('a selection across many runs charges every run it walks and rebuilds', () => {
        // Offsets 1..15 touch all eight runs: the first and last are partitioned into two runs each and the six
        // middle runs are rebuilt whole, so 8 origin runs plus 10 rebuilt runs is 18.
        expectOccurrenceTriple(manyRuns, 'pM', setMarks(addressIn(manyRuns, 'pM'), 1, 15, [{ type: 'bold' }]), 18);
    });

    test('a long run costs one occurrence however long it is', () => {
        const command = setMarks(addressIn(long, 'pL'), 1, 1199, [{ type: 'bold' }]);

        expectOccurrenceTriple(long, 'pL', command, 4);

        // The same four occurrences cover a 1200-code-point selection, which is what distinguishes an occurrence
        // charge from a character charge.
        const result = applyTransaction(long, [command], settings({ maxAffectedOccurrences: 4 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pL').length).toBe(3);
    });

    test('a command that changes nothing still charges the occurrences it inspected', () => {
        // Offsets 1..7 touch four runs of `manySource` and none of them carries `italic`, so nothing is rebuilt
        // while every run in the window is still read and charged against the allowance.
        const command = clearMarks(addressIn(manyRuns, 'pM'), 1, 7, [{ type: 'italic' }]);

        const below = applyTransaction(manyRuns, [command], settings({ maxAffectedOccurrences: 3 }));
        const exact = applyTransaction(manyRuns, [command], settings({ maxAffectedOccurrences: 4 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(below.diagnostics[0].message).toContain('read or reconstruct 4 inline occurrences');
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.noChange);
        expect(exact.commandsApplied).toBe(0);
        expect(exact.snapshot === manyRuns).toBe(true);
    });
});

describe('the structural-change allowance covers the one content collection a mark command rewrites', () => {
    test('a mark command charges exactly one structural change, and the allowance floor is one', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);

        const exact = applyTransaction(single, [command], settings({ maxStructuralChanges: 1 }));
        const below = applyTransaction(single, [command], settings({ maxStructuralChanges: 0 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);

        // A mark command rewrites one content collection, so it can never exceed an allowance the accepted settings
        // proof would let a caller set below one. The floor is proved as a settings refusal rather than a budget
        // refusal, which is what keeps the transaction allowance family exactly the eight documented allowances.
        expect(below.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(below)).toBe('validation.settingsInvalid');
        expect(below.diagnostics[0].message).toContain('maxStructuralChanges must be an integer between 1 and');
        expect(nothingPublished(below)).toBe(true);
    });

    test('a no-change mark command charges no structural change', () => {
        const command = clearMarks(addressIn(boldRun, 'p1'), 2, 4, [{ type: 'italic' }]);
        const result = applyTransaction(boldRun, [command], settings({ maxStructuralChanges: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.snapshot === boldRun).toBe(true);
    });
});

describe('the mapping and command allowances apply to mark commands unchanged', () => {
    test('a changed mark result publishes exactly one step, and the mapping allowance floor is one', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const originText = single.canonicalText().text;

        const exact = applyTransaction(single, [command], settings({ maxMappingSteps: 1 }));
        const below = applyTransaction(single, [command], settings({ maxMappingSteps: 0 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect((exact.mapping as { steps: unknown[] }).steps.length).toBe(1);
        expect(single.canonicalText().text).toBe(originText);
        expect(below.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(below)).toBe('validation.settingsInvalid');
        expect(nothingPublished(below)).toBe(true);
    });

    test('a mark command publishes no address correction, because it moves no container', () => {
        const command = setMarks(addressIn(manyRuns, 'pM'), 4, 6, [{ type: 'bold' }]);
        const result = applyTransaction(manyRuns, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect((result.mapping as { addressCorrections: unknown[] }).addressCorrections).toStrictEqual([]);
    });

    test('a mark command is not charged against the inserted-text allowance', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(single, [command], settings({ maxInsertedCodePoints: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('a mark request list beyond the fixed ceiling is refused before any mark is copied', () => {
        const requests: unknown[] = [];

        for (let index = 0; index < 1025; index += 1) {
            requests.push({ type: 'bold' });
        }

        const result = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 0, 6, requests)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(result.diagnostics[0].message).toContain('more than the 1024 a command may carry');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a working copy too small to hold the origin refuses before any copy is allocated', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(single, [command], settings({ maxWorkingCopyNodes: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(nothingPublished(result)).toBe(true);
    });

    // WE-M1.4.5: this case used to pin two mark commands as refused with primitiveUnavailable because atomic
    // multi-command execution did not exist. It now pins the composition, and it is also the content-restoring
    // shape: the second command undoes the first, so the final canonical content equals the origin's, yet the
    // transaction is applied and publishes an owned result snapshot and the actual two-step mapping.
    test('two mark commands compose, and a mark undone by a later mark still publishes its actual mapping', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(single, [command, clearMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(result.snapshot === null).toBe(false);
        expect(result.snapshot === single).toBe(false);
        expect(result.mapping === null).toBe(false);
        expect(contentOf(result.snapshot, 'p1')).toEqual(contentOf(single, 'p1'));
    });

    test('two mark commands beyond the mapping-step allowance publish nothing', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(single, [command, clearMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(result)).toBe(true);
        expect(result.commandsApplied).toBe(0);
    });
});

describe('the result-node prediction charges nested mark-value records', () => {
    test('an added ordinary mark grows the gate by one node and an added colour mark by two', () => {
        const plain = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 0, 6, [{ type: 'bold' }])], settings({ maxResultNodes: 4096 }));
        const coloured = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 0, 6, [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }])], settings({ maxResultNodes: 4096 }));

        expect(plain.status).toBe(TRANSACTION_STATUS.applied);
        expect(coloured.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(plain.snapshot as Snapshot) - gateNodes(single)).toBe(1);
        expect(gateNodes(coloured.snapshot as Snapshot) - gateNodes(single)).toBe(2);
    });

    test('the colour prediction is exact at the allowance', () => {
        const originNodes = gateNodes(single);
        const command = setMarks(addressIn(single, 'p1'), 0, 6, [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }]);

        const generous = applyTransaction(single, [command], settings({ maxResultNodes: 4096 }));
        const required = gateNodes(generous.snapshot as Snapshot);

        expect(required - originNodes).toBe(2);

        const below = applyTransaction(single, [command], settings({ maxResultNodes: required - 1 }));
        const exact = applyTransaction(single, [command], settings({ maxResultNodes: required }));
        const above = applyTransaction(single, [command], settings({ maxResultNodes: required + 1 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(below.diagnostics[0].message).toContain('predicted to require ' + required + ' model nodes');
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(above.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('a partition that also adds a colour mark charges the partition and the nested record together', () => {
        // The origin run costs its inline record plus one mark record. The result is three runs: the two outer
        // slices keep the original bold mark, the middle carries bold plus a colour mark plus its ColorValue, so
        // the container grows by three inline shells and five mark-domain nodes minus the two it already had.
        const command = setMarks(addressIn(boldRun, 'p1'), 2, 4, [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }]);

        const generous = applyTransaction(boldRun, [command], settings({ maxResultNodes: 4096 }));

        expect(generous.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(generous.snapshot as Snapshot) - gateNodes(boldRun)).toBe(6);

        const required = gateNodes(generous.snapshot as Snapshot);
        const below = applyTransaction(boldRun, [command], settings({ maxResultNodes: required - 1 }));
        const exact = applyTransaction(boldRun, [command], settings({ maxResultNodes: required }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(below.diagnostics[0].message).toContain('predicted to require ' + required + ' model nodes');
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
    });

    test('a link mark with title and target charges only its own record', () => {
        const command = setMarks(addressIn(single, 'p1'), 0, 6, [{ type: 'link', href: 'https://example.test', title: 'T', target: '_blank' }]);
        const result = applyTransaction(single, [command], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateNodes(result.snapshot as Snapshot) - gateNodes(single)).toBe(1);
    });

    test('a mark command creates no payload of its own, so a protected payload stays charged exactly once', () => {
        const carrierSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef","customField":7},{"text":"ghij"}]},' + tail);
        const carrier = own(carrierSource);
        const command = setMarks(addressIn(carrier, 'p1'), 6, 10, [{ type: 'bold' }]);
        const result = applyTransaction(carrier, [command], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'abcdef', customField: 7 },
            { type: 'text', text: 'ghij', marks: [{ type: 'bold' }] },
        ]);
    });
});

describe('local normalization is bounded to the runs a command created and their immediate neighbours', () => {
    test('clearing a mark merges the run with its two immediate neighbours and no further', () => {
        const command = clearMarks(addressIn(chain, 'pC'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(chain, [command], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        // `cd` loses its only mark and becomes equivalent to `ab` and `ef`, so the three merge. `gh` is also
        // equivalent but sits beyond the immediate neighbour, so the chain stops there: normalization never
        // reintroduces an unbounded merge walk.
        expect(contentOf(result.snapshot, 'pC')).toStrictEqual([
            { type: 'text', text: 'abcdef' },
            { type: 'text', text: 'gh' },
        ]);
    });

    test('the normalization neighbours are charged against the affected-occurrence allowance', () => {
        const command = clearMarks(addressIn(chain, 'pC'), 2, 4, [{ type: 'bold' }]);

        // One origin run in the window, one rebuilt run, two normalization neighbours: the merge cannot bypass the
        // allowance because the neighbours were already charged for it.
        expectOccurrenceTriple(chain, 'pC', command, 4);
    });

    test('normalization never crosses a tolerated zero-length run', () => {
        const command = clearMarks(addressIn(barrier, 'pB'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(barrier, [command], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        // The empty run separates `ab` from the cleared run, so `ab` is never absorbed; the cleared run still
        // merges with the neighbour on its other side, and the empty run itself is preserved verbatim.
        expect(contentOf(result.snapshot, 'pB')).toStrictEqual([
            { type: 'text', text: 'ab' },
            { type: 'text' },
            { type: 'text', text: 'cdef' },
        ]);
    });

    test('a mark command never creates a new empty run', () => {
        const command = setMarks(addressIn(barrier, 'pB'), 0, 6, [{ type: 'bold' }]);
        const result = applyTransaction(barrier, [command], settings({ maxResultNodes: 4096 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = contentOf(result.snapshot, 'pB');
        let empty = 0;

        for (const entry of published) {
            if ((entry as { text?: string }).text === undefined) {
                empty += 1;
            }
        }

        expect(empty).toBe(1);
        expect(published).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'text' },
            { type: 'text', text: 'cdef', marks: [{ type: 'bold' }] },
        ]);
    });
});

describe('the result inherits the origin snapshot exact model constraints', () => {
    const customSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail);
    const customOrigin = own(customSource, { maxNodes: 4096, maxBlockDepth: 40, maxListDepth: 4, maxTableDepth: 2 }, 8);

    test('a transaction allowance can tighten but never widen the inherited node allowance', () => {
        const command = setMarks(addressIn(customOrigin, 'p1'), 2, 4, [{ type: 'bold' }]);

        const widened = applyTransaction(customOrigin, [command], settings({ maxResultNodes: 999999 }));
        const tightened = applyTransaction(customOrigin, [command], settings({ maxResultNodes: 64 }));

        expect(widened.status).toBe(TRANSACTION_STATUS.applied);
        expect((widened.snapshot as Snapshot).limits.maxNodes).toBe(4096);
        expect(tightened.status).toBe(TRANSACTION_STATUS.applied);
        expect((tightened.snapshot as Snapshot).limits.maxNodes).toBe(64);
    });

    test('a mark result over the origin own node allowance refuses before publication', () => {
        const tight = own(customSource, { maxNodes: gateNodes(own(customSource)) + 1, maxBlockDepth: 24, maxListDepth: 4, maxTableDepth: 2 });
        const command = setMarks(addressIn(tight, 'p1'), 2, 4, [{ type: 'bold' }]);

        const result = applyTransaction(tight, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(nothingPublished(result)).toBe(true);
    });

    test('the result keeps the origin diagnostic allowance and the combined depth bound', () => {
        const command = setMarks(addressIn(customOrigin, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(customOrigin, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;

        expect(published.limits.maxDiagnostics).toBe(8);
        expect(published.limits.depthBound).toBe(customOrigin.limits.depthBound);
    });

    test('final canonical validation still runs, and a mark result carries no new finding', () => {
        const command = setMarks(addressIn(manyRuns, 'pM'), 1, 15, [{ type: 'bold' }]);
        const result = applyTransaction(manyRuns, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        const published = result.snapshot as Snapshot;
        const reparsed = loadDocument(published.canonicalText().text, null);

        expect(reparsed.accepted).toBe(true);

        const check = validateDocument(reparsed.document as DocumentModel, null);

        expect(check.diagnostics).toStrictEqual([]);
    });
});

describe('a mark transaction is atomic and deterministic', () => {
    test('no refusal publishes a snapshot or a mapping', () => {
        const refusals: TransactionResult[] = [
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 1 })),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 3 })),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], settings({ maxWorkingCopyNodes: 1 })),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 3, 3, [{ type: 'bold' }])], null),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'sparkles' }])], null),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'color', value: 'not-a-colour' }])], null),
            applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'subscript' }, { type: 'superscript' }])], null),
        ];

        for (const refusal of refusals) {
            expect(refusal.status === TRANSACTION_STATUS.applied).toBe(false);
            expect(nothingPublished(refusal)).toBe(true);
            expect(refusal.commandsApplied).toBe(0);
        }
    });

    test('the origin snapshot is byte-identical after a success and after a refusal', () => {
        const originText = single.canonicalText().text;

        const success = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }])], null);
        const refusal = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'subscript' }, { type: 'superscript' }])], null);

        expect(success.status).toBe(TRANSACTION_STATUS.applied);
        expect(refusal.status).toBe(TRANSACTION_STATUS.refused);
        expect(single.canonicalText().text).toBe(originText);
        expect((success.snapshot as Snapshot).canonicalText().text).not.toBe(originText);
    });

    test('the same command from the same origin prints byte-identical canonical output', () => {
        const command = setMarks(addressIn(manyRuns, 'pM'), 1, 15, [{ type: 'bold' }]);
        const first = applyTransaction(manyRuns, [command], null);
        const second = applyTransaction(manyRuns, [command], null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((second.snapshot as Snapshot).canonicalText().text).toBe((first.snapshot as Snapshot).canonicalText().text);
        expect(gateNodes(second.snapshot as Snapshot)).toBe(gateNodes(first.snapshot as Snapshot));
    });

    test('re-applying an applied mark command to its own result is a no-change', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const first = applyTransaction(single, [command], null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);

        const published = first.snapshot as Snapshot;
        const second = applyTransaction(published, [setMarks(addressIn(published, 'p1'), 2, 4, [{ type: 'bold' }])], null);

        expect(second.status).toBe(TRANSACTION_STATUS.noChange);
        expect(second.snapshot === published).toBe(true);
        expect(second.commandsApplied).toBe(0);
    });

    test('a changed mark result is a distinct owned snapshot over the origin', () => {
        const command = setMarks(addressIn(single, 'p1'), 2, 4, [{ type: 'bold' }]);
        const result = applyTransaction(single, [command], null);
        const published = result.snapshot as Snapshot;

        expect(published === single).toBe(false);
        expect(published.canonicalText().text).not.toBe(single.canonicalText().text);
        expect((result.mapping as { originSnapshotId: string; resultSnapshotId: string }).originSnapshotId).toBe(single.identity);
        expect((result.mapping as { originSnapshotId: string; resultSnapshotId: string }).resultSnapshotId).toBe(published.identity);
    });
});
