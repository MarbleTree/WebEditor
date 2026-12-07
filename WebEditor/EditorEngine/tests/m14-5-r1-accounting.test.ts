// WE-M1.4.5-R1 (F05): the cumulative allowances describe the work a transaction ACTUALLY performs, not the canonical
// changes it happens to make. A no-change mark command still walked its affected window and pays that charge; a command
// a completed plan proves will change canonical content refuses a predictable mapping-step failure BEFORE it materializes
// a result; and commandsApplied, published mapping steps and the reported charge figures stay tied to what ran.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SnapshotOptions } from '../src/snapshot/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, TransactionResult } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// p1 holds three separate runs, so a selection across the whole paragraph inspects three origin occurrences and
// reconstructs three more; p2 is a single run used as an unrelated target, and p3 gives a later structural
// shift something to shift.
const runsSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"klmn"}]}'
);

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

const runs = own(runsSource);

const colour = { type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } };
const bold = { type: 'bold' };

function addressIn(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function positionAt(snapshotToRead: Snapshot, id: string, offset: number): { container: SnapshotAddress; offset: number; affinity: string } {
    return { container: addressIn(snapshotToRead, id), offset, affinity: 'downstream' };
}

function setMarks(snapshotToRead: Snapshot, id: string, first: number, second: number, marks: unknown[]): unknown {
    return {
        kind: 'setMarks',
        selection: { anchor: positionAt(snapshotToRead, id, first), focus: positionAt(snapshotToRead, id, second) },
        marks,
    };
}

function clearMarks(snapshotToRead: Snapshot, id: string, first: number, second: number, marks: unknown[]): unknown {
    return {
        kind: 'clearMarks',
        selection: { anchor: positionAt(snapshotToRead, id, first), focus: positionAt(snapshotToRead, id, second) },
        marks,
    };
}

function insertText(snapshotToRead: Snapshot, id: string, offset: number, text: string): unknown {
    return { kind: 'insertText', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', text };
}

function deleteRange(snapshotToRead: Snapshot, id: string, first: number, second: number): unknown {
    return {
        kind: 'deleteSelection',
        selection: { anchor: positionAt(snapshotToRead, id, first), focus: positionAt(snapshotToRead, id, second) },
    };
}

function splitBlock(snapshotToRead: Snapshot, id: string, offset: number, newId: string): unknown {
    return { kind: 'splitBlock', container: addressIn(snapshotToRead, id), offset, affinity: 'downstream', newId };
}

function mergeBlocks(snapshotToRead: Snapshot, first: string, second: string): unknown {
    return { kind: 'mergeBlocks', first: addressIn(snapshotToRead, first), second: addressIn(snapshotToRead, second) };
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

function stepsPublished(result: TransactionResult): number {
    const mapping = result.mapping as { steps?: unknown[] } | null;

    return mapping === null || mapping.steps === undefined ? 0 : mapping.steps.length;
}

function canonicalOf(snapshot: Snapshot): string {
    return snapshot.canonicalText().text;
}

describe('a no-change command pays for the planning work it actually did', () => {
    test('a no-change mark command charges the occurrences it inspected', () => {
        // Clearing a mark no run carries changes nothing, but the plan still read all three runs of the window, and
        // that is the charge. The exact allowance applies; one unit less refuses before the plan is allocated.
        const exact = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 3 }));
        const below = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 2 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.noChange);
        expect(exact.commandsApplied).toBe(0);
        expect(exact.snapshot).toBe(runs);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(below)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(below)).toContain('the affected window of this selection already covers 3 inline occurrences');
        expect(firstMessage(below)).toContain('more than the 2 the affected-occurrence allowance permits');
        expect(nothingPublished(below)).toBe(true);
    });

    test('repeated no-change commands spend the cumulative allowance rather than each starting fresh', () => {
        // Three identical no-change commands charge 3 + 3 + 3. The allowance is transaction-wide, so the third one
        // is refused even though none of the three changes anything canonical.
        const exact = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold]), clearMarks(runs, 'p1', 0, 6, [bold]), clearMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 9 }));
        const below = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold]), clearMarks(runs, 'p1', 0, 6, [bold]), clearMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 8 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.noChange);
        expect(exact.commandsApplied).toBe(0);
        expect(exact.snapshot).toBe(runs);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('more than the 2 the affected-occurrence allowance permits');
        expect(nothingPublished(below)).toBe(true);
    });

    test('the figures a refusal reports are the work the command would actually have charged', () => {
        // The window walk charges one unit per origin occurrence, one per run it plans to rebuild and one per
        // normalization neighbour, and it stops the moment the running figure passes the allowance. The reported
        // breakdown is therefore evidence of the bound rather than an assertion of it.
        const result = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 5 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(result)).toContain('the mark command would read or reconstruct 6 inline occurrences');
        expect(firstMessage(result)).toContain('3 origin occurrences inspected');
        expect(firstMessage(result)).toContain('3 temporary mark collections materialized');
        expect(firstMessage(result)).toContain('0 normalization candidates');
        expect(firstMessage(result)).toContain('no result run, no normalized collection and no result node is allocated');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a temporary mark collection is reported but not charged a second time', () => {
        // The window has one run, the command produces one run and inspects two neighbours: 4 units. The mark
        // collection it materializes is bounded by that occurrence count, so an allowance of 4 applies even though
        // the command also built a temporary collection.
        const exact = applyTransaction(runs, [setMarks(runs, 'p1', 2, 4, [bold])], settings({ maxAffectedOccurrences: 4 }));
        const below = applyTransaction(runs, [setMarks(runs, 'p1', 2, 4, [bold])], settings({ maxAffectedOccurrences: 3 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(1);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('2 normalization candidates');
        expect(nothingPublished(below)).toBe(true);
    });

    test('work repeated on the same occurrence is charged again', () => {
        // Two commands over the same single run each inspect it, each rebuild it and each inspect the neighbour
        // normalization may reach, so the transaction pays 3 + 3 even though the second command only ever touches
        // content the first one already touched.
        const exact = applyTransaction(runs, [setMarks(runs, 'p1', 0, 2, [bold]), setMarks(runs, 'p1', 0, 2, [colour])], settings({ maxAffectedOccurrences: 6 }));
        const below = applyTransaction(runs, [setMarks(runs, 'p1', 0, 2, [bold]), setMarks(runs, 'p1', 0, 2, [colour])], settings({ maxAffectedOccurrences: 5 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(below)).toContain('more than the 2 the affected-occurrence allowance permits');
        expect(nothingPublished(below)).toBe(true);
    });

    test('a caret-proven empty edit keeps its fast path and charges nothing', () => {
        // The empty delete never walks a window, so it is the one no-change path that stays uncharged, and it needs
        // no mapping-step unit either: the allowance of 1 is exactly what the changing command consumes.
        const result = applyTransaction(runs, [insertText(runs, 'p1', 1, 'X'), deleteRange(runs, 'p1', 2, 2)], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(stepsPublished(result)).toBe(1);
    });
});

describe('a predictable mapping-step failure is refused before the result is materialized', () => {
    test('a no-change command is not refused for a mapping-step allowance it never needs', () => {
        // The second command re-applies a mark the first one already applied, so it proves out as no-change and
        // publishes no step. A spent mapping-step allowance cannot refuse it.
        const result = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold]), setMarks(runs, 'p1', 0, 6, [bold])], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(stepsPublished(result)).toBe(1);
    });

    test('a changed mark command refuses at zero mapping-step allowance before rebuilding any run', () => {
        const result = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold]), setMarks(runs, 'p1', 1, 3, [colour])], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('this mark command is proved to change canonical content and would publish one mapping step');
        expect(firstMessage(result)).toContain('refuses before rebuilding any run');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a changed text command refuses at zero mapping-step allowance before rebuilding the window', () => {
        const result = applyTransaction(runs, [insertText(runs, 'p1', 1, 'X'), insertText(runs, 'p2', 1, 'Y')], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(firstMessage(result)).toContain('this text command is proved to change canonical content and would publish one mapping step');
        expect(firstMessage(result)).toContain('refuses before rebuilding the affected window');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a split refuses at zero mapping-step allowance before materializing either paragraph', () => {
        const result = applyTransaction(runs, [insertText(runs, 'p1', 1, 'X'), splitBlock(runs, 'p1', 2, 'pT')], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(result)).toContain('this split is proved to change canonical content and would publish one mapping step');
        expect(firstMessage(result)).toContain('before materializing either result paragraph');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a merge refuses at zero mapping-step allowance before building the combined paragraph', () => {
        const result = applyTransaction(runs, [insertText(runs, 'p1', 1, 'X'), mergeBlocks(runs, 'p1', 'p2')], settings({ maxMappingSteps: 1 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstMessage(result)).toContain('this merge is proved to change canonical content and would publish one mapping step');
        expect(firstMessage(result)).toContain('before materializing the combined paragraph');
        expect(nothingPublished(result)).toBe(true);
    });

    test('a mapping-step refusal is atomic', () => {
        const before = canonicalOf(runs);
        const result = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold]), setMarks(runs, 'p1', 1, 3, [colour])], settings({ maxMappingSteps: 1 }));

        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(runs)).toBe(before);
    });
});

