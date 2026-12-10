// WE-M1.4-P.2a: the independent expected-value evidence for the Unicode coordinate map (plan §8.1, AD-S04).
//
// Every expectation below is authored in this file, not computed by the implementation. The forward tables name the
// expected code-point offset for each UTF-16 boundary (or `null` for a surrogate interior); the inverse tables name the
// expected UTF-16 offset for each code-point boundary. A reference implementation is also provided, and it is a *linear
// walk over code units* - it builds no index and performs no binary search, so it cannot mirror a defect in the
// production search. Round-trip equality appears once, at the end, and only as supplementary evidence.
//
// Scope note: these tests establish code-point conversion correctness. They do **not** establish grapheme correctness,
// which is the engine's `moveCursor` / `normalizePosition` question (CC-07) and is deliberately not decided here.
//
// DOM independence is proven by *trapping* the DOM globals around the calls (see the last block) rather than by asserting
// that `document` is absent, because the surrounding test environment - not the module - decides whether those globals
// exist.

import { describe, test, expect } from 'vitest';
import { buildOffsetMap, type OffsetMap, type OffsetConversion } from '../src/offsetMap';
import { DEFAULT_ALLOWANCES, PRESENTATION_CEILINGS, allowancesOf } from '../src/limits';

// This file deliberately carries no jsdom environment pragma, so it runs in the plain Node environment. (A pragma is
// recognised from a comment, so the token must not appear anywhere in this file, not even in prose.)

type Fixture = {
    name: string;
    text: string;
    /** forward[u] is the expected code-point offset of UTF-16 boundary u; null marks a surrogate interior. */
    forward: (number | null)[];
    /** inverse[c] is the expected UTF-16 offset of code-point boundary c. */
    inverse: number[];
};

function build(text: string): OffsetMap {
    const built = buildOffsetMap(text);
    if (!built.ok) {
        throw new Error(`the map for ${JSON.stringify(text)} was refused: ${built.reason}`);
    }
    return built.map;
}

function pairCountOf(fixture: Fixture): number {
    let pairs = 0;
    for (const entry of fixture.forward) {
        if (entry === null) {
            pairs += 1;
        }
    }
    return pairs;
}

// The fixtures, with both directions hand-computed. `😀` is written as \uD83D\uDE00 throughout so the file stays
// ASCII and git never treats it as binary.
const FIXTURES: Fixture[] = [
    {
        name: 'empty run',
        text: '',
        forward: [0],
        inverse: [0],
    },
    {
        name: 'ASCII',
        text: 'Hello',
        forward: [0, 1, 2, 3, 4, 5],
        inverse: [0, 1, 2, 3, 4, 5],
    },
    {
        name: 'BMP non-ASCII',
        text: '\u00e9\u0073\u0063\u0061\u006e',
        forward: [0, 1, 2, 3, 4, 5],
        inverse: [0, 1, 2, 3, 4, 5],
    },
    {
        name: 'combining marks (BMP only, one cluster per letter is irrelevant here)',
        text: 'e\u0300x',
        forward: [0, 1, 2, 3],
        inverse: [0, 1, 2, 3],
    },
    {
        name: 'variation selector (BMP only)',
        text: '\u200dh\uFE0E',
        forward: [0, 1, 2, 3],
        inverse: [0, 1, 2, 3],
    },
    {
        name: 'one supplementary character in the middle',
        text: 'A\uD83D\uDE00B',
        forward: [0, 1, null, 2, 3],
        inverse: [0, 1, 3, 4],
    },
    {
        name: 'supplementary character at the start',
        text: '\uD83D\uDE00A',
        forward: [0, null, 1, 2],
        inverse: [0, 2, 3],
    },
    {
        name: 'supplementary character at the end',
        text: 'A\uD83D\uDE00',
        forward: [0, 1, null, 2],
        inverse: [0, 1, 3],
    },
    {
        name: 'consecutive supplementary characters',
        text: '\uD83D\uDE00\uD83D\uDE00',
        forward: [0, null, 1, null, 2],
        inverse: [0, 2, 4],
    },
    {
        name: 'supplementary characters separated by BMP text',
        text: '\uD83D\uDE00a\uD83D\uDE01',
        forward: [0, null, 1, 2, null, 3],
        inverse: [0, 2, 3, 5],
    },
    {
        name: 'emoji ZWJ sequence (three code points, two pairs and a ZWJ)',
        text: '\uD83D\uDC60\u200D\uD83D\uDC61',
        forward: [0, null, 1, 2, null, 3],
        inverse: [0, 2, 3, 5],
    },
    {
        name: 'astral base plus a BMP variation selector',
        text: '\uD83D\uDEE0\uFE0F',
        forward: [0, null, 1, 2],
        inverse: [0, 2, 3],
    },
    {
        name: 'regional indicator pair (two flags, two pairs)',
        text: '\uD83C\uDDF3\uD83C\uDDF2',
        forward: [0, null, 1, null, 2],
        inverse: [0, 2, 4],
    },
    {
        name: 'BMP text around two pairs',
        text: 'a\uD83D\uDE00b\uD83D\uDE00c',
        forward: [0, 1, null, 2, 3, null, 4, 5],
        inverse: [0, 1, 3, 4, 6, 7],
    },
];

