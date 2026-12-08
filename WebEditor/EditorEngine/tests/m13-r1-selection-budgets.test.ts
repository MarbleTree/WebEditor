// WE-M1.3-R1 (M13-F03): selection enumeration resource bounds.
//
// maxFragments alone cannot bound the work an enumeration does: one paragraph can hold thousands of
// inline runs and a wide range can hold thousands of structural boundary records. Every record kind is
// therefore budgeted, each allowance is proved before any record is allocated, and the enumeration stays
// all-or-nothing so a refusal never answers with part of a range.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, createSelection, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, DocumentSelection, SelectionFragment, BoundaryRecord, OccurrenceSpan } from '../src/selection/types';
import { SelectRangeOptions } from '../src/api';
import { MAX_SELECTION_FRAGMENTS, MAX_SELECTION_SPANS, MAX_SELECTION_BOUNDARIES } from '../src/selection/types';

function own(text: string): Snapshot {
    const made = createSnapshot(loadDocument(text, null).document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function address(snapshot: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function selectionBetween(snapshot: Snapshot, firstId: string, firstOffset: number, lastId: string, lastOffset: number): DocumentSelection {
    return {
        anchor: { container: address(snapshot, firstId), offset: firstOffset, affinity: 'downstream' },
        focus: { container: address(snapshot, lastId), offset: lastOffset, affinity: 'upstream' },
    } as unknown as DocumentSelection;
}

function manyRunParagraph(id: string, runs: number): string {
    const parts: string[] = [];

    for (let run = 0; run < runs; run += 1) {
        parts.push('{"text":"ab"}');
    }

    return '{"id":"' + id + '","type":"paragraph","content":[' + parts.join(',') + ']}';
}

function manyBlocks(id: string, count: number): string {
    const parts: string[] = [];

    for (let step = 0; step < count; step += 1) {
        parts.push('{"id":"' + id + '-' + step + '","type":"horizontalRule"}');
    }

    return parts.join(',');
}

function manyParagraphs(prefix: string, count: number): string {
    const parts: string[] = [];

    for (let step = 0; step < count; step += 1) {
        parts.push('{"id":"' + prefix + step + '","type":"paragraph","content":[{"text":"ab"}]}');
    }

    return parts.join(',');
}

function document(blocks: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

describe('inline occurrence spans are budgeted', () => {
    const snapshot = own(document(manyRunParagraph('p1', 30)));
    const whole = selectionBetween(snapshot, 'p1', 0, 'p1', 60);

    test('the full enumeration reports every span of the run window', () => {
        const content = selectRange(snapshot, whole, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].spans.length).toBe(30);
        expect(content.truncated).toBe(false);
    });

    test('an allowance below the span count refuses before allocating', () => {
        const content = selectRange(snapshot, whole, { maxSpans: 29 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.refused);
        expect(content.truncated).toBe(true);
        expect(content.fragments.length).toBe(0);
        expect(content.boundaries.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
        expect(content.diagnostics.some((finding) => finding.message.indexOf('30 occurrence spans') >= 0)).toBe(true);
    });

    test('an allowance that exactly fits answers in full', () => {
        const content = selectRange(snapshot, whole, { maxSpans: 30 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(30);
    });

    test('a partial window counts only the spans it covers', () => {
        const window = {
            anchor: { container: address(snapshot, 'p1'), offset: 2, affinity: 'downstream' },
            focus: { container: address(snapshot, 'p1'), offset: 6, affinity: 'upstream' },
        } as unknown as DocumentSelection;
        const content = selectRange(snapshot, window, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(2);
        const tight = selectRange(snapshot, window, { maxSpans: 1 } as SelectRangeOptions);
        expect(tight.status).toBe(SELECTION_STATUS.refused);
        expect(tight.truncated).toBe(true);
    });
});

describe('structural boundary records are budgeted', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},' + manyBlocks('hr', 20) + ',{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}'));
    const whole = selectionBetween(snapshot, 'p1', 0, 'p2', 2);

    test('the full enumeration reports every boundary between the endpoints', () => {
        const content = selectRange(snapshot, whole, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(content.boundaries.length).toBe(20);
        expect(content.boundaries[0].category).toBe('atomic');
    });

    test('an allowance below the boundary count refuses before allocating', () => {
        const content = selectRange(snapshot, whole, { maxBoundaries: 19 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.refused);
        expect(content.truncated).toBe(true);
        expect(content.boundaries.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
        expect(content.diagnostics.some((finding) => finding.message.indexOf('20 structural boundary records') >= 0)).toBe(true);
    });

    test('an allowance that exactly fits answers in full', () => {
        const content = selectRange(snapshot, whole, { maxBoundaries: 20 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.boundaries.length).toBe(20);
    });

    test('nested non-text-bearing containers count as boundaries too', () => {
        const nested = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},{"id":"l1","type":"list","ordered":false,"items":[{"id":"i1","blocks":[{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}]}]},{"id":"q1","type":"blockquote","blocks":[{"id":"p3","type":"paragraph","content":[{"text":"ef"}]}]},{"id":"p4","type":"paragraph","content":[{"text":"gh"}]}'));
        const content = selectRange(nested, selectionBetween(nested, 'p1', 0, 'p4', 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(4);
        expect(content.boundaries.length).toBe(2);
        expect(content.boundaries.some((boundary) => boundary.category === 'container')).toBe(true);
    });
});

describe('the fragment allowance still bounds fragments', () => {
    const snapshot = own(document(manyParagraphs('p', 12)));
    const whole = selectionBetween(snapshot, 'p0', 0, 'p11', 2);

    test('the full enumeration keeps reading order', () => {
        const content = selectRange(snapshot, whole, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(12);

        for (let step = 1; step < content.fragments.length; step += 1) {
            expect(content.fragments[step].storyIndex).toBe(step);
            expect(content.fragments[step].first).toBe(step === 0);
            expect(content.fragments[step].last).toBe(step === content.fragments.length - 1);
        }
    });

    test('an allowance below the fragment count refuses rather than answering partially', () => {
        const content = selectRange(snapshot, whole, { maxFragments: 11 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.refused);
        expect(content.truncated).toBe(true);
        expect(content.fragments.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
    });
});

describe('defaults, ceilings and malformed allowances', () => {
    const wide = own(document(manyParagraphs('p', 400)));
    const whole = selectionBetween(wide, 'p0', 0, 'p399', 2);
    // The ceiling fixture is built at collection scope like every other fixture in this file. Its 65,537
    // inline runs are required by the assertion below (the refusal must name that exact span count), so
    // the fixture cannot be shrunk; keeping it out of the test body keeps the per-test timeout budget
    // reserved for the enumeration the test actually verifies.
    const dense = own(document(manyRunParagraph('p1', 65537)));
    const denseWhole = selectionBetween(dense, 'p1', 0, 'p1', 131074);

    test('omitted allowances answer in full up to the ceiling', () => {
        const content = selectRange(wide, whole, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(400);
        expect(content.truncated).toBe(false);
    });

    test('the ceiling is the documented default bound', () => {
        expect(MAX_SELECTION_FRAGMENTS).toBe(65536);
        expect(MAX_SELECTION_SPANS).toBe(65536);
        expect(MAX_SELECTION_BOUNDARIES).toBe(65536);

        const atCeiling = selectRange(wide, whole, { maxFragments: MAX_SELECTION_FRAGMENTS } as SelectRangeOptions);
        expect(atCeiling.status).toBe(SELECTION_STATUS.ok);
        expect(atCeiling.fragments.length).toBe(selectRange(wide, whole, null).fragments.length);
    });

    test('an enumeration that names no allowance stops at the ceiling', () => {
        const content = selectRange(dense, denseWhole, null);
        expect(content.status).toBe(SELECTION_STATUS.refused);
        expect(content.truncated).toBe(true);
        expect(content.fragments.length).toBe(0);
        expect(content.boundaries.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
        expect(content.diagnostics.some((finding) => finding.message.indexOf('65537 occurrence spans') >= 0)).toBe(true);
    });

    test('an allowance above the ceiling is refused as invalid', () => {
        for (const key of ['maxFragments', 'maxSpans', 'maxBoundaries']) {
            const options: Record<string, unknown> = { [key]: 65537 };
            expect(selectRange(wide, whole, options as unknown as SelectRangeOptions).status).toBe(SELECTION_STATUS.invalid);
        }
    });

    test('a malformed allowance is refused before anything is read', () => {
        for (const key of ['maxFragments', 'maxSpans', 'maxBoundaries']) {
            for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 'two', true, {}]) {
                const options: Record<string, unknown> = { [key]: bad };
                const content = selectRange(wide, whole, options as unknown as SelectRangeOptions);
                expect(content.status).toBe(SELECTION_STATUS.invalid);
                expect(content.truncated).toBe(false);
                expect(content.fragments.length).toBe(0);
                expect(content.boundaries.length).toBe(0);
            }
        }
    });

    test('an explicit null allowance means the ceiling governs', () => {
        const content = selectRange(wide, whole, { maxFragments: null } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(400);
    });

    test('an unknown option key is refused', () => {
        const content = selectRange(wide, whole, { maxWords: 4 } as unknown as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.invalid);
    });

    test('the budget is proved before the selection is resolved', () => {
        const foreign = own(document(manyParagraphs('p', 2)));
        const mixed = {
            anchor: { container: address(wide, 'p0'), offset: 0, affinity: 'downstream' },
            focus: { container: address(foreign, 'p0'), offset: 0, affinity: 'upstream' },
        } as unknown as DocumentSelection;
        const content = selectRange(wide, mixed, { maxFragments: 1 } as SelectRangeOptions);
        expect(content.status).toBe(SELECTION_STATUS.mismatch);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.endpointMismatch' || finding.code === 'selection.containerUnresolved')).toBe(true);
    });
});

describe('a refusal never allocates an oversized result', () => {
    const snapshot = own(document(manyRunParagraph('p1', 200)));
    const whole = selectionBetween(snapshot, 'p1', 0, 'p1', 400);

    test('the counted spans match the enumeration that would have been built', () => {
        const full = selectRange(snapshot, whole, null);
        expect(full.status).toBe(SELECTION_STATUS.ok);
        expect(full.fragments[0].spans.length).toBe(200);

        const refused = selectRange(snapshot, whole, { maxSpans: 199 } as SelectRangeOptions);
        expect(refused.status).toBe(SELECTION_STATUS.refused);
        expect(refused.truncated).toBe(true);
        expect(refused.fragments.length).toBe(0);
        expect(refused.boundaries.length).toBe(0);
        expect(refused.diagnostics.some((finding) => finding.message.indexOf('200 occurrence spans') >= 0)).toBe(true);
    });

    test('spans keep their source address and partial flag', () => {
        const full = selectRange(snapshot, whole, null);
        const first = full.fragments[0].spans[0] as OccurrenceSpan;
        const last = full.fragments[0].spans[full.fragments[0].spans.length - 1] as OccurrenceSpan;
        expect(first.partial).toBe(false);
        expect(last.partial).toBe(false);
        expect(full.fragments[0].address.snapshotId).toBe(snapshot.identity);
    });
});
