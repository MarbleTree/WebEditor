# WE-M1.4-P — Developer Playground architecture

**Status:** **accepted** at WE-M1.4-P.0 architectural review (revision 1.1, 2026-12-08) with the amendments recorded in
§14. It was proposed and submitted for review at P.0; the architect accepted the fundamental architecture and AD-P01
through AD-P08 subject to those amendments. Acceptance of this document is **not** implementation authorization for
WE-M1.4-P.2 through WE-M1.4-P.4, nor for WE-M1.5 or WE-M1.6. No production behaviour changed at P.0: the accepted engine,
its API surface, its bundle and its verification baseline are unchanged.
**Date:** 2026-12-08
**Revision:** 1.4 (1.0 was the P.0 proposal; 1.1 records the accepted dispositions and amendments; 1.2 records the P.1 implementation in §15; 1.3 records the WE-M1.4-P.1-R1 conditional acceptance and corrections in §16; 1.4 records the WE-M1.4-P.2-CP0 closure and shared-module integration in §17)
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. This document does not amend any accepted WE-M1.4 contract. It consumes
`v2/ENGINE_API.md` revision 1.19, `adr/ADR-010-LogicalPositionsAndSelections.md`, `adr/ADR-011-TransactionsAndPositionMapping.md`
and `milestones/WE-M1.4-PositionMappingContract.md` as written, and it is formalized by `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`.

## 1. Scope and entry state

WE-M1.4-P is an **intermediate milestone between WE-M1.4 and WE-M1.5**. Its purpose is a genuinely interactive,
development-only document editor built on the accepted WE-M1.4 transaction engine, so that the repository can (a) be used
by a developer to edit real canonical documents, (b) establish potentially reusable browser rendering and interaction
components, and (c) collect evidence relevant to future history and production editing integration — without implementing
WE-M1.5 or WE-M1.6 prematurely.