/**
 * The independent reference: a linear walk that records, positionally, what each boundary means on the other scale.
 *
 * It builds no index, stores no pair starts and searches nothing, so it shares no mechanism with the production
 * implementation whose results it is compared against.
 */
function referenceScales(text: string): { cpAt: (number | null)[]; utf16At: number[] } {
    const cpAt: (number | null)[] = [];
    for (let unit = 0; unit <= text.length; unit += 1) {
        cpAt.push(null);
    }
    const utf16At: number[] = [0];
    cpAt[0] = 0;

    let unit = 0;
    let cp = 0;
    while (unit < text.length) {
        const head = text.charCodeAt(unit);
        const tail = unit + 1 < text.length ? text.charCodeAt(unit + 1) : 0;
        const isPair = head >= 0xd800 && head <= 0xdbff && tail >= 0xdc00 && tail <= 0xdfff;
        unit += isPair ? 2 : 1;
        cp += 1;
        cpAt[unit] = cp;
        utf16At.push(unit);
    }
    return { cpAt, utf16At };
}

describe('offset map: authored expectations, UTF-16 scale to code-point scale', () => {
    for (const fixture of FIXTURES) {
        test(`${fixture.name}: every UTF-16 boundary`, () => {
            const map = build(fixture.text);
            expect(map.utf16Length).toBe(fixture.text.length);
            expect(map.codePointLength).toBe(fixture.inverse.length - 1);
            expect(map.surrogatePairCount).toBe(pairCountOf(fixture));
            expect(map.indexBytes).toBe(4 * pairCountOf(fixture));
            expect(map.isIdentity).toBe(pairCountOf(fixture) === 0);

            for (let offset = 0; offset < fixture.forward.length; offset += 1) {
                const result = map.toCodePoint(offset);
                if (fixture.forward[offset] === null) {
                    expect(result.ok).toBe(false);
                    if (!result.ok) {
                        expect(result.reason).toBe('surrogateInterior');
                        if (result.reason === 'surrogateInterior') {
                            expect(result.pairStart).toBe(offset - 1);
                        }
                    }
                } else {
                    expect(result.ok).toBe(true);
                    if (result.ok) {
                        expect(result.offset).toBe(fixture.forward[offset]);
                    }
                }
            }
        });
    }
});

describe('offset map: authored expectations, code-point scale to UTF-16 scale', () => {
    for (const fixture of FIXTURES) {
        test(`${fixture.name}: every code-point boundary`, () => {
            const map = build(fixture.text);
            for (let cp = 0; cp < fixture.inverse.length; cp += 1) {
                const result = map.toUtf16(cp);
                expect(result.ok).toBe(true);
                if (result.ok) {
                    expect(result.offset).toBe(fixture.inverse[cp]);
                }
            }
        });
    }
});

