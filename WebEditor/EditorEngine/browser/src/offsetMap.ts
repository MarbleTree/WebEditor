// WE-M1.4-P.2a: the DOM-free Unicode coordinate map for one text-bearing run (plan §4.2, §7.1).
//
// A projected text node holds UTF-16 code units; the engine's `DocumentPosition.offset` is a **code-point** offset
// (AD-04). The two scales differ for exactly one reason: a character outside the Basic Multilingual Plane occupies two
// UTF-16 code units. This module is the single authority for that conversion (B-02), and nothing else in the browser
// layer may re-derive it.
//
// The mathematics, as corrected in plan revision 1.1. Let `s[i]` be the UTF-16 offset at which the `i`-th surrogate pair
// starts (`i` zero-based), and `p[i] = s[i] - i` that pair's code-point start offset. Then, for valid boundaries only:
//
//     codePointOffset(u) = u - count(s[i] < u)
//     utf16Offset(c)     = c + count(p[i] < c)
//
// Both comparisons are strict, and the inverse compares code-point offsets against code-point offsets - never a code-point
// offset against a UTF-16 pair-start offset. `p` is strictly increasing, so it is binary-searchable while derived from
// `s[i]` and `i`; no second array is stored.
//
// What this module deliberately is not:
//   - It is not a document model. It holds two lengths and one sparse index of offsets; it retains no copy of the run's
//     text, no tree and no reconstructed content (RA-05).
//   - It is not a grapheme or normalization layer. It performs no Unicode normalization, no `Intl.Segmenter` call, no
//     `String.prototype` iteration and no combining-mark table (CC-07, AD-P05). Whether a code-point offset is a legal
//     caret is answered only by the canonical engine, and P.2b (plan §9) establishes which published query answers it:
//     `resolvePosition` reports `context.caret` for the exact coordinate supplied, without relocating it. `normalizePosition`
//     is deliberately not used, because it relocates a coordinate rather than reporting whether it may be used (CC-16).
//   - It is not a DOM bridge. It has no DOM dependency at all. The P.2b bridge is the path that binds a refusal to
//     `playground.invalidPosition`; this module reports its own typed reasons, because a code no published path can
//     emit is dead vocabulary (InteractionContract §13).
//
// Ownership: the index lives in private backing storage captured by the returned map's closures. It is never a property
// of a published object, and never handing the array out is what makes it immutable. Freezing is not the mechanism, and
// for a non-empty view it is not available either: current JavaScript rejects Object.freeze on an Int32Array that has
// elements (\"Cannot freeze array buffer views with elements\"), and freezing an empty view would protect none of the
// entries that matter. The published map object is frozen; the array behind it is simply unreachable.

import { PresentationAllowances, allowancesOf } from './limits';

/** A construction refusal: no map could be built for this input. */
export type OffsetMapRefusal =
    // The input is not a string.
    | { ok: false; reason: 'notText' }
    // The run is longer than the projection was allowed to project, so its index cannot be bounded. Checked before the
    // index gate, in the order plan §7.1 requires.
    | { ok: false; reason: 'textTooLong'; utf16Length: number; limit: number }
    // The text carries an unpaired surrogate. The canonical text contract refuses such text at the boundary (WE-M1.1),
    // so a run reaching this module should never contain one; if it does, the map is refused rather than built on a
    // guess about whether the half belongs to a pair.
    | { ok: false; reason: 'malformedText'; unitIndex: number; unit: number }
    // The run needs more index entries than `maxBridgeIndexEntries` permits. Discovered by the counting pass, before
    // any allocation (RA-01).
    | { ok: false; reason: 'indexBudgetExceeded'; countedPairs: number; limit: number };

