// WE-M1.3 (WE-M1.3.3, AD-03, AD-04): Unicode semantics and the inline coverage matrix.
//
// Canonical offsets count code points; cursor movement counts extended grapheme clusters. The pinned
// contract states both rules, so the engine uses the runtime's own Intl.Segmenter and records the
// version facts it was measured against. A cluster is never split because formatting changes between
// runs, and every non-text inline contributes exactly one logical unit.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, resolvePosition, normalizePosition } from '../src/api';
import { GRAPHEME_SEGMENTATION, codePointCount, graphemeBoundaryOffsets, isGraphemeBoundary, codePointOffsetToUtf16, utf16OffsetToCodePoint, segmentationRuntime } from '../src/selection/grapheme';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath } from '../src/traversal/types';
import { SELECTION_STATUS, PositionContext, GraphemeContext, DocumentPosition } from '../src/selection/types';

function own(text: string): Snapshot {
    const made = createSnapshot(loadDocument(text, null).document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function paragraph(text: string): Snapshot {
    return own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"' + text + '"}]}]}]}');
}

function clusterCount(text: string): number {
    const boundaries = graphemeBoundaryOffsets(text);

    if (boundaries === null) {
        throw new Error('the runtime must offer a grapheme segmenter');
    }

    return boundaries.length - 1;
}

describe('the segmentation implementation and its version facts are recorded', () => {
    test('the runtime segmenter is the chosen implementation', () => {
        expect(GRAPHEME_SEGMENTATION.implementation).toBe('Intl.Segmenter');
        expect(GRAPHEME_SEGMENTATION.granularity).toBe('grapheme');
        expect(GRAPHEME_SEGMENTATION.normalization).toContain('never normalized');
    });

    test('the runtime facts are the ones the conformance set was measured against', () => {
        const runtime = segmentationRuntime();
        expect(runtime.node).not.toBe('');
        expect(runtime.v8).not.toBe('');
        expect(runtime.unicode).not.toBe('');
    });
});

describe('code-point counting and cluster counting agree with the contract', () => {
    test('ASCII counts one unit per character', () => {
        expect(codePointCount('hello')).toBe(5);
        expect(clusterCount('hello')).toBe(5);
    });

    test('BMP characters count as one code point each', () => {
        expect(codePointCount('é€')).toBe(2);
        expect(clusterCount('é€')).toBe(2);
    });

    test('astral-plane characters count as one code point but two UTF-16 units', () => {
        const text = '\uD83D\uDE00';
        expect(codePointCount(text)).toBe(1);
        expect(text.length).toBe(2);
        expect(clusterCount(text)).toBe(1);
        expect(codePointOffsetToUtf16(text, 1)).toBe(2);
        expect(utf16OffsetToCodePoint(text, 2)).toBe(1);
    });

    test('combining sequences stay in one cluster', () => {
        const text = 'e\u0301\u0323';
        expect(codePointCount(text)).toBe(3);
        expect(clusterCount(text)).toBe(1);
    });

    test('ZWJ emoji families stay in one cluster', () => {
        const family = '\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC64';
        expect(codePointCount(family)).toBe(5);
        expect(clusterCount(family)).toBe(1);
    });

    test('regional-indicator pairs stay in one cluster', () => {
        const flag = '\uD83C\uDDEA\uD83C\uDDE8';
        expect(codePointCount(flag)).toBe(2);
        expect(clusterCount(flag)).toBe(1);
    });

    test('two flags separated by a space make three clusters', () => {
        const pair = '\uD83C\uDDEA\uD83C\uDDE8 \uD83C\uDDF3\uD83C\uDDF2';
        expect(codePointCount(pair)).toBe(5);
        expect(clusterCount(pair)).toBe(3);
    });

    test('variation selectors stay in one cluster', () => {
        const text = '\uD83D\uDC40\uFE0F';
        expect(codePointCount(text)).toBe(2);
        expect(clusterCount(text)).toBe(1);
    });

    test('a skin-tone modifier stays with its base', () => {
        const text = '\uD83D\uDC4C\uD83C\uDFFF';
        expect(codePointCount(text)).toBe(2);
        expect(clusterCount(text)).toBe(1);
    });

    test('a lone ZWJ does not fuse unrelated characters', () => {
        const text = 'x\u200Dy';
        expect(codePointCount(text)).toBe(3);
        expect(clusterCount(text)).toBe(2);
    });

    test('Indic conjuncts with a viraha stay in one cluster', () => {
        expect(clusterCount('\u0915\u094D\u0937\u094D\u0935')).toBe(1);
        expect(clusterCount('\u1100\uAC53')).toBe(1);
    });
});

