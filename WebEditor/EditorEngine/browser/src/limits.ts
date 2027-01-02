// WE-M1.4-P.1-R1 (F01, F06.1): the Playground presentation allowances, their ownership and their ceilings.
//
// These are Playground resource constraints, not canonical validation rules, and they must never widen an engine
// allowance: the engine's own limit families are applied unchanged, and a document the engine accepts but the Playground
// cannot project is refused at the presentation boundary rather than silently truncated in the canonical document.
//
// Every allowance here is a *gate* checked before the expensive work it bounds, so an oversized document costs a
// byte-length check rather than an allocation.
//
// R1 F01 adds ownership rules the P.1 record did not have:
//   - the default record is frozen, so no consumer can edit the reviewed defaults in place;
//   - `allowancesOf` returns a *fresh frozen* effective record, which is the only effective record a layer may hold;
//   - each allowance has an explicit approved ceiling, so a caller override may narrow a gate but cannot widen one
//     past the reviewed policy;
//   - the session resolves once and hands its own effective record to the renderer and the diagnostic collector, so
//     the three layers cannot drift apart.

export interface PresentationAllowances {
    /** F07.1 - encoded import size, checked before any decode or parse. */
    readonly maxImportBytes: number;
    /** F07.2 - DOM nodes one projection may build. */
    readonly maxProjectedNodes: number;
    /** F07.3 - UTF-16 code units of projected text one projection may build. */
    readonly maxProjectedTextCodeUnits: number;
    /** F07.4 - characters in a renderer-owned placeholder label. */
    readonly maxLabelChars: number;
    /** F07.5 - characters of canonical serialized text the JSON inspector may display. */
    readonly maxInspectorChars: number;
    /** F07.6 - diagnostic records retained by one session. */
    readonly maxDiagnosticRecords: number;
    /** F07.7 - characters in one diagnostic record's payload. */
    readonly maxDiagnosticPayloadChars: number;
    /** R1 F06.1 - serialized bytes of one browser-to-host response, measured after JSON encoding. */
    readonly maxInteropResponseBytes: number;
    /** P.2a Q-P2-06 - index entries one coordinate-conversion index may retain (plan §7.1). */
    readonly maxBridgeIndexEntries: number;
    /** P.2a Q-P2-06 - comparison work permitted for one coordinate conversion (plan §7.1). */
    readonly maxConversionSteps: number;
    /** P.4.2a WP9 - layout queries one visual navigation may issue before it must refuse. */
    readonly maxNavigationGeometryQueries: number;
    /** P.4.2a WP9 - candidate caret destinations one visual navigation may examine before it must refuse. */
    readonly maxNavigationCandidates: number;
    /** P.4.2a WP9 - projected text units one word-navigation may inspect before it must refuse. */
    readonly maxNavigationTextChars: number;
    /** P.4.2a WP9 - projected nodes or engine cursor steps one navigation may traverse before it must refuse. */
    readonly maxNavigationTraversal: number;
    /**
     * WE-M1.4-P.4.2a-R1 (F-P42a-04) - vertical-overlap comparisons one navigation may perform while grouping rendered
     * rects into visual lines. The rect enumeration is already charged against `maxNavigationTraversal`; the grouping
     * pass over those rects is separate work and was previously unaccounted, so it gets its own gate.
     */
    readonly maxNavigationLineGroupComparisons: number;
    /** P.4.2a WP11 - layout queries one navigation may issue for caret-visibility scrolling before it gives up. */
    readonly maxNavigationScrollQueries: number;
    /**
     * WE-M1.4-P.4.2b WP5 - UTF-16 code units of temporary composition text one composition session may retain.
     * This bounds the composition session's own copy of what the browser is composing; it does not bound the canonical
     * document, which the engine's own text allowance already governs at commit.
     */
    readonly maxCompositionTextUnits: number;
    /**
     * WE-M1.4-P.4.3 §6 - interaction stage samples one session may retain.
     * The performance panel is an inspector, so its window is a ring like the diagnostic window is: a long editing session
     * keeps a bounded number of scalar stage samples and never a per-keystroke history. This bounds the *retained* samples,
     * not the measurements, which continue for every interaction and are reported as counts.
     */
    readonly maxPerformanceSamples: number;
}