/** The outcome of one coordinate conversion. */
export type OffsetConversion =
    // Converted. `steps` is the comparison work the conversion cost.
    | { ok: true; offset: number; steps: number }
    // The offset is not a finite integer, so no comparison was performed.
    | { ok: false; reason: 'notAnInteger'; steps: 0 }
    // The offset lies outside `0..length` for its own scale. Never clamped (CC-02); `limit` is that scale's length.
    | { ok: false; reason: 'outOfRange'; steps: 0; limit: number }
    // The UTF-16 offset lies between the two code units of a surrogate pair. `pairStart` is the high surrogate's offset,
    // so a caller can report the two addressable boundaries around it without re-deriving them (CC-01, F03.3).
    | { ok: false; reason: 'surrogateInterior'; steps: number; pairStart: number }
    // The conversion was refused because it would have cost more than `maxConversionSteps` permits (RA-04).
    | { ok: false; reason: 'conversionBudgetExceeded'; steps: number; limit: number };

/** A built map. Frozen, and the only thing this module hands out. */
export interface OffsetMap {
    /** UTF-16 code units in the run - the scale a DOM text-node offset is expressed in. */
    readonly utf16Length: number;
    /** Code points in the run - the scale the engine's `DocumentPosition.offset` is expressed in. */
    readonly codePointLength: number;
    /** Surrogate pairs indexed, i.e. the entries this map retains against `maxBridgeIndexEntries`. */
    readonly surrogatePairCount: number;
    /** Bytes of private backing storage actually reserved (4 per indexed entry; 0 for an identity map). */
    readonly indexBytes: number;
    /**
     * The text units accounted for across the construction passes (C04, plan §7.1: measured and reported, never charged
     * against `maxConversionSteps`). This is an accounting figure over construction passes, not a count of character-read
     * operations: a BMP-only run is accounted for its length once, a run carrying surrogate pairs for its length twice -
     * the bounded counting pass and the bounded filling pass.
     */
    readonly constructionUnits: number;
    /** True when the run is BMP-only and both directions are the identity. */
    readonly isIdentity: boolean;
    /** Allowance configuration faults, reported rather than silently replaced by a default. */
    allowanceFaults(): string[];
    /**
     * DOM scale to engine scale, for one text-node offset.
     *
     * The optional `budget` is the caller's *remaining* allowance (R1 F01): a caller that has already charged part of
     * one conversion's work hands the remainder in, so the search is bounded by what is left rather than by a fresh
     * allowance. A budget that is not a usable non-negative integer is ignored, and the map's own allowance - the
     * session's `maxConversionSteps` - applies. A caller can tighten the gate this way but can never widen it.
     */
    toCodePoint(utf16Offset: number, budget?: number): OffsetConversion;
    /** Engine scale to DOM scale, for one logical offset. `budget` has the same meaning as above. */
    toUtf16(codePointOffset: number, budget?: number): OffsetConversion;
}

/**
 * Count the surrogate pairs in `text`, up to `limit`, without materialising anything.
 *
 * This is the bounded counting pass RA-01 requires: an oversized run costs a scan and a refusal, never an allocation.
 * It is published so a caller that must reserve capacity for several runs at once - the P.2b bridge, which charges one
 * entry per run plus one per pair against one aggregate allowance - can discover each run's cost before allocating it.
 * The scan lives here and nowhere else, so the pair count and the index built from it cannot disagree.
 */
export type PairCount =
    | { ok: true; count: number }
    | { ok: false; reason: 'notText' }
    | { ok: false; reason: 'malformedText'; unitIndex: number; unit: number }
    | { ok: false; reason: 'overLimit'; countedPairs: number; limit: number };

export function countSurrogatePairs(text: string, limit: number): PairCount {
    if (typeof text !== 'string') {
        return { ok: false, reason: 'notText' };
    }
    if (!Number.isSafeInteger(limit) || limit < 0) {
        return { ok: false, reason: 'overLimit', countedPairs: 0, limit: 0 };
    }

    const utf16Length = text.length;
    let pairCount = 0;
    for (let index = 0; index < utf16Length;) {
        const unit = text.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            if (index + 1 >= utf16Length) {
                return { ok: false, reason: 'malformedText', unitIndex: index, unit };
            }
            const trail = text.charCodeAt(index + 1);
            if (trail < 0xdc00 || trail > 0xdfff) {
                return { ok: false, reason: 'malformedText', unitIndex: index, unit };
            }
            pairCount += 1;
            if (pairCount > limit) {
                return { ok: false, reason: 'overLimit', countedPairs: pairCount, limit };
            }
            index += 2;
        } else if (unit >= 0xdc00 && unit <= 0xdfff) {
            // A low surrogate with no high surrogate before it.
            return { ok: false, reason: 'malformedText', unitIndex: index, unit };
        } else {
            index += 1;
        }
    }
    return { ok: true, count: pairCount };
}

