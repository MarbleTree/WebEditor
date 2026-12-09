// WE-M1.4-P.1 (WP3): link classification under the inert-affordance policy (amendment F06).
//
// The P.0 review superseded the original anchor policy: for the whole Playground milestone a link is an inert visual
// affordance, so no anchor element with navigation behaviour is created at all and no editing interaction can navigate
// through an authored link. The scheme allow-list is retained only to decide how a link is *presented*, which is why
// nothing here produces a navigable target.

export const LINK_CLASSIFICATION = {
    /** A scheme the presentation layer recognizes; shown with a link affordance, still inert. */
    recognized: 'recognized',
    /** Anything else, including a value that fails to parse; shown as plain text with a deferred affordance. */
    unrecognized: 'unrecognized',
} as const;

/**
 * Classify an authored `href` for presentation only.
 *
 * The rule is deliberately conservative: a value is recognized only when it is a `#`-fragment or an explicit `https:`
 * URL. `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `about:`, protocol-relative values, bare scheme-less values
 * and anything containing a control character or whitespace are unrecognized. The fixture `refuse-unsafe-url.json` is
 * the canonical boundary's own version of this concern; this layer does not rely on it, because a document may legitimately
 * carry a URL the canonical validator accepts and the presentation layer still must not make navigable.
 */
export function classifyHref(href: string): string {
    if (typeof href !== 'string' || href.length === 0) {
        return LINK_CLASSIFICATION.unrecognized;
    }

    for (let index = 0; index < href.length; index += 1) {
        const unit = href.charCodeAt(index);
        // Control characters and spaces cannot appear in a value the presentation layer will label.
        if (unit <= 0x20 || unit === 0x7f) {
            return LINK_CLASSIFICATION.unrecognized;
        }
    }

    if (href.startsWith('#')) {
        return LINK_CLASSIFICATION.recognized;
    }

    if (href.startsWith('https://')) {
        return LINK_CLASSIFICATION.recognized;
    }

    return LINK_CLASSIFICATION.unrecognized;
}

/**
 * Build the inert affordance for a recognized link.
 *
 * The authored href is never written into the DOM. The element carries only a fixed marker so the affordance is
 * visible and inspectable, and the authored value is not reproduced anywhere a browser could act on it.
 */
export function applyInertLinkAffordance(element: HTMLElement, classification: string): void {
    element.setAttribute('data-we-link', classification);
}
