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
});

function frozenRecord(values: Map<string, number>): PresentationAllowances {
    // Built key-by-key from the allowance inventory so the returned object is structurally complete, then frozen:
    // the caller owns a record nothing else can write through.
    const record: Record<keyof PresentationAllowances, number> = {} as Record<keyof PresentationAllowances, number>;
    for (const key of PRESENTATION_ALLOWANCE_KEYS) {
        record[key] = values.get(key as string) as number;
    }
    return Object.freeze(record);
}

/**
 * True when `candidate` is already a resolved effective record: frozen, structurally complete, and inside every
 * approved ceiling. Such a record needs no copying, which is what lets the session hand one object to the renderer
 * and the diagnostic collector and have all three layers enforce the same gates through the same reference.
 */
function isResolvedRecord(candidate: unknown): candidate is PresentationAllowances {
    if (typeof candidate !== 'object' || candidate === null || !Object.isFrozen(candidate)) {
        return false;
    }
    const record = candidate as Record<string, unknown>;
    if (Object.keys(record).length !== PRESENTATION_ALLOWANCE_KEYS.length) {
        return false;
    }
    for (const key of PRESENTATION_ALLOWANCE_KEYS) {
        const value = record[key as string];
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > PRESENTATION_CEILINGS[key]) {
            return false;
        }
    }
    return true;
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
 * session, renderer and collector can share one effective record by reference.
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

    for (const name of Object.keys(overrides)) {
        if (!PRESENTATION_ALLOWANCE_KEYS.includes(name as keyof PresentationAllowances)) {
            faults.push('unrecognised presentation allowance ' + name);
            continue;
        }

        const key = name as keyof PresentationAllowances;
        const value = overrides[key];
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
        return 2 + escapeBytes(value);
    }

    if (Array.isArray(value)) {
        let bytes = 2;
        for (let index = 0; index < value.length; index += 1) {
            if (index > 0) {
                bytes += 1;
            }
            bytes += serializedBytes(value[index]);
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
        bytes += 2 + escapeBytes(key) + 1 + serializedBytes(member);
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