describe('offset map: the directive worked example', () => {
    const map = build('A\uD83D\uDE00B');

    test('forward offsets are 0, 1, refused, 2, 3', () => {
        expect(map.toCodePoint(0)).toEqual({ ok: true, offset: 0, steps: 1 });
        expect(map.toCodePoint(1)).toEqual({ ok: true, offset: 1, steps: 1 });
        const interior = map.toCodePoint(2);
        expect(interior.ok).toBe(false);
        if (!interior.ok) {
            expect(interior.reason).toBe('surrogateInterior');
            if (interior.reason === 'surrogateInterior') {
                expect(interior.pairStart).toBe(1);
            }
        }
        expect(map.toCodePoint(3)).toEqual({ ok: true, offset: 2, steps: 1 });
        expect(map.toCodePoint(4)).toEqual({ ok: true, offset: 3, steps: 1 });
    });

    test('the inverse offsets are 0, 1, 3, 4', () => {
        expect(map.toUtf16(0).ok && (map.toUtf16(0) as OffsetConversion & { ok: true }).offset).toBe(0);
        expect(map.toUtf16(1).ok && (map.toUtf16(1) as OffsetConversion & { ok: true }).offset).toBe(1);
        expect(map.toUtf16(2).ok && (map.toUtf16(2) as OffsetConversion & { ok: true }).offset).toBe(3);
        expect(map.toUtf16(3).ok && (map.toUtf16(3) as OffsetConversion & { ok: true }).offset).toBe(4);
    });

    test('the inverse never compares a code-point offset against a UTF-16 pair start', () => {
        // The revision 1.0 formula would answer 2 for code point 1 (1 + count(s[i] <= 1) with s[0] = 1). The corrected
        // formula compares against p[0] = s[0] - 0 = 1, which is not strictly below 1, so the answer is 1.
        expect((map.toUtf16(1) as { offset: number }).offset).toBe(1);
        // And code point 2, where the pair start and the derived offset differ from the answer in the other direction.
        expect((map.toUtf16(2) as { offset: number }).offset).toBe(3);
    });
});

describe('offset map: BMP-only identity', () => {
    test('an identity map reserves no storage and performs no comparison', () => {
        for (const text of ['Hello', 'e\u0300x', '\u00e9\u0073\u0063\u0061\u006e']) {
            const map = build(text);
            expect(map.isIdentity).toBe(true);
            expect(map.indexBytes).toBe(0);
            expect(map.surrogatePairCount).toBe(0);
            expect(map.toCodePoint(2)).toEqual({ ok: true, offset: 2, steps: 0 });
            expect(map.toUtf16(2).ok && (map.toUtf16(2) as OffsetConversion & { ok: true }).offset).toBe(2);
        }
    });

    test('the empty run converts its only boundary in both directions', () => {
        const map = build('');
        expect(map.toCodePoint(0)).toEqual({ ok: true, offset: 0, steps: 0 });
        expect(map.toUtf16(0)).toEqual({ ok: true, offset: 0, steps: 0 });
        expect(map.utf16Length).toBe(0);
        expect(map.codePointLength).toBe(0);
    });
});

