// WE-M1.4-P.1 (WP4): the bounded canonical JSON inspector.
//
// The inspector is a presentation of the session's canonical text, not a second view of the document: it reads the
// same string the export produces. Its only job is to keep that presentation inside the allowance the review set for
// inspector display (allowance F07.5) without ever changing what the session holds.
//
// Overflow is reported, not hidden. A truncated display says so and carries the Playground code, so a developer
// looking at the panel can tell they are seeing a partial view rather than the whole document. The canonical document
// itself is never truncated (amendment F07: refuse oversized presentation work without silently truncating the
// canonical document).

import { PlaygroundCode, codeText } from '../../browser/src/index';

export interface InspectorOutcome {
    ok: boolean;
    /** The text actually shown, always within the display allowance. */
    text: string;
    /** Code units the full canonical serialization has. */
    totalChars: number;
    /** Code units actually shown. */
    shownChars: number;
    /** True when the display is a prefix of the canonical text. */
    truncated: boolean;
    /** The Playground code when the display overflowed, otherwise null. */
    code: PlaygroundCode | null;
}

/**
 * Fit a canonical serialization into the inspector allowance.
 *
 * The cut is moved back off a high surrogate so the shown prefix cannot end inside a surrogate pair, which would
 * otherwise put an unpaired code unit into the page's own text.
 */
export function projectInspectorJson(canonical: string, maxChars: number): InspectorOutcome {
    if (maxChars <= 0) {
        return {
            ok: false,
            text: '',
            totalChars: canonical.length,
            shownChars: 0,
            truncated: canonical.length > 0,
            code: 'inspectorOverflow',
        };
    }

    if (canonical.length <= maxChars) {
        return {
            ok: true,
            text: canonical,
            totalChars: canonical.length,
            shownChars: canonical.length,
            truncated: false,
            code: null,
        };
    }

    let cut = maxChars;
    const last = canonical.charCodeAt(cut - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
        cut -= 1;
    }

    return {
        ok: false,
        text: canonical.substring(0, cut),
        totalChars: canonical.length,
        shownChars: cut,
        truncated: true,
        code: 'inspectorOverflow',
    };
}

/** The published form of an inspector code, so the host can label a refusal without importing two modules. */
export function inspectorCodeText(code: PlaygroundCode): string {
    return codeText(code);
}
