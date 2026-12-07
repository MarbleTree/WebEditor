// WE-M1.4.4-R1 (F01): valid local slice coordinates for mark mutation.
//
// A selection that spans several runs covers some of them completely, and the accepted WE-M1.4.4 partition
// measured the tail of a run from the selection's end without clamping it into that run's own span, so the
// before/after lengths went negative for the middle runs. The arithmetic still produced the right text only because
// the code-point slicer happens to stop at the end of a string, which is behaviour this module must not depend on.
// Every case below drives a real multi-run selection through the command and reads the published container back
// out of the canonical form, so the invariant is proved on the published document: the produced runs are contiguous
// slices of the source runs, their text concatenates to exactly the original text, no run is empty, and no slice is
// ever asked for outside its run. The exact expectations also record the accepted bounded local normalization, which
// merges the runs the command created with their immediate equivalent neighbours.
import { describe, test, expect } from 'vitest';

import { loadDocument, createSnapshot, findById, createSelection } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition } from '../src/transactions/index';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import {
    MAPPING_STATUS,
    TRANSACTION_STATUS,
    ClearMarksCommand,
    SetMarksCommand,
    TransactionResult,
} from '../src/transactions/types';
import { POSITION_AFFINITY, SELECTION_CODE, SELECTION_STATUS } from '../src/selection/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';
const tail = '{"id":"pZ","type":"paragraph","content":[{"text":"xy"}]}';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Four ordinary runs, one of which already carries a mark, so a selection can cover a run completely while
// straddling the boundary of another. This is the shape that made the unclamped tail arithmetic go negative.
const runsSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":[{"type":"italic"}]},{"text":"ef"},{"text":"gh"}]},' + tail);
// Two runs of three and four code points - an astral letter, and a base plus combining acute - so a partition
// has to land on code-point boundaries and never between the halves of a surrogate pair or a combining sequence.
const astralSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"a\\uD83D\\uDE00b"},{"text":"c\\u0065\\u0301d"}]},' + tail);
// A ZWJ emoji family: three code points forming one cluster, so only the ends of the run are caret boundaries.
const zwjSource = wrap('{"id":"p1","type":"paragraph","content":[{"text":"\\uD83D\\uDC68\\u200D\\uD83D\\uDC66"},{"text":"zz"}]},' + tail);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(loaded.diagnostics));
    }

    return made.snapshot;
}

const runs = own(runsSource);
const astral = own(astralSource);
const zwj = own(zwjSource);

// Captured before any command runs, so the origin's byte identity below is a comparison against the document
// exactly as it was loaded rather than against whatever an earlier case happened to leave behind.
const runsOriginText = runs.canonicalText().text;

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
        selection: { anchor: { container, offset: first, affinity: POSITION_AFFINITY.downstream }, focus: { container, offset: second, affinity: POSITION_AFFINITY.downstream } },
        marks,
    } as unknown as SetMarksCommand;
}

function clearMarks(container: SnapshotAddress, first: number, second: number, marks: unknown[]): ClearMarksCommand {
    return {
        kind: 'clearMarks',
        selection: { anchor: { container, offset: first, affinity: POSITION_AFFINITY.downstream }, focus: { container, offset: second, affinity: POSITION_AFFINITY.downstream } },
        marks,
    } as unknown as ClearMarksCommand;
}

/** A selection written backwards: the focus comes first, so the range has to be ordered by the selection layer. */
function backwards(container: SnapshotAddress, first: number, second: number, marks: unknown[]): SetMarksCommand {
    return {
        kind: 'setMarks',
        selection: { anchor: { container, offset: second, affinity: POSITION_AFFINITY.upstream }, focus: { container, offset: first, affinity: POSITION_AFFINITY.upstream } },
        marks,
    } as unknown as SetMarksCommand;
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

/** The container's logical text, concatenated from the reader's occurrence list. */
function logicalText(snapshotToRead: Snapshot, id: string): string {
    const read = snapshotToRead.inlineContentOf(addressIn(snapshotToRead, id));
    let text = '';

    for (const occurrence of read.occurrences) {
        text += occurrence.text;
    }

    return text;
}

/** The published runs' text, in order, so the slice contiguity checks read as a list of fragments. */
function runTexts(published: Snapshot | null, id: string): string[] {
    const texts: string[] = [];

    for (const entry of contentOf(published, id)) {
        texts.push((entry as { text?: string }).text as string);
    }

    return texts;
}

/** Every half of every surrogate pair in the text is matched, so no slice ever cut a pair in half. */
function loneSurrogates(text: string): number {
    let lone = 0;

    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);

        if (code >= 0xD800 && code <= 0xDBFF) {
            const next = index + 1 < text.length ? text.charCodeAt(index + 1) : 0;

            if (next < 0xDC00 || next > 0xDFFF) {
                lone += 1;
            } else {
                // A well-formed pair, so the low half is not a lone surrogate and needs no separate visit.
                index += 1;
            }
        } else if (code >= 0xDC00 && code <= 0xDFFF) {
            lone += 1;
        }
    }

    return lone;
}

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