describe('the counters describe actual implementation behaviour', () => {
    test('commandsApplied counts canonical changes rather than commands run', () => {
        // Three commands ran, one of them changed the document, and the mapping publishes exactly one step.
        const result = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold]), insertText(runs, 'p2', 1, 'Y'), setMarks(runs, 'p2', 0, 4, [bold])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(2);
        expect(stepsPublished(result)).toBe(2);
    });

    test('an entirely no-change transaction keeps the origin snapshot identity', () => {
        const result = applyTransaction(runs, [clearMarks(runs, 'p1', 0, 6, [bold]), clearMarks(runs, 'p2', 0, 4, [bold])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(result.snapshot).toBe(runs);
        expect(stepsPublished(result)).toBe(0);
        expect(canonicalOf(result.snapshot as Snapshot)).toBe(canonicalOf(runs));
    });

    test('correction work is charged even when fewer corrections are published', () => {
        // Two splits enumerate four address corrections across their stages, but only two of them survive as
        // origin -> result entries once the ledger composes them, so the allowance is charged against the work.
        const commands = [splitBlock(runs, 'p2', 2, 'pT'), splitBlock(runs, 'p1', 2, 'pU')];
        const exact = applyTransaction(runs, commands, settings({ maxAddressCorrections: 4 }));
        const below = applyTransaction(runs, commands, settings({ maxAddressCorrections: 3 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        const mapping = exact.mapping as { addressCorrections?: unknown[] } | null;
        expect(mapping === null || mapping.addressCorrections === undefined ? 0 : mapping.addressCorrections.length).toBe(2);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        expect(nothingPublished(below)).toBe(true);
    });

    test('a mixed transaction refuses exactly at the cumulative boundary', () => {
        // The applied mark command charges 6. It also leaves one run, because local normalization merges the three
        // equivalent bold runs, so the no-change command that follows charges the single run its window now holds: 7
        // in total, which is what an allowance of 7 permits and an allowance of 6 does not.
        const exact = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold]), setMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 7 }));
        const below = applyTransaction(runs, [setMarks(runs, 'p1', 0, 6, [bold]), setMarks(runs, 'p1', 0, 6, [bold])], settings({ maxAffectedOccurrences: 6 }));

        expect(exact.status).toBe(TRANSACTION_STATUS.applied);
        expect(exact.commandsApplied).toBe(1);
        expect(below.status).toBe(TRANSACTION_STATUS.refused);
        // The refusal reports the allowance the second command actually had left, which is what is left after the
        // first command spent 6 of the 6.
        expect(firstMessage(below)).toContain('more than the 0 the affected-occurrence allowance permits');
        expect(nothingPublished(below)).toBe(true);
    });

    test('a refusal after earlier commands applied still publishes nothing', () => {
        const before = canonicalOf(runs);
        const result = applyTransaction(runs, [insertText(runs, 'p1', 1, 'X'), insertText(runs, 'p2', 1, 'Y'), insertText(runs, 'p2', 2, 'Z')], settings({ maxMappingSteps: 2 }));

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(result.commandsApplied).toBe(0);
        expect(nothingPublished(result)).toBe(true);
        expect(canonicalOf(runs)).toBe(before);
    });
});
