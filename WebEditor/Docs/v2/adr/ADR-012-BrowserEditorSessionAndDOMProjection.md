# ADR-012 — Browser editor session and canonical DOM projection

**Status:** proposed at WE-M1.4-P.0 (2026-12-08). **Not accepted.** This ADR records the decision that WE-M1.4-P.0 was
authorized to prepare; it becomes **accepted** only at a WE-M1.4-P architectural review checkpoint, and only after the
P.1–P.4 implementation checkpoints are authorized, delivered and reviewed. Recording a proposed ADR is not implementation
authorization for any later checkpoint, and it does not authorize WE-M1.5 or WE-M1.6.
**Date:** 2026-12-08
**Decides:** that interactive browser editing is hosted by a browser-local editor session that keeps the engine-owned
canonical DJSON snapshot as the sole authoritative document state, treats the DOM as a disposable presentation
projection, and performs all keystroke processing, DOM position resolution, selection maintenance and transaction
dispatch in TypeScript with no per-keystroke .NET round trip.
**Supersedes:** nothing. `adr/ADR-005-BlazorInterop.md` (the Blazor interop boundary) and `ARCHITECTURE.md` revision
1.1 §"Logical layers" (which already lists a "Browser editor session (TypeScript proposed)" layer) are **referenced and
formalized, not replaced**. `adr/ADR-010-LogicalPositionsAndSelections.md` remains the position and selection contract
and is not amended; this ADR adds the browser-side mapping requirements that build on it. `adr/ADR-011-TransactionsAndPositionMapping.md`
remains the transaction and mapping contract; this ADR consumes its published mapping semantics and adds no new engine
capability.
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. The pinned upstream contract, its fixtures and its expectations are not
modified by this decision, and neither is the accepted WE-M1.4 engine API surface.

## Context

WE-M1.4 is complete within its authorized scope: the engine can load, validate, serialize, query, mutate through seven
command kinds, and map positions and selections across a transaction boundary, with 2,181 TypeScript tests across 99
files, 123 .NET tests, 53 pinned upstream fixtures, and an accepted production bundle of 389,556 bytes. What it cannot
do is be **used**. The only browser surface is `WebEditor/EditorEngine/src/interop/bootstrap.ts` (four functions: `ping`,
`registerRoot`, `registeredRootCount`, `disposeRoot`) and the read-only `EngineInterop.razor` verification host, which
invokes engine functions directly from a Blazor page. There is no way to place a caret, select a range, type a character
or see a document rendered.

The engine is deliberately DOM-free and browser-independent, and that is a hard-won property: its positions are
container-relative logical positions measured in Unicode code points, its offsets are validated against snapshot
ownership, and its `src/rendering/index.ts`, `src/layout/index.ts` and `src/history/index.ts` layers are explicit
`DEFERRED` stubs pointing at WE-M1.6. A playground that wants real editing therefore has to bridge two coordinate
systems that are not the same, and the repository has no contract for that bridge.

Two failure modes are equally unacceptable and pull in opposite directions. If the DOM is allowed to be the thing the
user edits (a `contenteditable` region whose mutations are read back into the model), the canonical snapshot stops being
authoritative, UTF-16 offsets leak into logical space, and every browser normalization decision silently becomes a
document decision. If instead the engine is treated as the only thing that can be touched and the DOM is rebuilt from
scratch on every keystroke with no selection restoration, editing is unusable and caret position is lost on every
command. The resolution has to be a **session** that owns both sides under a strict ordering: the browser proposes an
intent, the engine decides, the DOM is re-projected from the result, and the browser selection is restored from the
engine's mapped selection — never the other way around.

This ADR also has to hold a development-only tool inside a repository whose governance forbids unapproved production
surface. The existing verification host already demonstrates the problem: the `/engine-interop` route is absent from
`Components/Layout/NavMenu.razor` but is still published and reachable, which is exactly the concern recorded as
**TD-67**. A playground must not repeat that pattern at a larger scale.

## Decision

### AD-P01 — Canonical authority is unchanged by the browser

The engine-owned canonical DJSON snapshot remains the **sole authoritative document state** in the presence of a browser.
The DOM is a **presentation projection** of that snapshot, disposable and rebuildable at any time.

No parallel mutable document model, no DOM-derived canonical model, and no alternate editor engine is authorized. Derived
rendering indexes (DOM node ↔ logical run tables, per-node offset tables, block identity tables) and transient interaction
state (caret, selection, focus, modifier tracking, diagnostic records) are permitted, and are explicitly **not** document
state: they may be discarded and recomputed at any point without changing the document.

Consequences that are now binding:

* Any DOM content the user did not go through `applyTransaction` is not in the document, and the session must be able to
  prove that. Recovery from unexpected DOM mutation is **re-render from the owned snapshot**, never import from the DOM.
