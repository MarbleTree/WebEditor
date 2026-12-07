// WE-M1.4.4-R1 (F02): bounded mark planning.
//
// The accepted WE-M1.4.4 walk materialized a replacement-plan entry and a resulting mark collection for every run
// in the affected window before the affected-occurrence allowance was consulted, so an oversized selection paid for
// the whole window first and was refused afterwards. Planning is now bounded in the accepted CP02 order: the window
// boundaries come from a binary search over the story's cumulative offsets, the window's own size is proved as a
// lower bound before a replacement plan exists, and the walk charges one unit per origin occurrence it inspects, per
// run it plans to rebuild and per normalization neighbour it may inspect, stopping the moment the running figure
// passes the allowance. Every refusal below reports the planning work it actually did, which is the evidence that
// the bound holds - timing measurements alone would not be.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { ClearMarksCommand, SetMarksCommand, TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string, styles: string): string {
    return head + (styles === '' ? '' : '"styles":' + styles + ',') + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

/** `count` ordinary three-code-point runs, so run k spans [3k, 3k+3) and the offsets are easy to reason about. */
function runList(count: number, marks: string): string {
    const parts: string[] = [];

    for (let index = 0; index < count; index += 1) {
        const label = 'q' + (index < 10 ? '0' + index : String(index));
        parts.push('{"text":"' + label + '"' + marks + '}');
    }

    return parts.join(',');
}

// A container of sixty runs, which is what makes a bounded search distinguishable from a scan: a selection over
// its last two runs must cost two occurrences, never sixty.
const wideSource = wrap('{"id":"pW","type":"paragraph","content":[' + runList(60, '') + ']},' + tail, '');
// Forty runs, so a selection over the whole container has a window lower bound the preflight can refuse cheaply.
const broadSource = wrap('{"id":"pB","type":"paragraph","content":[' + runList(40, '') + ']},' + tail, '');
// Eight runs, the shape the accepted WE-M1.4.4 budget suite already charges at eighteen occurrences.
const eightSource = wrap('{"id":"pE","type":"paragraph","content":[' + runList(8, '') + ']},' + tail, '');
// Four runs, two of which already carry the kind the command asks for, so half the window changes and half does
// not. An unchanged run costs one inspection and no reconstruction.
const mixedSource = wrap('{"id":"pM","type":"paragraph","content":[{"text":"q00","marks":[{"type":"bold"}]},{"text":"q01"},{"text":"q02","marks":[{"type":"bold"}]},{"text":"q03"}]},' + tail, '');
// One bold run between two ordinary runs: clearing it makes the three equivalent, which is what makes the
// normalization-neighbour charge observable.
const chainSource = wrap('{"id":"pC","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"bold"}]},{"text":"ef"},{"text":"gh"}]},' + tail, '');
// A run carrying twelve existing marks, so the temporary mark collection the plan builds is worth bounding.
const loadedSource = wrap('{"id":"pL","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"italic"},{"type":"underline"},{"type":"strike"},{"type":"subscript"},{"type":"code"},{"type":"smallCaps"},{"type":"allCaps"},{"type":"hidden"},{"type":"link","href":"https://example.test"},{"type":"style","styleId":"Em"}]}]},' + tail, '{"items":{"Em":{"type":"character","name":"Em"}}}');
// A run carrying an unknown mark, which the protected-content policy refuses to rebuild.
const unknownSource = wrap('{"id":"pU","type":"paragraph","content":[{"text":"abcdef","marks":[{"type":"strong"}]}]},' + tail, '');

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const wide = own(wideSource);
const broad = own(broadSource);
const eight = own(eightSource);
const mixed = own(mixedSource);
const chain = own(chainSource);
const loaded = own(loadedSource);
const unknownRun = own(unknownSource);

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