describe('offset map: invalid offsets are refused, never clamped', () => {
    const map = build('A\uD83D\uDE00B');

    test('negative offsets are refused on both scales', () => {
        expect(map.toCodePoint(-1)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 4 });
        expect(map.toUtf16(-1)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 3 });
    });

    test('offsets past the end are refused on both scales', () => {
        expect(map.toCodePoint(5)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 4 });
        expect(map.toUtf16(4)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 3 });
    });

    test('fractional, non-finite and non-numeric offsets are refused as not an integer', () => {
        for (const hostile of [0.5, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
            expect(map.toCodePoint(hostile)).toEqual({ ok: false, reason: 'notAnInteger', steps: 0 });
            expect(map.toUtf16(hostile)).toEqual({ ok: false, reason: 'notAnInteger', steps: 0 });
        }
        for (const hostile of [null, undefined, '1', true, {}, []] as unknown as number[]) {
            expect(map.toCodePoint(hostile)).toEqual({ ok: false, reason: 'notAnInteger', steps: 0 });
            expect(map.toUtf16(hostile)).toEqual({ ok: false, reason: 'notAnInteger', steps: 0 });
        }
    });

    test('an integral offset far past the end is out of range, not malformed', () => {
        // These are integers, so they reach the range gate; they must be refused as out of range rather than coerced
        // to a boundary, and the reported limit is the scale's own length.
        for (const hostile of [Number.MAX_SAFE_INTEGER, 2 ** 53, 9_007_199_254_740_991]) {
            expect(map.toCodePoint(hostile)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 4 });
            expect(map.toUtf16(hostile)).toEqual({ ok: false, reason: 'outOfRange', steps: 0, limit: 3 });
        }
    });

    test('a surrogate interior is refused on both scales, and the pair start is reported', () => {
        const interior = map.toCodePoint(2);
        expect(interior.ok).toBe(false);
        if (!interior.ok) {
            expect(interior.reason).toBe('surrogateInterior');
            if (interior.reason === 'surrogateInterior') {
                expect(interior.pairStart).toBe(1);
            }
        }
        // The code-point scale has no interior: every offset in 0..codePointLength is a boundary, so the refusal above
        // can only come from the UTF-16 scale.
        expect(map.toUtf16(2).ok).toBe(true);
    });

    test('a refusal never relocates the position (Q-P2-01, CC-01, CC-02)', () => {
        const interior = map.toCodePoint(2);
        if (!interior.ok && interior.reason === 'surrogateInterior') {
            // The nearest addressable boundaries are reported as data; the map never returns one of them instead.
            expect(map.toCodePoint(interior.pairStart).ok).toBe(true);
            expect(map.toCodePoint(interior.pairStart + 2).ok).toBe(true);
        } else {
            throw new Error('expected a surrogate-interior refusal');
        }
    });
});

describe('offset map: malformed UTF-16 per the canonical text contract', () => {
    test('a lone high surrogate at the end is refused with its position', () => {
        expect(buildOffsetMap('A\uD83D')).toEqual({ ok: false, reason: 'malformedText', unitIndex: 1, unit: 0xd83d });
    });

    test('a high surrogate followed by a BMP character is refused', () => {
        expect(buildOffsetMap('A\uD83DB')).toEqual({ ok: false, reason: 'malformedText', unitIndex: 1, unit: 0xd83d });
    });

    test('a high surrogate followed by another high surrogate is refused', () => {
        expect(buildOffsetMap('\uD83D\uD83D')).toEqual({ ok: false, reason: 'malformedText', unitIndex: 0, unit: 0xd83d });
    });

    test('a lone low surrogate is refused', () => {
        expect(buildOffsetMap('\uDC00A')).toEqual({ ok: false, reason: 'malformedText', unitIndex: 0, unit: 0xdc00 });
        expect(buildOffsetMap('A\uDC00')).toEqual({ ok: false, reason: 'malformedText', unitIndex: 1, unit: 0xdc00 });
    });

    test('a malformed run yields no map, so no partial index is published', () => {
        const built = buildOffsetMap('\uD83D\uDE00\uD83D');
        expect(built.ok).toBe(false);
        if (!built.ok) {
            expect(built.reason).toBe('malformedText');
        }
    });
});

