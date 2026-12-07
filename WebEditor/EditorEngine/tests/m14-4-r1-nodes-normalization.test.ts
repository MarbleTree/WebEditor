// WE-M1.4.4-R1 (F04, F05): the node-prediction contract and normalization materialization.
//
// The accepted WE-M1.4.4 mark prediction measured the runs a command reconstructs *before* local normalization had
// merged the equivalent ones, so it refused for a node count its own result would never have reached. The prediction
// now counts the runs the result actually has, and it does so through the same `normalizationWindow` and
// `normalizationGroups` the execution uses, which is what keeps the counted grouping and the performed merging from
// drifting apart. `maxResultNodes` keeps its inherited meaning - the effective inherited canonical model allowance -
// and the pre-normalization materialization bound stays the separate `createdRuns` figure charged against the
// affected-occurrence allowance. Every node figure below is measured by re-reading the published canonical form and
// running the gate's own traversal, so the comparison is a check rather than a restatement of a counting rule.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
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

// One ordinary run, so a partition is the smallest growing case.
const singleSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' + tail);
// Four runs, the middle one bold. Clearing that mark makes the runs equivalent, so normalization merges; setting a
// new mark on it does not, so nothing merges. The pair is what makes the prediction's normalization half observable.
const chainSource = wrap('{"id":"pC","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"},{"text":"gh"}]},' + tail);
// Two bold runs, so clearing the mark over a selection that cuts both of them makes the two inner slices
// equivalent: four reconstructed runs become three, which is where the pre-normalization prediction and the
// normalized one disagree.
const twoBoldSource = wrap('{"id":"pT","type":"paragraph","content":[{"text":"ab","marks":[{"type":"bold"}]},{"text":"cd","marks":[{"type":"bold"}]}]},' + tail);
// Six runs, the middle one bold, so a merge can be proved to stop at the accepted window instead of absorbing the
// whole container.
const longSource = wrap('{"id":"pL","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef","marks":[{"type":"bold"}]},{"text":"gh"},{"text":"ij"},{"text":"kl"}]},' + tail);
// Runs whose metadata differs on one side of the reconstructed run, so only the equivalent side may merge.
const distinctSource = wrap('{"id":"pD","type":"paragraph","content":[{"text":"ab","marks":[{"type":"italic"}]},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"}]},' + tail);
// A protected run next to the reconstructed one: the barrier holds even though the metadata would otherwise match.
const barrierSource = wrap('{"id":"pN","type":"paragraph","content":[{"text":"ab","marks":[{"type":"ext:acme.bold"}]},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"}]},' + tail);
// A tolerated zero-length run between an ordinary run and the run the command clears, which normalization must not
// cross and must never remove.
const zeroSource = wrap('{"id":"pE","type":"paragraph","content":[{"text":"ab"},{"type":"text","text":""},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"}]},' + tail);
// A document whose untouched paragraph carries a wide extension payload, so the gate's separate payload counter is
// worth more than the model-node allowance a formatting result would need. The bag stays inside the snapshot's own
// preserved-array allowance, so the refusal under test is the transaction's payload charge and not the gate refusing
// the document.
const wideBag = '{"a":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20]}';
const payloadSource = wrap('{"id":"pA","type":"paragraph","content":[{"text":"abcdef","customField":' + wideBag + '}]},{"id":"pB","type":"paragraph","content":[{"text":"ghij"}]},' + tail);

function own(source: string, limits?: { maxNodes?: number }): Snapshot {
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

/** The same construction, but reporting a refusal instead of throwing, so a budget boundary can be observed. */
function tryOwn(source: string, maxNodes: number): { ok: boolean; snapshot: Snapshot | null; diagnostics: string } {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        return { ok: false, snapshot: null, diagnostics: JSON.stringify(loaded.diagnostics) };
    }

    const made = createSnapshot(loaded.document as DocumentModel, { limits: { maxNodes } } as unknown as SnapshotOptions);

    return { ok: made.ok, snapshot: made.snapshot, diagnostics: JSON.stringify(made.diagnostics) };
}

const single = own(singleSource);
const twoBold = own(twoBoldSource);
const chain = own(chainSource);
const long = own(longSource);
const distinct = own(distinctSource);
const barrier = own(barrierSource);
const zero = own(zeroSource);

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

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

function nothingPublished(result: TransactionResult): boolean {
    return result.snapshot === null && result.mapping === null;
}

/** Transaction settings that price one allowance, leaving the rest at their inherited defaults. */
function settings(limits: Record<string, number>): unknown {
    return { limits };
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
 * The exact model-node and payload-node figures the canonical gate charges for a snapshot, measured the accepted
 * way: the snapshot prints its canonical form, that form is re-read, and the gate's own counting traversal runs
 * over it. No counting rule is restated here.
 */
function gateShape(snapshot: Snapshot): { modelNodes: number; payloadNodes: number } {
    const canonical = snapshot.canonicalText();

    if (!canonical.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(canonical.diagnostics));
    }

    const reparsed = loadDocument(canonical.text, null);

    if (!reparsed.accepted) {
        throw new Error('the canonical form must be accepted: ' + JSON.stringify(reparsed.diagnostics));
    }

    const counted = countShapeNodes(reparsed.document as DocumentModel, 'Document', defaultModelLimits());

    return { modelNodes: counted.modelNodes, payloadNodes: counted.payloadNodes };
}

