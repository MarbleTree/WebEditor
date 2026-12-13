# WE-M1.4-P.2c — Native selection and caret navigation: implementation plan

**Status:** **revision 1.2 — architecturally accepted with mandatory amendments, implemented, and corrected by WE-M1.4-P.2c-R1.** Revision
1.0 was the CP0-D planning deliverable: it was submitted for architectural review together with
`WE-M1.4-P.2c-CP0-Completion.md` and implemented nothing, because the CP0 directive is explicit that P.2c
implementation does not begin automatically. That review has since completed: the architect **formally accepted
WE-M1.4-P.2b, WE-M1.4-P.2b-R1 and WE-M1.4-P.2c-CP0** at repository head `ad80cd60afcd3205633e3c744e443023b20a5c88`
and authorized the P.2c implementation, beginning with WP0 (this section) and continuing directly with WP1–WP7.
**§14 records that acceptance and reconciles this plan with A01–A06**; the implementation itself is delivered on the
WE-M1.4-P.2c completion checkpoint and is reported in `WE-M1.4-P.2c-Completion.md`. **Revision 1.2 records that the
authoritative `WE-M1.4-P.2c-R1` directive supersedes the inferred A01–A06 dispositions of §14.2 with six required
corrections R1-01…R1-06, and that §9.2's single-slot memo and §11's PR-06 row are superseded by R1-01's generation-wide
proof.** **Revision 1.3 records that the architect has since formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at head
`b2e1fb942173868792f3f7bfbf372c293416eb20` on Linux CI run 105 (`49079847505`), with all six R1 corrections accepted, TD-68
resolved and no additional P.2 correction milestone required; **§16 records that acceptance and the four findings P.3 planning
must carry.** P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for implementation.
**Date:** 2026-12-15
**Revision:** 1.2
**Entry state:** WE-M1.4-P.2b-R1 implementation `9cbba79cfab106bc8d04c5fbe0d56fe9658ff0b3` (verified by CI run 95
`48936681399`, head `af95552c8b818e85b018f223f4625c1f5028b109`) plus the CP0-A/CP0-B/CP0-C corrections committed as
`fc4252e3023b5678a4ef4dccec5d999a3e031c31`. Repository baseline for this plan: that CP0 commit. **Acceptance head:**
`ad80cd60afcd3205633e3c744e443023b20a5c88`, the CP0 CI transcription commit at which P.2b, P.2b-R1 and P.2c-CP0 were
accepted and this implementation was authorized.
**Pinned upstream:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow
profile `urn:djson:schema:v2:r0.4:profile:m1-flow`.
**Reviewed authorities this plan implements:** `milestones/WE-M1.4-P-InteractionContract.md` §5 bridge rules B-01…B-18,
§6 post-transaction selection policy, §10 refusal vocabulary, §17 the R1 record (reconciled to revision 1.7 by this
plan); `milestones/WE-M1.4-P-RenderingCoverage.md` revision 1.7; `milestones/WE-M1.4-P-VerificationPlan.md` revision
1.7; `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` revision 1.6; `WE-M1.4-P.2-ImplementationPlan.md` revision
1.3; `ENGINE_API.md` revision 1.19 — **the frozen public engine surface. This plan adds no engine API and changes no
engine code.**
**What this plan does add at the engine boundary:** the browser layer's `EngineModule` type (`browser/src/engine.ts`)
currently declares five engine entry points — `loadDocument`, `createSnapshot`, `registerRoot`, `disposeRoot`,
`resolvePosition` — and `isEngineModule()` proves exactly those five. WP2 and WP5 need six more of the **already
published** entry points (`createPosition`, `moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`,
`normalizePosition`). They are already exported by the pinned artifact — verified against the built bundle, which
exports `createPosition`, `moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`, `selectRange`,
`normalizePosition`, `comparePositions` and `resolvePosition` — so the change is **type declarations plus capability
proofs in the browser layer only**. The engine artifact stays byte-identical (§11 PR-01 records the consequence for
the capability-refusal diagnostic).

---

## 0. Scope, gate and non-goals

| Gate | Rule |
|---|---|
| Authorization | Nothing in this plan is authorized until CP0 is accepted. The plan is the object of that review. |
| Editing | **No contenteditable activation. No `insertText`, `deleteSelection` or `replaceSelection` dispatch. No paragraph split or merge. No formatting commands. No clipboard mutation. No IME editing. No history or undo/redo.** The controller is read-only with respect to the document: it may change the *browser Selection* and nothing else. |
| Engine | No canonical engine change of any kind. The engine artifact must remain 389,556 bytes / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. |
| DocumentPlatform | No DJSON or DocumentPlatform change. |
| Production | No production-facing editor integration. The Playground remains development tooling, isolated from default production publication (verified by `test:production-isolation`). |
| Allowances | No new configurable resource allowance, and **`maxConversionSteps` is not raised** (§9). |

The whole design rests on one property of the accepted bridge: it is **total and non-relocating**. Every coordinate
either resolves to a proved logical coordinate or refuses with a code, bounds and `boundScale`; nothing in it snaps,
clamps or guesses. The selection controller inherits that property, which is why "do not silently clamp, normalize or
relocate an unsupported endpoint" is implementable at all.

---

## 1. WP1 — Projection-integrity lifecycle

### 1.1 The mechanism

The accepted CP0-B observer becomes a first-class lifecycle object rather than a bridge-internal detail.

| Element | Behaviour |
|---|---|
| Attachment | The observer is attached **after** the projection-wide index is built and **before** the generation is published, scoped to `{ subtree: true, childList: true, characterData: true, attributes: true }` on the projection root. `observe(root, …)` includes the root itself, so a change to the root's own child list is observed; a change to the root's *parent* list is not, and is covered by the accepted ownership checks instead (§11 PR-04). |
| Authorized rendering | The observer is **stopped for the duration of a replacement render** and re-attached after the replacement index is built. Because the stop/start is synchronous and inside the session's own render path, no authorized DOM write can ever be observed. This is the discriminator: *authorized* means "written while the observer was detached by the session itself"; *unexpected* means "observed while attached". No timestamp, no callback ordering, no renderer stamp is involved. |
| Drain | `takeRecords()` is called synchronously (a) at attach, to discard anything queued during the render window, and (b) at the **start** of every coordinate-sensitive operation — capture, restoration, navigation — and again before each success return, as CP0-B does. Pending records are therefore detected *before* work is done, not after. |
| Invalidation | A non-empty drain sets a sticky, generation-qualified `mutationDetected` flag. From then until the next replacement or disposal, every coordinate-sensitive operation refuses `projectionStale`. Invalidation is conservative: it is never cleared by a later empty drain, and it is never partial. |
| Recovery | The only recovery path is the accepted controlled re-render, which stops the observer, rebuilds the index, and re-attaches. The canonical snapshot is preserved across it (the accepted snapshot-preservation invariant, re-asserted by the CP0-B tests). |
| Release | `stopProjectionObserver()` runs on replacement, on construction refusal, and on `detach()`/`dispose()`. The observer holds no references to snapshots, indexes or engine handles. |

