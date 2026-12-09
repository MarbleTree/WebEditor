// WE-M1.4-P.1 (WP2): the Playground-layer refusal vocabulary.
//
// These codes are namespaced `playground.*` so they can never be confused with the accepted engine vocabulary
// (`transaction.*`, `selection.*`, `validation.*`, `settings.*`). The engine's codes are never redefined, extended or
// reused here: a developer reading a refusal can tell from the prefix which layer declined the operation
// (InteractionContract §10).
//
// Only the codes P.1 can actually produce are listed. The interaction codes the contract enumerates for P.2 and P.3
// (`inputTypeUnknown`, `intentUnsupported`, `markUnsupported`, `historyUnsupported`, `compositionUnsupported`, the two
// clipboard codes, `positionUnmappable`, `selectionUnmappable`, `reentrant`, `outsideProjection`,
// `selectionOutsideProjection`) are deliberately absent rather than pre-declared, because an unused code in a published
// vocabulary implies behaviour that does not exist.

export const PLAYGROUND_CODES = [
    // A coordinate, node or address bound to a snapshot the session no longer owns.
    'snapshotStale',
    // A DOM handle from a superseded projection generation (amendment F05).
    'staleGeneration',
    // A projection node whose recorded content no longer matches the live DOM.
    'projectionStale',
    // A node the session's own projection never created.
    'staleNode',
    // Import input larger than the presentation allowance, checked before any decode or parse (allowance F07.1).
    'oversizeImport',
    // Projection work beyond the node or text allowance, checked before the work is done (allowances F07.2/F07.3).
    'oversizeProjection',
    // Serialized canonical text too large for the inspector display (allowance F07.5).
    'inspectorOverflow',
    // A diagnostic payload longer than the per-record allowance (allowance F07.7).
    'diagnosticPayloadTruncated',
    // The session has been disposed and no longer owns a document.
    'sessionDisposed',
    // A Playground command arrived before the host was attached to a page container.
    'notAttached',
    // A Playground command the published entry does not implement.
    'commandUnknown',
    // A document the canonical boundary refused; the engine's own codes accompany this one.
    'documentRefused',
    // A built-in sample that does not pass the canonical boundary. Samples are shipped only if they load.
    'sampleRefused',
] as const;

export type PlaygroundCode = (typeof PLAYGROUND_CODES)[number];

/** True when a code is the Playground layer's own rather than the engine's. */
export function isPlaygroundCode(code: string): boolean {
    return code.indexOf('playground.') === 0;
}

/** The published form of a code, so a caller never has to remember the namespace. */
export function codeText(code: PlaygroundCode): string {
    return 'playground.' + code;
}