describe('offset map: index-entry accounting (maxBridgeIndexEntries)', () => {
    test('a run needing exactly the allowance is built', () => {
        const built = buildOffsetMap('\uD83D\uDE00'.repeat(20_000));
        expect(built.ok).toBe(true);
        if (built.ok) {
            expect(built.map.surrogatePairCount).toBe(20_000);
            expect(built.map.indexBytes).toBe(80_000);
            expect(built.map.constructionUnits).toBe(80_000);
        }
    });

    test('one entry past the allowance is refused before anything is allocated', () => {
        const built = buildOffsetMap('\uD83D\uDE00'.repeat(20_001));
        expect(built.ok).toBe(false);
        if (!built.ok) {
            expect(built.reason).toBe('indexBudgetExceeded');
            if (built.reason === 'indexBudgetExceeded') {
                expect(built.countedPairs).toBe(20_001);
                expect(built.limit).toBe(DEFAULT_ALLOWANCES.maxBridgeIndexEntries);
            }
        }
    });

    test('a narrowed allowance is honoured exactly', () => {
        const eight = buildOffsetMap('a\uD83D\uDE00b\uD83D\uDE01c\uD83D\uDE02d', { maxBridgeIndexEntries: 3 });
        expect(eight.ok).toBe(true);
        if (eight.ok) {
            expect(eight.map.surrogatePairCount).toBe(3);
        }

        const over = buildOffsetMap('a\uD83D\uDE00b\uD83D\uDE01c\uD83D\uDE02d', { maxBridgeIndexEntries: 2 });
        expect(over.ok).toBe(false);
        if (!over.ok && over.reason === 'indexBudgetExceeded') {
            expect(over.countedPairs).toBe(3);
            expect(over.limit).toBe(2);
        }
    });

    test('the text gate is checked before the index gate (plan §7.1 ordering)', () => {
        const built = buildOffsetMap('a\uD83D\uDE00b\uD83D\uDE01c', { maxProjectedTextCodeUnits: 4, maxBridgeIndexEntries: 1 });
        expect(built.ok).toBe(false);
        if (!built.ok) {
            expect(built.reason).toBe('textTooLong');
            if (built.reason === 'textTooLong') {
                expect(built.utf16Length).toBe(7);
                expect(built.limit).toBe(4);
            }
        }
    });

    test('a run longer than the projection allowance is refused', () => {
        const built = buildOffsetMap('abcde', { maxProjectedTextCodeUnits: 4 });
        expect(built.ok).toBe(false);
        if (!built.ok && built.reason === 'textTooLong') {
            expect(built.utf16Length).toBe(5);
            expect(built.limit).toBe(4);
        }
    });

    test('non-text input is refused rather than coerced', () => {
        for (const hostile of [42, null, undefined, true, {}, []] as unknown as string[]) {
            expect(buildOffsetMap(hostile)).toEqual({ ok: false, reason: 'notText' });
        }
    });
});