/** The complete allowance inventory, in the order the resolver walks it. */
export const PRESENTATION_ALLOWANCE_KEYS: readonly (keyof PresentationAllowances)[] = Object.freeze([
    'maxImportBytes',
    'maxProjectedNodes',
    'maxProjectedTextCodeUnits',
    'maxLabelChars',
    'maxInspectorChars',
    'maxDiagnosticRecords',
    'maxDiagnosticPayloadChars',
    'maxInteropResponseBytes',
    'maxBridgeIndexEntries',
    'maxConversionSteps',
    // P.4.2a WP9: the four browser-local navigation gates. They bound the *new* resource class - layout work, hit-tests,
    // inspected text and structural traversal - and deliberately do not touch the bridge or engine allowances, which
    // stay exactly as P.2b and P.3 reviewed them (directive §12: "Existing engine and coordinate-bridge allowances must
    // not be increased to conceal inefficient navigation").
    'maxNavigationGeometryQueries',
    'maxNavigationCandidates',
    'maxNavigationTextChars',
    'maxNavigationTraversal',
    'maxNavigationLineGroupComparisons',
    'maxNavigationScrollQueries',
    // WE-M1.4-P.4.2b WP5: the composition retention gate. It bounds a new resource class - the browser's in-flight
    // composing text - without touching the projection or engine allowances.
    'maxCompositionTextUnits',
    // WE-M1.4-P.4.3 §6: the performance inspector's retention gate, bounding a new resource class - retained stage
    // samples - without touching the diagnostic, projection or engine allowances.
    'maxPerformanceSamples',
]);