/**
 * Build the map for one run's text.
 *
 * The session's one effective allowance record may be handed straight in: `allowancesOf` is idempotent over a record
 * this layer resolved and re-samples an external one from values captured once (C01), so the map enforces exactly the
 * gates the session, renderer and diagnostic collector enforce.
 */
export function buildOffsetMap(
    text: string,
    allowances?: Partial<PresentationAllowances> | null,
): { ok: true; map: OffsetMap } | OffsetMapRefusal {
    const merged = allowancesOf(allowances ?? null);
    const effective = merged.allowances;

    if (typeof text !== 'string') {
        return { ok: false, reason: 'notText' };
    }

    const utf16Length = text.length;

    // Gate order is normative: an index cannot be built for text the projection was not allowed to project, so the
    // text gate is checked first and the index gate second (plan §7.1).
    if (utf16Length > effective.maxProjectedTextCodeUnits) {
        return {
            ok: false,
            reason: 'textTooLong',
            utf16Length,
            limit: effective.maxProjectedTextCodeUnits,
        };
    }

    // Counting pass. Deliberately a *bounded counting pass followed by a bounded construction pass*: the pair count is
    // discovered without materialising a temporary list of pairs, so an oversized run costs a scan and a refusal rather
    // than an unbounded allocation (RA-01). The scan is `countSurrogatePairs`, which the bridge also uses when it must
    // reserve capacity for several runs against one aggregate allowance before allocating any of them.
    const counted = countSurrogatePairs(text, effective.maxBridgeIndexEntries);
    if (!counted.ok) {
        if (counted.reason === 'notText') {
            return { ok: false, reason: 'notText' };
        }
        if (counted.reason === 'malformedText') {
            return { ok: false, reason: 'malformedText', unitIndex: counted.unitIndex, unit: counted.unit };
        }
        return {
            ok: false,
            reason: 'indexBudgetExceeded',
            countedPairs: counted.countedPairs,
            limit: counted.limit,
        };
    }
    const pairCount = counted.count;

    if (pairCount === 0) {
        // BMP-only, including the empty run: the two scales coincide, so no storage is reserved and no comparison is
        // ever performed.
        return { ok: true, map: buildMap(utf16Length, utf16Length, 0, 0, utf16Length, effective.maxConversionSteps, merged.faults, null) };
    }

    // Reserved only after the count is known and proven inside the allowance, and never published: the closures below
    // are the only readers.
    const starts = new Int32Array(pairCount);
    let filled = 0;
    for (let index = 0; index < utf16Length;) {
        if (isHighSurrogate(text.charCodeAt(index))) {
            starts[filled] = index;
            filled += 1;
            index += 2;
        } else {
            index += 1;
        }
    }

    return {
        ok: true,
        map: buildMap(
            utf16Length,
            utf16Length - pairCount,
            pairCount,
            pairCount * 4,
            2 * utf16Length,
            effective.maxConversionSteps,
            merged.faults,
            starts,
        ),
    };
}

function isHighSurrogate(unit: number): boolean {
    return unit >= 0xd800 && unit <= 0xdbff;
}

/**
 * Assemble the published map.
 *
 * `starts` is a parameter, not a property: it is captured by the two conversion closures and is otherwise unreachable.
 * A `null` index means the run is BMP-only and both directions are the identity.
 */