**Never import mutated DOM content into the canonical snapshot.** The direction of data flow is one-way by construction:
the snapshot is engine-owned and read-only, the bridge only *reads* DOM, and the only DOM-derived value the bridge
publishes is a coordinate pair. A mutated DOM text node can therefore change a *refusal*, never a *snapshot*. The
regression is a test, not a code path: mutate a projected text node, assert the refusal, then assert
`snapshot.canonicalText().text` is byte-identical to the pre-mutation value.

### 1.2 Why ordinary selection changes cannot trigger recursive recovery

Programmatic selection APIs (`removeAllRanges`, `setBaseAndExtent`, `addRange`) mutate **no document-tree node**. The
observer's scope is the document tree. Therefore a capture or a restoration produces **zero** mutation records, and the
drain at the start of the next operation finds nothing. The proof is a counted test: perform N restores and N captures,
assert the drained-record total is 0, the recovery count is 0, and the projection generation is unchanged throughout.

### 1.3 Retained verification state

Exactly two pieces of verification state are retained, both bounded and generation-qualified:

1. the observer itself (one per attached generation, released on replacement and disposal);
2. the sticky `mutationDetected` flag (one boolean, reset only by a replacement that re-attaches).

The run-verification memo of §9 is the only additional retained state, and it is a single slot keyed by
(generation, run key). No history, no per-node table, no per-run table.

> **Superseded by R1-01.** The single-slot memo is removed. Retained verification state is now **one integrity proof per
> projection generation** — established during candidate projection preparation, qualified by that generation, and made
> sticky-invalid by any unexpected mutation — plus the offset map the bridge already builds. It is still bounded and
> generation-qualified, and still no duplicate authored text is retained; a single slot could thrash when caret traffic
> alternated between two long runs, which is the case R1-01 requires to be tested.

### 1.4 The long-run limitation, stated honestly

CP0-A's deterministic text comparison costs **O(length of the run being mapped)**, not O(binary-search steps). A
projection may legally contain a single run of up to `maxProjectedTextCodeUnits` = 1,000,000 code units (ceiling
4,000,000). Naively, every caret movement inside such a paragraph would re-read and re-compare a million characters.
That is the cost §9 addresses; it is **not** a conversion-step cost, and raising `maxConversionSteps` would not touch
it.

> **Resolved in direction by R1-01.** Verifying the whole run **once at candidate preparation** and reusing the proof
> makes the per-movement cost independent of run length, so addressable runs exceeding 4 096 UTF-16 units work **within
> the existing projection allowances** — measured at 5 000 and 20 000 units in `browser/tests/bridge.test.ts` and in the
> served Playground. PA-01 (renderer segmentation, §9.4) remains declined.

---

## 2. WP2 — Canonical selection ownership

### 2.1 The value

```ts
interface CanonicalSelection {
	readonly snapshotGeneration: number;   // the accepted session generation counter
	readonly projectionGeneration: number;
	readonly anchor: DocumentPosition;     // engine value: { container, offset, affinity }
	readonly focus: DocumentPosition;
	readonly direction: string;            // SELECTION_DIRECTION: forward | backward | collapsed
	readonly collapsed: boolean;           // logical collapsedness, reported separately
}
```

`DocumentPosition` is the engine's own type (`src/selection/types.ts`), and `direction`/`collapsed` are taken from
`createSelection`'s own result rather than recomputed — the engine keeps anchor and focus exactly as supplied and
reports the two facts separately, which is exactly the "preserve direction" and "logical collapsed state" requirements.
Affinity is carried inside each endpoint, as the engine defines it.

**There is no competing model.** No DOM endpoint is retained: DOM nodes appear only as local variables inside one
capture or one restoration call. No second coordinate space is introduced. The controller stores engine values and
two generation numbers.

### 2.2 Availability

`selection: null` is a legitimate state, with a reason. A caret is **not** fabricated when:

* the projection has no addressable position (empty document, or every text-bearing run refused);
* the native selection's endpoints are outside the projection (§3.4);
* either endpoint fails bridge validation (§3.3);
* the retained selection belongs to a superseded snapshot or projection generation (§2.4).

### 2.3 Lifecycle

| Event | Selection state after |
|---|---|
| `initialize()` | none; controller attached, no listener active until the first projection exists |
| Successful `open()` (new snapshot generation) | **obsolete selection released before the new generation is published**; the new generation starts with no selection. A stale caret must not survive a document change it cannot describe. |
| Successful replacement (same snapshot, new projection generation) | selection released, then re-captured from the live DOM if the browser still reports one and it validates against the new index |
| **Refused** replacement | the current valid selection is **preserved**, together with its generation qualification; the refusal is reported and the projection is unchanged |
| Same-snapshot refresh (re-render authorized by the session, no document change) | selection preserved if the projection generation is unchanged; released and re-captured if it changed |
| Navigation / capture / restoration | selection replaced atomically with the new validated value; on any failure the previous value is untouched |
| `dispose()` | selection cleared, listener removed, observer disconnected, index released |

The refused-replacement row is the one the directive singles out ("refused replacement preserving the current valid
selection"), and it is already the accepted behaviour for construction refusals: the projection and snapshot are
preserved on every refusal, so preserving the selection follows for free.

### 2.4 Never retaining a superseded selection

Every read of the controller re-checks the qualification: if `snapshotGeneration` or `projectionGeneration` differs
from the session's current values, the selection is reported unavailable with `selectionStale` and is dropped. The
check is at the read site, not only at the write site, so a missed invalidation degrades to a refusal rather than to a
wrong caret.

---

## 3. WP3 — Native selection capture

### 3.1 The path

```
window.getSelection()
  → anchorNode / anchorOffset / focusNode / focusOffset          (native, transient)
  → session.nodeOwnershipOf(node) for BOTH endpoints             (editor ownership)
  → bridge.mapDomPosition(node, offset, affinity) for BOTH       (validation)
  → engine.createSelection(snapshot, anchorPos, focusPos)        (canonical value)
  → publish, or refuse without publishing
```

Both endpoints are validated **before** anything is published. A one-endpoint success publishes nothing: the refusal
names the endpoint (`anchor` or `focus`), the operation (`capture`), and carries the bridge's own code, bounds and
`boundScale`.

### 3.2 Interaction coverage

| Interaction | Capture mechanics | Expected outcome |
|---|---|---|
| Mouse click caret placement | `mousedown` then `mouseup` at the same point; native collapsed selection | collapsed canonical caret at the mapped boundary |
| Forward drag | `mousedown` at A, `mouseup` at B with B after A | `direction: 'forward'`, anchor at A, focus at B |
| Backward drag | same, B before A | `direction: 'backward'` — preserved, not reordered |
| Selection across differently formatted runs | endpoints in two runs of the same container | both endpoints map; the engine's own selection spans them |
| Selection across multiple flow containers | endpoints in two paragraphs | authorized where the bridge addresses both containers (§4 coverage table) |
| Empty-paragraph caret placement | click inside an empty projected paragraph | the accepted empty-run coordinate rule; a caret at offset 0 of a zero-length container is legal |
| Unicode-safe placement | click inside/around a supplementary pair, combining mark or ZWJ sequence | grapheme-boundary coordinates only; interior offsets refuse (§3.4) |

### 3.3 Refusal of invalid coordinates

An interior-grapheme click refuses with the bridge's existing vocabulary — `invalidPosition` (bounds = the container's
legal caret range, `boundScale: 'utf16-run-relative'`) or `positionUnmappable` (bounds = the cluster's outer code
positions, `boundScale: 'codepoint-container-relative'`). The controller maps that refusal to a typed interaction
diagnostic and publishes nothing. It does not snap to the nearest boundary. (A caller that *wants* snapping can ask
for it explicitly through `normalizePosition` — that is a separate, opt-in operation, and it is not part of capture.)