export const DEFAULT_ALLOWANCES: PresentationAllowances = Object.freeze({
    maxImportBytes: 2 * 1024 * 1024,
    maxProjectedNodes: 20_000,
    maxProjectedTextCodeUnits: 1_000_000,
    maxLabelChars: 64,
    // Deliberately conservative: the display is handed to the host as a JS interop message, and the host's JSON
    // encoder renders markup characters and non-ASCII text as six-byte escapes, so a display of this size can be
    // several times larger on the wire than it is in memory. A Playground message large enough to matter is also
    // large enough to break the transport it rides on, so the display bound stays well inside it and the inspector
    // reports the overflow instead of showing more.
    maxInspectorChars: 64 * 1024,
    maxDiagnosticRecords: 200,
    maxDiagnosticPayloadChars: 512,
    // R1 F06.1: the aggregate budget for one browser-to-host response, measured in serialized bytes rather than
    // characters. Blazor server-mode interop carries a JSON message per call, and the host's encoder expands markup
    // and non-ASCII characters six times over on the wire; the budget is set well inside the transport's own tolerance
    // so that no Playground response - however many diagnostic records it carries - can approach it.
    maxInteropResponseBytes: 64 * 1024,
    // P.2a Q-P2-06: the derived-index gates. An entry is one 4-byte element of a run's surrogate-pair index (and, once
    // the projection-wide bridge lands in P.2b, one record per text-bearing run); the default is the same order of
    // magnitude as maxProjectedNodes, because a projection of that size cannot produce a larger index.
    maxBridgeIndexEntries: 20_000,
    // A conversion step is one comparison against an index during one coordinate conversion. A binary search over the
    // ceiling-sized index needs 17 comparisons, so the default leaves an enormous margin for one click while still
    // bounding the work a pathological projection can demand from a single interaction (plan RA-04).
    maxConversionSteps: 4_096,
    // P.4.2a WP9. A geometry query is one `Range.getClientRects()` or `getBoundingClientRect()` call. One navigation
    // reads the current caret's box, the target block's line boxes and the target line's caret box, plus a bounded
    // number of retries when a line has no eligible caret: 96 is far past the ~6 a successful vertical move costs and
    // still bounds the pathological case, which is what makes the exhaustion path reachable in a test.
    maxNavigationGeometryQueries: 96,
    // A candidate is one caret destination the navigation examined through the bridge - a hit-test result or a line
    // endpoint it tried. A successful move accepts the first or second candidate; 48 bounds the search along a line
    // without letting a keypress turn into a per-character scan of a long document.
    maxNavigationCandidates: 48,
    // The UTF-16 code units of projected text one word navigation may concatenate and segment. A 20 000-character
    // paragraph is above this figure, so word navigation in it is refused by name rather than costing a full-document
    // segmentation on every Ctrl+Right; the Playground's 5 000-character measurement case sits inside it.
    maxNavigationTextChars: 8_192,
    // The projected nodes or engine cursor steps one navigation may traverse for structural or document-boundary
    // discovery. A document inside `maxProjectedNodes` can be walked once by a Ctrl+End, which is the only operation
    // charged against it; visual moves are charged against the two smaller gates instead.
    maxNavigationTraversal: 4_096,
    // WE-M1.4-P.4.2a-R1 (F-P42a-04). One rendered rect costs one comparison against the visual line it joins, plus one
    // more per already-open line its box can still reach, so the grouping pass is bounded at roughly twice the rendered
    // rect count - and the rect count is itself bounded by `maxNavigationTraversal`. Twice that figure is therefore the
    // derived ceiling of the work, not a widened guess: 8 192 for a default of 4 096 rects.
    maxNavigationLineGroupComparisons: 8_192,
    // P.4.2a WP11. Keeping the caret the navigation just moved visible costs one collapsed-range box query, plus one
    // spare for the case where the first read returns an empty box. Scrolling is a presentation nicety rather than a
    // navigation result, so exhausting this gate is not an error: the navigation still succeeded and the scroll is
    // simply skipped and reported.
    maxNavigationScrollQueries: 2,
    // WE-M1.4-P.4.2b WP5. One composition session is one word or one sentence of in-flight composing text; 1 024 UTF-16
    // code units is far past any IME candidate string a user can see in a candidate window, while still bounding what a
    // single retained composition can hold. Exhausting it is reported as typed exhaustion and the composition is
    // terminated, never truncated (directive §8: "Report typed exhaustion rather than silently truncating input").
    maxCompositionTextUnits: 1_024,
    // WE-M1.4-P.4.3 §6. One sample is the seven stage durations plus a handful of scalars for one interaction. 200 is the
    // same window the diagnostic ring uses, because the performance panel answers the same question a diagnostic list does
    // - "what has this session most recently done" - and a measurement needs a window wide enough to report a 95th
    // percentile from without retaining a per-keystroke history of a 100 000-character editing session.
    maxPerformanceSamples: 200,
});

/**
 * The approved upper bound for each gate. A development host may tighten any allowance, and no host may loosen one
 * past this policy boundary; the ceilings are deliberately a small multiple of the reviewed defaults so that a
 * tightened gate is always expressible and a widened one is not.
 */
export const PRESENTATION_CEILINGS: PresentationAllowances = Object.freeze({
    maxImportBytes: 8 * 1024 * 1024,
    maxProjectedNodes: 100_000,
    maxProjectedTextCodeUnits: 4_000_000,
    maxLabelChars: 256,
    maxInspectorChars: 256 * 1024,
    maxDiagnosticRecords: 1_000,
    maxDiagnosticPayloadChars: 2_048,
    maxInteropResponseBytes: 128 * 1024,
    maxBridgeIndexEntries: 100_000,
    maxConversionSteps: 65_536,
    // The ceilings are a small multiple of the reviewed defaults, as they are for every other gate: a development host
    // may tighten a navigation gate, and no host may loosen one past the reviewed policy.
    maxNavigationGeometryQueries: 1_024,
    maxNavigationCandidates: 512,
    maxNavigationTextChars: 65_536,
    maxNavigationTraversal: 65_536,
    // The same derivation as the default: twice the traversal ceiling, so the gate stays proportional to the rect
    // enumeration it bounds rather than becoming an independent policy knob.
    maxNavigationLineGroupComparisons: 131_072,
    maxNavigationScrollQueries: 32,
    // WE-M1.4-P.4.2b WP5: sixteen times the reviewed default. A development host may tighten the gate to make the
    // exhaustion path easy to reach; no host may retain an unbounded composing string.
    maxCompositionTextUnits: 16_384,
    // WE-M1.4-P.4.3 §6: five times the reviewed window, the same multiple the diagnostic window's ceiling uses. A
    // development host may tighten it to make the drop path easy to reach; no host may retain an unbounded sample history.
    maxPerformanceSamples: 1_000,
});