/** The container's logical text, so a merge can be proved to preserve the text exactly. */
function logicalText(snapshotToRead: Snapshot, id: string): string {
    const read = snapshotToRead.inlineContentOf(addressIn(snapshotToRead, id));
    let text = '';

    for (const occurrence of read.occurrences) {
        text += occurrence.text;
    }

    return text;
}

describe('the prediction counts the runs the result actually has', () => {
    test('a command whose reconstructed runs merge is predicted at the count its result actually has', () => {
        // Cutting both bold runs rebuilds four runs, and the two inner ones are equivalent, so normalization leaves
        // three. The pre-normalization figure was one node higher, so an allowance of the origin plus one is the
        // figure that separates the two predictions.
        const originShape = gateShape(twoBold);
        const generous = own(twoBoldSource, { maxNodes: originShape.modelNodes + 1 });
        const result = applyTransaction(generous, [clearMarks(addressIn(generous, 'pT'), 1, 3, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pT')).toStrictEqual([
            { type: 'text', text: 'a', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'bc' },
            { type: 'text', text: 'd', marks: [{ type: 'bold' }] },
        ]);
        expect(gateShape(result.snapshot as Snapshot).modelNodes).toBe(originShape.modelNodes + 1);
    });

    test('the same allowance still refuses a command whose normalized result needs one node more', () => {
        // The other half of the pair: on the same origin and the same allowance, a whole-run colour adds a mark
        // record and its nested `ColorValue`, merges nothing, and is refused at the figure it names.
        const originShape = gateShape(twoBold);
        const generous = own(twoBoldSource, { maxNodes: originShape.modelNodes + 1 });
        const result = applyTransaction(generous, [setMarks(addressIn(generous, 'pT'), 0, 2, [{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.diagnostics[0].message).toContain('predicted to require ' + (originShape.modelNodes + 2) + ' model nodes after local normalization');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a growing command is refused at exactly the figure its normalized result needs', () => {
        // Partitioning one run into three and adding one mark needs ten nodes where the origin has seven, so the
        // accepted boundary triple is 9 / 10 / 11.
        const originShape = gateShape(single);

        expect(originShape.modelNodes).toBe(7);

        const belowOrigin = own(singleSource, { maxNodes: originShape.modelNodes + 2 });
        const exactOrigin = own(singleSource, { maxNodes: originShape.modelNodes + 3 });
        const below = applyTransaction(belowOrigin, [setMarks(addressIn(belowOrigin, 'p1'), 1, 5, [{ type: 'bold' }])], null);
        const exact = applyTransaction(exactOrigin, [setMarks(addressIn(exactOrigin, 'p1'), 1, 5, [{ type: 'bold' }])], null);

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(below.diagnostics[0].message).toContain('predicted to require ' + (originShape.modelNodes + 3) + ' model nodes after local normalization');
        expect(nothingPublished(below)).toBe(true);
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateShape(exact.snapshot as Snapshot).modelNodes).toBe(originShape.modelNodes + 3);
    });

    test('a nested mark-value record is part of the prediction, not an afterthought', () => {
        // A `color` mark over the whole run adds the mark record and the `ColorValue` behind it: nine nodes where the
        // origin has seven, with no partition at all.
        const belowOrigin = own(singleSource, { maxNodes: 8 });
        const exactOrigin = own(singleSource, { maxNodes: 9 });
        const colour = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };
        const below = applyTransaction(belowOrigin, [setMarks(addressIn(belowOrigin, 'p1'), 0, 6, [colour])], null);
        const exact = applyTransaction(exactOrigin, [setMarks(addressIn(exactOrigin, 'p1'), 0, 6, [colour])], null);

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(below.diagnostics[0].message).toContain('predicted to require 9 model nodes after local normalization');
        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateShape(exact.snapshot as Snapshot).modelNodes).toBe(9);
    });

    test('the payload counter is charged against the same allowance, and a mark command adds none of its own', () => {
        // The gate keeps a second counter for carrier and unknown payload and charges it against the same allowance
        // the result-node prediction uses, so an allowance can satisfy the node prediction and still be refused for
        // the payload the document already carries. The payload sits in a paragraph this command never touches, so
        // the working copy's payload count is a lower bound on the result's.
        const measured = gateShape(own(payloadSource));

        expect(measured.payloadNodes).toBeGreaterThan(measured.modelNodes + 3);

        // A partition needs exactly modelNodes + 3, so the allowance below clears the node prediction and leaves the
        // payload charge as the only figure that can refuse.
        const narrow = own(payloadSource);
        const refused = applyTransaction(narrow, [setMarks(addressIn(narrow, 'pB'), 1, 3, [{ type: 'bold' }])], settings({ maxResultNodes: measured.modelNodes + 3 }));

        expect(refused.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(refused)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(refused.diagnostics[0].message).toContain('payload nodes');
        expect(nothingPublished(refused)).toBe(true);

        // At an allowance that fits both counters the same command applies, and the payload survives counted once.
        const allowance = Math.max(measured.modelNodes + 3, measured.payloadNodes);
        const wide = own(payloadSource);
        const applied = applyTransaction(wide, [setMarks(addressIn(wide, 'pB'), 1, 3, [{ type: 'bold' }])], settings({ maxResultNodes: allowance }));
        const shape = gateShape(applied.snapshot as Snapshot);

        expect(applied.status).toBe(TRANSACTION_STATUS.applied);
        expect(shape.modelNodes).toBe(measured.modelNodes + 3);
        expect(shape.payloadNodes).toBe(measured.payloadNodes);

        // The same allowance is enforced one step earlier, when the snapshot is made: a document whose payload
        // outweighs it never becomes a working copy at all, so the planning-stage payload check is a backstop behind
        // that refusal rather than the only thing standing between a payload and the allowance.
        const over = tryOwn(payloadSource, measured.payloadNodes - 1);

        expect(over.ok).toBe(false);
        expect(over.diagnostics).toContain('validation.limit-exceeded');
        expect(over.diagnostics).toContain('payload');
    });

    test('an untouched payload-bearing run keeps its payload counted exactly once through an unrelated change', () => {
        const origin = own(payloadSource);
        const result = applyTransaction(origin, [setMarks(addressIn(origin, 'pB'), 0, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(gateShape(result.snapshot as Snapshot).payloadNodes).toBe(gateShape(origin).payloadNodes);
    });
});

describe('normalization merges locally, once, and never across a barrier', () => {
    test('a long equivalent-run chain merges inside the window and leaves the rest of the container alone', () => {
        // Six runs, the middle one bold. Clearing that mark makes three runs equivalent, and the accepted window
        // reaches one neighbour either side, so exactly those three merge: the container does not collapse to one
        // run, which is what keeps normalization from being global.
        const result = applyTransaction(long, [clearMarks(addressIn(long, 'pL'), 4, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pL')).toStrictEqual([
            { type: 'text', text: 'ab' },
            { type: 'text', text: 'cdefgh' },
            { type: 'text', text: 'ij' },
            { type: 'text', text: 'kl' },
        ]);
        // The merged record's text is the concatenation of the fragments it absorbed, so the logical text is exactly
        // what it was.
        expect(logicalText(result.snapshot as Snapshot, 'pL')).toBe(logicalText(long, 'pL'));
    });

    test('a run whose metadata differs is never absorbed', () => {
        // The left neighbour carries italic, so only the equivalent right neighbour joins the reconstructed run.
        const result = applyTransaction(distinct, [clearMarks(addressIn(distinct, 'pD'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pD')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'italic' }] },
            { type: 'text', text: 'cdef' },
        ]);
    });

    test('a protected neighbour is a barrier even when its metadata would otherwise match', () => {
        // The left run carries an extension mark, so the merge cannot absorb it; the ordinary right run can still
        // join, and the protected run's payload is left exactly as it was.
        const result = applyTransaction(barrier, [clearMarks(addressIn(barrier, 'pN'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pN')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'ext:acme.bold' }] },
            { type: 'text', text: 'cdef' },
        ]);
    });

    test('a tolerated zero-length run survives and is never crossed or removed', () => {
        const result = applyTransaction(zero, [clearMarks(addressIn(zero, 'pE'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'pE')).toStrictEqual([
            { type: 'text', text: 'ab' },
            { type: 'text' },
            { type: 'text', text: 'cdef' },
        ]);
    });

    test('no command creates an empty run', () => {
        // A selection that ends exactly on a run boundary must not leave an empty slice behind.
        const result = applyTransaction(single, [setMarks(addressIn(single, 'p1'), 0, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([{ type: 'text', text: 'abcdef', marks: [{ type: 'bold' }] }]);
    });

    test('the same command from the same origin prints the same bytes twice', () => {
        const command = clearMarks(addressIn(chain, 'pC'), 1, 5, [{ type: 'bold' }]);
        const first = applyTransaction(chain, [command], null);
        const second = applyTransaction(chain, [command], null);

        expect(first.status).toBe(TRANSACTION_STATUS.applied);
        expect(second.status).toBe(TRANSACTION_STATUS.applied);
        expect((second.snapshot as Snapshot).canonicalText().text).toBe((first.snapshot as Snapshot).canonicalText().text);
        expect(chain.canonicalText().text).toBe(chain.canonicalText().text);
    });
});