### 3.4 Affinity policy for ambiguous native DOM boundaries

The native offset pair `(node, offset)` is ambiguous at boundaries: offset 0 of a text node and the terminal offset of
the preceding node name the same place. The policy must be deterministic, so it is fixed as follows and reviewed as a
whole:

1. **Intent affinity.** The interaction supplies the affinity: a forward drag or a click resolves `downstream`; a
   backward drag resolves `upstream`. This is the browser's own direction, not a guess.
2. **Boundary clamp by legality, not by relocation.** If the intent affinity would name a position outside the
   container's legal range (0…length), the *other* affinity is used — offset 0 resolves `downstream`, offset = length
   resolves `upstream`. This selects which of the two names for the **same** boundary is used; it never moves the
   boundary.
3. **No third rule.** Any case not covered by 1 and 2 is refused rather than resolved. In particular, a native
   endpoint in a non-text-bearing projection node, a placeholder, an affordance, or a node outside the projection
   refuses; it is not re-expressed as a nearby caret.

The policy is published in the InteractionContract (new rule B-19) and asserted by a table test over both endpoints of
every boundary kind in the accepted rendering-coverage matrix.

### 3.5 Selections outside the editor

`nodeOwnershipOf` returns `null` for a node the projection did not create. If either endpoint is such a node, the
selection is **not editor-owned**: the controller publishes nothing, leaves the native selection completely alone, and
native browser behaviour outside the editor is untouched. A selection that straddles the boundary (one endpoint inside,
one outside) is treated the same way — refused as a whole, never truncated to the inside part.

---

## 4. WP4 — Native selection restoration

### 4.1 The path

```
CanonicalSelection (validated against the current generation)
  → bridge.mapLogicalPosition(container, offset, affinity) for BOTH endpoints   (validation first)
  → selection.removeAllRanges()
  → selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
```

`setBaseAndExtent` is the API that preserves direction; `addRange` would impose start-before-end ordering and destroy
backward selections. The complete target is validated **before** `removeAllRanges()` is called, so a failed restoration
leaves the browser's selection exactly as it was.

**Equivalent DOM representations are acceptable.** The bridge's own contract says a logical position may be addressed
through more than one DOM boundary; restoration therefore asserts the *logical* round-trip (re-capture after restore
equals the canonical value) and does **not** require node identity equality.

### 4.2 Failure reporting

A restoration failure produces a typed interaction diagnostic — code `coordinateUnmappable` / `positionUnmappable` /
`invalidPosition` / `projectionStale` / `selectionStale`, with the endpoint (`anchor` | `focus`), the operation
(`restore`), the bridge bounds and `boundScale` — and **no** fabricated selection. The native selection is not changed,
and the canonical selection is not changed.

### 4.3 Ownership of asynchronous `selectionchange` events

The event is dispatched **asynchronously**, after the programmatic change returns. A synchronous boolean guard is
insufficient in both directions: it can be cleared before the delayed self-event arrives (so the self-event is
misread as an external change → recursive capture), and it can still be set when a *later* external change arrives
(so the external change is misread as self-generated → the real change is lost).

The mechanism is a **content-compared ownership token**, one slot, no history:

```ts
{ token: number,                       // monotonic, assigned at the programmatic change
  anchorNode: Node, anchorOffset: number,
  focusNode: Node, focusOffset: number,
  projectionGeneration: number }
```

Handler logic, in order:

| Condition | Classification | Action |
|---|---|---|
| Current native endpoints equal the token's endpoints **and** the token's generation is current | `self-generated` | consume the token (single use), do not capture, do not restore, do not recover |
| Token's generation is not current | `stale-self` | ignore; the event describes a superseded projection |
| Endpoints differ from the token | `external` | run the capture path (§3) |
| No token present | `external` | run the capture path |

Because the comparison is by **content**, a self-generated event that arrives late — after other work has happened — is
still recognised, and an external change that arrives while a token is live is still recognised as external. The
recursion proof is a counted test: drive a restoration, let the delayed events arrive (including after a subsequent
external change), and assert the capture/restore/recovery counters show exactly one capture per intended interaction
and zero recoveries.

---

## 5. WP5 — Keyboard caret navigation

### 5.1 The exact published APIs

| Need | Published API (engine, revision 1.19) | Signature |
|---|---|---|
| Take a position | `createPosition(snapshot, { container, offset, affinity })` → `PositionResult` |
| Prove a position and its caret legality | `resolvePosition(snapshot, position)` → `PositionContextResult` (`context.caret`) |
| Order two positions | `comparePositions(snapshot, first, second)` → `PositionComparisonResult` (−1/0/1) |
| Move the caret | `moveCursor(snapshot, position, direction, { steps })` → `PositionResult`, `direction ∈ MOVE_DIRECTION = { forward, backward }`, `steps` omitted means 1, bounded by `MAX_CURSOR_STEPS = 65536` |
| Snap an interior position (opt-in only) | `normalizePosition(snapshot, position, { direction })` → `NormalizationResult` (reports `snappedDirection`) |
| Build a selection | `createSelection(snapshot, anchor, focus)` → `SelectionResult` (`direction`, `collapsed`) |
| Ordered endpoints | `getSelectionRange(snapshot, selection)` → `RangeResult` |
| Collapse | `collapseSelection(snapshot, selection, target, { affinity })` → `PositionResult`, `target ∈ COLLAPSE_TARGET = { anchor, focus, ordered-start, ordered-end }` |
| Content of a range | `selectRange(snapshot, selection, { maxFragments, maxSpans, maxBoundaries })` — used only by the inspector, never for navigation |