describe('offset map: conversion-work accounting (maxConversionSteps)', () => {
    // Four pairs give starts [0, 2, 4, 6]. A search that must resolve the first entry performs exactly three
    // comparisons (mid = 2, then mid = 1, then mid = 0); a search that resolves the last entry performs two. Offset 0
    // is such a query and is a legal boundary, so it exercises the worst case without being a surrogate interior.
    const text = '\uD83D\uDE00\uD83D\uDE00\uD83D\uDE00\uD83D\uDE00';

    test('the exact allowance permits the worst-case search', () => {
        const built = buildOffsetMap(text, { maxConversionSteps: 3 });
        expect(built.ok).toBe(true);
        if (built.ok) {
            expect(built.map.toCodePoint(0)).toEqual({ ok: true, offset: 0, steps: 3 });
            expect(built.map.toUtf16(0)).toEqual({ ok: true, offset: 0, steps: 3 });
            // The other end of the same index costs two comparisons, so the bound tracks the search, not the size.
            expect(built.map.toCodePoint(8)).toEqual({ ok: true, offset: 4, steps: 2 });
        }
    });

    test('allowance plus one fewer refuses and reports the work it would have cost', () => {
        const built = buildOffsetMap(text, { maxConversionSteps: 2 });
        expect(built.ok).toBe(true);
        if (built.ok) {
            const refused = built.map.toCodePoint(0);
            expect(refused.ok).toBe(false);
            if (!refused.ok) {
                expect(refused.reason).toBe('conversionBudgetExceeded');
                if (refused.reason === 'conversionBudgetExceeded') {
                    expect(refused.steps).toBe(3);
                    expect(refused.limit).toBe(2);
                }
            }
            // A cheaper query on the same map still succeeds, so the bound is a work bound, not a size bound.
            expect(built.map.toCodePoint(8)).toEqual({ ok: true, offset: 4, steps: 2 });
            expect(built.map.toUtf16(4)).toEqual({ ok: true, offset: 8, steps: 2 });
        }
    });

    test('an identity map costs no step, so the gate cannot make BMP selection unavailable', () => {
        const built = buildOffsetMap('Hello', { maxConversionSteps: 1 });
        expect(built.ok).toBe(true);
        if (built.ok) {
            expect(built.map.toCodePoint(3)).toEqual({ ok: true, offset: 3, steps: 0 });
            expect(built.map.toUtf16(3)).toEqual({ ok: true, offset: 3, steps: 0 });
        }
    });

    test('the default budget covers the worst search the ceiling-sized index can demand', () => {
        // A binary search over the 100,000-entry ceiling needs at most 17 comparisons; the default budget is 4,096, so
        // a widened index allowance cannot by itself make an ordinary conversion exceed the work gate.
        expect(Math.ceil(Math.log2(PRESENTATION_CEILINGS.maxBridgeIndexEntries + 1))).toBe(17);
        expect(Math.ceil(Math.log2(PRESENTATION_CEILINGS.maxBridgeIndexEntries + 1))).toBeLessThan(
            DEFAULT_ALLOWANCES.maxConversionSteps,
        );
    });
});

describe('offset map: allowance ownership and provenance (C01 integration)', () => {
    test('an externally frozen record is sampled once, so a drifting getter cannot move the gate', () => {
        let reads = 0;
        const external: Record<string, unknown> = {};
        Object.defineProperty(external, 'maxBridgeIndexEntries', {
            enumerable: true,
            get: () => {
                reads += 1;
                return reads === 1 ? 2 : 100_000;
            },
        });
        const frozen = Object.freeze(external);

        const built = buildOffsetMap('\uD83D\uDE00\uD83D\uDE00\uD83D\uDE00', frozen as unknown as Partial<never>);
        expect(built.ok).toBe(false);
        if (!built.ok && built.reason === 'indexBudgetExceeded') {
            expect(built.limit).toBe(2);
        }
        expect(reads).toBe(1);
    });

    test('a misconfigured allowance is reported by the map rather than hidden', () => {
        const built = buildOffsetMap('A\uD83D\uDE00B', { maxBridgeIndexEntries: 0, nonsense: 5 } as never);
        expect(built.ok).toBe(true);
        if (built.ok) {
            expect(built.map.allowanceFaults().length).toBe(2);
            // The gate still takes effect, at the reviewed default.
            expect(built.map.toCodePoint(2).ok).toBe(false);
        }
    });

    test('the reported faults are a copy, so a caller cannot edit the map\'s view of them', () => {
        const built = buildOffsetMap('Hello', { maxConversionSteps: -1 } as never);
        expect(built.ok).toBe(true);
        if (built.ok) {
            const first = built.map.allowanceFaults();
            first.push('injected');
            expect(built.map.allowanceFaults().length).toBe(1);
            expect(built.map.allowanceFaults()).not.toBe(first);
        }
    });

    test('the session\'s own effective record is accepted without re-resolution', () => {
        const resolved = allowancesOf({ maxBridgeIndexEntries: 4 }).allowances;
        const built = buildOffsetMap('A\uD83D\uDE00B', resolved);
        expect(built.ok).toBe(true);
        if (built.ok) {
            expect(built.map.allowanceFaults()).toEqual([]);
            expect(built.map.surrogatePairCount).toBe(1);
        }
    });
});