describe('a multi-run selection rebuilds every covered run from clamped local coordinates', () => {
    const result = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 1, 7, [{ type: 'bold' }])], null);

    test('the outcome applies and the produced runs are contiguous slices of the source runs', () => {
        expect(result.status).toBe(TRANSACTION_STATUS.applied);

        // The first and last selected runs are partitioned; the two middle runs are covered completely, so each
        // stays one run. Under the accepted arithmetic those middle runs' tail length was negative, because it
        // measured from the selection's end rather than from the end of the run. The two bold runs the command
        // created are metadata-equivalent, so the accepted bounded normalization joins them into one run.
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'cd', marks: [{ type: 'italic' }, { type: 'bold' }] },
            { type: 'text', text: 'efg', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'h' },
        ]);
    });

    test('the concatenated text is exactly the original text, and no run is empty', () => {
        expect(runTexts(result.snapshot, 'p1').join('')).toBe('abcdefgh');
        expect(logicalText(result.snapshot as Snapshot, 'p1')).toBe(logicalText(runs, 'p1'));

        for (const entry of contentOf(result.snapshot, 'p1')) {
            expect((entry as { text?: string }).text).not.toBe('');
        }
    });

    test('the origin snapshot is byte-identical after the command', () => {
        expect(runs.canonicalText().text).toBe(runsOriginText);
        expect(result.snapshot === runs).toBe(false);
    });
});

describe('the first, an interior and the last selected run share one partition calculation', () => {
    test('a selection that begins before the first run and ends after the last leaves every run whole', () => {
        const result = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 0, 8, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'cd', marks: [{ type: 'italic' }, { type: 'bold' }] },
            { type: 'text', text: 'efgh', marks: [{ type: 'bold' }] },
        ]);
        expect(runTexts(result.snapshot, 'p1').join('')).toBe('abcdefgh');
    });

    test('an entire-run selection produces one run and no empty slices', () => {
        const result = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 2, 4, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab' },
            { type: 'text', text: 'cd', marks: [{ type: 'italic' }, { type: 'bold' }] },
            { type: 'text', text: 'ef' },
            { type: 'text', text: 'gh' },
        ]);
        expect(runTexts(result.snapshot, 'p1').join('')).toBe('abcdefgh');
    });

    test('a selection that starts and ends inside interior runs partitions only those runs', () => {
        const result = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 3, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // Offset 3 falls inside the second run while offset 6 is exactly the end of the third, so the second run
        // partitions into a front slice that keeps its own italic plus a covered middle, and the third run is
        // covered whole. The unselected first and last runs are never reconstructed.
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'ab' },
            { type: 'text', text: 'c', marks: [{ type: 'italic' }] },
            { type: 'text', text: 'd', marks: [{ type: 'italic' }, { type: 'bold' }] },
            { type: 'text', text: 'ef', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'gh' },
        ]);
        expect(runTexts(result.snapshot, 'p1').join('')).toBe('abcdefgh');
    });

    test('clearMarks uses the same partition and removes only the requested kind', () => {
        const result = applyTransaction(runs, [clearMarks(addressIn(runs, 'p1'), 1, 7, [{ type: 'italic' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // Only the one run carrying italic changes, so only that run is reconstructed; the accepted bounded
        // normalization then joins it to its equivalent neighbours inside the one-created-run window.
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'abcdef' },
            { type: 'text', text: 'gh' },
        ]);
        expect(runTexts(result.snapshot, 'p1').join('')).toBe('abcdefgh');
    });
});