* A DOM node is never a handle on document state. It is a handle on a rendering of a snapshot that may already be
  superseded, so every DOM-derived coordinate carries the snapshot identity it was derived from and is rejected if that
  identity is not the session's current owned snapshot.
* The engine's four coordinate spaces (occurrence identity, execution-stage offsets, internal stage-relative replay
  coordinates, fully resolved public mapped positions — `ENGINE_API.md` §9.5) are not collapsed by the bridge. In particular
  a public `MappingStepRecord`'s offsets are **not** replayable positions, so the session must use `mapPosition` /
  `mapSelection` and must never feed step offsets back into the bridge.

### AD-P02 — A browser-local editor session is the single interaction authority

Introduce a browser-local **editor session** object that coordinates, in one place: the current owned snapshot; the current
logical selection; rendering; browser interaction; transaction execution; selection restoration; and bounded diagnostic
reporting. It is the only component permitted to hold the current snapshot, and the only path by which a browser intent
becomes an engine command.

Lifecycle semantics are defined (see `milestones/WE-M1.4-P-Architecture.md` §3): **initialization** (adopt a validated
snapshot, build the projection, install listeners), **document replacement** (a new document is adopted only after it
passes the existing canonical validation boundary; a refused import leaves the current session document and selection
state intact), and **disposal** (listeners removed, projection detached, snapshot reference released, diagnostic records
cleared). Disposal is idempotent and a disposed session refuses further interaction rather than throwing.

The session does **not** require new public engine APIs. It consumes the frozen WE-M1.4 surface only: `loadDocument`,
`validateDocument`, `serializeDocument`, `createSnapshot`, snapshot query methods, `isOwnedSnapshot`, `snapshotAddress`,
`addressText`, the selection surface (`createPosition`, `resolvePosition`, `comparePositions`, `normalizePosition`,
`moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`, `selectRange`) and the transaction surface
(`applyTransaction`, `mapPosition`, `mapSelection`, `isOwnedMapping`). Any proposal to add engine API for the playground's
convenience is out of scope for P.0 and requires separate architectural approval.

### AD-P03 — Editing happens in the browser; Blazor is the host

Keystroke processing, DOM position resolution, selection updates and transaction execution live in **TypeScript**. Blazor
provides the host page, development controls and application-level interoperability only.

* **No per-keystroke .NET round trip.** A typing session must not cross the interop boundary per character. The engine
  bundle is already loaded once into the page (`EngineInterop.razor` proves a single shared module instance through
  `registeredRootCount`); the session lives in that same module instance.
* **No new UI framework.** No React, no Vue, no Angular. The playground is plain DOM construction plus the existing
  Blazor host.
* **DOM and Blazor dependencies stay out of the engine.** The reusable browser editing infrastructure is a **separate**
  published artifact from the frozen engine bundle. `WebEditor/EditorEngine/src/**` keeps its DOM-free property and its
  accepted 389,556-byte production bundle is not modified by playground additions.

### AD-P04 — Controlled input, with refusal as a first-class outcome

Browser editing intents must be translated into **accepted engine commands**. Where `contenteditable` is used at all, it
operates under a **controlled editing policy**: the session intercepts input before the browser mutates the projection,
dispatches the corresponding command, and re-projects from the result. The browser's own mutation of the projection is
not allowed to become canonical document state.

The full event support and refusal matrix lives in `milestones/WE-M1.4-P-InteractionContract.md` §4. The decision recorded
here is the shape of it: every browser editing event is classified as **supported**, **refused with a typed reason**, or
**ignored with a recorded reason**, and there is no fourth category of "silently allowed".

* Text input is **not** taken from `keydown` alone. `beforeinput` is the authoritative text-intent signal; `keydown` drives
  navigation and deletion intents only.
* Unsupported composition (IME) must **fail safely without corrupting the document**: composition is detected, refused
  with a typed reason, and the projection is re-rendered from the owned snapshot. A complete IME composition system is
  explicitly not implemented in this milestone.
* Non-cancelable `input` events (the browser already mutated the projection) are treated as an **unexpected DOM mutation**
  and trigger snapshot-based recovery, not import.
* Native browser history operations must not bypass canonical transaction authority.

### AD-P05 — A bidirectional DOM ↔ logical position bridge with explicit failure

Define bidirectional mapping between browser DOM positions and engine logical positions, accounting for UTF-16 code-unit
offsets, Unicode code-point offsets, grapheme boundaries, empty paragraphs, zero-length text runs, adjacent runs,
formatting boundaries, atomic inline items, line breaks and tabs, forward and backward selections, logically collapsed
selections, affinity, nested supported text containers, and stale DOM nodes and stale snapshot ownership.

The bridge uses **accepted engine caret and selection semantics** and introduces **no competing grapheme segmentation
rules**: navigation is performed by `moveCursor` and validated by `resolvePosition` / `normalizePosition`, so the engine
remains the only source of segmentation and caret validity.

Two rules are binding and are the reason this decision exists:

1. **No silent snapping.** An invalid DOM position is reported as unmappable. `mapPosition` already answers `unmappable`
   rather than snapping, and the bridge must not undo that by clamping. Any intentional browser-position normalization
   policy must be explicitly proposed and reviewed, not introduced as an implementation convenience.
2. **No stale coordinates.** A DOM-derived coordinate is bound to the snapshot it was projected from. If the session's
   owned snapshot has changed, the coordinate is rejected rather than reinterpreted.

### AD-P06 — A limited flow-document rendering profile with a positive coverage matrix

Implement a limited flow-document renderer covering paragraphs, text runs, supported inline formatting, basic line breaks
and tabs, empty paragraphs, and supported read-only structural projections, with a **positive rendering coverage matrix**
(`milestones/WE-M1.4-P-RenderingCoverage.md`). Unsupported and opaque content is **preserved in the canonical snapshot**
and shown as a safe explicit placeholder in the projection.

Rendering support is **not** mutation authorization: a rendered construct is editable only if the accepted command coverage
matrix authorizes it. Pagination, fixed layout and production document layout are not implemented (they remain the
`DEFERRED` `src/layout/index.ts` concern pointing at WE-M1.6).

### AD-P07 — No history, and bounded retention

The session retains only the current owned snapshot and necessary transient interaction state. No undo/redo, no inverse
mapping, no snapshot history, no typing-grouping policy. Diagnostic summaries are **bounded** in count and payload size,
and old snapshots and mappings must not be retained indefinitely through inspector records, closures or event listeners.
This is a decision, not a limitation to be worked around later: WE-M1.5 history work must not find itself inheriting an
accidental history buffer from the playground.

### AD-P08 — Development isolation is enforced at the artifact and route level

The playground is development infrastructure. Isolation is defined at three levels — build artifact, published asset set,
and host route — and **hiding a navigation link is not sufficient isolation**, which is the lesson already recorded as
TD-67. The mechanism is specified in `milestones/WE-M1.4-P-Architecture.md` §8 and must be consistent with the TD-67
deployment-readiness requirement. No unauthenticated production document-editing endpoint may be introduced.

## Consequences

**Positive**

* The engine's DOM-free, browser-independent property survives interactive editing, which is the property WE-M1.5 and
  WE-M1.6 depend on.
* One session object means one transaction dispatch path, so the accepted transaction lifecycle (adopt result, map
  selection, render, restore selection, publish bounded diagnostics) is enforced structurally rather than by convention
  at each call site.
* The bridge is a testable unit with independently specified expected outcomes, so the UTF-16 / code-point / grapheme
  boundary problem can be pinned by real-browser tests instead of discovered in production.
* Reusable browser editing infrastructure is separated from playground presentation, so WE-M1.5 can build on the session
  without inheriting playground UI.

**Negative / costs**

* A second published JavaScript artifact and a second set of test roots (vitest include, Playwright projects) must be
  wired into the pipeline, and CI must grow a playground job.
* Re-render-and-restore on every applied command costs more than an incremental DOM patch would. That cost is accepted
  for correctness in this milestone and is measured, not hidden (`milestones/WE-M1.4-P-VerificationPlan.md` §6).
* Refusal-heavy input handling means some ordinary browser editing behaviour will visibly not work in the playground.
  That is intended, and each case must carry a typed reason the user can see.
* Selection restoration through `mapSelection` inherits the accepted WE-M1.4 collapsed-selection formatting limitations;
  the playground cannot present a better caret than the engine has.

## Considered alternatives

1. **DOM-as-source-of-truth with import-on-change.** Rejected: violates AD-P01, makes browser normalization decisions
   into document decisions, and cannot preserve unsupported or opaque content.
2. **Per-keystroke .NET round trips through Blazor interop.** Rejected: violates AD-P03, and puts the accepted engine
   bundle behind an interop hop whose latency would dominate the measurement the playground exists to take.
3. **Extending the engine bundle with DOM rendering.** Rejected: breaks the frozen 389,556-byte accepted production
   bundle, contradicts the `DEFERRED` rendering/layout layering, and puts DOM dependencies into browser-independent
   code that WE-M1.5 and WE-M1.6 must reason about.
4. **`contenteditable="true"` with the browser's native editing and no interception.** Rejected: uncontrolled DOM mutation
   becomes document state, and there is no path back to canonical authority.
5. **A full IME composition system.** Rejected for this milestone by the directive's scope exclusions; the safe refusal
   path is specified instead so composition cannot corrupt the document.
6. **A playground that reuses the `/engine-interop` route.** Rejected: that route is a verification harness with an
   established TD-67 packaging concern; merging an interactive editor into it would enlarge the concern it is meant to
   contain and blur verification evidence with development tooling.

## Amendments

None. This ADR is recorded as proposed at WE-M1.4-P.0 and carries no amendment. Accepted WE-M1.4 contracts are not
amended by it.
