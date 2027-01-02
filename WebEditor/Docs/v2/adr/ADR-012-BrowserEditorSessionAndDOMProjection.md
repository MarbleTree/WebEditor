# ADR-012 — Browser editor session and canonical DOM projection

**Status:** **accepted — architecture only** (revision 1.2, 2026-12-08). The architect accepted this ADR and AD-P01 through
AD-P08 at the WE-M1.4-P.0 review, subject to the amendments recorded below, and authorized WE-M1.4-P.1. **Acceptance of the
architecture is not acceptance of the implementation:** the ADR remains *pending verification* for every behaviour it describes
that has not yet been built and reviewed. At P.1 only the read-only session, the flow renderer and the development packaging
are implemented; the selection bridge, mutation dispatch, clipboard and identity authorship remain proposed until P.2 and P.3
are each authorized, delivered and reviewed. **P.2 through P.4 remain unauthorized**, as do WE-M1.5 and WE-M1.6.
**Date:** 2026-12-08
**Revision:** 1.12 (1.0 was the P.0 proposal; 1.1 records the accepted status and amendments; 1.2 records the P.1 implementation
status; 1.3 records the WE-M1.4-P.2-CP0 status below; 1.4 records the WE-M1.4-P.2a status; 1.5 records the WE-M1.4-P.2b status
at the end of this ADR; 1.6 records the WE-M1.4-P.2c-CP0 status at the end of this ADR; 1.7 records the WE-M1.4-P.2c
implementation status at the end of this ADR; 1.8 records the WE-M1.4-P.2c-R1 status at the end of this ADR, which supersedes
CP0's per-operation verification memo and P.2c's single-slot memo; 1.9 records the formal architectural acceptance of P.2c
and P.2c-R1 at the end of this ADR, which turns R1's pending-review governance note into an accepted one and records the four
findings P.3 planning must carry; 1.10 records the WE-M1.4-P.3 implementation status at the end of this ADR, which closes findings F-P3-01 and F-P3-02 in this ADR terms and makes mutation dispatch, clipboard and identity authorship actual rather than proposed; 1.11 records the formal architectural acceptance of P.3 at the end of this ADR, which turns the pending-review governance note into an accepted one and records the distinction between architectural acceptance and product-owner usability acceptance; 1.12 records the formal architectural acceptance of WE-M1.4-P.4.2a and its entire R1 corrective delivery at the end of this ADR, which confirms the navigation layer's ownership of geometry and native selection as this ADR intends and records that navigation performs no document mutation)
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

Accepted at the WE-M1.4-P.0 review (2026-12-08). The architecture stands; the following normative refinements were folded into
the milestone contracts, and they refine this ADR without changing its decision. Accepted WE-M1.4 contracts are not amended.

| # | Amendment | Where recorded |
|---|---|---|
| F01 | An applied transaction stays applied even when selection mapping fails; the result snapshot is retained, the invalid active selection is **cleared** rather than left origin-owned, a typed interaction diagnostic is published, and no replacement caret is fabricated. | `milestones/WE-M1.4-P-Architecture.md` §14 |
| F02 | A synchronous reentrancy guard is insufficient: expected-event ownership, observer lifecycle and projection-generation checks are required, and delayed self-generated events must not trigger recursive recovery while genuine later user events must not be suppressed. | `milestones/WE-M1.4-P-InteractionContract.md` §12 |
| F03 | Text-node UTF-16 offsets and element-node child-boundary indexes are distinct; logical code-point offsets and grapheme-aware caret boundaries are distinct; atomic items have one logical unit with no editable interior; acceptance is defined by logical round-trip equivalence rather than DOM-node identity. | `milestones/WE-M1.4-P-InteractionContract.md` §12 |
| F04 | An explicit event-authority policy with exactly one transaction per supported mutation intent; listener registration order is not event precedence; deletion uses accepted caret movement; typing over a non-collapsed selection uses `replaceSelection`; `Enter` over a non-collapsed selection is refused; no literal tab substitute. | `milestones/WE-M1.4-P-InteractionContract.md` §12 |
| F05 | Snapshot generation and projection generation are separate counters; a projection rebuild with no snapshot change still invalidates DOM handles. | `milestones/WE-M1.4-P-Architecture.md` §14 |
| F06 | Links are inert visual affordances for the milestone; fixed colour/style token mapping with unsupported-value fallback; hidden text is an inspection policy; presentation-only labels are distinguished from canonical content; byte stability is scoped to canonical serialized input. | `milestones/WE-M1.4-P-RenderingCoverage.md` §11 |
| F07 | Conservative Playground presentation allowances are fixed before the renderer is written, oversized work is refused without truncating the canonical document, and retention is asserted through reachable session state rather than GC timing. | `milestones/WE-M1.4-P-ImplementationPlan.md` §9 |
| F08 | The event-entry-to-selection-restoration timing is the **interaction-processing interval** and excludes browser paint; measurements are advisory, never timing-sensitive correctness assertions. | `milestones/WE-M1.4-P-VerificationPlan.md` §4/§8 |

## Implementation status (WE-M1.4-P.1, 2026-12-08)

The decision above is unchanged. This section records which parts of it P.1 has built and tested, so that acceptance of the
architecture and evidence for the implementation stay separate claims. Nothing here is authorized for P.2 or later.

| Consequence of this ADR | Status after P.1 |
|---|---|
| The engine-owned canonical snapshot is the sole authoritative document state. | **Implemented and verified.** A real browser asserts that no page control can change the canonical document, and that export re-imports byte-identically. |
| The DOM is a disposable presentation projection. | **Implemented and verified.** A re-project command moves the projection generation with the snapshot generation unchanged and invalidates the previous DOM handles. |
| A browser-local session coordinates snapshot, rendering, diagnostics and disposal. | **Implemented for the read-only subset** — initialization, owned snapshot, both generations, validated replacement, refused-import preservation, idempotent disposal, listener and projection cleanup, bounded diagnostics. |
| Keystroke processing, DOM position resolution and transaction dispatch live in TypeScript. | **Not started.** P.1 registers no input listeners and no `contenteditable`. The one document-entry path that exists crosses browser→browser, so no server round trip sits in front of it. |
| No second engine instance. | **True by construction, and proven behaviourally.** The engine is *injected*: neither published artifact contains an engine import or the `@marbletree/webeditor-engine` specifier, and the engine's registered-root count only moves when the page and the Playground module hold the same module object. |
| Development-only. | **Proven at compilation, publication and routing level.** A default `dotnet publish` omits the browser, Playground and verification-harness assets, and the published app answers 404 for `/playground` and each development module URL while still serving the unchanged engine asset. |
| Selection restoration, clipboard, identity authorship, controlled input. | **Proposed only.** No code, no tests, no claim. |

One implementation fact the ADR did not anticipate: the **Blazor server-mode interop boundary has a message-size cliff** (about
360 KB survives, about 640 KB kills the WebSocket and the page stops responding). This does not change the decision, but it
makes a normative rule for every later checkpoint: **nothing unbounded may be returned from JavaScript to C#.** The Playground
therefore exports through a browser-side object URL and a download affordance rather than returning canonical text. See
`milestones/WE-M1.4-P-ImplementationPlan.md` §10 D-P01-06.

### Status after WE-M1.4-P.2-CP0 (2026-12-09)

The decision and every amendment above are unchanged. CP0 closed three R1 corrections and integrated the shared browser module;
three consequences of this ADR moved from "true by construction" to "true by construction **and enforced**":

| Consequence of this ADR | Status after CP0 |
|---|---|
| No second engine instance. | **Still true, and now with a sibling guarantee:** there is one **browser-infrastructure runtime** per resolved module identity as well. The Playground artifact imports the shared browser module instead of compiling a second copy of it, so `EditorSession`, `FlowRenderer` and the allowance records are single definitions shared by the page and the Playground. Proven by served-artifact content plus a runtime prototype patch, not by artifact size. |
| A browser-local session coordinates snapshot, rendering, diagnostics and disposal. | **Strengthened at the boundary.** Attachment ownership is now an explicit **token issued by the page**, so disposal invalidates an attachment that has not finished importing the engine, a same-id replacement container is refused, and an obsolete component cannot release a newer component's host. The session's own semantics are unchanged. |
| Nothing unbounded may cross browser→host. | **Completed.** The aggregate budget now covers the **whole envelope** rather than the payload, every variable-length refusal field is bounded at construction, and the budget has a documented **minimum** so a caller cannot ask for a response that cannot fit. The encoding model remains a conservative estimate of the interop encoder, not measured transport framing. |
| Configuration handed to the session is trusted. | **Corrected.** An allowance record's authority comes from **private provenance**, not from `Object.isFrozen`: only resolver-created records take the identity fast path, and an accepted external value is captured once and then validated and consumed from that capture. |
| Selection bridge, mutation dispatch, clipboard, identity authorship. | **Still proposed only.** CP0 added no listener, no coordinate conversion and no code in the interaction vocabulary. |

The ADR's own consequence list did not anticipate that the browser layer would need to be a **shared module** rather than a
per-artifact copy; that is a packaging consequence of the same decision, and it is recorded here rather than as a new amendment.

### Status after WE-M1.4-P.2a (2026-12-10)

The decision, the amendments and the CP0 status above are unchanged. P.2a is the first checkpoint to implement part of
**AD-P05 — the DOM position bridge**, and it implements only the **scale-conversion half** of it: the arithmetic that maps a
UTF-16 code-unit offset to a Unicode code-point offset and back, with no DOM involvement at all.

| Consequence of this ADR | Status after P.2a |
|---|---|
| Browser-local editing logic lives in TypeScript. | **Extended as planned.** The coordinate conversion the bridge needs is now a shared browser-layer module (`browser/src/offsetMap.ts`) rather than something the Playground would have to define, so the Playground and the standalone browser verification keep one definition (D-P01-02 still holds: the Playground artifact is byte-identical to CP0 while the browser artifact grows). |
| Derived rendering indexes and transient interaction state are permitted (AD-P01). | **First such index exists, and it is bounded and owned.** A per-run sparse surrogate-pair index in a closure-private `Int32Array`, never reachable from the published object, with entries reserved before allocation. It is **not** a second document model: no text is retained, only offsets. |
| AD-P05 must account for UTF-16 and code-point offsets, and must not silently snap invalid positions. | **Implemented for the offset scales, and verified in both directions.** Illegal offsets — non-integer, out-of-range, surrogate-interior and malformed-text — are refused with typed reasons; nothing is relocated. The **DOM half** of AD-P05 (node provenance, child-boundary offsets, empty-paragraph carets, grapheme-boundary validation) remains **proposed**, and is P.2b scope. |
| Bounded diagnostic reporting and resource accounting (AD-P02, AD-P07). | **Extended.** Two approved presentation allowances join the effective record and travel through the C01 provenance mechanism, so the session, renderer, bridge and diagnostics collector still share one effective record. |
| Selection restoration, mutation dispatch, clipboard, identity authorship. | **Still proposed only.** P.2a registers no listener, publishes no interaction code and touches no selection type. |

One planning fact the ADR did not itself carry: the review's **Q-P2-01** decision makes illegal grapheme-interior caret placement a
**refusal**, and P.2a is explicit that code-point conversion is **not** grapheme validation — a caret inside a ZWJ emoji sequence
is a legal code-point boundary and is accepted here. Enforcing Q-P2-01 is therefore a P.2b bridge obligation that consumes this
module's output, not a claim P.2a makes.

### Status after WE-M1.4-P.2b (2026-12-10)

The decision, the amendments and the CP0 and P.2a statuses above are unchanged. P.2b completes the **other half** of
**AD-P05**: the bidirectional mapping between browser DOM positions and engine logical positions, over the addressable
projection P.2 established. **AD-P05 is now implemented rather than proposed**, within the coverage P.2 declared.

| Consequence of this ADR | Status after P.2b |
|---|---|
| The DOM is a disposable presentation projection; the engine snapshot is the sole authority (AD-P01). | **Enforced in the coordinate path.** A DOM position is accepted only when it carries **renderer-issued provenance** naming the canonical container, occurrence, snapshot and generation that produced the node. Root containment, DOM attributes, class names and caller-supplied metadata are all explicitly **not** ownership proof, so injected or foreign nodes inside the live root are refused. Nothing in the bridge infers canonical content from DOM text, markup or geometry. |
| Derived rendering indexes are permitted (AD-P01). | **Second index exists, generation-scoped and released.** One eager per-projection index of addressable nodes and container records, established during authorized rendering, released on projection replacement and on disposal, and never used as a fallback for a newer projection. A refused index leaves the read-only view intact but coordinate conversion explicitly unavailable. |
| AD-P05 must account for grapheme boundaries, empty paragraphs, zero-length runs, affinity and stale nodes, and must not silently snap invalid positions. | **Implemented and verified in both directions** over the addressable coverage. Caret legality is established from the **published** engine `resolvePosition` result, not from successful coordinate construction; a code-point coordinate inside a grapheme cluster is refused with the cluster bounds reported and is never relocated. Equivalent adjacent-run boundaries resolve deterministically under explicit affinity. |
| Do not introduce competing grapheme segmentation rules (AD-P05). | **Held.** The bridge contains no segmentation logic of its own; it consumes P.2a's offset map for scale conversion and the engine's caret facts for legality. |
| Bounded resource accounting (AD-P02, AD-P07). | **Extended to projection-wide scope.** Index entries, run records, node associations and container records are charged against one **aggregate** allowance before allocation, and one continuous conversion-work allowance spans all stages of a single conversion rather than restarting per stage. Delegated canonical engine calls are counted separately and are **not** claimed to be bounded by that allowance. |
| Selection restoration, mutation dispatch, clipboard, identity authorship. | **Still proposed only.** P.2b returns a DOM position representation; it does not own or restore the native browser `Selection`, registers no listener, and adds no editing behaviour. The Playground gained only a bounded, explicitly invoked **probe** control. |

One governance refinement this ADR should record: the interaction contract's **B-04** allowance described a mid-grapheme caret
as being *normalized* by `normalizePosition`. The review's **Q-P2-01** and the P.2b directive require **refusal** instead, and
P.2b implements refusal. **WE-M1.4-P.2b-R1 §7 resolves this differently from how it was first recorded:** the normative
text of B-04 is now **rewritten** to require exact caret validation through `resolvePosition` with refusal without relocation,
and the original allowance is preserved as the historical record in `milestones/WE-M1.4-P-InteractionContract.md` §16.1,
with the R1 change recorded in §17. The earlier note that the refinement was carried "rather than by rewriting B-04" is
superseded by that resolution; the revision history in the contract's §14 table is unchanged.

### Status after WE-M1.4-P.2b-R1 (2026-12-10)

The decision, the amendments, and the CP0, P.2a and P.2b statuses above are unchanged. **R1 is an implementation-correction
milestone, not a new decision:** it reopens P.2b's **C01** (aggregate resource accounting) and **C02** (the coordinate bridge)
for correction, and accepts **C03** and **C04** as delivered. The architecture this ADR proposes is unchanged; what changed is
how completely the implementation meets the resource and integrity obligations the ADR's consequences already imply.

| Consequence of this ADR | Status after R1 |
|---|---|
| Derived rendering indexes are permitted (AD-P01). | **Bounded by a complete inventory.** The retained index is now accounted across six kinds — container records, retained node associations, text-run records, pair-index elements, child-slot entries and cumulative-prefix entries — against one aggregate allowance per projection generation, with capacity reserved **before** each retained append. The earlier four-kind inventory under-counted child-slot and cumulative-prefix entries and could not cover non-text occurrences; that is corrected, not merely re-described. A separate, explicitly proven **temporary-construction** bound derived from `maxProjectedNodes` covers grouping and lookup collections that are released at the end of construction. Oversized projections are still refused **before** the retained slot table is built, and read-only rendering is preserved on refusal. |
| One continuous conversion-work allowance spans all stages of a conversion (as recorded after P.2b). | **Actually enforced pre-emptively.** P.2b's allowance was reported after the fact: several paths could return a successful coordinate whose charged work had already exceeded it, ancestor traversal was not charged at all, and the ancestor-hop limit was a hard-coded constant rather than the remaining allowance. R1 establishes **one budget per conversion**, reserves capacity before each charged operation (provenance lookup, ancestor hop, container and run lookup, integrity checks, text-divergence scan, child-slot resolution, prefix read, and the worst case of any offset-map search), passes the remaining allowance **into** offset-map conversion rather than handing it the configured default, and keeps a final defensive gate so no over-budget result can be published even if a stage miscounts. A zero remaining allowance is representable internally without substituting the default. The allowance is still **not** described as a bound on canonical engine work or wall-clock latency; engine calls remain separately counted as `delegatedCalls`. |
| The DOM is a disposable presentation projection; the engine snapshot is the sole authority (AD-P01). | **Now verified rather than assumed.** Renderer-issued provenance establishes node *ownership* but not that a node still sits where the projection placed it. R1 adds a bounded integrity policy on both conversion directions: active projection generation, actual renderer-issued node identity, expected container and inline occurrence, expected parent and wrapper relationship, child-slot identity and ordering, text-node coordinate consistency against the node's current content, empty-affordance structure, and validity of the returned DOM offset. Divergence is refused as `projectionStale`; it never reconstructs canonical content from the DOM and never mutates the canonical snapshot. The check is **relevant-path** scoped, so unrelated DOM damage may go unnoticed — recorded as a limitation, not a guarantee. |
| AD-P05 must not silently snap invalid positions and must state its coordinate scales. | **Scales are now explicit.** Refusal bounds carry a `boundScale` discriminator (`utf16-run-relative`, `codepoint-run-relative`, `codepoint-container-relative`, `dom-child-index`), and the surrogate upper boundary is corrected from `pairStart + 1` to `pairStart + 2`, so the addressable boundaries around a pair are `s` and `s + 2` with `s + 1` as the invalid interior. Grapheme-interior refusal remains `positionUnmappable` with a distinct sub-reason, per the R1 resolution. |
| Bounded diagnostic reporting (AD-P02, AD-P07). | **Extended, still bounded.** The development probe gained `boundScale`, `indexSlotEntries` and `indexPrefixEntries`; no unbounded diagnostic list is retained, and no new interaction vocabulary was added — the existing codes carry the new sub-reasons. |
| Selection restoration, mutation dispatch, clipboard, identity authorship. | **Still proposed only.** R1 registers no listener, no selection ownership, no keyboard or pointer handling, no editing input path and no interactive mutation. The probe remains available alongside the future selection inspector, per the R1 resolution. |

P.2b's **final implementation acceptance is conditional on R1 closure**, and R1's own closure is subject to architectural review:
nothing here records P.2b or R1 as finally accepted. P.2c, P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized.

### Status after WE-M1.4-P.2c-CP0 (2026-12-11)

The decision, the amendments and every status above are unchanged. **CP0 is an integrity-closure checkpoint, not a new
decision:** it removes two mechanisms this ADR's consequences relied on that were weaker than the ADR implied, and it adds one
generation-scoped browser resource the ADR's resource discipline now has to cover.

| Consequence of this ADR | Status after CP0 |
|---|---|
| The DOM is a disposable presentation projection; the engine snapshot is the sole authority (AD-P01). | **Text integrity is now deterministic, not probabilistic.** The projected text node's content is compared against the authoritative canonical text obtained through the already-published snapshot query surface, with the comparison's work reserved before it is performed and its engine read charged separately as a delegated call. The two rolling digests P.2b-R1 introduced are removed: they were polynomial hashes over 32-bit rings with algebraically constructible collisions, and the collision is now a regression test rather than a residual risk. No duplicate authored-text model is retained, and no new canonical engine API was introduced. |
| Derived rendering indexes are permitted (AD-P01), generation-scoped and released. | **Structural location is now verified, not inferred from provenance.** A `MutationObserver` scoped to the projection root is attached after the index is built and **drained synchronously** before coordinate-sensitive operations and before each success return; a non-empty drain conservatively invalidates the generation. This closes the case the R1 checks left open — an owned container relocated to a different structural parent while remaining inside the projection root, and sibling reordering. The observer is a **generation-scoped resource**: it is stopped for the duration of an authorized replacement render (which is what distinguishes authorized rendering from unexpected DOM change), and released on replacement and on disposal. Mutated DOM content is never imported into the canonical snapshot. |
| One continuous conversion-work allowance per conversion. | **Unchanged in value, clarified in reporting.** No allowance was raised and no second configurable allowance was introduced. A refusal now separates **performed** work (`steps`) from **attempted** work (`counted`), so a conservative worst-case reservation is never presented as a measured consumption. |
| Bounded resource accounting (AD-P02, AD-P07). | **Retained-index inventory unchanged** at six kinds. The temporary-construction inventory is corrected: per-container slot and prefix staging is **retained**, not temporary, and had been listed in the wrong domain; the genuinely temporary collections are the grouping, child-lookup and occurrence-index collections, the per-conversion ancestor path, and — as of CP0 — the canonical inline-content outcome and the drained mutation-record array. |
| Selection restoration, mutation dispatch, clipboard, identity authorship. | **Still proposed only.** CP0 registers no `selectionchange` listener, no pointer or keyboard handler, no selection ownership and no editing behaviour. `WE-M1.4-P.2c-ImplementationPlan.md` now states the proposed selection-ownership, event-ownership and navigation design for review; it is a plan, not a status. |

**Governance at CP0.** The WE-M1.4-P.2c directive records P.2b acceptance as **conditional** pending CP0 review, and CP0 itself is
submitted for architectural review. Nothing here records P.2b, R1 or CP0 as finally accepted. WE-M1.4-P.2c-CP0 corrections and
implementation planning are authorized; the P.2c selection-controller implementation is not. P.3, P.4, WE-M1.5 and WE-M1.6
remain unauthorized. *(Superseded by the section below: the review completed at `ad80cd60afcd3205633e3c744e443023b20a5c88`.)*

### Status after WE-M1.4-P.2c (2026-12-12)

The decision, the amendments and every status above are unchanged. **P.2c is the first checkpoint that makes this ADR's
proposed interaction behaviour actual**, and it does so without changing any decision: the browser session remains the single
interaction authority (AD-P02), the engine snapshot remains the sole canonical authority (AD-P01), and Blazor remains the host
rather than the editor (AD-P03).

| Consequence of this ADR | Status after P.2c |
|---|---|
| AD-P02 — a browser-local session is the single interaction authority. | **Now true for selection as well as for commands.** One session-owned controller holds the authoritative interaction selection as a canonical logical selection qualified by the owned snapshot and projection generation. There is no competing document or selection-coordinate model, and no selection is retained across a snapshot or projection generation it does not belong to. |
| AD-P04 — controlled input, with refusal as a first-class outcome. | **Now exercised for real browser input.** Mouse and keyboard paths produce typed refusals — `playground.outsideProjection`, `playground.staleNode`, `playground.selectionStale`, `playground.positionUnmappable`, `playground.navigationUnsupported` — and a refusal never relocates, clamps or fabricates a caret. P.2c still dispatches **no** document mutation command, so AD-P04's editing half remains P.3's. |
| AD-P05 — a bidirectional bridge with explicit failure. | **Now driven by actual browser selection endpoints**, in both directions, with both endpoints validated before anything is published and restoration performed through `setBaseAndExtent` so direction survives. Equivalent DOM representations of one logical position are accepted; node identity is not. |
| AD-P07 — no history, and bounded retention. | **Held.** The selection controller's retained inventory is fixed: one canonical selection value, one content-compared ownership token, one generation-qualified run-verification memo, one observer, one sticky mutation flag, one `selectionchange` listener and one `keydown` listener. There is no selection history and no event history; counters accumulate, state does not. The accepted **six-kind retained-index inventory is unchanged** — the controller's inventory is additional to it and is itself bounded. *(The run-verification memo is superseded by the R1 status below.)* |
| AD-P08 — development isolation enforced at the artifact and route level. | **Re-verified, not inherited.** The Playground artifact grows to 37 837 bytes and the shared browser artifact to 93 188 bytes, still with exactly one import of the browser layer and no embedded browser payload; the accepted engine artifact stays byte-identical at 389 556 bytes; `/playground` and the three development modules remain HTTP 404 in a default publication. |
| Selection restoration, `selectionchange` handling, keyboard navigation. | **Implemented and verified** — 37 unit tests, 14 inspector unit tests and 20 real-browser cases in the served Playground. |
| Mutation dispatch, clipboard, identity authorship, history. | **Still proposed only.** No contenteditable activation, no `insertText`/`deleteSelection`/`replaceSelection`, no paragraph split or merge, no formatting command, no clipboard mutation, no IME editing, no undo/redo. |

**Governance.** WE-M1.4-P.2b, WE-M1.4-P.2b-R1 and WE-M1.4-P.2c-CP0 are **formally accepted** at
`ad80cd60afcd3205633e3c744e443023b20a5c88`, which closed the conditional P.2b acceptance and authorized the P.2c
implementation with mandatory amendments A01–A06. **WE-M1.4-P.2c itself is now implemented and submitted for architectural
review**; nothing here records it as accepted. **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized**, and P.2c does not
continue automatically into P.3. *(The A01–A06 dispositions are superseded by the R1 directive below.)*

### Status after WE-M1.4-P.2c-R1 (2026-12-15)

The decision, the amendments and every status above are unchanged. **R1 is a correction checkpoint, not a new decision:** it
supersedes the inferred A01–A06 amendments the implementation plan had recorded, and it replaces two of the mechanisms the
P.2c status above described with stronger ones that cost *less* per operation.

| Consequence of this ADR | Status after R1 |
|---|---|
| The DOM is a disposable presentation projection; the engine snapshot is the sole authority (AD-P01). | **Integrity is now proven once per generation rather than per operation.** Text and structural integrity are verified during candidate projection preparation, charged against the existing projection allowances and reported separately from per-operation conversion work; the proof is reused for every coordinate operation while the generation is unchanged, and a mutation makes the invalidation sticky. This removes the single-slot memo P.2c had introduced (which could thrash between two long runs) and makes addressable text runs longer than 4 096 UTF-16 units possible **within the existing allowances** — `maxConversionSteps` is unchanged and no second configurable allowance exists. No duplicate authored text is retained and no new canonical engine API was introduced. |
| Derived rendering indexes are generation-scoped browser resources (AD-P01). | **The observer now covers the whole generation.** It is attached while the active projection is still protected and re-established for the candidate **before publication**, so there is no unobserved integrity-proof window; child-list, character-data and attribute changes are all observed, and pending records are drained and cleared before coordinate-sensitive operations and at publication instead of the observer being suspended during authorized rendering. Records are never enumerated or retained merely to prove mutation occurred, and the projection root's own ownership of its expected host is now validated explicitly. Recovery still renders from the accepted canonical snapshot, never from mutated DOM. |
| AD-P02 — a browser-local session is the single interaction authority. | **Unchanged in authority, corrected in hygiene.** At most one active canonical selection exists, qualified by the current snapshot and projection generation; it is **cleared** — not merely reported — when the native selection is absent, outside the projection, straddles its boundary, becomes unmappable or is invalidated, and same-snapshot recovery revalidates the previous logical selection before restoring it. |
| AD-P04 — controlled input, with refusal as a first-class outcome. | **Unchanged in vocabulary, narrowed in interception.** Keyboard handling is gated on editor ownership, so a key pressed outside the editor keeps native behaviour; deferred navigation is still refused by name with `playground.navigationUnsupported`, and no mutation command is dispatched. |
| AD-P05 — a bidirectional bridge with explicit failure. | **Unchanged in direction, corrected in affinity.** Endpoint affinity is resolved **positionally** (interior, container start and empty container downstream; nonempty container end upstream) and never from selection direction; `normalizePosition` is not used as a fallback, and a noncollapsed selection collapses to its ordered end or start without moving an extra grapheme. |
| AD-P07 — no history, and bounded retention. | **Held, with one replacement.** The generation-qualified run-verification memo is gone: retained verification state is now one integrity proof per generation plus the offset map the bridge already builds, bounded and generation-qualified. The controller keeps one selection value, one content-compared token, one observer, one sticky mutation flag and two listeners. The accepted **six-kind retained-index inventory is unchanged**. |
| AD-P08 — development isolation enforced at the artifact and route level. | **Re-verified, not inherited.** The Playground artifact is 38 171 bytes and the shared browser artifact 97 081 bytes, still with exactly one import of the browser layer and no embedded browser payload; the accepted engine artifact stays byte-identical at 389 556 bytes; `/playground` and the three development modules remain HTTP 404 in a default publication. |
| Empty-paragraph caret usability (TD-68) | **Resolved.** The caret affordance gains a presentation-only box in the renderer's own stylesheet, so a real browser mouse click places a caret in an empty paragraph; no authored placeholder text is introduced and coordinate mapping and accounting are unchanged. |

**Governance at R1.** WE-M1.4-P.2c-R1 is authorized and implemented, and it **supersedes the inferred A01–A06 dispositions**
recorded in `WE-M1.4-P.2c-ImplementationPlan.md` §14.2 — the R1 directive is the authority and is preserved in the repository
at `milestones/WE-M1.4-P.2c-R1-Directive.md`. **WE-M1.4-P.2c-R1 is submitted for architectural review**; nothing here records
it as accepted, and no further milestone is authorized: **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized** and R1 does not
continue automatically into P.3.

### Status after WE-M1.4-P.2c-R1 acceptance (2026-12-15)

The architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, with Linux CI run 105 (`49079847505`) independently confirmed successful, all
six R1 corrections accepted and TD-68 resolved. **No separate P.2 corrective milestone is required.** The decision, the
amendments and every status above are unchanged by the acceptance: what changed is the governance line above, which no longer
reads *pending review*. The acceptance instruction is preserved verbatim at
`milestones/WE-M1.4-P.2c-R1-Acceptance.md`.

The consequences table above therefore describes **accepted** behaviour, and the ADR's *pending verification* caveat no longer
applies to the read-only selection, navigation, projection-integrity and isolation behaviours it describes: they are implemented
and reviewed. It still applies to the parts of this ADR that remain unbuilt — mutation dispatch, clipboard and identity authorship.

The acceptance carries **four findings into P.3 planning**. They do not amend this ADR's decision, and none of them is a defect
in the accepted implementation:

| # | Finding | Where recorded |
|---|---|---|
| **F-P3-01** | Validate **current native selection ownership** before intercepting editing or navigation events; a retained canonical selection of the current generation is not evidence of where the browser caret is now. | `milestones/WE-M1.4-P-InteractionContract.md` §21 |
| **F-P3-02** | Reconcile **deferred-navigation event cancellation** with the approved interaction contract, per key group. | `milestones/WE-M1.4-P-InteractionContract.md` §21 |
| **F-P3-03** | Describe **preparation resource accounting** as it is actually implemented: preparation text comparison is charged against the projected-text allowance and offset-map construction against the index-entry allowance, never against the per-conversion allowance. | `WE-M1.4-P.2c-R1-Completion.md` §2, §15 |
| **F-P3-04** | Do **not** claim constant total navigation complexity. Distinguish generation-proof reuse, offset-map search work that grows with surrogate-pair count, ancestor-walk work that grows with DOM depth, and delegated engine calls that are counted separately from steps. | `WE-M1.4-P.2c-R1-Completion.md` §§8, 9, 15; `milestones/WE-M1.4-P-VerificationPlan.md` §16.4 |

**Governance after acceptance.** WE-M1.4-P.2b, WE-M1.4-P.2b-R1, WE-M1.4-P.2c and WE-M1.4-P.2c-R1 are accepted, and
WE-M1.4-P.2c-CP0 remains accepted from its own review. **P.3 planning is authorized; P.3 implementation is not**, and no
detailed P.3 implementation directive has been issued. **P.4, WE-M1.5 and WE-M1.6 remain unauthorized.** The canonical engine
artifact is unchanged at 389 556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.
## WE-M1.4-P.3 status (2026-12-18)

`milestones/WE-M1.4-P.3-Directive.md` authorized the P.3 implementation, and it is now delivered. **This ADR's decision and
every amendment above it are unchanged by P.3.** What changes is the *pending verification* caveat: the parts of this ADR
that P.3 built are no longer unbuilt, and the ADR's central claim — that a browser editor session holds a canonical snapshot
as its only document authority and treats the DOM strictly as a projection — is now demonstrated by an editor a person can
type into, rather than by a read-only viewer.

| ADR claim | P.3 status |
|---|---|
| The session owns a canonical snapshot; the DOM is a projection of it | **verified by an editing session.** Every keystroke, deletion, split, merge, format and paste is a canonical transaction; the DOM is re-projected from the accepted result, never read as content |
| All document mutation goes through accepted canonical transactions | **verified.** One session-level dispatcher over the seven existing command kinds, `applyTransaction` called exactly once per accepted intent |
| Browser interaction remains browser-local; no per-keystroke server round trip | **verified.** The whole intent-to-restoration path is in-process; the Blazor host only publishes and reads bounded reports |
| Development tooling is excluded from default production publication | **verified unchanged** by the production-isolation run on the P.3 tree |
| Identity authorship | **now actual** rather than proposed: `splitBlock` carries a deterministic, bounded, session-authored `newId` proved unused through the published identity queries — the policy Q-P06 approved at P.0, not a random or timestamp-derived identity |
| Clipboard | **now actual** within the plain-text policy: canonical extraction, write-before-delete for cut, and the §8.4 refusal set |
| Mutation dispatch | **now actual**, including the five outcome policies of the P.3 directive §3.3 |

### The two findings P.3 closes in this ADR's terms

**F-P3-01** is closed by making the interception gate *native* rather than *retained*: the layer establishes that a session
and projection are current, that the browser has a native selection with **both** endpoints inside the projection, that the
retained canonical selection is qualified by the current snapshot and projection generations, that the event target and current
focus are owned, and that the native endpoints resolve exactly to canonical positions. An outside or straddling native selection
publishes `playground.selectionOutsideProjection` and authorizes nothing. The P.2c-R1 rule that an outside native selection
clears active canonical selection ownership is not weakened, and the P.3 toolbar command target — which is a bounded,
generation-qualified, released-after-use transient target the editing host never consults — does not reopen that question.

**F-P3-02** is closed by naming one primary authority per intent and classifying every event that reaches a handler as primary
or secondary, with a bounded intent slot keyed on gesture, dispatch epoch and both generations. This ADR's reentrancy language
is superseded in the interaction contract, not here: the mechanism is no longer a boolean guard held for the duration of a
dispatch, because such a guard cannot classify a delayed, duplicated or coalesced event that arrives after the guard is gone.

### One browser-layer correction this ADR records

The accepted mapping engine replays an insert step using the affinity carried by the **supplied** position, while the mapping
API's affinity option labels only the returned position; and the accepted affinity rule (B-19) resolves a caret at the end of a
**nonempty** container as `upstream`. A dispatcher that supplied the pre-command position with an option-only affinity therefore
mapped the caret to a point **before** the text it had just inserted — visible as typing `tail` producing `tila`. The P.3
dispatcher constructs the supplied position with the policy affinity for the command kind in force. **The engine, its mapping
rules and its artifact are unchanged**; this is the browser layer using the published contract correctly, and it is recorded
here because it is a session-lifecycle matter, not an interaction detail.

**Governance after P.3.** WE-M1.4-P.3 is implemented and its required evidence is produced; it is submitted for architectural
review and product-owner usability verification rather than accepted in advance. **P.4, WE-M1.5, WE-M1.6 and M2 remain
unauthorized.** The canonical engine artifact is unchanged at 389 556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.

### Status after WE-M1.4-P.3 acceptance (2026-12-14)

The owner accepted WE-M1.4-P.3 and its subsequent corrections at repository head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2`
on Linux CI run **121 (`49442362391`)**, with the implementation closure at `f9ad12fc9897076d128511615621841f0722d575`. All
ten review findings **F-P3-01 … F-P3-10** are closed and **no further corrective milestone is required**.

**The decision is unchanged.** AD-P01 … AD-P08 stand as written, and the acceptance confirms the browser-layer mechanisms this
ADR records — projection integrity checked before dispatch, the consumed command-target record as the sole attested route that
may operate without an active native selection, and synchronous native-selection proof before an ordinary transaction — are the
shape the ADR intends rather than an interaction-layer accident. **No source change was requested by the acceptance, and none
was made.**

**Governance after acceptance.** WE-M1.4-P.3 is **architecturally accepted**; **product-owner usability verification of the
Playground remains pending**, and that verification — not architectural review — is what gates **P.4**. **WE-M1.4-P.4, WE-M1.5,
WE-M1.6 and M2 remain unauthorized.** The canonical engine artifact remains **389 556 bytes
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, and the requirement that a future milestone define the
interoperability of simultaneous foreground colour and highlighting remains open. *(Superseded by WE-M1.4-A4, formally accepted 2026-12-22: DocumentPlatform **Amendment A4** (DJSON r0.4.1) defines that interoperability normatively, WebEditor adopts it — the validator and `markSetSemanticallySafe()` no longer treat the pair as conflicting, and the renderer emits an independent foreground and background rule for one element — and the Project Lead's review of head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) green closed it. See `WE-M1.4-A4-Completion.md` §14 and the WE-M1.4-A4 supersession note in ADR-011. The requirement is closed, not open.)*

### Status after WE-M1.4-P.4.2a and WE-M1.4-P.4.2a-R1 acceptance (2026-12-18)

The Project Lead formally accepted **WE-M1.4-P.4.2a** and the whole **WE-M1.4-P.4.2a-R1** corrective delivery — Priority 1,
Priority 2, the Priority 2 final correction and the readback equivalence closure — on **2026-12-18** at acceptance head
**`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, on that lead's confirmation of Linux CI run **152 (`50411384013`)**. All five
review findings **F-P42a-01 … F-P42a-05** are closed and **no further corrective milestone is required**; the acceptance
authority is preserved at `milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`.

**The decision is unchanged.** AD-P01 … AD-P08 stand as written, and the acceptance confirms that the navigation layer this
milestone adds sits *inside* this ADR rather than beside it: the canonical snapshot stays the sole authoritative document state
and navigation performs **no document mutation** — no `applyTransaction`, no new snapshot, no snapshot or projection generation
increment, no projection rebuild and no authored DOM change, asserted per case. Two ADR guarantees are now exercised by
navigation rather than only by editing, and both are accepted as delivered: **projection integrity is checked before a browser
write is trusted** — every navigation destination is resolved through the accepted coordinate bridge and additionally proved to
belong to the intended visual line, and every native selection write is verified by **independent readback** before an
authoritative canonical selection is published — and **browser-owned state has an explicit release boundary**: navigation
geometry is owned by the session and released at document, projection, mutation, layout, integrity, ownership and disposal
boundaries rather than merely being rejected as stale. The readback equivalence decision is taken from **rendered geometry**
under each caret's own affinity, not from container-and-offset identity or character identity, because at a soft wrap both DOM
spellings convert to the same container and offset while a formatting-run boundary inside one line must still be accepted.

**Governance after acceptance.** WE-M1.4-P.4.2a and its R1 corrective delivery are **architecturally accepted**; **product-owner
usability verification of the wider P.4.2a capability set remains pending**, and that verification — not architectural review —
is what gates the next navigation work. **P.4.2b**, the DJSON formatting interoperability workstream, **P.4.3**, **WE-M1.5**,
**WE-M1.6** and **M2** remain **unauthorized**, and no further corrective milestone is authorized by this acceptance. **TD-71**
(verification-host reliability) stays open with both residuals and **TD-70** stays open in `WE-TECHNICAL-DEBT.md`; the **Firefox
full-Playground coverage limitation** stays disclosed. The canonical engine artifact remains **389 556 bytes
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, byte-identical to the accepted baseline.

## WE-M1.6 amendment disposition (applied at the CP0 final acceptance, 2026-12-31)

**Applied, not proposed.** The acceptance of WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure (closure revision
`5d178d985b3e07e0f5bbade5698e38fc126e92f9`, reviewed HEAD `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d`, Linux CI run **215**
`53211928043`) turns the two WE-M1.6 amendments proposed against this ADR into dispositions:

1. **Q-P09 is superseded for the shared browser module's *availability*, not for its isolation.** Q-P09 recorded the browser
   layer as development-only and "not a production-facing editor API". Since **WE-M1.6-A** the same reviewed browser artifact
   is published to a default production build and consumed by production and Playground alike, while **AD-P08** development
   isolation is **strengthened rather than relaxed**: the Playground driver, its routes and the live verification harness remain
   excluded from a default publication, and the isolation gate gains digest-pinned presence for the browser artifact plus
   negative assertions that no development control identity or label reaches published production markup.
2. **The accepted history availability observer is unchanged.** A **narrow additional browser-local commit observer** is added
   alongside it (per **AD-C16-12** / ADR-014 **AD-E13**) for commit, token and notification purposes. The accepted observer,
   the accepted history grouping architecture and the accepted `HistoryAvailability` semantics are **not** modified, and a
   history fault cannot suppress document notification.
3. **One engine module identity is preserved.** The production path consumes the canonical engine artifact **byte-identically**
   (424 678 bytes, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` at this checkpoint); no second
   engine implementation and no second serializer is introduced.

This disposition does not accept any WE-M1.6 implementation: **WE-M1.6-A is submitted for review**, and **WE-M1.6-B, C and D
remain unauthorized**.
