// WE-M1.4-P.1 (WP2): the Playground-layer refusal vocabulary.
//
// These codes are namespaced `playground.*` so they can never be confused with the accepted engine vocabulary
// (`transaction.*`, `selection.*`, `validation.*`, `settings.*`). The engine's codes are never redefined, extended or
// reused here: a developer reading a refusal can tell from the prefix which layer declined the operation
// (InteractionContract §10).
//
// Only the codes a published path can actually produce are listed. The interaction codes the contract enumerates for
// P.2c and P.3 (`inputTypeUnknown`, `intentUnsupported`, `markUnsupported`, `historyUnsupported`,
// `compositionUnsupported`, the two clipboard codes, `selectionUnmappable`, `selectionOutsideProjection`,
// `domMutationRecovered`, `reentrant`, `checkpointReadOnly`) remain deliberately absent rather than pre-declared,
// because an unused code in a published vocabulary implies behaviour that does not exist.
//
// P.2a adds no code of its own: the offset map reports its own typed refusal reasons, because binding them to
// `playground.invalidPosition` is the P.2b bridge's job rather than this module's (plan §4.2, §13). P.2b then adds
// exactly the three coordinate codes its bridge can emit - `positionUnmappable`, `outsideProjection` and `invalidPosition`
// - and no event, selection or editing code is declared ahead of the milestone that emits it.

export const PLAYGROUND_CODES = [
    // A coordinate, node or address bound to a snapshot the session no longer owns (contract §10).
    'snapshotStale',
    // A coordinate naming a superseded projection generation (contract §10; amendment F05).
    'staleGeneration',
    // A projection node whose recorded content no longer matches the live DOM (contract §10).
    'projectionStale',
    // A node stamped by a superseded projection of this session (contract §10).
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
    // P.2b: a DOM or logical coordinate with no equivalent in the other scale - a placeholder, a read-only projection's
    // interior, the inside of an atomic inline, or a grapheme-interior caret. The nearest addressable boundaries are
    // reported as separate fields; nothing is snapped (plan §4.2 CC-10, CC-16).
    'positionUnmappable',
    // P.2b: a node or address outside the addressable projection - a foreign node, a node injected into the projected
    // root, a disconnected current-generation node, or a read-only or non-text-bearing projection (plan §3 PO-03/PO-04,
    // §4.2 CC-11).
    'outsideProjection',
    // P.2b: a coordinate that is not a coordinate at all - a non-integer, negative or out-of-range offset, a missing
    // affinity, an offset inside a surrogate pair, or a child index beyond the projected child count (plan §4.2 CC-01,
    // CC-02, CC-14).
    'invalidPosition',
    // P.2c: a retained canonical selection qualified by a snapshot or projection generation that is no longer current
    // (plan §2.4). The selection is dropped and reported unavailable; no caret is fabricated in its place.
    'selectionStale',
    // P.2c: a navigation key whose semantics the accepted engine and browser capabilities do not establish - up, down,
    // visual Home/End, bidirectional and platform word navigation (plan §5.3). Refused by name rather than approximated
    // with logical offsets.
    'navigationUnsupported',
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