describe('offset map: ownership of the index data', () => {
    const map = build('a\uD83D\uDE00b\uD83D\uDE01c');

    test('the published map is frozen', () => {
        expect(Object.isFrozen(map)).toBe(true);
        expect(() => {
            (map as unknown as Record<string, number>).utf16Length = 99;
        }).toThrow(TypeError);
        expect(() => {
            delete (map as unknown as Record<string, unknown>).utf16Length;
        }).toThrow(TypeError);
        expect(map.utf16Length).toBe(7);
    });

    test('no own property exposes an array, a typed array or an object', () => {
        const names = Object.keys(map).sort();
        expect(names).toEqual([
            'allowanceFaults', 'codePointLength', 'constructionUnits', 'indexBytes', 'isIdentity',
            'surrogatePairCount', 'toCodePoint', 'toUtf16', 'utf16Length',
        ]);
        for (const name of names) {
            const value = (map as unknown as Record<string, unknown>)[name];
            expect(typeof value === 'object').toBe(false);
            expect(Array.isArray(value)).toBe(false);
            expect(value instanceof Int32Array).toBe(false);
        }
        // Serializing the map cannot leak the index either, because there is no index among its properties.
        expect(JSON.stringify(map)).not.toContain('[');
    });

    test('the index cannot be reached, attached or read back', () => {
        // Own properties are exactly the published surface: there is no hidden field holding the pair starts, and a
        // frozen object cannot be extended, so a caller cannot attach its own array and read it back as the index.
        expect(Object.getOwnPropertyNames(map).sort()).toEqual([
            'allowanceFaults', 'codePointLength', 'constructionUnits', 'indexBytes', 'isIdentity',
            'surrogatePairCount', 'toCodePoint', 'toUtf16', 'utf16Length',
        ]);
        expect(() => {
            (map as unknown as Record<string, unknown>).injected = [1, 4];
        }).toThrow(TypeError);
        expect((map as unknown as Record<string, unknown>).injected).toBe(undefined);
    });

    test('two maps built from the same text are independent objects', () => {
        const first = build('a\uD83D\uDE00b');
        const second = build('a\uD83D\uDE00b');
        expect(first).not.toBe(second);
        expect(first.toCodePoint(1)).toEqual(second.toCodePoint(1));
    });

    test('conversion results are plain values a caller cannot write through', () => {
        const result = map.toCodePoint(3);
        expect(Object.isFrozen(result)).toBe(false);
        // Mutating a returned result is a caller editing its own copy; the map is unaffected.
        (result as { offset: number }).offset = 999;
        expect(map.toCodePoint(3).ok && (map.toCodePoint(3) as OffsetConversion & { ok: true }).offset).toBe(2);
    });
});