Vocabularies are the engine's own: `POSITION_AFFINITY = { upstream, downstream }`, `SELECTION_DIRECTION = { forward,
backward, collapsed }`, `MOVE_DIRECTION`, `COLLAPSE_TARGET`. Statuses are `ok | invalid | not-found | snapshot-mismatch
| refused | boundary`; faults are the `selection.*` family, notably `selection.cursorNotCaret` (interior grapheme
offset), `selection.cursorBoundary` (caret would leave the document) and `selection.segmenterUnavailable`.

### 5.2 Supported movement semantics (as published, not as invented)

`moveCursor` moves by **extended grapheme clusters (UAX #29) through the native `Intl.Segmenter`**, accepts only a
position already on a caret boundary (an interior offset refuses `selection.cursorNotCaret` rather than snapping),
**crosses container boundaries in story order**, and steps over atomic occurrences as one unit. There is **no** visual
left/right, no line wrapping, no vertical movement and no layout-dependent navigation.

Consequence for the plan: the engine's "forward/backward" is **logical story order**, not visual line order. The
directive's refusal of "approximat[ing] visual-line navigation using logical document offsets" is therefore honoured by
*not implementing* visual navigation at all, and saying so.

### 5.3 Key mapping

| Key | Behaviour |
|---|---|
| ArrowRight with a collapsed caret | `moveCursor(snapshot, caret, 'forward', null)` |
| ArrowLeft with a collapsed caret | `moveCursor(snapshot, caret, 'backward', null)` |
| ArrowRight with a noncollapsed selection | **deterministic collapse**: `collapseSelection(…, 'ordered-end')`, no movement |
| ArrowLeft with a noncollapsed selection | `collapseSelection(…, 'ordered-start')`, no movement |
| Shift+ArrowRight | keep the anchor; `moveCursor` from the **focus**; `createSelection(snapshot, anchor, movedFocus)` — direction preserved |
| Shift+ArrowLeft | same, moving the focus backward |
| Adjacent-run crossing | authorized by the engine; the new logical position is then mapped back to DOM through the bridge. Refused where the bridge cannot address the target container. |
| Flow-container boundary crossing | authorized by the engine "in story order"; refused where the accepted rendering-coverage matrix does not make the target container addressable |
| Document boundary | engine status `boundary` / `selection.cursorBoundary` → typed refusal, native selection unchanged, no mutation |
| Up / Down / visual Home / visual End / bidi / word navigation | **deferred**, with an explicit `navigationUnsupported` refusal naming the key and the reason. No approximation. |

Collapse-then-move is the engine's own `COLLAPSE_TARGET` vocabulary, so "deterministic collapse of an existing
noncollapsed selection" needs no controller-side rule of its own.

### 5.4 What the controller never does

No `document.execCommand`, no `insertText`/`deleteSelection`/`replaceSelection`, no `Range` mutation of the document
tree, no `contenteditable` activation. Keyboard handling changes the browser Selection and nothing else. Deferred keys
are refused, not swallowed silently: the refusal is visible in the inspector.

### 5.5 Prerequisite (browser layer only)

`EngineModule` gains type-only declarations for `createPosition`, `moveCursor`, `createSelection`, `getSelectionRange`
and `collapseSelection`, and `isEngineModule()` proves each as it proves `resolvePosition` today. The browser artifact
changes; the engine artifact does not. The capability-refusal message must name the missing capability, so an old
engine module answers "not the engine this layer was written against: `moveCursor`" rather than a generic refusal
(§11 PR-01).

---

## 6. WP6 — Selection inspector

The existing low-level coordinate probe is retained unchanged. A **new** bounded inspector is added beside it:

| Field | Source |
|---|---|
| availability | controller state + reason |
| anchor / focus logical coordinates | `container` address (path + index, as the bridge already prints it) and code-point offset |
| direction | `SELECTION_DIRECTION` value |
| logical collapsed state | `collapsed` |
| endpoint affinity | each endpoint's `affinity` |
| snapshot / projection generations | the two qualification numbers, plus the session's current values so staleness is visible |
| native capture status | last capture outcome + refusal |
| restoration status | last restoration outcome + refusal |
| refusal code / reason / `boundScale` | the bridge vocabulary, unchanged |
| conversion steps | performed and attempted, per CP0-C item 3 |
| delegated calls | the count of engine calls charged by the operation |

Rules: the bridge refusal vocabulary is reused verbatim; selection-specific diagnostics add only the endpoint and the
operation that failed. Nothing serializes a DOM node, a snapshot, an internal index or an engine handle across interop —
addresses are printed as the bridge already prints them, and every string is bounded by the existing `maxLabelChars` /
`maxInspectorChars` / `maxInteropResponseBytes` gates. **No event history and no selection history** are retained: the
inspector reports the *current* state and the *last* outcome only.

Transport: a new dev-tooling-gated interop route beside the accepted `we-p2b-coordinate-probe` (working name
`we-p2c-selection-inspect`), subject to the same isolation test that keeps the probe out of default production
publication.

---

## 7. WP7 — Real-browser verification strategy

Synthetic coordinate probes remain, but they are not the proof. The proof is real mouse and keyboard interaction with
the served, fingerprinted Playground, driven by Playwright.

| # | Directive case | Mechanism | Where |
|---|---|---|---|
| 1 | click and caret placement | `page.mouse.click(x, y)` over a known glyph, then read the canonical caret | `playground/tests/interaction.test.ts` |
| 2 | forward and backward drag | `mouse.down/move/up` in both directions | same |
| 3 | selection across formatted runs | fixture with two adjacent formatted runs | same |
| 4 | supported cross-container selection | two-paragraph fixture | same |
| 5 | empty-paragraph selection | empty paragraph, click inside it | same |
| 6 | supplementary characters, combining marks, emoji ZWJ sequences | the accepted fixtures, clicked at real pixel positions | same |
| 7 | refusal of invalid grapheme-interior coordinates | click at a cluster interior, assert the refusal code and bounds | same |
| 8 | left/right navigation and Shift extension | `page.keyboard.press('ArrowLeft'/'Shift+ArrowRight')` | same |
| 9 | restoration preserving direction | programmatic restore, then read `getSelection()` anchor/focus order | same |
| 10 | equivalent DOM boundary representations | restore through an alternative accepted boundary, assert the logical round-trip | same |
| 11 | stale snapshot / projection-generation refusal | drive a replacement, then act with the pre-replacement selection | same |
| 12 | refused replacement preserving the current valid selection | force a construction refusal, assert the selection survives | same |
| 13 | successful replacement releasing obsolete state | replacement, assert the old selection is gone | same |
| 14 | unexpected DOM mutation and controlled recovery | `page.evaluate` a stray DOM write, assert refusal then recovery | same |
| 15 | delayed self-generated `selectionchange` events | restore, await the delayed events, assert the counters | same |
| 16 | long text-run behaviour | a long single-paragraph fixture, N caret moves, assert the accounting (§9) | same |
| 17 | repeated interaction without retained-state accumulation | 200 mixed interactions, assert the retained-state inventory is constant | same |
| 18 | selection outside the editor | click outside the projection root, assert no canonical selection and untouched native state | same |
| 19 | disposal and listener cleanup | dispose, assert zero listeners and a disconnected observer | `browser/tests/` unit + Playwright |
| 20 | canonical byte stability throughout read-only interaction | canonical digest before and after the whole interaction script | same |

**Independently authored expected coordinates.** Every case states the expected logical coordinate as a literal written
from the document text (e.g. "the caret after the third grapheme of paragraph 2 is container `sections[0]/blocks[1]`
offset 3"), not as a value read back from the bridge. Round-trip equality is asserted *in addition*, and the plan states
explicitly that round-trip alone is not evidence.

**Inherited baseline.** The 2,521 TypeScript tests / 108 files, 130 .NET tests, 53 fixtures, 64 byte-stability, 68
revision-family, 77 multi-command, 24 CP0-A counting-boundary, 4 engine Playwright, 9 live Blazor interop and 50
Playground Playwright tests are preserved; new tests are additive, and every changed inherited assertion is documented
with its reason.

---

## 8. Coverage matrix for interaction

| Projection kind | Capture | Restore | Navigate |
|---|---|---|---|
| text-bearing run in a paragraph | yes | yes | yes |
| adjacent runs in one container | yes | yes | yes (engine crosses in story order) |
| heading / code container | per the accepted coverage matrix | same | same |
| empty paragraph | yes (offset 0) | yes | yes |
| list item, table cell, non-text-bearing container | **no** — `containerNotTextBearing` | no | refused |
| placeholder / unsupported / readOnly projection | **no** — accepted refusal | no | refused |
| affordance (link) element | **no** — not a text-bearing target | no | refused |
| node outside the projection | **no** — not editor-owned | no | refused |

The matrix is added to `WE-M1.4-P-RenderingCoverage.md` revision 1.7 as an interaction dimension over the existing
structural matrix, so every accepted projection kind has an explicit capture/restore/navigate verdict rather than an
inferred one.

---

## 9. Long-text-run strategy — without raising `maxConversionSteps`

### 9.1 The problem, precisely

For a caret movement inside one long paragraph, the per-operation cost is dominated by CP0-A's deterministic text
comparison, which is **O(run length)** and charged as one delegated call — not as conversion steps. `maxConversionSteps`
(4,096 default, 65,536 ceiling) bounds *index comparisons*, so raising it would neither fix nor measure the real cost.
The directive forbids using it as a concealment device, and this plan does not touch it.

### 9.2 The mechanism: generation-scoped verification, single-slot memo

> **Superseded by R1-01.** The delivered mechanism is **generation-wide**, not single-slot: text and structural integrity
> are verified for every addressable run during candidate projection preparation, charged against the existing projection
> allowances and reported separately from per-operation conversion work, and the resulting proof is reused for every
> coordinate operation while the generation is unchanged. `maxConversionSteps` is unchanged and no second configurable
> allowance exists. The table below is kept as the plan that was reviewed.

| Step | Cost |
|---|---|
| Detect projection change | one `takeRecords()` — **O(pending records)**, which is O(1) when nothing changed |
| First coordinate conversion touching run R in generation G | O(|R|) text comparison + one delegated canonical read |
| Subsequent conversions touching R in the same G with an empty drain | **memo hit — O(1)** |
| Conversion touching a different run R′ | O(|R′|) once, then memo hits |

The memo is one slot: `{ generation, runKey }` plus the verified result. It is invalidated by a generation change, a
non-empty drain, an index replacement, or disposal. It is bounded by construction (one entry, not one per run) and
generation-qualified, which is exactly what the directive requires of retained verification state.

**Amortised cost of walking a document once:** O(total projected text) — one comparison per run touched. **Cost of
repeated caret movement in an unchanged projection:** O(1) per movement after the first. This is the practical answer to
"A valid long paragraph should not require repeated full-text integrity scans for every caret movement when the
projection has not changed."

### 9.3 What is explicitly *not* proposed

* Raising `maxConversionSteps`, or adding a second conversion allowance.
* Skipping verification entirely (the memo is a *cache of a completed proof*, invalidated by the drain; it is not a
  downgrade to the retired digest scheme).
* Per-run or per-node retained tables (unbounded).
* Wall-clock thresholds as assertions.

### 9.4 Proposed amendment requiring review (not assumed)

For runs longer than a review-chosen text length, the **renderer** could segment a long paragraph into several
text-bearing runs so no single run exceeds it. That changes projection shape and therefore the accepted rendering-coverage
matrix and the run-index inventory. It is recorded here as **PA-01, a proposed amendment to be decided by the CP0
review**, and it is *not* implemented or assumed by this plan. If it is declined, the memo plus the per-run bound is the
accepted answer, and the refusal remains coordinate-local: an over-long run refuses its own coordinates while the rest
of the document stays addressable.

### 9.5 Measurement, not claims

Representative interaction measurements are collected for short and long runs and reported as **counts** (charged steps,
reserved steps, delegated calls, drain records, memo hits/misses). The plan makes **no wall-clock guarantee** and uses
no machine-dependent timing threshold as a correctness assertion.

---

## 10. Resource and presentation accounting

Reported separately, never merged:

| Line | Meaning |
|---|---|
| Charged browser work | conversion steps actually performed (CP0-C item 3's `steps`) |
| Reserved work | the conservative worst-case reservation, including the attempted amount that triggered the refusal (`counted`) |
| Delegated engine calls | calls into the published engine surface (`resolvePosition`, `inlineContentOf`, and the new navigation/selection entry points) |
| Projection-integrity verification work | drain records, per-run text comparisons performed, memo hits and misses |
| Retained selection-controller state | a fixed inventory: one canonical selection value, one ownership token, one run-verification memo, one observer, one sticky flag, one `selectionchange` listener |

The existing presentation allowances are retained unchanged. No new configurable allowance is introduced; the
verification line is *reported*, not gated by its own knob — it is bounded by the existing conversion and index gates
plus the drain's record count.

---

## 11. Proposed decisions for review (PR-01…PR-06)

These were proposals at revision 1.0. The CP0 review accepted them, and the P.2c authorization carries them as **mandatory
amendments A01–A06**, mapped one-to-one in §14. The rows below are kept unchanged as the review agenda they were judged
against.

| # | Decision | Consequence |
|---|---|---|
| PR-01 | `EngineModule`/`isEngineModule` gain the five navigation/selection capability proofs (§5.5). | Browser artifact changes; engine artifact unchanged; the capability-refusal diagnostic names the missing entry point. |
| PR-02 | The observer is detached for the whole replacement-render window and re-attached after the replacement index is built. | "Authorized rendering" is defined by the session's own synchronous detach, not by provenance stamps or timing. |
| PR-03 | `selectionchange` ownership uses a content-compared single-slot token, not a boolean guard. | Delayed self-events and interleaved external events are both classified correctly; no history is retained. |
| PR-04 | Restoration uses `setBaseAndExtent` after full validation of both endpoints. | Backward selections survive; a failed restoration changes nothing. |
| PR-05 | The affinity policy of §3.4 (intent, then legality, else refuse) is normative and becomes InteractionContract B-19. | Ambiguous native boundaries resolve deterministically; nothing is relocated. |
| PR-06 | The single-slot, generation-qualified run-verification memo of §9.2 is the accepted long-run mechanism. | Repeated caret movement in an unchanged projection is O(1); the proof is cached, never skipped. *(Superseded by R1-01: the proof is per generation, established at candidate preparation, not per run.)* |

## 12. Limitations and open questions

| # | Item |
|---|---|
| L-P2c-01 | Navigation is logical (story order). Up/Down, visual Home/End, bidi and platform word navigation are refused, so a caret may move to a visually unexpected place at a line break. |
| L-P2c-02 | A run longer than the per-run allowance refuses its own coordinates; the rest of the document stays addressable. PA-01 (§9.4) is the only proposed structural remedy and is not yet accepted. *(Resolved by R1-01 without PA-01: integrity is proven at candidate preparation, so runs of 5 000 and 20 000 units are addressable within the existing allowances.)* |
| L-P2c-03 | The observer does not see changes to the projection root's own parent list; that case stays covered by the accepted ownership checks, not by the drain. *(R1-02 adds an explicit projection-root host-relationship check, charged as one step per conversion; the observer still cannot see the root's own parent list, so the ownership checks remain the primary defence.)* |
| L-P2c-04 | `selectionchange` is a document-level event; classification depends on the native endpoints being readable at handler time. A browser that reports an empty selection at handler time classifies the event `external` with no endpoints, which publishes nothing. |
| L-P2c-05 | *Found during implementation.* The empty paragraph's caret affordance exists in the projection but paints no box in the served Playground (the paragraph's own box has height 0), so a real user click cannot place a caret there. Capture and restoration of that caret are correct once the native selection exists there, which is how Playground case 5 exercises it. *(Resolved by R1-06 / TD-68: a presentation-only stylesheet rule gives the affordance a non-zero box, and Playground case 5 now clicks it with a real mouse.)* |
| L-P2c-06 | *Found during implementation.* The Playground stage scrolls horizontally, so an offset far into a very long run lies outside the viewport and cannot be clicked; long-run interaction is exercised near the start of a run and continued by keyboard. |
| Q-P2c-01 | Should `projectionStale` be split into `projectionStale` (mutation detected) and `projectionStaleUnobserved` (generation mismatch without records)? |
| Q-P2c-02 | Is the run-verification memo's single slot sufficient for realistic caret traffic, or should it be a two-slot LRU? (Two slots is still bounded; the review decides.) *(Answered by R1-01: neither — the proof is per generation, so alternating traffic between two long runs costs no repeated comparison.)* |
| Q-P2c-03 | Should the drain's per-record charge become its own accounting line (CP0-C item 3's `counted` currently folds it into the conversion total)? |
| Q-P2c-04 | Does PA-01 (renderer segmentation of long runs) belong in P.2c, or is it a rendering-coverage milestone of its own? |
| Q-P2c-05 | Should deferred navigation keys be refused with a distinct `navigationUnsupported` code, or reuse `coordinateUnmappable` with a reason? *(Answered by the R1 directive's decisions: a separate `playground.navigationUnsupported` diagnostic is accepted.)* |

## 13. Exit gate for this plan

This plan is complete when it addresses WP1–WP7, states the projection-integrity lifecycle, event ownership, selection
ownership, affinity policy, navigation coverage, resource accounting and verification strategy, and gives a practical
long-run answer that does not raise `maxConversionSteps`. It is then **submitted for architectural review with
`WE-M1.4-P.2c-CP0-Completion.md`**. Implementation of the selection controller begins only after that review accepts
CP0 and this plan. **That gate closed at the acceptance head `ad80cd60afcd3205633e3c744e443023b20a5c88`; §14 records the
acceptance, and the authorized implementation follows it.**

---

## 14. WP0 — Architectural acceptance and reconciliation with amendments A01–A06

### 14.1 What the review accepted

| Accepted item | Disposition |
|---|---|
| `WE-M1.4-P.2b` bidirectional DOM position bridge | **formally accepted** |
| `WE-M1.4-P.2b-R1` coordinate-bridge correctness and resource closure | **formally accepted**, so the acceptance that was **conditional pending the CP0 review** is now closed |
| `WE-M1.4-P.2c-CP0` deterministic text integrity, structural integrity review, diagnostic and accounting reconciliation, and this plan | **formally accepted** |
| The Playground command-ordering correction (component-side command gate plus the harness case waiting on its own envelope kind) and the Linux CI verification on runs 97 and 98 | **accepted** |
| Further corrective milestones | **none required** — no additional CP0 and no P.2b-R2 |
| WE-M1.4-P.2c implementation (WP0, then WP1–WP7) | **authorized**, dated 2026-12-12 |
| P.3, P.4, WE-M1.5, WE-M1.6 | **still unauthorized**; P.2c is to be submitted for review, not continued automatically |

Because the CP0 review has now happened, recording final P.2b acceptance is no longer premature: the earlier rule was
*do not record final P.2b acceptance **before** CP0 review*, and every document that carried the conditional wording is
updated to the accepted state in this checkpoint's documentation commit.

### 14.2 Provenance of A01–A06

The architect's review text is **not stored in this repository**, so the amendments' verbatim wording is not available
here. §11 proposed exactly six decisions and the acceptance names exactly six mandatory amendments, so the mapping below
is **inferred from that one-to-one correspondence and from the implementation the acceptance authorized**. It is recorded
as inferred, not quoted, and each row states what the implementation actually did so the P.2c review can judge the
substance rather than the transcription.

| A0n | Inferred content (the §11 row it disposes) | What the implementation does | Evidence |
|---|---|---|---|
| **A01** ← PR-01 | `EngineModule` and `isEngineModule()` prove the navigation and selection entry points they consume. | `browser/src/engine.ts` declares **eleven** published entry points and `isEngineModule()` proves all eleven; `missingEngineCapability()` and `engineCapabilityFault()` name the missing one in a typed refusal. The engine artifact is byte-identical, so this is a browser-layer boundary proof only. | `browser/src/engine.ts`; `browser/tests/selection.test.ts` capability-refusal cases; artifact hash unchanged |
| **A02** ← PR-02 | The observer is detached for the whole authorized-render window and re-attached after the replacement index. | `session` calls `bridge.suspendProjectionObserver()` at both render sites and the bridge re-attaches after the replacement index is built, so "authorized rendering" is defined by the session's own synchronous action rather than by provenance or timing. One refinement beyond the plan: the observer is widened to `attributes: true` (§14.4). | `browser/src/session.ts`, `browser/src/bridge.ts` (`startProjectionObserver`, `stopProjectionObserver`, `suspendProjectionObserver`); WP1 unit tests |
| **A03** ← PR-03 | `selectionchange` ownership is a content-compared single-slot token, not a boolean guard. | `selection.ts` writes a token naming both native endpoints and compares it by node and offset; a generation mismatch classifies the event `staleSelfEvents` and clears the token. `releaseForProjection()` deliberately **keeps** the token so a delayed self-event after a rebuild cannot be mistaken for an external capture. | `browser/src/selection.ts` (`writeToken`, `onSelectionChange`, `releaseForProjection`); selection unit tests; Playground WP7 case 15 |
| **A04** ← PR-04 | Restoration uses `setBaseAndExtent` after full validation of both endpoints. | `restore()` maps and validates the anchor and the focus, and only then writes the native selection, so a failure changes nothing and backward selections survive. | `browser/src/selection.ts` (`restore`); Playground WP7 cases 9 and 10 |
| **A05** ← PR-05 | The §3.4 affinity policy (intent, then legality, else refuse) is normative and becomes InteractionContract **B-19**. | `affinityFor()` implements it: container-edge offsets resolve to the edge's own direction, otherwise the native direction supplies intent, and an unsupported endpoint is refused rather than relocated. Promoted from *candidate* to **normative B-19** in InteractionContract revision 1.8. | `browser/src/selection.ts` (`affinityFor`, `nativeDirection`); InteractionContract §19 |
| **A06** ← PR-06 | The single-slot, generation-qualified run-verification memo is the accepted long-run mechanism. | `verifyText` keeps one memo keyed by run identity plus inline index, qualified by the projection generation, invalidated by a non-empty drain, an index replacement or disposal. A hit costs one charged step and no delegated call; a miss costs the O(run) comparison plus one delegated canonical read. *(**Superseded by R1-01**: the memo is removed; integrity is verified for every addressable run during candidate projection preparation and the generation proof is reused. See §15.)* | `browser/src/bridge.ts` (`verifyText`, `freshVerification`, `verificationSummary`); WP1 unit tests; Playground WP7 case 16 |

### 14.3 Open questions resolved by the implementation

These were left to the review at revision 1.0. The implementation makes each one concrete inside the authorized design;
all are submitted again for the P.2c review as decisions rather than questions.

| # | Resolution | Effect |
|---|---|---|
| Q-P2c-01 | **Declined** — one `projectionStale` code is kept. | The distinction is carried at the *reason* level (`run-text-content-diverged`, `run-text-parent-diverged`, the child-slot-table reason, and the drain's own reason), so the accepted refusal vocabulary is unchanged and no new code is added to it. |
| Q-P2c-02 | **Single slot**, as proposed. | Bounded by construction; Playground WP7 case 16 measures one text comparison and one memo miss for a whole caret walk of a 2 000-unit run, which is the evidence that one slot is sufficient for realistic caret traffic. |
| Q-P2c-03 | **Both** — the drain charge stays folded into the conversion total, *and* verification gets its own reported line. | Charged steps remain one comparable total (CP0-C item 3's distinction is preserved), while `BridgeVerification` separately reports drain records, text comparisons performed, memo hits and misses, observer attachment and the sticky mutation flag. |
| Q-P2c-04 | **PA-01 is declined for P.2c.** | No renderer change, no projection-shape change, no change to the accepted rendering-coverage matrix or the six-kind retained-index inventory. L-P2c-02 stands as recorded. |
| Q-P2c-05 | **A distinct `playground.navigationUnsupported` code.** | Deferred navigation is a different condition from an unmappable coordinate, and a distinct code lets the inspector and the tests state which keys P.2c refuses without overloading the bridge vocabulary. |

### 14.4 Reconciliation of WP1 with what implementation found

The plan described synchronous draining at the start of a coordinate-sensitive operation. Implemented literally, that
**preempted** the narrower inherited structural diagnostics: 17 accepted bridge cases changed their code or reason because
the drain reported the verdict first. The accepted behaviour is:

* The start-of-operation drain **notes** rather than reports. It charges one step per pending record, sets the sticky
  generation-qualified mutation flag, and clears the verification memo. It returns a refusal only when the drain itself
  cannot be reserved, in which case the operation is refused as budget exhaustion before any comparison is performed.
* The accepted **end-of-operation** `verifyStructuralMutations` still reports the verdict, with the specific integrity
  reason it identified. This preserves every inherited code and reason.
* One inherited step-count assertion changed as a direct consequence: a case that charged `steps: 21` at `limit: 21`
  now charges `steps: 17` with `counted: 22` unchanged, because the drain's records are charged once instead of being
  re-walked. The refusal and its bound are identical. Recorded in `browser/tests/bridge.test.ts` at the assertion.
* The observer is widened to `attributes: true`. The inherited structural checks already cover attribute-level divergence
  through the child-slot table, but the drain must *see* an attribute-only mutation for the sticky flag to be sound; the
  widening costs nothing because records are charged, not retained.
* The bridge exposes `verificationSummary()` so the Playground inspector can report verification work without serializing
  any internal index.
* The selection controller reports the work an operation **performed**, not the work it reserved, for successful
  operations. The WP6 unit tests caught this: a successful capture had previously reported its reservation, which would
  have made the inspector's accounting line unreadable.

### 14.5 What the P.2c review still has to judge

The new refusal codes (`playground.selectionStale`, `playground.navigationUnsupported`), the normative B-19 affinity
policy, the Playground selection-inspector surface and its scalars-only interop shape, the two changed inherited assertions
(the bridge step count, and the .NET panel's fixed-command inventory growing from nine to ten buttons), limitations
L-P2c-01…L-P2c-04 as they now stand, and the deferred navigation set.

---

## 15. WE-M1.4-P.2c-R1 reconciliation (2026-12-15)

The `WE-M1.4-P.2c-R1` directive is **authoritative and supersedes the inferred A01–A06 dispositions of §14.2**. Its verbatim
text is preserved in the repository at `milestones/WE-M1.4-P.2c-R1-Directive.md`, so a subsequent implementation agent can
read the requirement rather than a transcription of it. No additional CP0 and no P.2b-R2 milestone is required.

| R1 item | Directive requirement | What the corrected implementation does | Where |
|---|---|---|---|
| **R1-01** | Replace the single-slot text-verification memo with generation-wide deterministic integrity verification. | Text and structural integrity are verified for every addressable run **during candidate projection preparation**, charged against the existing projection allowances, reported on their own accounting line (`verificationPreparationRuns`, `verificationPreparationTextUnits`, `verificationPreparationStructuralChecks`), and the proof is reused per operation (`verificationProofReuses`) with **zero** per-operation text comparisons while the generation is unchanged. `maxConversionSteps` is untouched; no second allowance exists; no duplicate authored text is retained. 5 000- and 20 000-unit runs, repeated navigation in one long run, alternating navigation between two, same-length mutation and Unicode-changing mutation are all tested. | `browser/src/bridge.ts`; `browser/tests/bridge.test.ts`; Playground cases 16 and 17 |
| **R1-02** | Keep the active projection protected through preparation; establish candidate observation without an unobserved publication window. | The observer is attached for the whole generation and re-established for the candidate **before publication**; authorized rendering is distinguished by draining and clearing pending records at publication and before coordinate-sensitive operations rather than by suspending observation. Child-list, character-data and attribute changes are observed; records are never enumerated or retained to prove mutation; invalidation is sticky and generation-qualified; the projection root's ownership of its expected host is validated explicitly; recovery renders from the accepted canonical snapshot. | `browser/src/bridge.ts`, `browser/src/session.ts`; WP1 unit tests |
| **R1-03** | At most one active canonical selection, cleared when native selection is absent, outside, straddling, unmappable or invalidated. | `clearActiveSelection()` is the single path for all five conditions; a refused navigation preserves the previous selection only when its native representation and generation remain valid; same-snapshot recovery **revalidates** through `requalifyForProjection()` and clears on failure. | `browser/src/selection.ts`, `browser/src/session.ts`; `browser/tests/selection.test.ts`; Playground cases 11 and 18 |
| **R1-04** | One bounded content-compared token with match / stale / mismatch semantics; no unconditional `removeAllRanges`. | A matching current-generation token may suppress redundant reconciliation; a stale token is discarded and the current native selection evaluated; a mismatching token is cleared before external reconciliation. `setBaseAndExtent` is still used after both endpoints validate, and a failed or throwing restoration verifies the resulting native selection before publishing anything. | `browser/src/selection.ts`; `browser/tests/selection.test.ts`; Playground case 15 |
| **R1-05** | Positional affinity defaults; collapse-only arrow semantics; capability declaration reconciled. | `affinityFor()` resolves interior / container start / empty container **downstream** and a nonempty container end **upstream**, never from direction; engine-produced and restored affinities are preserved; `normalizePosition` is not used; the declared engine surface is the **8** entry points actually called. | `browser/src/selection.ts`, `browser/src/engine.ts`; `browser/tests/selection.test.ts`, `limits.test.ts`, `session.test.ts`; Playground case 8 |
| **R1-06** | Resolve TD-68 with a clickable presentation-only caret affordance. | One renderer-stylesheet rule gives `span.we-caret` a non-zero inline box; no authored placeholder text, no canonical change, no accounting change. Verified by a **real mouse click** in the served Playground. | `browser/src/renderer.ts`; `browser/tests/renderer.test.ts`; Playground case 5 |

**Decisions the directive accepts and the implementation follows:** a separate `playground.navigationUnsupported` diagnostic;
the existing `projectionStale` code with reason-level distinctions rather than a new code; the bounded scalar selection
inspector; retention of the low-level coordinate probe; deferral of renderer segmentation (PA-01); the existing browser-local
interaction architecture. **Deferred to P.3:** formatting-toolbar selection preservation, actual text mutation, clipboard
operations, editing-specific selection restoration. **L-P2c-02 and L-P2c-05 are resolved; L-P2c-01, L-P2c-03 and L-P2c-06
stand as amended above.** Horizontal scrolling and visual wrapping remain documented rather than corrected, because no minimal
correction was necessary for the required verification.

**What the R1 review still has to judge:** the preparation-time verification charge and its separation from per-operation
conversion work; the whole-generation observer and the resulting change in which refusal code a live tamper reports
(`projection-mutation-detected` rather than `run-text-content-diverged`); the clearing semantics of R1-03 and their effect on
Playground cases 9 and 18; the positional affinity table; the collapse-only arrow semantics; and the stylesheet affordance
rule. WE-M1.4-P.2c-R1 is submitted for architectural review; **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized** and R1
does not continue automatically.

## 16. Acceptance of P.2c and P.2c-R1, and the findings P.3 planning carries (2026-12-15)

The question this plan left open at §14 — whether the review would accept the interaction architecture — is now answered. The
architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head `b2e1fb942173868792f3f7bfbf372c293416eb20`,
with Linux CI run 105 (`49079847505`) independently confirmed successful, **all six R1 corrections accepted**, **TD-68 resolved**
and **no additional P.2 correction milestone required**. The acceptance instruction is preserved verbatim at
`milestones/WE-M1.4-P.2c-R1-Acceptance.md`. Nothing in this plan is retroactively rewritten: §14.2's inferred A01–A06 dispositions
stay superseded by §15, and §12's limitation identifiers stay as amended there.

Every mechanism this plan proposed and R1 corrected is therefore **accepted as designed**, including the two the review agenda
had flagged: preparation-time whole-generation verification (R1-01) and the whole-generation observer (R1-02). The declined
amendment PA-01 remains declined, and the accepted six-kind retained-index inventory is unchanged.

The acceptance carries **four findings into P.3 planning**. They are **planning inputs**, not amendments to this plan and not
defects in the accepted implementation:

| # | Finding | What a P.3 implementation has to do |
|---|---|---|
| **F-P3-01** | Validate **current native selection ownership** before intercepting editing or navigation events; a retained canonical selection of the current generation is not evidence of where the browser caret is now. | Make the **native** endpoint check, not the canonical selection, the interception gate once P.3 handles `beforeinput`, `Enter`, `Backspace` or `Delete`, and define the behaviour when native endpoints are unreadable at handler time (L-P2c-04). Recorded in `milestones/WE-M1.4-P-InteractionContract.md` §21. |
| **F-P3-02** | Reconcile **deferred-navigation event cancellation** with the approved interaction contract. | State the cancellation policy **per key group**: §3.3's `Home`/`End` row describes the full P.2–P.4 contract while P.2c refuses them by name, and Left/Right call `preventDefault()` before navigating so a refused arrow still cancels the native caret move where S-17 says a refused key's default is not suppressed. Recorded in `milestones/WE-M1.4-P-InteractionContract.md` §21. |
| **F-P3-03** | Clarify **preparation resource accounting** so the documentation matches the implementation. | Describe the charge as it is: preparation text comparison against `maxProjectedTextCodeUnits`, offset-map construction against `maxBridgeIndexEntries`, and **never** against `maxConversionSteps`. Recorded in `WE-M1.4-P.2c-R1-Completion.md` §§2 and 15. |
| **F-P3-04** | Avoid claiming **constant total navigation complexity**. | Distinguish generation-proof reuse, offset-map search work that grows with surrogate-pair count, ancestor-walk work that grows with DOM depth, and delegated engine calls counted separately from steps. Recorded in `WE-M1.4-P.2c-R1-Completion.md` §§8, 9 and 15 and `milestones/WE-M1.4-P-VerificationPlan.md` §16.4. |

**Governance.** P.3 **planning** is authorized by this acceptance; **P.3 implementation is not**, and no detailed P.3 implementation
directive has been issued. **P.4, WE-M1.5 and WE-M1.6 remain unauthorized**, and the canonical engine artifact is unchanged at
389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.

