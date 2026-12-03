// WE-M1.3-R1 (M13-F05): Unicode grapheme-break conformance evidence.
//
// The engine keeps the runtime Intl.Segmenter, so the conformance set is recorded here as an
// executable oracle for UAX #29 extended grapheme clusters. Every expectation below is derived from
// the Unicode grapheme cluster break rules (GB2/GB3a/GB3b/GB3c, GB4/GB5, GB6-GB8, GB9, GB9a, GB9b,
// GB11, GB12/GB13) rather than read back from the segmenter, and the offsets are Unicode code-point
// offsets, which is the unit the pinned contract uses for logical lengths.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, resolvePosition, normalizePosition } from '../src/api';
import { GRAPHEME_SEGMENTATION, codePointCount, graphemeBoundaryOffsets, segmentationRuntime } from '../src/selection/grapheme';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, PositionContext, DocumentPosition } from '../src/selection/types';

function own(text: string): Snapshot {
    const made = createSnapshot(loadDocument(text, null).document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function boundaries(text: string): number[] {
    const offsets = graphemeBoundaryOffsets(text);

    if (offsets === null) {
        throw new Error('the runtime must offer a grapheme segmenter');
    }

    return Array.from(offsets);
}

describe('GB9b and the control rules keep CRLF a single cluster', () => {
    test('CRLF is one cluster while lone CR and LF are each one cluster', () => {
        expect(boundaries('\r\n')).toEqual([0, 2]);
        expect(boundaries('\r')).toEqual([0, 1]);
        expect(boundaries('\n')).toEqual([0, 1]);
        expect(boundaries('\r\r')).toEqual([0, 1, 2]);
    });

    test('controls break on both sides', () => {
        expect(boundaries('a\u0001b')).toEqual([0, 1, 2, 3]);
        expect(boundaries('a\tb')).toEqual([0, 1, 2, 3]);
    });
});

describe('GB12 and GB13 pair regional indicators', () => {
    test('a flag pair is one cluster', () => {
        expect(boundaries('\uD83C\uDDFA\uD83C\uDDF8')).toEqual([0, 2]);
    });

    test('two flag pairs are two clusters', () => {
        expect(boundaries('\uD83C\uDDFA\uD83C\uDDF8\uD83C\uDDEC\uD83C\uDDE7')).toEqual([0, 2, 4]);
    });

    test('an odd regional indicator starts a new cluster', () => {
        expect(boundaries('\uD83C\uDDFA\uD83C\uDDF8\uD83C\uDDEC')).toEqual([0, 2, 3]);
        expect(boundaries('\uD83C\uDDFA')).toEqual([0, 1]);
    });
});

describe('GB11 keeps emoji ZWJ sequences whole', () => {
    test('a family sequence is one cluster', () => {
        expect(boundaries('\uD83D\uDC69\u200D\uD83D\uDC66')).toEqual([0, 3]);
    });

    test('a ZWJ with a modifier and skin tone is one cluster', () => {
        expect(boundaries('\uD83D\uDC68\u200D\uD83C\uDFBD\u200D\uD83C\uDFFF')).toEqual([0, 5]);
    });

    test('a lone ZWJ attaches to its base but does not fuse the next character', () => {
        expect(boundaries('x\u200Dy')).toEqual([0, 2, 3]);
    });
});

describe('GB9, GB9a and GB9b attach extend, spacing marks and selectors', () => {
    test('stacked combining marks stay with the base', () => {
        expect(boundaries('q\u0323\u0307')).toEqual([0, 3]);
        expect(boundaries('\u0915\u094D\u0937\u094D\u0935')).toEqual([0, 5]);
    });

    test('a leading extend mark cannot attach backwards', () => {
        expect(boundaries('\u0308x')).toEqual([0, 1, 2]);
    });

    test('variation selectors and keycaps stay with the base', () => {
        expect(boundaries('a\uFE0F')).toEqual([0, 2]);
        expect(boundaries('x\uFE0F\u20E3')).toEqual([0, 3]);
    });
});

describe('GB6 to GB8 build Hangul syllable clusters', () => {
    test('L V T forms one cluster', () => {
        expect(boundaries('\u1100\u1160\u11A8')).toEqual([0, 3]);
        expect(boundaries('\u1100\u1160\u11A8\u0300')).toEqual([0, 4]);
    });

    test('two syllable sequences are two clusters', () => {
        expect(boundaries('\u1100\u1160\u11A8\u1100\u1160\u11A8')).toEqual([0, 3, 6]);
    });

    test('a precomposed syllable is one cluster', () => {
        expect(boundaries('\uAC8F')).toEqual([0, 1]);
    });
});

describe('the conformance set is measured against recorded runtime versions', () => {
    test('the segmentation facts are recorded rather than assumed', () => {
        const runtime = segmentationRuntime();
        expect(GRAPHEME_SEGMENTATION.implementation).toBe('Intl.Segmenter');
        expect(runtime.node === '').toBe(false);
        expect(runtime.v8 === '').toBe(false);
        expect(runtime.icu === '').toBe(false);
        expect(runtime.unicode === '').toBe(false);
    });

    test('code-point totals agree with the cluster totals at the final boundary', () => {
        const samples = ['\uD83C\uDDFA\uD83C\uDDF8e\u0301ab', 'q\u0323\u0307', '\u1100\u1160\u11A8'];

        for (const sample of samples) {
            const offsets = boundaries(sample);
            expect(offsets[offsets.length - 1]).toBe(codePointCount(sample));
        }
    });
});

describe('caret boundaries in a grapheme-heavy paragraph match the cluster oracle', () => {
    const snapshot = own('{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"\\uD83C\\uDDFA\\uD83C\\uDDF8e\\u0301ab"}]}]}]}');
    const container = findById(snapshot, 'p1', null).address as SnapshotAddress;

    test('caret detection matches the cluster boundaries at every offset', () => {
        const caretAt: boolean[] = [];

        for (let offset = 0; offset <= 6; offset += 1) {
            const resolved = resolvePosition(snapshot, { container, offset, affinity: 'downstream' });
            expect(resolved.status).toBe(SELECTION_STATUS.ok);
            caretAt.push((resolved.context as PositionContext).caret);
        }

        expect(caretAt).toEqual([true, false, true, false, true, true, true]);
    });

    test('interior offsets snap deterministically in both directions', () => {
        const up = normalizePosition(snapshot, { container, offset: 1, affinity: 'downstream' }, { direction: 'upstream' });
        const down = normalizePosition(snapshot, { container, offset: 1, affinity: 'downstream' }, { direction: 'downstream' });
        expect(up.status).toBe(SELECTION_STATUS.ok);
        expect(down.status).toBe(SELECTION_STATUS.ok);
        expect((up.position as DocumentPosition).offset).toBe(0);
        expect((down.position as DocumentPosition).offset).toBe(2);

        const upFromThree = normalizePosition(snapshot, { container, offset: 3, affinity: 'downstream' }, { direction: 'upstream' });
        const downFromThree = normalizePosition(snapshot, { container, offset: 3, affinity: 'downstream' }, { direction: 'downstream' });
        expect(upFromThree.status).toBe(SELECTION_STATUS.ok);
        expect(downFromThree.status).toBe(SELECTION_STATUS.ok);
        expect((upFromThree.position as DocumentPosition).offset).toBe(2);
        expect((downFromThree.position as DocumentPosition).offset).toBe(4);
    });

    test('a logical position inside a cluster is still a valid position', () => {
        const interior = resolvePosition(snapshot, { container, offset: 1, affinity: 'downstream' });
        expect(interior.status).toBe(SELECTION_STATUS.ok);
        expect((interior.context as PositionContext).caret).toBe(false);
    });
});
