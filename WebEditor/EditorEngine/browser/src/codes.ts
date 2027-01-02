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
// `domMutationRecovered`, `reentrant`, `checkpointReadOnly`) were deliberately absent rather than pre-declared,
// because an unused code in a published vocabulary implies behaviour that does not exist. P.3 declares exactly the
// subset its editing, formatting and clipboard paths emit; `checkpointReadOnly` stays absent because no read-only
// checkpoint is reachable through the Playground projection, while `reentrant` is declared because P.3 keeps the code
// and re-qualifies it: the generation-qualified intent slot (F-P3-02) decides that a secondary event duplicates an
// intent already dispatched, rather than a boolean guard suppressing events by classification.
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
    // P.3: a `beforeinput` whose `inputType` is outside the reviewed matrix (contract §3.1, last row). Recorded so a
    // new browser behaviour cannot become an unreviewed mutation path.
    'inputTypeUnknown',
    // P.3: a recognized editing intent with no accepted single-command representation - line- and word-granular
    // deletion, Enter over a selection, an empty clipboard payload at a paragraph edge (contract §3.1, §4).
    'intentUnsupported',
    // P.3: a toolbar or browser path targeting one of the 11 deferred mark kinds, refused before any dispatch so the
    // engine's own `transaction.markInvalid` stays the backstop rather than the primary path (contract §4).
    'markUnsupported',
    // P.3: a native browser undo/redo request, on the `keydown` and `beforeinput` paths alike (contract §3.1, §3.8).
    'historyUnsupported',
    // P.3: IME composition detected on `compositionstart`, or on any input path reporting `isComposing`. The document
    // is left unchanged and the projection is recovered (contract §3.7).
    'compositionUnsupported',
    // P.3: a clipboard payload with no plain-text representation - HTML without plain text, an image or file entry, or
    // selected content containing an occurrence the plain-text policy cannot render (contract §3.6, §8).
    'clipboardFormatUnsupported',
    // P.3: a paste whose text contains a line break. Canonical text never contains a newline, so a multiline paste has
    // no single accepted command representation (contract C-03).
    'clipboardMultilineUnsupported',
    // P.3: `mapSelection` or `mapPosition` returned `unmappable` for an applied result. The applied canonical result is
    // kept, the unavailable selection is cleared, and no caret is fabricated or relocated (contract §6, last row).
    'selectionUnmappable',
    // P.3: a browser selection with an endpoint outside the projection, or straddling its boundary, found at the F-P3-01
    // ownership gate. It never authorizes a document mutation (directive §2.1).
    'selectionOutsideProjection',
    // P.3: an unexpected DOM mutation or a non-cancelable native input, recovered by re-projecting the accepted
    // canonical snapshot. The DOM content is never adopted (contract §3.2, §3.9; directive §9.3).
    'domMutationRecovered',
    // P.3: an applied canonical result whose projection was refused. The accepted result is kept and displayed state
    // is explicitly distinguished from it; editing enters the safe non-editable state until a projection recovers
    // (directive §3.3, §9.3). Nothing is silently rolled back to reach that state.
    'projectionFailed',
    // P.3-R1 (F-P3-08): the session's editing authorization is off, so the central transaction dispatcher refuses before
    // the engine is reached. Distinct from `projectionFailed`, which is the suspended state a projection failure puts
    // the session in (directive §3.2, contract §22.6).
    'editingDisabled',
    // P.3: a secondary event for an intent the session already dispatched, identified by the generation-qualified
    // intent slot rather than by a boolean guard (contract §2, §3.2; directive §9.4). `checkpointReadOnly` stays
    // absent: no read-only checkpoint is reachable through the Playground projection, so no path emits it.
    'reentrant',
    // P.4.2a: a browser geometry capability the navigation contract needs is absent - no caret hit-test entry point,
    // or no `Intl.Segmenter` for the word-granularity policy this milestone selected (directive §4, §9). The navigation
    // is refused by name; no logical-offset approximation is substituted for it.
    'navigationCapabilityUnavailable',
    // P.4.2a: a visual line was found but no eligible caret destination on it passed the coordinate bridge - the line
    // belongs to an unsupported or read-only structural projection, or every candidate resolves to an invalid canonical
    // boundary (directive §6.2). The adjacent-block policy is followed a bounded number of times and then reported;
    // nothing is silently relocated to an unrelated document position.
    'navigationLineUnavailable',
    // P.4.2a: a navigation allowance was exhausted - geometry queries, candidate caret positions, inspected text or
    // structural traversal (directive §12). Canonical content and the prior selection are untouched, and the refusal
    // names the gate that was hit.
    'navigationBudgetExceeded',
    // P.4.2a: the first or last eligible caret destination of the active story could not be established through the
    // published engine cursor within the traversal allowance (directive §10). Reported rather than answered by inventing
    // a new canonical traversal contract.
    'navigationBoundaryUnresolved',
    // WE-M1.4-P.4.2a-R1 (F-P42a-01): the caret the navigation was asked to move from could not be associated with a
    // visual line of the block that owns it - its measured box reaches none of that block's rendered lines. The
    // navigation is refused by name. It is *not* `navigationLineUnavailable`, which says a line was found but no
    // eligible caret on it: here no source line was found at all, and answering that by picking the block's first or
    // last line would move the caret to a place the user was not looking at.
    'navigationSourceLineUnavailable',
    // WE-M1.4-P.4.2a-R1 (F-P42a-05): the browser was asked for a validated selection pair and the write did not throw,
    // but reading the native selection back shows endpoints that do not name the intended selection. The proposed
    // selection is therefore not published as authoritative. It is distinct from `positionUnmappable`, which says the
    // browser refused the write outright: here the write appeared to succeed and only the independent readback proves
    // otherwise. Compatibility: a host that only reads `ok` sees the same refusal it always did; a host that switches on
    // the code gains a third restoration-failure name alongside `positionUnmappable` and `selectionStale`.
    'selectionRestoreUnverified',
    // WE-M1.4-P.4.2b: a canonical editing request arrived while a composition session was active, so it was refused
    // rather than dispatched against a projection the browser was still writing into. Composition-owned gestures are
    // answered by the composition session; nothing else may mutate the document until it terminates
    // (composition contract §6 and §10).
    'compositionActive',
    // WE-M1.4-P.4.2b: a composition event named a control this session does not own - a foreign contenteditable, another
    // editor instance, or a node outside the addressable projection. It neither starts nor modifies the active
    // composition session (composition contract §4).
    'compositionOwnershipLost',
    // WE-M1.4-P.4.2b: the temporary composition text exceeded the presentation allowance. The composition is terminated
    // and nothing is published; the text is never silently truncated (composition contract §12, directive §8).
    'compositionBudgetExceeded',
    // WE-M1.4-P.4.2b: a composition reached its terminal event but the commit could not be completed - the captured
    // selection no longer qualified, the generations were superseded, or the canonical transaction refused. No partial
    // content is published and the original selection is not deleted (composition contract §8 and §10).
    'compositionCommitRefused',
    // WE-M1.4-P.4.2b: a composition session reached its terminal event and committed through exactly one canonical
    // transaction - `insertText` over a caret, `replaceSelection` over a selection - with the resulting selection restored
    // and verified (composition contract §8).
    'compositionCommitted',
    // WE-M1.4-P.4.2b: the composition session was cancelled - Escape, an empty canceled composition, focus loss,
    // document or projection replacement, editing being switched off, or session disposal. The document is unchanged and
    // the selection the user had before composing is restored (composition contract §10 and §13).
    'compositionCancelled',
    // WE-M1.5-B: the session-level history codes. These name what the session's own undo/redo dispatch did, and they are
    // deliberately distinct from `historyUnsupported` above, which is P.3's refusal of the *native browser* undo history
    // and stays exactly as it was (directive §4: the session does not use native undo).
    // The state the history held was restored, the projection rebuilt from it, and the stored selection re-established.
    'historyRestored',
    // The branch held no entry to restore, or this session had no document in force so its history held no state at all.
    'historyNoEntry',
    // An entry existed but the state it names is no longer retained - the branch was severed by retention pressure - so
    // there is nothing to restore and the history reports why rather than restoring a partial result.
    'historyUnavailable',
    // The history refused the restoration: a guard this session supplied did not match the activation it holds, a stored
    // selection was not qualified by the state it names, or the history itself was unusable. Nothing about the session
    // changed (H-46).
    'historyRefused',
    // The branch moved but the restored state is the one already in force, so no snapshot was adopted and the document is
    // unchanged. The history still consumed the entry; this session reports the fact rather than inventing a change.
    'historyNoChange',
    // WE-M1.6-A (WP4): a document replacement whose expected change token no longer names the state this session has
    // in force. The caller was authorized against a state that has since moved, so the replacement is refused rather
    // than committed over a document the caller never saw. Nothing about the session changes (HostIntegrationContract
    // §4.1, ImplementationPlan A-4).
    'staleExpectedToken',
    // WE-M1.6-A (WP4): a Load or New Document whose payload is byte-identical to the document already in force, refused
    // because replacing a document with itself would silently discard the unsaved edits the person has made to it. The
    // comparison is of the payload that established the current state, so an edit that happens to reproduce the original
    // bytes is still reported as the same document (ImplementationPlan A-4).
    'identicalReplacement',
    // WE-M1.6-A-R1 (F-A01): a replacement of a document that is in force, supplied without any expected change token at
    // all. The accepted C02 contract makes the token mandatory once a document exists — "the host asked for a replacement
    // of the document it saw" is only meaningful when the host said which document it saw — so a null or empty token is a
    // refusal rather than a bypass of the protection (HostIntegrationContract §4.2, CP0-R1 targeted closure C02).
    'replacementUnauthorized',
    // WE-M1.6-A-R1 (F-A01): a replacement authorized against the token in force while the browser still holds work the
    // host has never been given — unexported edits, or edits it exported but never persisted. Proceeding would discard
    // that work, so it requires the caller's explicit discard authorization (HostIntegrationContract §4.2, C02).
    'discardUnauthorized',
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
