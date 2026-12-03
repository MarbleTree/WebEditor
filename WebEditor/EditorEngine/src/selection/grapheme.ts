// WE-M1.3 (AD-03): Unicode semantics and extended grapheme-cluster segmentation.
//
// Canonical offsets are Unicode code points, exactly as the pinned DocumentPlatform contract states
// ("lengths and limits count Unicode code points"). Cursor movement is by extended grapheme
// clusters following UAX #29, which the contract requires editors to obtain from platform grapheme
// segmentation. The engine therefore uses the runtime's own Intl.Segmenter and records the version
// facts it ran against; it never silently substitutes code-point movement when segmentation is
// missing, and it never normalizes or rewrites canonical text.
export const GRAPHEME_SEGMENTATION = {
    implementation: 'Intl.Segmenter',
    granularity: 'grapheme',
    rule: 'Unicode extended grapheme cluster boundary (UAX #29)',
    normalization: 'none: canonical text is never normalized or rewritten',
};

/** The runtime facts the segmentation conformance was measured against. */
export function segmentationRuntime(): Record<string, string> {
    const versions = process.versions;

    return {
        node: versions.node,
        v8: versions.v8,
        icu: versions.icu ?? '',
        unicode: versions.unicode ?? '',
    };
}

/**
 * The runtime grapheme segmenter, or null when the runtime has none. A missing segmenter is a typed
 * refusal the caller must surface, never a silent code-point fallback.
 */
export function graphemeSegmenter(): Intl.Segmenter | null {
    if (typeof Intl.Segmenter !== 'function') {
        return null;
    }

    return new Intl.Segmenter(undefined, { granularity: 'grapheme' });
}

/** Unicode code points in a string. This is the unit a text run contributes to a logical length. */
export function codePointCount(text: string): number {
    let count = 0;

    for (let index = 0; index < text.length; index += 1) {
        count += 1;

        const code = text.charCodeAt(index);

        if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
            const next = text.charCodeAt(index + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
            }
        }
    }

    return count;
}

/**
 * The code-point offsets at which a cluster starts, ending with the total. Null when the runtime
 * offers no segmenter, which is what refuses cursor work rather than moving by code points.
 */
export function graphemeBoundaryOffsets(text: string): Uint32Array | null {
    const segmenter = graphemeSegmenter();

    if (segmenter === null) {
        return null;
    }

    const offsets: number[] = [];
    let units = 0;

    for (const part of segmenter.segment(text)) {
        offsets.push(units);
        units += codePointCount(part.segment);
    }

    offsets.push(units);

    return Uint32Array.from(offsets);
}

/** True when a code-point offset starts a cluster. Offset zero always starts one. */
export function isGraphemeBoundary(text: string, offset: number): boolean {
    const boundaries = graphemeBoundaryOffsets(text);

    if (boundaries === null) {
        return false;
    }

    for (let index = 0; index < boundaries.length; index += 1) {
        if (boundaries[index] === offset) {
            return true;
        }
    }

    return false;
}

// ---------------------------------------------------------------------------
// Interoperability utilities. Canonical offsets are code points; a host binding (a JavaScript string
// index, a DOM Range, an IME candidate buffer) addresses UTF-16 code units. These two conversions
// exist only for that boundary and are named so a caller cannot mistake a UTF-16 index for a
// canonical offset. Nothing else in the engine works in UTF-16 offsets.
export function codePointOffsetToUtf16(text: string, offset: number): number {
    let units = 0;
    let unitsSeen = 0;

    while (units < text.length && unitsSeen < offset) {
        const code = text.charCodeAt(units);

        if (code >= 0xd800 && code <= 0xdbff && units + 1 < text.length) {
            const next = text.charCodeAt(units + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                units += 2;
                unitsSeen += 1;
                continue;
            }
        }

        units += 1;
        unitsSeen += 1;
    }

    return units;
}

export function utf16OffsetToCodePoint(text: string, offset: number): number {
    const bound = offset < text.length ? offset : text.length;
    let units = 0;
    let unitsSeen = 0;

    while (units < bound) {
        const code = text.charCodeAt(units);

        if (code >= 0xd800 && code <= 0xdbff && units + 1 < text.length) {
            const next = text.charCodeAt(units + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                units += 2;
                unitsSeen += 1;
                continue;
            }
        }

        units += 1;
        unitsSeen += 1;
    }

    return unitsSeen;
}