describe('astral, combining and ZWJ text partitions only on caret boundaries', () => {
    test('an astral letter is never split, and the slices keep their code points whole', () => {
        // Run one is `a`, one astral letter and `b` (three code points); run two is `c`, `e`, a combining acute
        // and `d` (four code points), so the container holds seven code points. The selection 1..7 covers the
        // astral letter completely and the whole of the second run, so the front slice of the first run and the
        // covered middles of both runs have to be clamped to each run's own span rather than to the selection's.
        const result = applyTransaction(astral, [setMarks(addressIn(astral, 'p1'), 1, 7, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'a' },
            { type: 'text', text: '\uD83D\uDE00bce\u0301d', marks: [{ type: 'bold' }] },
        ]);
        expect(logicalText(result.snapshot as Snapshot, 'p1')).toBe(logicalText(astral, 'p1'));
        expect(loneSurrogates(logicalText(result.snapshot as Snapshot, 'p1'))).toBe(0);
    });

    test('an endpoint inside a combining sequence refuses rather than snapping', () => {
        // The second run starts at container offset 3 and is `c`, then `e` plus combining acute as one cluster, so
        // container offset 5 falls between the base and its combining mark and is not a caret boundary.
        const result = applyTransaction(astral, [setMarks(addressIn(astral, 'p1'), 4, 5, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(result.snapshot).toBe(null);
        expect(result.mapping).toBe(null);
    });

    test('an endpoint at the boundary of a combining sequence applies', () => {
        const result = applyTransaction(astral, [setMarks(addressIn(astral, 'p1'), 4, 6, [{ type: 'bold' }])], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        // Offsets 4 and 6 are the ends of the cluster `e` plus combining acute, so the second run partitions into
        // a front slice, that cluster and a back slice; the front slice is equivalent to the untouched first run,
        // so the accepted bounded normalization joins them.
        expect(contentOf(result.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: 'a\uD83D\uDE00bc' },
            { type: 'text', text: 'e\u0301', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'd' },
        ]);
        expect(logicalText(result.snapshot as Snapshot, 'p1')).toBe(logicalText(astral, 'p1'));
        expect(loneSurrogates(logicalText(result.snapshot as Snapshot, 'p1'))).toBe(0);
    });

    test('a ZWJ sequence is one cluster, so only its ends are caret boundaries', () => {
        const inside = applyTransaction(zwj, [setMarks(addressIn(zwj, 'p1'), 1, 3, [{ type: 'bold' }])], null);

        expect(inside.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(inside)).toBe(SELECTION_CODE.cursorNotCaret);
        expect(inside.snapshot).toBe(null);

        const whole = applyTransaction(zwj, [setMarks(addressIn(zwj, 'p1'), 0, 5, [{ type: 'bold' }])], null);

        expect(whole.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(whole.snapshot, 'p1')).toStrictEqual([
            { type: 'text', text: '\uD83D\uDC68\u200D\uD83D\uDC66zz', marks: [{ type: 'bold' }] },
        ]);
        expect(logicalText(whole.snapshot as Snapshot, 'p1')).toBe(logicalText(zwj, 'p1'));
        expect(loneSurrogates(logicalText(whole.snapshot as Snapshot, 'p1'))).toBe(0);
    });

    test('a backward selection over the same range produces the same runs as a forward one', () => {
        const forward = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 1, 7, [{ type: 'bold' }])], null);
        const reverse = applyTransaction(runs, [backwards(addressIn(runs, 'p1'), 1, 7, [{ type: 'bold' }])], null);

        expect(reverse.status).toBe(TRANSACTION_STATUS.applied);
        expect(contentOf(reverse.snapshot, 'p1')).toStrictEqual(contentOf(forward.snapshot, 'p1'));
        expect(reverse.snapshot === runs).toBe(false);
    });
});

describe('a partitioned result still maps coordinates identically', () => {
    const result = applyTransaction(runs, [setMarks(addressIn(runs, 'p1'), 1, 7, [{ type: 'bold' }])], null);
    const mapping = result.mapping;

    test('the changed result owns a mapping bound to the origin and the result snapshots', () => {
        expect(mapping).not.toBe(null);
        expect(isOwnedMapping(mapping)).toBe(true);
        expect(mapping === null ? '' : mapping.originSnapshotId).toBe(runs.identity);
        expect(mapping === null ? '' : mapping.resultSnapshotId).toBe((result.snapshot as Snapshot).identity);
    });

    test('both endpoints keep their container and offset, and stay caret boundaries in the result', () => {
        const container = addressIn(runs, 'p1');

        for (const offset of [1, 7]) {
            const mapped = mapPosition(mapping, { container, offset, affinity: POSITION_AFFINITY.downstream }, null);

            expect(mapped.status).toBe(MAPPING_STATUS.ok);
            expect((mapped.position as { offset: number }).offset).toBe(offset);
        }

        const resultContainer = addressIn(result.snapshot as Snapshot, 'p1');
        const inResult = createSelection(
            result.snapshot as Snapshot,
            { container: resultContainer, offset: 1, affinity: POSITION_AFFINITY.downstream },
            { container: resultContainer, offset: 7, affinity: POSITION_AFFINITY.downstream },
        );

        expect(inResult.status).toBe(SELECTION_STATUS.ok);
        expect(inResult.collapsed).toBe(false);
    });

    test('the logical text and the container address are unchanged by the partition', () => {
        expect(logicalText(result.snapshot as Snapshot, 'p1')).toBe(logicalText(runs, 'p1'));
        expect(addressIn(result.snapshot as Snapshot, 'p1').path).toStrictEqual(addressIn(runs, 'p1').path);
    });
});
