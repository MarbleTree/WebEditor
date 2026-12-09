// WE-M1.4-P.1 (WP2/WP3): the conservative Playground presentation allowances (amendment F07).
//
// These are Playground resource constraints, not canonical validation rules, and they must never widen an engine
// allowance: the engine's own limit families are applied unchanged, and a document the engine accepts but the Playground
// cannot project is refused at the presentation boundary rather than silently truncated in the canonical document.
//
// Every allowance here is a *gate* checked before the expensive work it bounds, so an oversized document costs a
// byte-length check rather than an allocation.

export interface PresentationAllowances {
    /** F07.1 - encoded import size, checked before any decode or parse. */
    maxImportBytes: number;
    /** F07.2 - DOM nodes one projection may build. */
    maxProjectedNodes: number;
    /** F07.3 - UTF-16 code units of projected text one projection may build. */
    maxProjectedTextCodeUnits: number;
    /** F07.4 - characters in a renderer-owned placeholder label. */
    maxLabelChars: number;
    /** F07.5 - characters of canonical serialized text the JSON inspector may display. */
    maxInspectorChars: number;
    /** F07.6 - diagnostic records retained by one session. */
    maxDiagnosticRecords: number;
    /** F07.7 - characters in one diagnostic record's payload. */
    maxDiagnosticPayloadChars: number;
}

export const DEFAULT_ALLOWANCES: PresentationAllowances = {
    maxImportBytes: 2 * 1024 * 1024,
    maxProjectedNodes: 20_000,
    maxProjectedTextCodeUnits: 1_000_000,
    maxLabelChars: 64,
    // Deliberately conservative: the display is handed to the host as a JS interop message, and a host that escapes
    // quote characters expands a display of this size several times over on the wire. A Playground message large
    // enough to matter is also large enough to break the transport it rides on, so the display bound stays well inside
    // it and the inspector reports the overflow instead of showing more.
    maxInspectorChars: 64 * 1024,
    maxDiagnosticRecords: 200,
    maxDiagnosticPayloadChars: 512,
};

/**
 * A caller-supplied allowance record merged over the defaults. A non-integer, zero or negative value is a
 * configuration fault and is reported rather than replaced by a default, which mirrors how the engine treats an
 * out-of-range allowance in `settings.invalid`.
 */
export function allowancesOf(overrides: Partial<PresentationAllowances> | null): {
    allowances: PresentationAllowances;
    faults: string[];
} {
    const merged: PresentationAllowances = { ...DEFAULT_ALLOWANCES };
    const faults: string[] = [];

    if (overrides === null || overrides === undefined) {
        return { allowances: merged, faults };
    }

    const keys: (keyof PresentationAllowances)[] = [
        'maxImportBytes',
        'maxProjectedNodes',
        'maxProjectedTextCodeUnits',
        'maxLabelChars',
        'maxInspectorChars',
        'maxDiagnosticRecords',
        'maxDiagnosticPayloadChars',
    ];

    for (const key of keys) {
        const value = overrides[key];
        if (value === undefined) {
            continue;
        }
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
            faults.push('the presentation allowance ' + key + ' must be a positive safe integer');
            continue;
        }
        merged[key] = value;
    }

    return { allowances: merged, faults };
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