/**
 * CP0 C03: the smallest interop response budget this layer supports.
 *
 * Every response this layer publishes has a fixed part - the discriminator, the wrapper field that carries the payload,
 * the scalar counters and the widest each bounded field is allowed to be - and a budget smaller than that fixed part
 * cannot be honoured at all: the only honest answer to a request for a response that cannot fit is no response, which
 * is worse for a developer than a refusal that says so. Below this figure a configuration is therefore rejected rather
 * than narrowed. `playground/tests/response-budget.test.ts` measures the fixed part of every published envelope and
 * proves it sits inside this figure, which is what makes 4 KiB a supported minimum rather than an arbitrary one.
 */
export const MIN_INTEROP_RESPONSE_BYTES = 4 * 1024;

/**
 * CP0 C01: the records this module resolved.
 *
 * `Object.isFrozen` only says that no property can be added, deleted or redefined. It does not say that the value behind
 * a property is stable: a frozen object may hold an accessor whose closure returns a different number on every read, and
 * such an object would pass any structural or range inspection while its effective gates quietly moved underneath the
 * layers that share it. Provenance is therefore tracked privately, and only a record this module built from captured
 * scalar values may be reused by identity.
 */
const RESOLVED_RECORDS = new WeakSet<object>();

function frozenRecord(values: Map<string, number>): PresentationAllowances {
    // Built key-by-key from the allowance inventory so the returned object is structurally complete, then frozen:
    // the caller owns a record nothing else can write through. Registration is what makes the record reusable, so a
    // caller cannot obtain the fast path by constructing an object that merely looks resolved.
    const record: Record<keyof PresentationAllowances, number> = {} as Record<keyof PresentationAllowances, number>;
    for (const key of PRESENTATION_ALLOWANCE_KEYS) {
        record[key] = values.get(key as string) as number;
    }
    const frozen = Object.freeze(record);
    RESOLVED_RECORDS.add(frozen);
    return frozen;
}

/**
 * True when `candidate` is a record this module resolved: owned, frozen, structurally complete and inside every
 * approved ceiling by construction. Such a record needs no copying, which is what lets the session hand one object
 * to the renderer and the diagnostic collector and have all three layers enforce the same gates through the same
 * reference.
 *
 * An externally supplied frozen object is not one, however complete and however well-behaved it looks.
 */
function isResolvedRecord(candidate: unknown): candidate is PresentationAllowances {
    return typeof candidate === 'object' && candidate !== null && RESOLVED_RECORDS.has(candidate);
}

/**
 * Resolve a caller-supplied allowance record against the reviewed defaults and ceilings.
 *
 * The returned record is always an object owned by the caller and frozen: it is never the defaults, and never a
 * reference another layer can write through. A non-integer, zero or negative value is a configuration fault and is
 * reported rather than replaced by a default, which mirrors how the engine treats an out-of-range allowance in
 * `settings.invalid`. An override above an approved ceiling is likewise a configuration fault; the effective value is
 * clamped to the ceiling so the fault is visible without a widened gate ever taking effect.
 *
 * A record this layer already resolved is returned as-is, so re-resolving the session's own record is a no-op and the
 * session, renderer and collector can share one effective record by reference. "This layer resolved it" is provenance,
 * not shape (CP0 C01): an external record is always rebuilt from values captured once, so the object a caller hands in
 * can never become the effective record the other layers share.
 */