function buildMap(
    utf16Length: number,
    codePointLength: number,
    pairCount: number,
    indexBytes: number,
    constructionUnits: number,
    maxSteps: number,
    faults: string[],
    starts: Int32Array | null,
): OffsetMap {
    /**
     * Count the indexed entries strictly below `offset`, by binary search over the ascending index.
     *
     * One search serves both directions: the forward direction compares the UTF-16 offsets `s[i]`, the inverse compares
     * the code-point offsets `p[i] = s[i] - i`. Each comparison costs one step against the conversion budget, which is
     * what makes the bound a work bound rather than a size bound (RA-04).
     */
    function countBelow(
        offset: number,
        derived: (index: number) => number,
        limit: number,
    ): { ok: true; count: number; steps: number } | { ok: false; steps: number } {
        let low = 0;
        let high = pairCount;
        let steps = 0;
        while (low < high) {
            const mid = (low + high) >>> 1;
            steps += 1;
            if (steps > limit) {
                return { ok: false, steps };
            }
            if (derived(mid) < offset) {
                low = mid + 1;
            } else {
                high = mid;
            }
        }
        return { ok: true, count: low, steps };
    }

    const indexed = starts as Int32Array;

    /**
     * The comparison limit for one call: the map's own allowance, narrowed by a caller's remaining allowance when the
     * caller supplies a usable one. A caller cannot widen the gate, only tighten it.
     */
    function searchLimit(budget: number | undefined): number {
        if (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget < 0) {
            return maxSteps;
        }
        return budget < maxSteps ? budget : maxSteps;
    }

    return Object.freeze({
        utf16Length,
        codePointLength,
        surrogatePairCount: pairCount,
        indexBytes,
        constructionUnits,
        isIdentity: pairCount === 0,

        allowanceFaults: () => faults.slice(),

        toCodePoint: (utf16Offset: number, budget?: number): OffsetConversion => {
            if (typeof utf16Offset !== 'number' || !Number.isFinite(utf16Offset) || !Number.isInteger(utf16Offset)) {
                return { ok: false, reason: 'notAnInteger', steps: 0 };
            }
            if (utf16Offset < 0 || utf16Offset > utf16Length) {
                return { ok: false, reason: 'outOfRange', steps: 0, limit: utf16Length };
            }
            if (starts === null) {
                // BMP-only: the two scales coincide, so the identity needs no index and no step.
                return { ok: true, offset: utf16Offset, steps: 0 };
            }

            const found = countBelow(utf16Offset, (index) => indexed[index], searchLimit(budget));
            if (!found.ok) {
                return { ok: false, reason: 'conversionBudgetExceeded', steps: found.steps, limit: maxSteps };
            }

            // The surrogate-interior test comes before the subtraction, so an illegal position is never turned into a
            // plausible-looking one. `found.count` pairs start below this offset, so the last of them starts at
            // `starts[count - 1]`; if that is the unit immediately before the offset, the offset is inside the pair.
            if (found.count > 0 && indexed[found.count - 1] === utf16Offset - 1) {
                return { ok: false, reason: 'surrogateInterior', steps: found.steps, pairStart: utf16Offset - 1 };
            }
            return { ok: true, offset: utf16Offset - found.count, steps: found.steps };
        },

        toUtf16: (codePointOffset: number, budget?: number): OffsetConversion => {
            if (typeof codePointOffset !== 'number' || !Number.isFinite(codePointOffset) || !Number.isInteger(codePointOffset)) {
                return { ok: false, reason: 'notAnInteger', steps: 0 };
            }
            if (codePointOffset < 0 || codePointOffset > codePointLength) {
                return { ok: false, reason: 'outOfRange', steps: 0, limit: codePointLength };
            }
            if (starts === null) {
                return { ok: true, offset: codePointOffset, steps: 0 };
            }

            // Strict `<` against the *derived* code-point offsets. Comparing against `s[i]` here would be the error
            // plan revision 1.0 made, and it is wrong by the number of pairs already passed.
            const found = countBelow(codePointOffset, (index) => indexed[index] - index, searchLimit(budget));
            if (!found.ok) {
                return { ok: false, reason: 'conversionBudgetExceeded', steps: found.steps, limit: maxSteps };
            }
            return { ok: true, offset: codePointOffset + found.count, steps: found.steps };
        },
    });
}
