// WE-M1.3-R1 (CP-01): empty-range enumeration consistency.
//
// A collapsed selection names one logical boundary, so it holds no content and must carry zero
// selected inline occurrence spans. Before the closure fix, a window whose start and end offsets
// were equal still named the occurrence that contained the boundary, so the preflight counted one
// span and the enumeration emitted one span for a range that selects nothing. The same rule was
// broken for an empty text run, which the reader preserves with a `validation.textEmpty` warning and
// which repeats a prefix offset, so the counted spans and the emitted spans disagreed. Both halves
// now share one range-boundary rule, and these tests prove the two halves agree on every range.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, createSelection, getSelectionRange, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, SELECTION_DIRECTION, DocumentPosition, DocumentSelection, SelectionFragment, OccurrenceSpan } from '../src/selection/types';
import { SelectRangeOptions } from '../src/api';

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

function document(blocks: string): string {
    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

function within(container: SnapshotAddress, low: number, high: number): DocumentSelection {
    return {
        anchor: { container, offset: low, affinity: 'downstream' },
        focus: { container, offset: high, affinity: 'upstream' },
    } as unknown as DocumentSelection;
}

function across(first: SnapshotAddress, low: number, last: SnapshotAddress, high: number): DocumentSelection {
    return {
        anchor: { container: first, offset: low, affinity: 'downstream' },
        focus: { container: last, offset: high, affinity: 'upstream' },
    } as unknown as DocumentSelection;
}

function spanCount(content: SelectionContentResultLike): number {
    let total = 0;

    for (const fragment of content.fragments) {
        total += fragment.spans.length;
    }

    return total;
}

interface SelectionContentResultLike {
    readonly fragments: SelectionFragment[];
}

describe('a collapsed selection selects no occurrence span', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]}'));
    const container = address(snapshot, 'p1');

    test('collapsed at container start carries no span', () => {
        const content = selectRange(snapshot, within(container, 0, 0), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].startOffset).toBe(0);
        expect(content.fragments[0].endOffset).toBe(0);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('collapsed inside a text run carries no span', () => {
        const content = selectRange(snapshot, within(container, 2, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].startOffset).toBe(2);
        expect(content.fragments[0].endOffset).toBe(2);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('collapsed at container end carries no span', () => {
        const content = selectRange(snapshot, within(container, 6, 6), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].startOffset).toBe(6);
        expect(content.fragments[0].endOffset).toBe(6);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('a collapsed range still keeps its empty fragment metadata', () => {
        const made = createSelection(snapshot, { container, offset: 2, affinity: 'upstream' }, { container, offset: 2, affinity: 'downstream' });
        expect(made.status).toBe(SELECTION_STATUS.ok);
        expect(made.collapsed).toBe(true);
        expect(made.direction).toBe(SELECTION_DIRECTION.collapsed);
        const ends = getSelectionRange(snapshot, within(container, 2, 2));
        expect(ends.status).toBe(SELECTION_STATUS.ok);
        expect(ends.collapsed).toBe(true);
        expect((ends.start as DocumentPosition).offset).toBe(2);
        expect((ends.end as DocumentPosition).offset).toBe(2);
        const content = selectRange(snapshot, within(container, 2, 2), null);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('affinity alone cannot turn a collapsed range into content', () => {
        const upstream = selectRange(snapshot, {
            anchor: { container, offset: 2, affinity: 'upstream' },
            focus: { container, offset: 2, affinity: 'downstream' },
        } as unknown as DocumentSelection, null);
        const downstream = selectRange(snapshot, within(container, 2, 2), null);
        expect(upstream.status).toBe(SELECTION_STATUS.ok);
        expect(downstream.status).toBe(SELECTION_STATUS.ok);
        expect(spanCount(upstream)).toBe(0);
        expect(spanCount(downstream)).toBe(0);
    });
});

describe('a collapsed selection at an inline boundary selects neither neighbour', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd","marks":["bold"]}]}'));
    const container = address(snapshot, 'p1');

    test('collapsed at the boundary between two runs carries no span', () => {
        const content = selectRange(snapshot, within(container, 2, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('one code point past the boundary selects only the second run', () => {
        const content = selectRange(snapshot, within(container, 2, 3), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(1);
        const span = content.fragments[0].spans[0] as OccurrenceSpan;
        expect(span.index).toBe(1);
        expect(span.type).toBe('text');
        expect(span.startOffset).toBe(2);
        expect(span.endOffset).toBe(3);
        expect(span.textStart).toBe(0);
        expect(span.textEnd).toBe(1);
    });

    test('one code point before the boundary selects only the first run', () => {
        const content = selectRange(snapshot, within(container, 1, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(1);
        const span = content.fragments[0].spans[0] as OccurrenceSpan;
        expect(span.index).toBe(0);
        expect(span.startOffset).toBe(1);
        expect(span.endOffset).toBe(2);
    });

    test('collapsed at the boundary of an atomic inline carries no span', () => {
        const withBreak = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak"},{"text":"cd"}]}'));
        const at = address(withBreak, 'p1');
        const content = selectRange(withBreak, within(at, 2, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].spans.length).toBe(0);
        const acrossBreak = selectRange(withBreak, within(at, 2, 3), null);
        expect(acrossBreak.status).toBe(SELECTION_STATUS.ok);
        expect(acrossBreak.fragments[0].spans.length).toBe(1);
        expect((acrossBreak.fragments[0].spans[0] as OccurrenceSpan).type).toBe('lineBreak');
    });
});

describe('empty paragraphs keep zero spans', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph"},{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}'));
    const empty = address(snapshot, 'p1');
    const filled = address(snapshot, 'p2');

    test('an empty paragraph answers with one empty fragment and no span', () => {
        const content = selectRange(snapshot, within(empty, 0, 0), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].startOffset).toBe(0);
        expect(content.fragments[0].endOffset).toBe(0);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('an empty paragraph is still one logical position wide', () => {
        const collapsed = selectRange(snapshot, within(empty, 0, 0), null);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        const pastEnd = selectRange(snapshot, within(empty, 0, 1), null);
        expect(pastEnd.status).toBe(SELECTION_STATUS.invalid);
        expect(pastEnd.diagnostics.some((finding) => finding.code === 'selection.offsetInvalid')).toBe(true);
    });

    test('an empty paragraph at the start of a cross-container range contributes no span', () => {
        const content = selectRange(snapshot, across(empty, 0, filled, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].spans.length).toBe(0);
        expect(content.fragments[1].spans.length).toBe(1);
    });
});

describe('empty endpoint fragments in cross-container selections carry no span', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"}]},{"id":"hr","type":"horizontalRule"},{"id":"p2","type":"paragraph","content":[{"text":"cd"}]}'));
    const first = address(snapshot, 'p1');
    const last = address(snapshot, 'p2');

    test('a range from the end of one container to the start of another selects nothing', () => {
        const content = selectRange(snapshot, across(first, 2, last, 0), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(content.fragments[0].empty).toBe(true);
        expect(content.fragments[0].first).toBe(true);
        expect(content.fragments[0].last).toBe(false);
        expect(content.fragments[0].spans.length).toBe(0);
        expect(content.fragments[1].empty).toBe(true);
        expect(content.fragments[1].first).toBe(false);
        expect(content.fragments[1].last).toBe(true);
        expect(content.fragments[1].spans.length).toBe(0);
        expect(content.boundaries.length).toBe(1);
        expect(content.boundaries[0].category).toBe('atomic');
    });

    test('the middle container still reports its own spans', () => {
        const content = selectRange(snapshot, across(first, 2, last, 2), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(2);
        expect(content.fragments[0].spans.length).toBe(0);
        expect(content.fragments[1].spans.length).toBe(1);
        expect(content.boundaries.length).toBe(1);
    });

    test('an empty cross-container range is ordered rather than collapsed', () => {
        const ends = getSelectionRange(snapshot, across(first, 2, last, 0));
        expect(ends.status).toBe(SELECTION_STATUS.ok);
        expect(ends.collapsed).toBe(false);
        expect(ends.direction).toBe(SELECTION_DIRECTION.forward);
        expect(spanCount(selectRange(snapshot, across(first, 2, last, 0), null))).toBe(0);
    });
});

describe('empty text runs never count or emit as selected content', () => {
    const blocks = document('{"id":"p1","type":"paragraph","content":[{"type":"text","text":""},{"type":"text","text":"ab"},{"type":"text","text":""},{"type":"text","text":"cd"}]}');
    const made = loadDocument(blocks, null);
    expect(made.accepted).toBe(true);
    expect(made.diagnostics.filter((finding) => finding.code === 'validation.textEmpty').length).toBe(2);

    const snapshot = own(blocks);
    const container = address(snapshot, 'p1');

    test('the whole paragraph selects only the two non-empty runs', () => {
        const content = selectRange(snapshot, within(container, 0, 4), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(1);
        expect(content.fragments[0].empty).toBe(false);
        expect(content.fragments[0].spans.length).toBe(2);
        expect((content.fragments[0].spans[0] as OccurrenceSpan).index).toBe(1);
        expect((content.fragments[0].spans[1] as OccurrenceSpan).index).toBe(3);
    });

    test('a window whose only candidate is an empty run selects nothing', () => {
        const content = selectRange(snapshot, within(container, 0, 0), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(0);
    });

    test('a window straddling an empty run selects the runs on either side', () => {
        const content = selectRange(snapshot, within(container, 1, 3), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(2);
        expect((content.fragments[0].spans[0] as OccurrenceSpan).index).toBe(1);
        expect((content.fragments[0].spans[1] as OccurrenceSpan).index).toBe(3);
    });

    test('the preflight counts the empty-run window exactly as the enumeration emits it', () => {
        const whole = selectRange(snapshot, within(container, 0, 4), null);
        const exact = selectRange(snapshot, within(container, 0, 4), { maxSpans: 2 } as SelectRangeOptions);
        expect(exact.status).toBe(SELECTION_STATUS.ok);
        expect(exact.fragments[0].spans.length).toBe(spanCount(whole));
        const short = selectRange(snapshot, within(container, 0, 4), { maxSpans: 1 } as SelectRangeOptions);
        expect(short.status).toBe(SELECTION_STATUS.refused);
        expect(short.truncated).toBe(true);
        expect(short.fragments.length).toBe(0);
        expect(short.diagnostics.some((finding) => finding.message.indexOf('2 occurrence spans') >= 0)).toBe(true);
    });
});

describe('exact-budget and one-below-budget enumeration agree', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"text":"cd"},{"text":"ef"},{"text":"gh"},{"text":"ij"}]}'));
    const container = address(snapshot, 'p1');

    test('an allowance equal to the emitted span count answers in full', () => {
        const content = selectRange(snapshot, within(container, 0, 10), null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(5);
        const exact = selectRange(snapshot, within(container, 0, 10), { maxSpans: 5 } as SelectRangeOptions);
        expect(exact.status).toBe(SELECTION_STATUS.ok);
        expect(exact.fragments[0].spans.length).toBe(5);
        expect(exact.truncated).toBe(false);
    });

    test('one below the emitted span count refuses before allocating', () => {
        const short = selectRange(snapshot, within(container, 0, 10), { maxSpans: 4 } as SelectRangeOptions);
        expect(short.status).toBe(SELECTION_STATUS.refused);
        expect(short.truncated).toBe(true);
        expect(short.fragments.length).toBe(0);
        expect(short.boundaries.length).toBe(0);
        expect(short.diagnostics.some((finding) => finding.code === 'selection.budgetExceeded')).toBe(true);
        expect(short.diagnostics.some((finding) => finding.message.indexOf('5 occurrence spans') >= 0)).toBe(true);
    });

    test('a partial window is budgeted by the spans it actually covers', () => {
        const window = within(container, 2, 8);
        const content = selectRange(snapshot, window, null);
        expect(content.status).toBe(SELECTION_STATUS.ok);
        expect(content.fragments[0].spans.length).toBe(3);
        const exact = selectRange(snapshot, window, { maxSpans: 3 } as SelectRangeOptions);
        expect(exact.status).toBe(SELECTION_STATUS.ok);
        const short = selectRange(snapshot, window, { maxSpans: 2 } as SelectRangeOptions);
        expect(short.status).toBe(SELECTION_STATUS.refused);
        expect(short.truncated).toBe(true);
        expect(short.diagnostics.some((finding) => finding.message.indexOf('3 occurrence spans') >= 0)).toBe(true);
    });

    test('a collapsed window answers under any allowance', () => {
        const collapsed = selectRange(snapshot, within(container, 4, 4), { maxSpans: 1 } as SelectRangeOptions);
        expect(collapsed.status).toBe(SELECTION_STATUS.ok);
        expect(collapsed.fragments[0].spans.length).toBe(0);
        expect(collapsed.truncated).toBe(false);
    });
});

describe('counted spans match emitted spans across every valid range', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"text","text":""},{"type":"lineBreak"},{"text":"c"},{"type":"text","text":""},{"text":"de"}]}'));
    const container = address(snapshot, 'p1');

    for (let low = 0; low <= 6; low += 1) {
        for (let high = low; high <= 6; high += 1) {
            test('the window ' + low + '..' + high + ' counts exactly what it emits', () => {
                const range = within(container, low, high);
                const content = selectRange(snapshot, range, null);
                expect(content.status).toBe(SELECTION_STATUS.ok);
                expect(content.fragments.length).toBe(1);
                const spans = content.fragments[0].spans;

                for (let step = 0; step < spans.length; step += 1) {
                    const span = spans[step] as OccurrenceSpan;
                    expect(span.endOffset).toBeGreaterThan(span.startOffset);

                    if (step > 0) {
                        expect(span.index).toBeGreaterThan((spans[step - 1] as OccurrenceSpan).index);
                    }
                }

                if (spans.length === 0) {
                    expect(selectRange(snapshot, range, { maxSpans: 1 } as SelectRangeOptions).status).toBe(SELECTION_STATUS.ok);
                } else {
                    const exact = selectRange(snapshot, range, { maxSpans: spans.length } as SelectRangeOptions);
                    expect(exact.status).toBe(SELECTION_STATUS.ok);
                    expect(exact.fragments[0].spans.length).toBe(spans.length);

                    if (spans.length > 1) {
                        const short = selectRange(snapshot, range, { maxSpans: spans.length - 1 } as SelectRangeOptions);
                        expect(short.status).toBe(SELECTION_STATUS.refused);
                        expect(short.truncated).toBe(true);
                        expect(short.fragments.length).toBe(0);
                        expect(short.diagnostics.some((finding) => finding.message.indexOf(spans.length + ' occurrence spans') >= 0)).toBe(true);
                    }
                }
            });
        }
    }
});

describe('cross-container ranges keep count and enumeration in step', () => {
    const snapshot = own(document('{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"text","text":""},{"text":"c"}]},{"id":"hr","type":"horizontalRule"},{"id":"p2","type":"paragraph","content":[{"type":"text","text":""},{"text":"de"}]}'));
    const first = address(snapshot, 'p1');
    const last = address(snapshot, 'p2');

    for (const low of [0, 1, 2, 3]) {
        for (const high of [0, 1, 2]) {
            test('the cross-container range ' + low + '..' + high + ' counts exactly what it emits', () => {
                const range = across(first, low, last, high);
                const content = selectRange(snapshot, range, null);
                expect(content.status).toBe(SELECTION_STATUS.ok);
                expect(content.fragments.length).toBe(2);
                const emitted = spanCount(content);
                const exact = selectRange(snapshot, range, { maxSpans: emitted === 0 ? 1 : emitted } as SelectRangeOptions);
                expect(exact.status).toBe(SELECTION_STATUS.ok);
                expect(spanCount(exact)).toBe(emitted);

                if (emitted > 1) {
                    const short = selectRange(snapshot, range, { maxSpans: emitted - 1 } as SelectRangeOptions);
                    expect(short.status).toBe(SELECTION_STATUS.refused);
                    expect(short.truncated).toBe(true);
                    expect(short.fragments.length).toBe(0);
                    expect(short.diagnostics.some((finding) => finding.message.indexOf(emitted + ' occurrence spans') >= 0)).toBe(true);
                }
            });
        }
    }
});