export function allowancesOf(overrides: Partial<PresentationAllowances> | null | undefined): {
    allowances: PresentationAllowances;
    faults: string[];
} {
    if (isResolvedRecord(overrides)) {
        return { allowances: overrides as PresentationAllowances, faults: [] };
    }

    const values = new Map<string, number>();
    for (const key of PRESENTATION_ALLOWANCE_KEYS) {
        values.set(key as string, DEFAULT_ALLOWANCES[key]);
    }

    const faults: string[] = [];

    if (overrides === null || overrides === undefined) {
        return { allowances: frozenRecord(values), faults };
    }

    // CP0 C01: each accepted key is read exactly once, and the value that is validated is the value that is consumed.
    // A record whose properties are accessors is therefore sampled rather than interrogated repeatedly, and an accessor
    // that throws - or a record whose key list itself throws - becomes a configuration fault instead of an exception
    // escaping the resolver, which is how the browser configuration contract reports every other malformed override.
    let names: string[];
    try {
        names = Object.keys(overrides);
    } catch {
        faults.push('the supplied presentation allowance record could not be read');
        names = [];
    }

    for (const name of names) {
        if (!PRESENTATION_ALLOWANCE_KEYS.includes(name as keyof PresentationAllowances)) {
            faults.push('unrecognised presentation allowance ' + name);
            continue;
        }

        const key = name as keyof PresentationAllowances;
        let value: unknown;
        try {
            value = overrides[key];
        } catch {
            faults.push('the presentation allowance ' + name + ' could not be read');
            continue;
        }
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
            faults.push('the presentation allowance ' + name + ' must be a positive safe integer');
            continue;
        }

        const ceiling = PRESENTATION_CEILINGS[key];
        if (value > ceiling) {
            faults.push(
                'the presentation allowance ' + name + ' may not exceed the approved presentation ceiling ' + ceiling,
            );
            values.set(name, ceiling);
            continue;
        }

        // CP0 C03: the interop response budget has a supported floor as well as a ceiling. A budget below it cannot
        // carry the fixed part of any published response, so the configuration is reported and the effective budget is
        // raised to the minimum - the fault is visible, and no unsupportable gate takes effect.
        if (name === 'maxInteropResponseBytes' && value < MIN_INTEROP_RESPONSE_BYTES) {
            faults.push(
                'the interop response budget may not be below the supported minimum ' + MIN_INTEROP_RESPONSE_BYTES,
            );
            values.set(name, MIN_INTEROP_RESPONSE_BYTES);
            continue;
        }

        values.set(name, value);
    }

    return { allowances: frozenRecord(values), faults };
}

/** UTF-8 encoded byte length of a string, used by the F07.1 gate before any parsing happens. */
export function utf8Length(text: string): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);

        if (unit < 0x80) {
            bytes += 1;
        } else if (unit < 0x800) {
            bytes += 2;
        } else if (unit >= 0xd800 && unit <= 0xdbff) {
            // A surrogate pair is four bytes; skip the trailing low surrogate.
            if (index + 1 < text.length && text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) {
                index += 1;
            }
            bytes += 4;
        } else {
            bytes += 3;
        }
    }

    return bytes;
}

/**
 * R1 F06.1: the size a value will actually occupy on the interop wire.
 *
 * A character count is not a sufficient measure here. The host serializes a browser-to-host response as JSON, and its
 * encoder renders the markup characters `<`, `>`, `&` and `'`, every non-ASCII character, and every control character
 * without a short form as six-byte `\uXXXX` escapes, while a quote or a backslash keeps a two-byte JSON escape. A
 * payload of markup or non-ASCII text can therefore cost six times its character count before it ever reaches the
 * transport. This walks the value the way a JSON serializer does and returns the resulting byte count, so the aggregate
 * response budget is measured against what is actually sent rather than against what was authored.
 */
export function serializedBytes(value: unknown): number {
    return measureBytes(value, escapeBytes);
}

/** WE-M1.6-A (WP2): the size a value will occupy when the host encodes it on its way out. */
export function hostSerializedBytes(value: unknown): number {
    return measureBytes(value, hostEscapeBytes);
}