describe('offset map: differential evidence against an independent reference', () => {
    const pool = [
        'a', '\u00e9', '\uAC72', '\uD83D\uDE00', '\uD83D\uDC60\u200D\uD83D\uDC61', '\u200D', '\uFE0F',
        'e\u0300', '\uD83C\uDDF3', '\uD83D\uDEE0\uFE0F', '', ' ',
    ];

    test('the reference reproduces the authored fixture tables', () => {
        // Without this, the reference could be wrong in the same way as the fixtures and prove nothing.
        for (const fixture of FIXTURES) {
            const scales = referenceScales(fixture.text);
            expect(scales.cpAt).toEqual(fixture.forward);
            expect(scales.utf16At).toEqual(fixture.inverse);
        }
    });

    test('generated runs agree with the reference at every boundary in both directions', () => {
        for (let seed = 0; seed < 24; seed += 1) {
            let text = '';
            for (let item = 0; item < 40; item += 1) {
                text += pool[(item * 7 + seed) % pool.length];
            }

            const scales = referenceScales(text);
            const built = buildOffsetMap(text);
            expect(built.ok).toBe(true);
            if (!built.ok) {
                continue;
            }
            const map = built.map;
            expect(map.utf16Length).toBe(text.length);
            expect(map.codePointLength).toBe(scales.utf16At.length - 1);

            for (let offset = 0; offset <= text.length; offset += 1) {
                const result = map.toCodePoint(offset);
                if (scales.cpAt[offset] === null) {
                    expect(result.ok).toBe(false);
                    if (!result.ok) {
                        expect(result.reason).toBe('surrogateInterior');
                    }
                } else {
                    expect(result.ok).toBe(true);
                    if (result.ok) {
                        expect(result.offset).toBe(scales.cpAt[offset]);
                    }
                }
            }

            for (let cp = 0; cp < scales.utf16At.length; cp += 1) {
                const result = map.toUtf16(cp);
                expect(result.ok).toBe(true);
                if (result.ok) {
                    expect(result.offset).toBe(scales.utf16At[cp]);
                }
            }
        }
    });

    test('round-trip equality is supplementary: it holds, but the tables above are the evidence', () => {
        for (const fixture of FIXTURES) {
            const map = build(fixture.text);
            for (let cp = 0; cp < fixture.inverse.length; cp += 1) {
                const toDom = map.toUtf16(cp);
                if (!toDom.ok) {
                    throw new Error('inverse conversion refused');
                }
                const back = map.toCodePoint(toDom.offset);
                expect(back.ok && (back as OffsetConversion & { ok: true }).offset).toBe(cp);
            }
        }
    });
});

describe('offset map: no DOM dependency', () => {
    // Two independent pieces of evidence. First, this file runs in the plain Node environment, so the DOM globals really
    // are absent while the map works. Second, even where a DOM is present, the map must never *read* one.
    test('the map is built and queried with no DOM present', () => {
        expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
        expect(typeof (globalThis as { window?: unknown }).window).toBe('undefined');
        const map = build('A\uD83D\uDE00B');
        expect(map.toCodePoint(3)).toEqual({ ok: true, offset: 2, steps: 1 });
        expect(map.toUtf16(2)).toEqual({ ok: true, offset: 3, steps: 1 });
    });

    test('building and querying the map reads no DOM global', () => {
        const domGlobals = ['document', 'window', 'self', 'Node', 'Element', 'HTMLElement', 'Text', 'Range',
            'Selection', 'getComputedStyle'];
        const originals: Array<readonly [string, PropertyDescriptor | undefined]> =
            domGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
        const touched: string[] = [];
        try {
            for (const key of domGlobals) {
                Object.defineProperty(globalThis, key, {
                    configurable: true,
                    get: () => {
                        touched.push(key);
                        throw new Error(`the offset map read globalThis.${key}`);
                    },
                });
            }
            const map = build('A\uD83D\uDE00B');
            expect(map.toCodePoint(3)).toEqual({ ok: true, offset: 2, steps: 1 });
            expect(map.toUtf16(2)).toEqual({ ok: true, offset: 3, steps: 1 });
            expect(map.toCodePoint(2)).toEqual({ ok: false, reason: 'surrogateInterior', steps: 1, pairStart: 1 });
            expect(touched).toEqual([]);
        } finally {
            for (const [key, descriptor] of originals) {
                if (descriptor) {
                    Object.defineProperty(globalThis, key, descriptor);
                } else {
                    delete (globalThis as Record<string, unknown>)[key];
                }
            }
        }
    });

    test('the published surface is data and functions only', () => {
        const map = build('a\uD83D\uDE00b');
        for (const key of Object.getOwnPropertyNames(map)) {
            const value = (map as unknown as Record<string, unknown>)[key];
            expect(['number', 'function', 'boolean']).toContain(typeof value);
        }
    });
});