**Entry gate (verified at P.0).** Latest `master` head at inspection: `798422015df26cf2e85c176c18494de47a239fde`, equal to
`origin/master`, working tree clean. WE-M1.4 final architectural acceptance is recorded (`ab5dca7bc14d60c094b3071a94fe1c2f912bca2c`,
"docs(WE-M1.4): record the final architectural acceptance and close the milestone", documentation-only, 7 files / 140
insertions; `ROADMAP.md` line 52; `WE-M1.4.6-Completion.md` §13). Documentation-only milestone closure is present, and
HEAD `7984220` is a further documentation-only CP0 status correction. The accepted production engine is unchanged (the
bundle is regenerated, not committed: 389,556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`).
The pinned upstream contract is unchanged. The accepted verification baseline is available.

**P.0 starting SHA:** `798422015df26cf2e85c176c18494de47a239fde`. This is **not** the reviewed engine baseline
`19d57748427097e38201e904cc9bc881f655cb3f`; the difference is documentation-only, as the directive anticipates.

## 2. AD-P01 — Canonical authority

The engine-owned canonical DJSON snapshot remains the **sole authoritative document state**. The DOM is a **presentation
projection**.

Authorized: derived rendering indexes and transient interaction state. Explicitly not authorized: a parallel mutable
document model, a DOM-derived canonical model, or an alternate editor engine.

The rendering indexes the session is permitted to keep are:

| Index | Key | Value | Lifetime |
|---|---|---|---|
| Block identity table | DOM block element | `{ container: SnapshotAddress, blockKind }` | Rebuilt on render |
| Run table | DOM text/inline element | `{ container, inlineIndex, inlineKind, logicalStart, logicalLength, utf16Length }` | Rebuilt on render |
| Offset table | DOM text node | UTF-16 offset → code-point offset map | Rebuilt on render |
| Snapshot binding | projection root | owned snapshot identity + generation counter | Replaced on adoption |

Every one of these is **derived and disposable**: it may be discarded and recomputed at any moment without changing the
document, and none of it is document state. A DOM node is a handle on a rendering of a possibly superseded snapshot, never
a handle on document state.

Two binding consequences:

* **Recovery is re-projection, never import.** Any unexpected DOM mutation is repaired by re-rendering from the owned
  snapshot. There is no code path that reads DOM content back into the model.
* **Snapshot binding is checked at the boundary.** Every DOM-derived coordinate carries the snapshot identity it was
  derived from and is rejected when that identity is not the session's current owned snapshot.

The engine's four coordinate spaces (`ENGINE_API.md` §9.5: occurrence identity, execution-stage offsets, internal
stage-relative replay coordinates, fully resolved public mapped positions) are **not** collapsed by the bridge. In
particular a public `MappingStepRecord`'s offsets are not replayable positions, so the session must use `mapPosition` /
`mapSelection` and must never feed step offsets back into the bridge.

## 3. AD-P02 — The editor session

One browser-local object coordinates: current owned snapshot, current logical selection, rendering, browser interaction,
transaction execution, selection restoration, and bounded diagnostic reporting. It is the only component permitted to hold
the current snapshot and the only path by which a browser intent becomes an engine command.

### 3.1 States

| State | Meaning | Permitted operations |
|---|---|---|
| `uninitialized` | constructed, no snapshot | `initialize` only |
| `active` | owns a validated snapshot, projection attached, listeners installed | all session operations |
| `active` (read-only sub-mode) | P.1/P.2 posture: no mutation dispatch | load, render, select, inspect; mutation intents refused with `playground.checkpointReadOnly` |
| `disposed` | disposed | nothing; every operation returns a typed refusal, never throws |

### 3.2 Initialization

1. Receive a candidate document (built-in sample, local file text, or an empty-document construction).
2. Pass it through the **existing canonical validation boundary** (`loadDocument` / `validateDocument`). No repair, no
   normalization, no silent fix-up.
3. On acceptance, adopt the engine-owned snapshot as the session snapshot and record its identity and generation.
4. Build the projection from the snapshot and install the interaction listeners.
5. Establish an initial logical selection using accepted engine caret semantics (document start, or a specified start).
6. Publish a bounded initialization summary.

A failed initialization leaves the session in its prior state with the prior snapshot intact.

### 3.3 Document replacement

Opening a different document is a **replacement**, not a mutation:

1. Validate the candidate through the canonical boundary **before** touching session state.
2. If refused, the current session document, selection, projection and diagnostic state are unchanged, and the typed
   refusal is published. A refused import must not replace the current valid session document.
3. If accepted, dispose the old projection and listeners, adopt the new snapshot, increment the generation, rebuild, and
   establish the initial selection for the new document.
4. Old snapshot references, old DOM nodes and old mapping records become unreachable.

### 3.4 Disposal

Remove all listeners; detach the projection; release the snapshot reference and all derived indexes; clear diagnostic
records; mark the session disposed. Disposal is **idempotent**, and a disposed session refuses further interaction rather
than throwing. Disposal must not leave a listener that can dispatch a command against a released snapshot.

### 3.5 No new engine API

The session consumes the frozen WE-M1.4 surface only: `loadDocument`, `validateDocument`, `serializeDocument`,
`createSnapshot`, snapshot query methods, `isOwnedSnapshot`, `snapshotAddress`, `addressText`; selection:
`createPosition`, `resolvePosition`, `comparePositions`, `normalizePosition`, `moveCursor`, `createSelection`,
`getSelectionRange`, `collapseSelection`, `selectRange`; transactions: `applyTransaction`, `mapPosition`,
`mapSelection`, `isOwnedMapping`. `src/transactions/index.ts` re-exports nothing else, and `publishMapping`,
`createIdentityMapping`, `applySteps` and the record constructors are internal — the session must not reach around the
published surface to use them. Any proposal to add engine API for playground convenience is out of scope for P.0 and
requires separate architectural approval.

## 4. AD-P03 — Browser-local editing

Keystroke processing, DOM position resolution, selection updates and transaction execution live in **TypeScript**.
Blazor provides the host, development controls and application-level interoperability.

* **No per-keystroke .NET round trips.** The session lives inside the same already-loaded engine module instance the host
  uses; the existing `registeredRootCount` probe is the pattern that proves a single shared module instance.
* **No React or another UI framework.** Plain DOM construction plus the existing Blazor host.
* **DOM and Blazor dependencies stay outside the accepted browser-independent transaction engine.** The reusable browser
  editing infrastructure is a separate published artifact; `WebEditor/EditorEngine/src/**` keeps its DOM-free property and
  the accepted 389,556-byte production bundle is not modified by Playground additions.

## 5. AD-P04 — Controlled input

Browser editing intents must be translated into accepted engine commands. Where `contenteditable` is used at all it
operates under a **controlled editing policy**: the session intercepts input before the browser mutates the projection,
dispatches the corresponding command, and re-projects from the result. Uncontrolled DOM mutation must not become canonical
document state.

The complete browser-event support and refusal matrix is in `milestones/WE-M1.4-P-InteractionContract.md` §4. The
architectural rules are:

* Text input is **not** taken from `keydown` alone. `beforeinput` is the authoritative text-intent signal; `keydown` drives
  navigation and deletion intents only.
* Every browser editing event is classified **supported**, **refused with a typed reason**, or **ignored with a recorded
  reason**. There is no fourth category of "silently allowed".
* Unsupported composition must **fail safely without corrupting the document**: detect, refuse with a typed reason, re-project
  from the owned snapshot. A complete IME composition system is not implemented in this milestone.
* Non-cancelable `input` events mean the browser already mutated the projection: treat as an unexpected DOM mutation and
  recover from the authoritative snapshot.
* Native browser history operations must not bypass canonical transaction authority.

## 6. AD-P05 — The DOM position bridge

Bidirectional mapping between browser DOM positions and engine logical positions. The full contract is
`milestones/WE-M1.4-P-InteractionContract.md` §5; the architectural rules are:

| Concern | Rule |
|---|---|
| UTF-16 vs code points | Browser offsets are UTF-16 code units; engine offsets are Unicode code points (`text` logical length = code points, AD-04). The bridge converts by an explicit per-text-node map, never by arithmetic on `.length` alone. |
| Grapheme boundaries | Navigation is performed by `moveCursor` and validated by `resolvePosition` / `normalizePosition`. **No competing grapheme segmentation rules** are introduced in TypeScript. |
| Empty paragraphs | A paragraph with no inline children projects to an empty block element with a measurable caret target; it maps to `{ container, offset: 0 }` in both directions. |
| Zero-length text runs | A `text` node with empty value has logical length 0 and must not create an ambiguous offset region; it maps to the boundary offset and is never a distinct caret target. |
| Adjacent runs | Multiple adjacent text runs are resolved by cumulative logical length; the bridge must not merge them in the model just because they are adjacent in the DOM. |
| Formatting boundaries | A boundary between differently marked runs is a real caret position; the bridge must not snap across it. |
| Atomic inline items | `lineBreak` = 1; supported atomic non-text (`image`, `field`, `bookmark`, `tab`, `ext:`) = 1; opaque inline = 1; formatting mark = 0. DOM representation must expose exactly one caret position per such item. |
| Line breaks and tabs | Canonical text never contains a newline (refusal fixture `refuse-text-newline.json`); `lineBreak` and `tab` are separate inline nodes. The projection must not introduce synthetic newline characters into text nodes. |
| Forward / backward / collapsed | The bridge preserves anchor and focus without reordering, matching `DocumentSelection` semantics, and reports direction `forward \| backward \| collapsed`. |
| Affinity | Affinity is carried across the bridge explicitly; it is not inferred from DOM geometry. |
| Nested supported text containers | Container-relative offsets are resolved through the accepted traversal container order; the bridge never flattens nesting. |
| Stale DOM / stale snapshot | A coordinate derived from a superseded projection or a non-owned snapshot is rejected. |

Two binding rules: **no silent snapping** of invalid positions to unrelated valid positions (`mapPosition` already answers
`unmappable` rather than snapping, and the bridge must not undo that by clamping), and **no stale coordinates** applied to a
newer snapshot. Any intentional browser-position normalization policy must be explicitly proposed and reviewed — see §12
open questions.

## 7. AD-P06 — Rendering profile

A limited flow-document renderer: paragraphs, text runs, supported inline formatting, basic line breaks and tabs, empty
paragraphs, and supported read-only structural projections, with a **positive rendering coverage matrix**
(`milestones/WE-M1.4-P-RenderingCoverage.md`). Unsupported and opaque content is preserved in the canonical snapshot and
shown as a safe explicit placeholder.

Rendering support is **not** mutation authorization. Pagination, fixed layout and production document layout are not
implemented — they remain the `DEFERRED` `src/layout/index.ts` concern pointing at WE-M1.6, and `src/rendering/index.ts`
stays a stub. The Playground renderer therefore lives **outside** the frozen engine bundle.

## 8. AD-P07 — History boundary

The session retains only the current owned snapshot and necessary transient interaction state. No undo/redo, no inverse
mapping, no snapshot history, no typing-grouping policy. Diagnostic summaries are bounded in count and payload size. Old
snapshots and mappings must not be retained indefinitely through inspector records, closures or event listeners.

This is a decision, not a temporary limitation: WE-M1.5 history work must not find itself inheriting an accidental history
buffer from the Playground. The retention rules are:

| Record type | Bound |
|---|---|
| Diagnostic summary records | fixed ring buffer, oldest evicted; each record's payload is a bounded summary, not a document |
| Transaction result retention | the current result only; the origin snapshot is released once the result is adopted |
| Mapping records | the current mapping only, consumed by the bridge then released |
| Inspector views | render from current state; no retained history arrays |
| Event listeners | removed on replacement and disposal; no closure capture of superseded snapshots |

Native browser history operations (back/forward, `document.execCommand`, `designMode`) must not bypass canonical transaction
authority: they arrive as unexpected DOM mutations and are recovered by re-projection.

## 9. AD-P08 — Development isolation

The Playground is development infrastructure. Isolation is defined at three levels, and **hiding a navigation link is not
sufficient isolation** — the lesson already recorded as **TD-67**.

The existing pattern to be consistent with: `Components/Pages/EngineInteropSmoke.razor` (`@page "/engine-interop"`) renders
`EngineInterop.razor`, which dynamically imports the fingerprinted `js/engine/index.mjs` plus
`js/engine-interop/verification.mjs` (14,568 bytes) and reads `registeredRootCount` back to prove one shared module instance.
That route is **not** in `Components/Layout/NavMenu.razor`, yet it is still published and reachable — precisely the TD-67
concern. TD-67 is accepted as temporary development-infrastructure packaging debt with a deployment-readiness requirement
to exclude or restrict before production.

The Playground isolation policy must therefore address all three of:

1. **Build artifact** — the Playground browser code is not part of the accepted production engine bundle and is not
   referenced by production pages.
2. **Published asset set** — Playground JavaScript assets and sample documents are excluded from, or restricted in, the
   production publish output. Sample documents are authored content and must not be shipped as if they were user data.
3. **Host route** — the Playground route must be gated by more than absence from the navigation menu.

The exact mechanism is an open item for review (§12): a build-time exclusion, a compile-configuration flag, a runtime
development-environment gate, or a Blazor conditional page. P.0 does not choose it and does not change packaging. What P.0
does require is that no option relying solely on hidden navigation is accepted, and that no unauthenticated production
document-editing endpoint is introduced.

## 10. Module responsibilities

The directive's suggested boundaries, mapped onto this repository. These are conceptual boundaries; final paths and names
are proposed in `milestones/WE-M1.4-P-ImplementationPlan.md` §3.

| Responsibility | Scope | Depends on |
|---|---|---|
| **EditorSession** | owns snapshot, selection, generation, dispatch path, lifecycle | engine public surface; renderer; bridge; input adapter |
| **FlowRenderer** | snapshot → DOM projection; coverage matrix; placeholders; safe construction | engine snapshot queries only |
| **DOMPositionBridge** | DOM ↔ logical position and selection, both directions, with typed failure | renderer indexes; engine selection surface |
| **InputAdapter** | browser events → editing intents; controlled-input policy; refusal classification | DOM events only; emits intents, never commands |
| **SelectionController** | logical selection state, browser selection restoration, `selectionchange` suppression | bridge; engine selection surface |
| **DiagnosticsCollector** | bounded diagnostic records, typed refusals, latency samples | none (leaf) |
| **PlaygroundHost** | Blazor page, toolbar, inspectors, sample documents, export/import controls | all of the above |

Two separations are required by the directive and are architectural, not stylistic:

* **Reusable browser-side editing infrastructure is kept separate from Playground-specific presentation and inspection
  controls.** The first six responsibilities above are reusable; `PlaygroundHost` is not. WE-M1.5 must be able to build on
  the session without inheriting Playground UI.
* **DOM and Blazor dependencies stay outside the accepted browser-independent transaction engine.** `src/**` is unchanged.

## 11. Transaction lifecycle

One session-level transaction dispatch path. Every browser intent resolves to exactly one dispatch.

**For applied results:**

1. **Adopt** the engine-owned result snapshot as the session snapshot and advance the generation.
2. **Resolve** the intended post-command selection using accepted mapping semantics (`mapPosition` / `mapSelection` against
   the published mapping) plus explicit interaction policy. Command-specific policies are in
   `milestones/WE-M1.4-P-InteractionContract.md` §6.
3. **Render** the result (re-project, rebuild derived indexes).
4. **Restore** the browser selection from the resolved logical selection, with `selectionchange` suppression.
5. **Publish** a bounded diagnostic summary.

**For no-change results:** preserve origin snapshot identity (`applyTransaction` returns the origin snapshot with
`commandsApplied: 0`), avoid unnecessary document reconstruction, preserve valid selection state.

**For refused results:** preserve the origin snapshot, preserve or safely restore the pre-command selection, report the
typed refusal, publish no partial edits.

Stale selection coordinates must never be applied to a newer snapshot: the dispatch path binds every coordinate to the
generation it was resolved against and rejects a mismatch. Reentrancy is protected by a single dispatch guard, and
`selectionchange` is suppressed during controlled rendering and restoration so the bridge does not feed its own restoration
back in as a user intent. Event ordering is: intent resolution → dispatch → adopt → map → render → restore → publish.

## 12. Ambiguities and architectural alternatives requiring review

Recorded for the architectural review; P.0 does not resolve them silently.

| # | Question | Options | Why it matters |
|---|---|---|---|
| Q-P01 | Does `contenteditable` get used at all, or does the Playground use a non-editable projection with a synthetic caret? | (a) `contenteditable="true"` + intercept-everything; (b) `contenteditable="false"` + full synthetic caret and keyboard handling; (c) `contenteditable="true"` restricted to a narrow allow-list of `inputType` values | (a) gives native caret/scroll/IME behaviour but maximizes uncontrolled mutation risk; (b) is the most canonical-safe but must reimplement caret rendering and scrolling; (c) is a middle policy that needs an explicit reviewed allow-list |
| Q-P02 | Is any browser-position normalization acceptable, or is refusal the only response to an unmappable DOM position? | (a) refusal only; (b) a narrow reviewed normalization (e.g. clamp into the owning block) with an explicit policy table | The directive forbids silent snapping and requires any normalization policy to be explicitly proposed and reviewed |
| Q-P03 | Exact plain-text clipboard policy for P.0 approval | (a) single-line paste only, multiline refused; (b) multiline paste allowed only as a single `insertText` of text containing no newline (impossible by construction, so effectively (a)); (c) multiline paste refused entirely with a typed reason | Multiline paste must not silently expand the accepted mutation contract — canonical text cannot contain a newline, so multiline paste has no single-command representation |
| Q-P04 | Does P.1 change host packaging (which would begin resolving TD-67), or is packaging isolation deferred to a later checkpoint? | (a) P.1 introduces the build/publish exclusion; (b) P.1 ships a route-gated dev page and packaging isolation is a P.4 or post-P task | Decides whether TD-67 is touched at all inside WE-M1.4-P, and the directive requires consistency with it |
| Q-P05 | Does the Playground get its own published bundle, or is it served unbundled in development? | (a) separate Vite lib build, fingerprinted, published only under a dev configuration; (b) unbundled TS compiled and served in dev only | Affects CI wiring, the production asset-exclusion assertion, and whether the accepted 389,556-byte bundle figure stays literally unchanged |
| Q-P06 | How does the session author `splitBlock.newId` without collision? | (a) session-local counter validated through the snapshot query surface before dispatch; (b) reuse the existing id-generation approach if one is already public | `newId` must satisfy `nodeIdShape` (1–64 chars from `[A-Za-z0-9_-.:]`, `structuralMutation.ts` line 329) and be unused, else `transaction.identityInvalid` |
| Q-P07 | Collapsed-selection formatting: what does the Playground present when the engine's accepted limitation applies? | (a) refuse with a typed reason; (b) apply and show the known limitation; (c) hide the control | Pending typing marks are not authorized; collapsed-selection formatting remains subject to existing engine limitations |
| Q-P08 | Which read-only structural projections are in the P.1 rendering profile? | blockquote, list, heading, code, table, image, horizontalRule, pageBreak, group, opaque | Determines the positive coverage matrix and whether unsupported blocks are placeholders or read-only projections |
| Q-P09 | Are the reusable browser components part of the shipped product surface even when the Playground is excluded? | (a) shipped as a separate library artifact; (b) shipped only with the Playground | Decides whether "potentially reusable" implies a product-visible API surface that needs its own governance |

## 13. What this milestone does not do

No new engine mutation commands. No upstream `DocumentPlatform` or DJSON changes. No cross-container mutation expansion.
No pending typing marks. No advanced revision authoring. No rich HTML clipboard. No full IME composition implementation.
No table or image authoring. No pagination. No production editing UI. No history or undo/redo. No inverse mapping.
No collaboration. No incremental engine-index redesign. No unrelated performance optimization.

WE-M1.5 and WE-M1.6 remain unauthorized.

## 14. P.0 architectural disposition (accepted, 2026-12-08)

The architect accepted the fundamental architecture and AD-P01 through AD-P08, approved WE-M1.4-P.1, and resolved the §12
questions as follows. The dispositions are normative from here; the open-question table above is retained as the record of
what was asked, not as a live choice.

| # | Disposition | Effect on this document |
|---|---|---|
| Q-P01 | **Option (c)** — controlled `contenteditable` with an explicit supported-intent allow-list. Cancel supported and unsupported cancelable mutation events before native mutation; detect and recover non-cancelable or unexpected mutations from the authoritative snapshot. | §5 AD-P04 is realized as option (c). P.1 remains read-only: no interactive mutation handling is implemented at P.1. |
| Q-P02 | **Option (b), narrowly** — normalization is permitted only between *equivalent DOM representations of the same logical position*. Invalid surrogate-pair interiors, invalid mutation caret boundaries, stale projections and out-of-range positions are rejected. No silent relocation to another logical offset. Any further normalization requires review. | §6 AD-P05's "no silent snapping" rule stands; the equivalence class is defined in `WE-M1.4-P-InteractionContract.md` §5 (amendment F03). |
| Q-P03 | Approved for **P.3**, not P.0/P.1: single-line plain-text paste, supported copy and supported cut; `text/plain` consumed and HTML ignored when both are present; HTML-only, image, file and multiline paste refused; empty paste is no-change; paste over a supported selection uses `replaceSelection`; clipboard projection must be explicit for atomic and unsupported content. | §12 row retained; the policy is written in `WE-M1.4-P-InteractionContract.md` §8. No clipboard mutation integration at P.1. |
| Q-P04 | **Option (a)** — P.1 introduces the build/publish opt-in, disabled by default for production publication. Hidden navigation is explicitly not isolation. | §9 AD-P08 is realized at P.1. TD-67 gains isolation evidence but stays open until that evidence is reviewed. |
| Q-P05 | **Option (a)** — separate browser-layer and Playground artifacts, with the engine dependency externalized and no second engine instance bundled. The accepted browser-independent engine bundle is preserved. | §10 module boundaries are realized as proposed; the shared engine module instance must be proven, not assumed. |
| Q-P06 | **Option (a)** — bounded session-local deterministic candidate generation with collision checking through the public snapshot query surface. The engine remains the final identity authority; no new engine identity API. **Implementation deferred to P.3.** | §12 row resolved; nothing at P.1 authors an identity. |
| Q-P07 | Formatting controls are **disabled** when the accepted engine does not authorize the current selection, with typed refusal retained as a backstop. No pending typing marks. | §12 row resolved; controls do not exist at P.1. |
| Q-P08 | Approved as the limited flow rendering profile: paragraphs, headings, code blocks, text runs, line breaks and tabs render; blockquotes, groups, lists and tables render as read-only structural projections; unsupported content uses safe placeholders. Mutation authorization is reconciled **separately** for every command family and container type — rendering authorization never implies mutation authorization. | §7 AD-P06 and `WE-M1.4-P-RenderingCoverage.md` are the profile of record. |
| Q-P09 | The browser infrastructure is potentially reusable but **development-only for this milestone**: no permanent production-facing browser API, and the browser artifact is not shipped in the default production publication. | §10 keeps the layer separate and reusable in shape while §9 keeps it out of production. |

Two normative amendments were folded into this document:

**F01 — applied result with unmappable selection.** An origin-owned logical selection is **never** retained as the active
selection of a result snapshot. An applied transaction stays applied even when selection mapping or restoration fails: the
session retains the accepted result snapshot, clears the invalid active selection, publishes a typed interaction diagnostic,
and allows a new valid selection to be established. No replacement caret is fabricated. This supersedes the §11 wording that
suggested the pre-command selection could be preserved across an applied result.

**F05 — generation separation.** *Snapshot generation* and *projection generation* are distinct counters. A projection rebuild
with no snapshot change still invalidates old DOM handles. Both generations have defined lifecycle behaviour, restated in
§3.1/§3.2 of this document as: a snapshot-generation change invalidates logical selections, DOM handles and mapping results;
a projection-generation change invalidates DOM handles only, and leaves the logical selection valid.

A further constraint, recorded as **F02** in `WE-M1.4-P-InteractionContract.md`, notes that the §11 synchronous reentrancy
guard is necessary but not sufficient: delayed `MutationObserver` and `selectionchange` delivery must be handled by expected-event
ownership, observer lifecycle and projection-generation checks. The complete policy is deferred to P.2/P.3.

## 15. P.1 implementation record (2026-12-08)

This section distinguishes **the architecture as approved** from **the architecture as implemented and verified**. P.1 does not
re-open any disposition above; it reports which of them P.1 has evidence for.

| Decision | P.1 status |
|---|---|
| AD-P01 canonical authority | **Held.** The session owns one snapshot at a time and every read the page performs goes through the snapshot query surface or the inspector's serialization of it. The e2e suite asserts that no control on the page can change the canonical document, and that export re-imports byte-identically. |
| AD-P02 editor session | **Implemented for the read-only subset.** Initialization, owned snapshot, snapshot generation, projection generation, validated replacement, refused-import preservation, idempotent disposal, listener/projection cleanup and bounded diagnostics all exist and are tested. No mutation dispatch path exists, as P.1 requires. |
| AD-P03 browser-local editing | **Held, and strengthened.** There is no per-keystroke interop because there are no keystrokes yet; the one place a document enters the session crosses browser→browser (the page's textarea is read by the Playground module), so no server round trip sits in front of document entry either. |
| AD-P04 controlled input | **Not started, by design.** No `contenteditable`, no `beforeinput`, no `keydown` handling exists at P.1. The page carries no `contenteditable` attribute at all, which the .NET suite asserts. |
| AD-P05 DOM position bridge | **Not started, by design.** P.2 scope. The code vocabulary deliberately omits every position-mapping code (see `WE-M1.4-P-InteractionContract.md` §13). |
| AD-P06 rendering profile | **Implemented** as the approved positive profile, with read-only structural projections and bounded placeholders. |
| AD-P07 history boundary | **Held.** No snapshot history, no inverse mapping, no typing grouping. Diagnostic records are ring-buffered at 200 and payload-bounded at 512 characters; the e2e suite asserts the cap holds under repeated refusals. |
| AD-P08 development isolation | **Proven at three levels** — compilation (`Content Remove`), publication (the assets are absent from a default `dotnet publish`) and routing (the published app answers 404 for `/playground` and every development module URL). The environment gate is now evaluated at render time, so a non-development host never receives the controls. |
| F01 | **Not exercised at P.1** — there is no applied transaction to map a selection for. The rule is recorded, not yet evidenced. |
| F05 generation separation | **Implemented and tested.** A re-project command moves the projection generation with the snapshot generation unchanged, and the old DOM handles are invalidated; the e2e suite asserts both counters independently. |
| F07 allowances | **Implemented as gates.** Each allowance is crossed by a test that asserts refusal and asserts that the canonical document was not truncated. |

One architectural fact P.1 established that the P.0 plan left open: **the engine is injected, not imported.** Neither published
artifact contains an engine import, so Q-P05's "do not bundle a second engine instance" is satisfied by construction rather than
by a build-time rewrite, and the shared-instance property is proven behaviourally through the engine's own registered-root
registry. See `WE-M1.4-P-ImplementationPlan.md` §10 for the full deviation list.

## 16. WE-M1.4-P.1-R1 record (2026-12-09)

The architect reviewed the P.1 submission and recorded a **conditional acceptance**: the fundamental architecture and
AD-P01–AD-P08 are **approved**, and **WE-M1.4-P.1-R1** is authorized to correct six specific points (F01–F06) rather than
re-open the architecture. Nothing in R1 changes a decision below; R1 makes three of them **stronger** and turns two recorded
rules into **implemented facts**.

| Decision | R1 status |
|---|---|
| AD-P01 canonical authority | **Held, and strengthened by F03.** Replacement is now prepare-then-commit: a validated candidate snapshot and a detached candidate projection are built with the active pair untouched, and only on success are they adopted together. A refusal preserves snapshot **identity**, snapshot generation, projection generation, the projection root and every live DOM handle, so there is no interval in which the presented document and the authoritative snapshot disagree. |
| AD-P02 editor session | **Held.** Document replacement and disposal semantics are now the R1 definitions: replacement adopts a prepared candidate atomically, and disposal is idempotent and irreversible — a superseded attach, a replaced host, a disposed session and a superseded asynchronous file read are each refused rather than resurrecting state. |
| AD-P03 browser-local editing | **Held, and strengthened by F04.** The new file-open path is browser-local end to end: the browser reads the chosen `File`, checks `File.size` before reading contents, and hands the text to the same canonical session boundary. No document-sized value crosses Blazor interop in either direction, and there is no server-side upload. |
| AD-P06 rendering profile | **Held, and made accountable by F02.** The positive profile is unchanged; what changed is that its resource use is now **measured before allocation** rather than audited afterwards, in four distinct domains (structural occurrences, generated DOM nodes, projected text units, derived index entries) with a closed node ledger the renderer verifies against its own output on every build. |
| AD-P07 history boundary | **Held, and strengthened by F06.** Diagnostic summaries remain ring-buffered and payload-bounded, and are now additionally bounded **in serialized bytes** at the point they cross into .NET, so neither the record allowance nor the payload cap can be the only thing limiting what a diagnostic response costs. |
| AD-P08 development isolation | **Proven, and TD-67 closed on it.** The R1 review accepted the `WebEditorDevTooling` default-false exclusion mechanism as the way development infrastructure is excluded from published output, so the deployment-readiness requirement TD-67 carried is met and the item is closed within its original packaging scope. |
| F01 allowance ownership | **Corrected.** One frozen default record, caller overrides that may narrow but never bypass an explicit ceiling, and an **owned immutable** effective record per consumer — no mutable effective allowance is handed to a caller, and the session, renderer and diagnostic collector hold the *same* resolved record by identity. |
| F03 replacement atomicity | **Corrected**, superseding the P.1 adopt-render-rollback mechanism (deviation D-P01-07). |
| F06 interop response bounds | **Corrected.** A conservative aggregate budget applies to **every** variable-length browser→Blazor response — diagnostics, inspection and export envelopes — measured in actual JSON wire bytes rather than characters, because the interop encoder expands markup and all non-ASCII to six bytes per code unit. Canonical export content is never trimmed; it leaves as an object URL. |

Two architectural facts R1 established that the P.1 record left implicit. First, **a character bound is not a response bound**: the
accepted 64 KiB inspector allowance could legally produce a ~384 KiB interop message, so the aggregate budget is expressed in
serialized bytes and the measurement is the encoder's own escaping rules. Second, **presentation bounds must be reserved, not
checked after the fact** — an allowance discovered to be exceeded after allocation has already spent the resource it was meant
to limit, which is why the renderer predicts a node's cost, reserves it, and refuses before allocating.

**WE-M1.4-P.2 remains unauthorized pending architectural review of R1.** No new engine API, command, allowance or public
surface was introduced, and `codes.ts` is unchanged: R1 reuses the existing refusal vocabulary, which is the evidence that no
interaction or editing layer was added to satisfy the corrections.

## 17. WE-M1.4-P.2-CP0 record (2026-12-09)

The architect reviewed R1 and recorded a **conditional acceptance**: F02, F03 and F04 are **accepted** on the submitted evidence,
the §4 presentation ceilings are **approved as written**, and three points required localized closure — **C01** (allowance
provenance), **C02** (pending-attachment lifecycle) and **C03** (complete response budget and export closure). CP0 also carries
the two mandatory preparation items: **shared browser-module integration** and the **P.2 implementation plan**. No separate R2
milestone was required. Nothing below changes an approved decision; CP0 makes two of them *enforceable* and resolves one recorded
deviation.

| Decision | CP0 status |
|---|---|
| AD-P01 canonical authority | **Held unchanged.** CP0 touches no canonical state path. The prepare-then-commit replacement R1 introduced is not re-opened, and the shared-module work changes only *which module instance* the code lives in, never what it owns. |
| AD-P02 editor session | **Held, and its lifecycle is now explicit.** Attachment ownership is a **token the page issues**, not something the browser infers from an engine URL or a container id. Disposal invalidates an attachment that is still importing the engine, so "dispose before it finished attaching" is a defined state rather than a race. |
| AD-P03 browser-local editing | **Held, and strengthened by C03.** The aggregate response budget now covers the **whole envelope** — discriminator, wrapper fields and payload — and has a documented **minimum**, so a caller cannot request a budget smaller than the fixed part of the response it asked for. |
| AD-P06 rendering profile | **Held unchanged.** The coverage matrix and the four accounting domains are exactly as R1 recorded them; CP0 changed no renderer rule. |
| AD-P07 history boundary | **Held, and strengthened by C03.** Diagnostic publication is wrapper-aware, and every variable-length **refusal** field is payload-bounded at the point of construction, so a refusal cannot become an unbounded channel while the accepted records remain bounded. |
| AD-P08 development isolation | **Held, and re-proven after the module change.** The shared-module build changes how the Playground artifact *references* the browser layer; development-only packaging and default-production isolation were re-verified against the new artifacts, and the browser layer remains absent from published production output. |
| F01 allowance ownership (C01) | **Corrected.** Ownership is now **provenance**, not frozenness: only records the resolver itself created qualify for the identity fast path, and an accepted external value is captured **once** and then validated and consumed from that capture. `Object.isFrozen` was never a statement about value immutability — a frozen object can hold accessors that answer differently on every read. |
| F05 host lifecycle (C02) | **Corrected.** Attachment ownership, container **element identity**, post-import rechecks and obsolete-component disposal are now owned explicitly; a failed or superseded attachment registers no root and retains no session. |
| F06 response bounds (C03) | **Completed.** Blob creation is gated on a successful, complete canonical serialization, and the encoding model is described honestly as a **conservative estimate of the interop encoder**, not measured transport framing. |
| D-P01-02 browser-layer duplication | **Resolved.** The Playground now *imports* the shared browser module instead of embedding a second copy, so there is one browser-infrastructure runtime per resolved module identity and one engine per editor runtime. This was a mandatory P.2 entry requirement, and it was done **without** adding any selection or editing infrastructure. |

Two architectural facts CP0 established. First, **frozenness is not ownership**: an identity fast path over configuration records
is only sound if the identity belongs to the resolver, which is why provenance is tracked privately rather than inferred from
`Object.isFrozen`. Second, **module identity is a runtime property, not a build-time one**: the Playground artifact's own import
of the shared browser module is resolved by the browser through the import map Blazor already emits, so the proof of a single
instance is a served-artifact and runtime-behaviour observation — patching the prototype reached by the *page's* import and seeing
the Playground's rendering change — and not an artifact-size comparison or a specifier search.

**WE-M1.4-P.2 selection implementation remains unauthorized pending review of CP0 and `WE-M1.4-P.2-ImplementationPlan.md`.**
`codes.ts` is again unchanged at CP0, and the eight unresolved P.2 questions are recorded in the plan rather than answered in code.