function measureBytes(value: unknown, stringBytes: (text: string) => number): number {
    if (value === null || value === undefined || typeof value === 'function' || typeof value === 'symbol') {
        return value === null ? 4 : 0;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? utf8Length(String(value)) : 4;
    }
    if (typeof value === 'boolean') {
        return value ? 4 : 5;
    }
    if (typeof value === 'string') {
        return 2 + stringBytes(value);
    }

    if (Array.isArray(value)) {
        let bytes = 2;
        for (let index = 0; index < value.length; index += 1) {
            if (index > 0) {
                bytes += 1;
            }
            bytes += measureBytes(value[index], stringBytes);
        }
        return bytes;
    }

    let bytes = 2;
    let members = 0;
    for (const key of Object.keys(value as object)) {
        const member = (value as Record<string, unknown>)[key];
        if (member === undefined || typeof member === 'function' || typeof member === 'symbol') {
            continue;
        }
        if (members > 0) {
            bytes += 1;
        }
        bytes += 2 + stringBytes(key) + 1 + measureBytes(member, stringBytes);
        members += 1;
    }
    return bytes;
}


/**
 * The bytes one string costs once JSON encoding and host escaping are applied, excluding its delimiting quotes.
 *
 * The host serializes with a JSON encoder that renders every character outside the JSON-safe ASCII range as a
 * six-byte `\uXXXX` escape - the markup characters `<`, `>`, `&` and `'`, every control character that has no short
 * form, and every non-ASCII character - while a quote and a backslash keep their two-byte JSON escape. That expansion
 * is the reason a character count is not an acceptable measure for an interop response, so it is modelled here rather
 * than approximated.
 */
function escapeBytes(text: string): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        bytes += escapeByteFor(text.charCodeAt(index));
    }

    return bytes;
}

/**
 * The bytes one UTF-16 code unit costs once JSON encoding and host escaping are applied.
 *
 * Exported because a caller that has to cut a long text field to a byte budget needs the same per-unit price the
 * whole-value measure uses; without it, a cut made on character counts would be wrong for exactly the payloads the
 * budget exists for. A surrogate pair costs twelve bytes, one half at a time.
 */
export function escapeByteFor(unit: number): number {
    if (unit === 0x22 || unit === 0x5c) {
        // A quote or a backslash keeps its JSON escape and gains the host escape: two bytes for one character.
        return 2;
    }
    if (unit === 0x08 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d) {
        // The five control characters JSON gives a short form.
        return 2;
    }
    if (unit < 0x20 || unit === 0x26 || unit === 0x27 || unit === 0x3c || unit === 0x3e || unit >= 0x80) {
        // Everything else the encoder escapes: six bytes for one code unit.
        return 6;
    }
    return 1;
}

/**
 * WE-M1.6-A (WP2): the bytes one UTF-16 code unit costs under the encoder the host uses when it sends.
 *
 * The R1 measure above models a response the host writes out of a browser-supplied value, where a quote keeps its
 * two-byte JSON escape. A document chunk travels the other way: the host encodes the argument itself, and the host's
 * encoder renders a quote as a six-byte `\u0022` escape rather than a two-byte `\"`, and expands U+007F, U+2028 and
 * U+2029 as well. A chunk plan built on the R1 cost therefore under-charges a quote-heavy document by four bytes per
 * quote, and the live Blazor host measures exactly that. Chunk capacity is derived from the encoder that will actually
 * carry the bytes, which is the tighter of the two and can never widen a transport.
 */
export function hostEscapeByteFor(unit: number): number {
    if (unit === 0x5c) {
        // The host's encoder keeps the backslash's two-byte JSON escape.
        return 2;
    }
    if (unit === 0x08 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d) {
        return 2;
    }
    if (unit < 0x20 || unit === 0x22 || unit === 0x26 || unit === 0x27 || unit === 0x3c || unit === 0x3e
        || unit === 0x7f || unit === 0x2028 || unit === 0x2029 || unit >= 0x80) {
        // The quote joins the set the encoder renders as a six-byte escape.
        return 6;
    }
    return 1;
}

/** The bytes one string costs under the host's sending encoder, excluding its delimiting quotes. */
function hostEscapeBytes(text: string): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        bytes += hostEscapeByteFor(text.charCodeAt(index));
    }

    return bytes;
}