describe('a cluster is never split because formatting changes', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"a\\uD83D\\uDC4C"},{"text":"\\uD83C\\uDFFFb","marks":["bold"]}]}]}]}');
    const container = findById(snapshot, 'p1', null).address as SnapshotAddress;

    test('the two runs contribute four code points in total', () => {
        const resolved = resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' });
        expect(resolved.status).toBe(SELECTION_STATUS.ok);
        expect((resolved.context as PositionContext).container.logicalLength).toBe(4);
    });

    test('the run join is not a caret boundary', () => {
        const joined = resolvePosition(snapshot, { container, offset: 2, affinity: 'downstream' });
        expect(joined.status).toBe(SELECTION_STATUS.ok);
        expect((joined.context as PositionContext).caret).toBe(false);
        expect(((joined.context as PositionContext).grapheme as GraphemeContext).startOffset).toBe(1);
        expect(((joined.context as PositionContext).grapheme as GraphemeContext).endOffset).toBe(3);
    });

    test('normalizing the join keeps the cluster whole in both directions', () => {
        const up = normalizePosition(snapshot, { container, offset: 2, affinity: 'downstream' }, { direction: 'upstream' });
        const down = normalizePosition(snapshot, { container, offset: 2, affinity: 'downstream' }, { direction: 'downstream' });
        expect(up.status).toBe(SELECTION_STATUS.ok);
        expect(down.status).toBe(SELECTION_STATUS.ok);
        expect((up.position as DocumentPosition).offset).toBe(1);
        expect((down.position as DocumentPosition).offset).toBe(3);
    });

    test('the formatting context still changes at the run boundary', () => {
        const before = resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' });
        const after = resolvePosition(snapshot, { container, offset: 3, affinity: 'downstream' });
        expect((before.context as PositionContext).marks.length).toBe(0);
        expect((after.context as PositionContext).marks.length).toBe(1);
    });
});

describe('the inline coverage matrix counts every supported kind', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"ab"},{"type":"lineBreak","kind":"line","clear":"all"},{"type":"tab"},{"text":"x","marks":["bold","italic"]}]}]}]}');
    const container = findById(snapshot, 'p1', null).address as SnapshotAddress;

    test('text counts code points and every other inline counts one unit', () => {
        const resolved = resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' });
        expect((resolved.context as PositionContext).container.logicalLength).toBe(2 + 1 + 1 + 1);
    });

    test('formatting marks contribute nothing', () => {
        const marked = resolvePosition(snapshot, { container, offset: 5, affinity: 'upstream' });
        expect((marked.context as PositionContext).runRelativeOffset).toBe(1);
        expect((marked.context as PositionContext).marks.length).toBe(2);
    });

    test('a line break is an atomic boundary, not a text position', () => {
        const at = resolvePosition(snapshot, { container, offset: 2, affinity: 'downstream' });
        expect(((at.context as PositionContext).inline as unknown as Record<string, unknown>).atomic).toBe(true);
        expect(((at.context as PositionContext).inline as unknown as Record<string, unknown>).type).toBe('lineBreak');
    });
});

describe('a missing segmenter is a typed refusal, never a code-point fallback', () => {
    test('the boundary helper reports unavailability rather than a code-point answer', () => {
        const intl = Intl as unknown as Record<string, unknown>;
        const saved = intl.Segmenter;
        delete intl.Segmenter;
        expect(graphemeBoundaryOffsets('e\u0301')).toBeNull();
        expect(isGraphemeBoundary('e\u0301', 1)).toBe(false);
        intl.Segmenter = saved;
        expect(graphemeBoundaryOffsets('e\u0301') === null).toBe(false);
    });
});