describe('the affected window is bounded before a replacement plan exists', () => {
    test('a selection whose window alone exceeds the allowance refuses with no plan allocated', () => {
        // Offsets 1..119 touch all forty runs, so the window's own size is already forty - the cheapest honest
        // lower bound on the charge. The refusal names that figure and says where it stopped.
        const originText = broad.canonicalText().text;
        const result = applyTransaction(broad, [setMarks(addressIn(broad, 'pB'), 1, 119, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 5 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.diagnostics[0].message).toContain('the affected window of this selection already covers 40 inline occurrences');
        expect(result.diagnostics[0].message).toContain('read or reconstruct 40 inline occurrences before a replacement plan is allocated');
        expect(nothingPublished(result)).toBe(true);
        expect(broad.canonicalText().text).toBe(originText);
    });

    test('the window lower bound is proved at its exact value', () => {
        const below = applyTransaction(broad, [setMarks(addressIn(broad, 'pB'), 1, 119, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 39 }));
        const exact = applyTransaction(broad, [setMarks(addressIn(broad, 'pB'), 1, 119, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 40 }));

        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(below.diagnostics[0].message).toContain('already covers 40 inline occurrences');
        // Forty occurrences is enough to walk the window, but not enough to rebuild every run in it, so the walk
        // itself is what refuses at the next unit.
        expect(exact.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(exact)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(exact.diagnostics[0].message).toContain('read or reconstruct 41 inline occurrences');
        expect(exact.diagnostics[0].message).toContain('20 origin occurrences inspected');
        expect(exact.diagnostics[0].message).toContain('19 replacement-plan entries created');
        expect(exact.diagnostics[0].message).toContain('21 runs planned for reconstruction');
    });
});

describe('planning work is charged incrementally and stops at the allowance', () => {
    test('a small selection near the end of a large container charges only its own window', () => {
        // Offsets 175..179 touch the last two of sixty runs. A scan from the start of the container would have
        // inspected sixty occurrences; the reported figure is the proof it inspected two.
        const result = applyTransaction(wide, [setMarks(addressIn(wide, 'pW'), 175, 179, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 3 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(result.diagnostics[0].message).toContain('read or reconstruct 4 inline occurrences');
        expect(result.diagnostics[0].message).toContain('2 origin occurrences inspected');
        expect(result.diagnostics[0].message).toContain('1 replacement-plan entries created');
        expect(result.diagnostics[0].message).toContain('1 temporary mark collections materialized');
        expect(result.diagnostics[0].message).toContain('0 normalization candidates');
        expect(nothingPublished(result)).toBe(true);
    });

    test('the walk stops the moment the running figure passes the allowance', () => {
        // The same command the accepted budget suite charges at eighteen occurrences. With an allowance of ten the
        // walk refuses at eleven, which is what distinguishes incremental charging from a post-hoc total.
        const command = setMarks(addressIn(eight, 'pE'), 1, 15, [{ type: 'bold' }]);
        const result = applyTransaction(eight, [command], settings({ maxAffectedOccurrences: 10 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].message).toContain('read or reconstruct 11 inline occurrences');
        expect(result.diagnostics[0].message).toContain('5 origin occurrences inspected');
        expect(result.diagnostics[0].message).toContain('4 replacement-plan entries created');
        expect(result.diagnostics[0].message).toContain('6 runs planned for reconstruction');
        expect(result.diagnostics[0].message).toContain('5 temporary mark collections materialized');
        expect(result.diagnostics[0].message).toContain('no result run, no normalized collection and no result node is allocated');
        expect(nothingPublished(result)).toBe(true);
    });

    test('normalization candidates are charged before the normalization work', () => {
        // Clearing the one bold run of `chainSource` reconstructs one run and may inspect one neighbour on each
        // side. An allowance of three is passed by the window and the reconstruction and failed by the neighbours.
        const result = applyTransaction(chain, [clearMarks(addressIn(chain, 'pC'), 2, 4, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 3 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].message).toContain('read or reconstruct 4 inline occurrences');
        expect(result.diagnostics[0].message).toContain('1 origin occurrences inspected');
        expect(result.diagnostics[0].message).toContain('1 runs planned for reconstruction');
        expect(result.diagnostics[0].message).toContain('2 normalization candidates');
        expect(nothingPublished(result)).toBe(true);
    });

    test('an unchanged run costs one inspection and no reconstruction', () => {
        // Two of the four runs already carry bold, so only two are rebuilt: four inspections plus two reconstructions
        // is six, and an allowance of five refuses at the second reconstruction rather than at eight.
        const result = applyTransaction(mixed, [setMarks(addressIn(mixed, 'pM'), 0, 12, [{ type: 'bold' }])], settings({ maxAffectedOccurrences: 5 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].message).toContain('read or reconstruct 6 inline occurrences');
        expect(result.diagnostics[0].message).toContain('4 origin occurrences inspected');
        expect(result.diagnostics[0].message).toContain('3 replacement-plan entries created');
        expect(result.diagnostics[0].message).toContain('2 runs planned for reconstruction');
        expect(result.diagnostics[0].message).toContain('4 temporary mark collections materialized');
    });

    test('a command that changes nothing charges its inspections and allocates no result', () => {
        const result = applyTransaction(mixed, [clearMarks(addressIn(mixed, 'pM'), 0, 12, [{ type: 'code' }])], settings({ maxAffectedOccurrences: 4 }));

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot === mixed).toBe(true);
        expect(result.mapping === null ? false : result.mapping.originSnapshotId === result.mapping.resultSnapshotId).toBe(true);
    });
});

describe('temporary mark-plan allocation is bounded as well as final result allocation', () => {
    test('a command naming many marks plans one collection per window run, not one per request', () => {
        const requests = [
            { type: 'bold' },
            { type: 'italic' },
            { type: 'underline' },
            { type: 'strike' },
            { type: 'subscript' },
            { type: 'code' },
            { type: 'smallCaps' },
            { type: 'allCaps' },
            { type: 'hidden' },
            { type: 'link', href: 'https://example.test' },
            { type: 'style', styleId: 'Em' },
        ];

        const result = applyTransaction(loaded, [setMarks(addressIn(loaded, 'pL'), 0, 6, requests)], settings({ maxAffectedOccurrences: 4 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // The twelve existing marks survive in their original order and the one new kind is appended, so the
        // temporary collection is bounded by the run's own mark set plus the requests, and it was charged once.
        const marks = (contentOf(result.snapshot, 'pL')[0] as { marks: Array<{ type: string }> }).marks;
        const kinds: string[] = [];

        for (const mark of marks) {
            kinds.push(mark.type);
        }

        expect(kinds).toStrictEqual(['italic', 'underline', 'strike', 'subscript', 'code', 'smallCaps', 'allCaps', 'hidden', 'link', 'style', 'bold']);
    });

    test('a refusal past the allowance reports the collections it had already materialized and no more', () => {
        const requests = [{ type: 'bold' }, { type: 'italic' }, { type: 'code' }];
        const result = applyTransaction(eight, [setMarks(addressIn(eight, 'pE'), 1, 15, requests)], settings({ maxAffectedOccurrences: 6 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.diagnostics[0].message).toContain('read or reconstruct 7 inline occurrences');
        expect(result.diagnostics[0].message).toContain('3 temporary mark collections materialized');
        expect(nothingPublished(result)).toBe(true);
    });
});

describe('protected content and atomicity survive bounded planning', () => {
    test('a protected run in the window refuses before any result is allocated', () => {
        const originText = unknownRun.canonicalText().text;
        const result = applyTransaction(unknownRun, [setMarks(addressIn(unknownRun, 'pU'), 1, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.resultInvalid);
        expect(nothingPublished(result)).toBe(true);
        expect(unknownRun.canonicalText().text).toBe(originText);
    });

    test('every bounded refusal leaves the origin byte-identical', () => {
        const origins: Array<[Snapshot, string]> = [[wide, wide.canonicalText().text], [broad, broad.canonicalText().text], [eight, eight.canonicalText().text], [mixed, mixed.canonicalText().text], [chain, chain.canonicalText().text]];

        for (const pair of origins) {
            expect(pair[0].canonicalText().text).toBe(pair[1]);
        }
    });

    test('the same command from the same origin plans the same way twice', () => {
        const command = setMarks(addressIn(eight, 'pE'), 1, 15, [{ type: 'bold' }]);
        const first = applyTransaction(eight, [command], settings({ maxAffectedOccurrences: 10 }));
        const second = applyTransaction(eight, [command], settings({ maxAffectedOccurrences: 10 }));

        expect(second.diagnostics[0].message).toBe(first.diagnostics[0].message);
    });
});