/**
 * R1 F06.1: a surrogate-safe text cap that reports the cut rather than hiding it.
 *
 * Diagnostic text is bounded field by field before it is aggregated, so a long path or a long authored excerpt can
 * never consume the whole response budget on its own.
 */
export function capText(text: string, maxChars: number): { text: string; truncated: boolean } {
    const limit = Number.isSafeInteger(maxChars) && maxChars > 0 ? maxChars : 0;
    if (text.length <= limit) {
        return { text, truncated: false };
    }

    let cut = limit;
    const last = text.charCodeAt(cut - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
        cut -= 1;
    }

    return { text: text.slice(0, cut), truncated: true };
}

// ---------------------------------------------------------------------------
// WE-M1.6-A (WP2, WP3, WP4): the document-transfer allowance family.
//
// CP0 §6.2 introduces a second, separate family for moving a whole document across the interop transport. It is
// deliberately *not* added to `PresentationAllowances`: the presentation family is accepted, its ceilings are
// reviewed, and widening any of them to accommodate a document transfer would change what the accepted Playground
// gates permit. A new family with its own resolver, its own ceilings and its own provenance record keeps the accepted
// family exactly as it is while still bounding the new resource class.
//
// What is *not* in this family is the per-message size. A chunk message's bound is derived at runtime from the
// serialized protocol envelope and the `maxInteropResponseBytes` value actually in force (HostIntegrationContract §6.4),
// never from a fixed raw payload size, so there is no knob here that could be set to widen the transport.

export interface TransferAllowances {
    /**
     * WP3: the largest canonical document an *ordinary* export may hand back.
     *
     * An ordinary export is a persistence step, so it is bounded by what the same host configuration can put back
     * through its own import gate - see `ordinaryExportBytes` below, which takes the smaller of this figure and the
     * effective `maxImportBytes`. A document above it is not lost: it goes down the recovery path instead.
     */
    readonly maxDocumentExportBytes: number;
    /**
     * WP2: the largest number of chunks one transfer may carry.
     *
     * The aggregate byte bound alone does not bound the *number* of messages a transfer can generate, and a message
     * count is a resource: each one is a host round trip and a retained buffer slot. The ceiling is the chunk count a
     * ceiling-sized document at the smallest supported response budget would need, so the gate is a derivation of the
     * other two bounds rather than an independent policy knob.
     */
    readonly maxTransferChunks: number;
    /**
     * WP4: the number of operation receipts one adapter retains.
     *
     * A receipt is what lets an interrupted operation be reconciled by its exact identity, so the ledger has to outlive
     * the operation that produced it - but it cannot grow with the length of an editing session. An evicted receipt is
     * an unknown outcome, never an invented success or refusal.
     */
    readonly maxOperationReceipts: number;
}

export const TRANSFER_ALLOWANCE_KEYS: readonly (keyof TransferAllowances)[] = Object.freeze([
    'maxDocumentExportBytes',
    'maxTransferChunks',
    'maxOperationReceipts',
]);

export const DEFAULT_TRANSFER_ALLOWANCES: TransferAllowances = Object.freeze({
    // The same order of magnitude the import gate uses, because an ordinary export is the mirror image of an import
    // under the same host configuration. The effective bound is the smaller of the two, so this default can never
    // permit an export the same host could not re-import.
    maxDocumentExportBytes: 2 * 1024 * 1024,
    // A default-sized chunk message at the default 64 KiB budget carries roughly 65 KiB of canonical text, so a 2 MiB
    // document needs about 32 chunks. 4 096 leaves an enormous margin for a tightened response budget while still
    // bounding the message count a single transfer can generate.
    maxTransferChunks: 4_096,
    // Sixty-four recent operations is far past anything a person can have started and not yet reconciled, and a receipt
    // is a handful of scalars, so the window costs nothing while remaining wide enough to answer "what became of the
    // operation I was interrupted in".
    maxOperationReceipts: 64,
});

export const TRANSFER_CEILINGS: TransferAllowances = Object.freeze({
    // Four times the reviewed default, the same multiple the import gate's ceiling uses: a development host may tighten
    // the ordinary export bound, and no host may raise it past the reviewed policy.
    maxDocumentExportBytes: 8 * 1024 * 1024,
    // Sixteen times the reviewed default, which is the count a ceiling-sized document needs at the smallest supported
    // response budget (8 MiB of text at roughly 500 bytes a message). Above that a transfer is not a tightened policy,
    // it is a different transport contract.
    maxTransferChunks: 65_536,
    maxOperationReceipts: 1_024,
});

/**
 * The provenance record for this family, kept separate from the presentation family's.
 *
 * The rule CP0 C01 established for presentation allowances applies unchanged here: `Object.isFrozen` says nothing about
 * whether a property's value is stable, so only a record this module built from captured scalar values may be reused
 * by identity.
 */
const RESOLVED_TRANSFER_RECORDS = new WeakSet<object>();

function frozenTransferRecord(values: Map<string, number>): TransferAllowances {
    const record: Record<keyof TransferAllowances, number> = {} as Record<keyof TransferAllowances, number>;
    for (const key of TRANSFER_ALLOWANCE_KEYS) {
        record[key] = values.get(key as string) as number;
    }
    const frozen = Object.freeze(record);
    RESOLVED_TRANSFER_RECORDS.add(frozen);
    return frozen;
}

/**
 * Resolve a caller-supplied transfer allowance record against the reviewed defaults and ceilings.
 *
 * The rules are the presentation resolver's, unchanged: a fresh frozen record owned by the caller, a non-integer or
 * non-positive value reported as a configuration fault rather than replaced by a default, an override above an approved
 * ceiling clamped to that ceiling with the fault still visible, and a record this module already resolved returned as-is
 * so the adapter, the transfer and the ledger can share one effective record by reference.
 */
export function transferAllowancesOf(overrides: Partial<TransferAllowances> | null | undefined): {
    allowances: TransferAllowances;
    faults: string[];
} {
    if (RESOLVED_TRANSFER_RECORDS.has(overrides as object)) {
        return { allowances: overrides as TransferAllowances, faults: [] };
    }

    const values = new Map<string, number>();
    for (const key of TRANSFER_ALLOWANCE_KEYS) {
        values.set(key as string, DEFAULT_TRANSFER_ALLOWANCES[key]);
    }

    const faults: string[] = [];

    if (overrides === null || overrides === undefined) {
        return { allowances: frozenTransferRecord(values), faults };
    }

    let names: string[];
    try {
        names = Object.keys(overrides);
    } catch {
        faults.push('the supplied transfer allowance record could not be read');
        names = [];
    }

    for (const name of names) {
        if (!TRANSFER_ALLOWANCE_KEYS.includes(name as keyof TransferAllowances)) {
            faults.push('unrecognised transfer allowance ' + name);
            continue;
        }

        const key = name as keyof TransferAllowances;
        let value: unknown;
        try {
            value = overrides[key];
        } catch {
            faults.push('the transfer allowance ' + name + ' could not be read');
            continue;
        }
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
            faults.push('the transfer allowance ' + name + ' must be a positive safe integer');
            continue;
        }

        const ceiling = TRANSFER_CEILINGS[key];
        if (value > ceiling) {
            faults.push(
                'the transfer allowance ' + name + ' may not exceed the approved transfer ceiling ' + ceiling,
            );
            values.set(name, ceiling);
            continue;
        }

        values.set(name, value);
    }

    return { allowances: frozenTransferRecord(values), faults };
}

/**
 * WP3: the bound an *ordinary* export must satisfy.
 *
 * "An ordinary export must not exceed the effective re-import allowance of the same host configuration" is a rule about
 * two gates agreeing, so it is computed rather than configured: the ordinary export bound is the smaller of the export
 * allowance and the import allowance actually in force. A host that tightens its import gate therefore tightens its
 * ordinary export bound with it, and no configuration can produce an export the same host could not put back.
 */
export function ordinaryExportBytes(presentation: PresentationAllowances,
    transfer: TransferAllowances): number {
    return Math.min(transfer.maxDocumentExportBytes, presentation.maxImportBytes);
}
