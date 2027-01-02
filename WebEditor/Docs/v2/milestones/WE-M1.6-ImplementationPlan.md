
# WE-M1.6 — Implementation Plan

**Status:** **accepted planning boundaries, revision 1.4.** The checkpoint breakdown below was accepted with the
revision 1.2 planning documents at the **WE-M1.6-A directive** review. **WE-M1.6-A is authorized and delivered** — see
`WE-M1.6-A-Completion.md` — is **submitted for architectural review, not accepted**, and is **corrected by WE-M1.6-A-R1**
— see `WE-M1.6-A-R1-Completion.md` — which stays inside checkpoint A's browser layer and verification lane and opens no
new checkpoint. **WE-M1.6-B, C and D remain unauthorized.** Completing CP0 does not authorise any checkpoint by itself, and
no implementation in this plan is accepted.
Revised at **WE-M1.6-CP0-R1** under review findings **F-C16-01** (artifact identity is acquired, not inherited),
**F-C16-02** (bounded chunked transfer replaces the raw-size ceiling) and **F-C16-06** (staged gates and library-owned
assets), again at the **WE-M1.6-CP0-R1 targeted closure** under conditions **C01**–**C05**, and again at **WE-M1.6-A** for
the A-stage disposition and the measured encoder clarification.

**Date:** 2026-12-31 · **Revision:** 1.3 · **Milestone:** WE-M1.6-A

**This document owns:** the WE-M1.6-A → D checkpoint breakdown, each checkpoint's scope, dependencies, exit criteria and
sequencing risk, and the WP7 capability-boundary reconciliation. The architecture and decision register live in
`WE-M1.6-ArchitecturePlan.md`; the normative host and lifecycle contracts live in `WE-M1.6-HostIntegrationContract.md`;
the verification requirements live in `WE-M1.6-VerificationPlan.md`.

---

## 1. Checkpoint graph

```text
WE-M1.6-A  production browser and asset integration
	 |
	 v   (needs the browser artifact to exist in a default production publication)
WE-M1.6-B  reusable Blazor component and host contract
	 |
	 v   (needs a component with a working host contract)
WE-M1.6-C  production editing UI and reference article integration
	 |
	 v   (needs the UI and the reference page to exist)
WE-M1.6-D  integration verification and milestone closure
```

The ordering is a dependency ordering, not a preference. A **component** cannot be verified before the component exists, and
the component cannot build against a production surface A has not made available; A is therefore scoped to the **asset and
adapter** layer only, with no .NET component, so that A's exit criteria are checkable on their own (C05).

| Checkpoint | One-line scope | Depends on |
|---|---|---|
| **A** | The accepted shared browser artifact and a production browser adapter become available in a default production publication, and the isolation gate is revised to say so | — |
| **B** | The reusable component, its lifecycle, host API, document ownership, notifications and bounded transport | A |
| **C** | The production toolbar and editing surface, and the additive article-page reference integration | B |
| **D** | Full automated integration verification, default-production build and publish evidence, canonical round-trip, regression, manual acceptance, documentation reconciliation, final architectural review | A, B, C |

---

## 2. WP7 — Capability boundaries and technical debt

### 2.1 What the original WE-M1.6 roadmap assumed, and what has already been delivered

The roadmap line for WE-M1.6 reads "Basic renderer and Blazor integration". That description predates the WE-M1.4-P
series and WE-M1.5. Reconciled against the accepted record:

| Roadmap assumption | Actual state at the accepted baseline |
|---|---|
| "Basic renderer" is WE-M1.6 work | **Already delivered.** The flow renderer, coordinate bridge and DOM projection are accepted at ADR-012 (AD-P06, revision 1.12) and exercised by the accepted suites |
| Blazor integration is a new renderer | **Wrong framing.** The renderer exists; what is missing is a **production host** for it. WE-M1.6 is an integration and packaging milestone, not a rendering milestone |
| Editing commands are WE-M1.6 scope | **Already delivered** for the supported set: text marks, colour, highlight, hyperlink and clear formatting through the accepted transaction engine |
| Undo/redo is WE-M1.6 scope | **Already delivered** at WE-M1.5 under ADR-013 (adopted at 1.3), including retention allowances and history retirement on replacement |
| Selection and navigation are WE-M1.6 scope | **Already delivered** at WE-M1.4-P.4.2a and its R1 corrective |

The functional parity matrix's Undo/redo row is therefore **stale** and is corrected as part of this delivery: the
capability is delivered in the accepted Playground surface, and what remains open is the **production UI**, not the
capability.

### 2.2 What WE-M1.6 does not add

No new formatting commands, no rich-text clipboard, no paragraph alignment, no image insertion, no table editing, no
pagination, no word-level undo, no advanced history architectures. A production toolbar button for any of these would
advertise capability the accepted engine does not have.

### 2.3 Preserved technical debt — unchanged by this plan

| Item | Registered as | Disposition at CP0 |
|---|---|---|
| **TD-72** | Native IME reliability deferred with unresolved native functional acceptance; no operating-system IME has ever been exercised in this repository; 🟠 MEDIUM | **Preserved.** No reopening, no new investigation, no new evidence claimed |
| **TD-73** | An interaction costs time proportional to the **document** rather than to the keystroke; the dominating stages are whole-document work (P-3 engine transaction execution and P-5 projection rebuild / observer reattachment / host paint); 🟠 MEDIUM | **Preserved.** Its recorded resolution deferral — until the WE-M1.5 history architecture is established — is satisfied by WE-M1.5's acceptance; **no resolution is allocated by this plan**, and WE-M1.6 introduces no incremental or partial projection and no document virtualization |
| **TD-74** | Vertical navigation inside a single paragraph longer than the viewport moves neither the layer's retained logical selection nor Chromium's own caret; works at 5 000 characters and on every multi-block shape; 🟠 MEDIUM | **Preserved.** This is the **long-paragraph vertical navigation** item, and the register itself states it "is not a TD-73 symptom" |
| Extreme coordinate-index availability limitations | Accepted availability limitation | **Preserved unchanged** |
| Formatting-heavy history retention limitations | Accepted under ADR-013 allowances `maxHistoryUndoGroups` 50 / 200, `maxHistoryRetainedNodes` 32 768 / 131 072, `maxHistoryRetainedPayloadBytes` 8 MiB / 32 MiB, hosts may tighten, never loosen | **Preserved unchanged.** The production component exposes **`CanUndo` and `CanRedo` separately**, derived from `historyAvailability().undo` and `.redo` (**F-C16-07**); a single `HistoryAvailable` boolean is not sufficient to drive both controls |

### 2.4 The TD-73 / TD-74 documentary erratum

The WE-M1.5 acceptance record describes the preserved debt as "**TD-73** (long-paragraph navigation) and **TD-74**
(long-paragraph coordinate-index availability)". That mislabels both items: **TD-73 is whole-document interaction
cost**, and **TD-74 is long-paragraph vertical navigation**. The technical-debt register is authoritative and already
states the distinction. The correction is delivered as a **narrowly scoped documentary erratum appended to the
acceptance record** — the historical body is not rewritten, the acceptance itself is not reopened, and the erratum
points to the register rather than restating it.

### 2.5 Document scale, stated honestly

The practical document target remains **10–20 pages**. The accepted **30 000**- and **60 000**-character workloads are
useful engineering evidence; they are **not** page-count equivalents and are **not** hard document limits. No previous
measurement establishes unrestricted production readiness, and this plan does not claim it: TD-73's whole-document
cost per interaction and TD-74's viewport-crossing single-paragraph behaviour remain open. Under **F-C16-02**, refined at
the closure by **C01**, the transport boundary is not a raw document-size ceiling and is **not** one borrowed allowance either:
documents are transferred in bounded chunks whose size is **derived from the measured wire encoding** against the response
allowance in force, under **three distinct boundaries** — ordinary import (the accepted `maxImportBytes` gate, applied to
encoded bytes before decode), ordinary export (`maxDocumentExportBytes`, derived from the transport) and **recovery export**
(the engine's own canonical serialization bound, `WireLimits.maxEncodedBytes` = 67 108 864 bytes). The accepted 30 000-
and 60 000-character sparse and formatted workloads are **required to load, edit and export successfully** in ordinary form
rather than treated as expected refusals. A document that grows past the ordinary export boundary is refused by name
(`documentExportLimitExceeded`), stays dirty, and is then served by the bounded recovery export path; a document past the
engine's serialization boundary reports `documentNotSerializable` with no partial bytes, and no save is acknowledged in either
case. See `WE-M1.6-HostIntegrationContract.md` §§6.2, 6.4 and 6.5.

---

## 3. WE-M1.6-A — Production browser and asset integration

### Scope

1. A **production browser adapter** entry point inside the shared browser module, per ArchitecturePlan **AD-C16-03**:
   engine-module resolution by URL, per-instance engine root claim per **AD-C16-04**, the projection-painter seam, and
   the supported control surface. No .NET component in this checkpoint.
2. Move the response-budget fitting helpers out of `playground/src/host.ts` into the shared browser layer so the
   Playground and the production adapter share one implementation.
3. The **bounded chunked document-transfer mechanism** itself — transfer identity, sequence, aggregate byte count, whole
   payload digest, atomic publication through the accepted prepare-then-commit path, cancellation and cleanup — per
   **AD-C16-06**, with the chunk bound **derived from the measured encoding** (contract §6.4) and the **recovery export**
   path (contract §6.5). The mechanism is browser-layer code and belongs to A; only its *component-facing use* waits for B.
4. A **production publication path** for the shared browser module's output, leaving the Playground bundle and the
   verification-harness asset on their existing development-only paths.
5. **Artifact identity acquisition.** Because items 1–3 change the shared browser module's bytes, A is the checkpoint at
   which the module's new identity is **measured and recorded**: build, measure byte length and SHA-256, and pin them in
   the revised gate **in the same change**. The CP0 baseline digest `3b329933…` / 260 723 B is retained only as a historical
   record of what CP0 verified; it is **not** carried forward as an expectation (see ArchitecturePlan **AD-C16-02**).
6. The **revised production isolation gate** exactly as specified in ArchitecturePlan §6.3, including the revised
   success message.

### Explicitly not in scope

Any Razor component, any host API, any toolbar, any article page, any change to the engine artifact, any change to
`maxImportBytes` or any other accepted allowance, and any widening of a SignalR limit.

### Exit criteria

| # | Criterion | Evidence |
|---|---|---|
| A-1 | A default-`WebEditorDevTooling` publication contains `wwwroot/js/browser/index.mjs` at the **identity acquired in this checkpoint** — the byte length and SHA-256 measured from the generated file and pinned in the same change | gate asset assertion |
| A-2 | `/js/browser/index.mjs` is served HTTP 200 in that publication | gate URL assertion |
| A-3 | `/playground`, `/engine-interop`, `wwwroot/js/playground/index.mjs` and `wwwroot/js/engine-interop/verification.mjs` remain absent | unchanged gate rows |
| A-4 | The engine artifact is byte-identical at 424 678 B / `fcf8b97c…` | unchanged gate pin — the proof that the engine was not forked |
| A-5 | The published production HTML contains none of the development control identities or labels listed in ArchitecturePlan §6.3 | new gate negative assertions |
| A-6 | The accepted browser and Playground suites pass with the browser module unchanged in **behaviour** (its bytes necessarily change) | existing suites |
| A-7 | A headless check drives the production adapter to a document state without importing anything under `playground/` | new automated case |
| A-8 | The chunked transfer mechanism loads, edits and exports the accepted 30 000-character sparse and 60 000-character formatted workloads, and the **measured** worst-case encoded chunk message stays inside the effective transport limit of the supported host configurations | new automated boundary cases |
| A-9 | A truncated, out-of-order or digest-mismatched transfer never becomes the active document and is never acknowledged | new automated cases |
| A-10 | The per-message bound is measured **in a live Blazor host** (`npm run test:blazor`, specs in `e2e/blazor/`) at the 64 KiB default response allowance **and** at the 4 KiB supported minimum; a browser-only measurement is not accepted as evidence of SignalR compliance (**C05**) | existing live interop harness, extended |
| A-11 | A document grown past the ordinary export boundary is refused by name and then exports through the **recovery** path with `RecoveryOnly` reported, dirty state preserved and no false save acknowledgement (**C01**) | new automated boundary cases |

### A-stage disposition (recorded at WE-M1.6-A)

**Authorized, delivered and submitted for review.** All eleven criteria above are satisfied by the delivered checkpoint; the
evidence is recorded in `WE-M1.6-A-Completion.md`. Two clarifications were applied while implementing them:

- **A-1 / A-6:** the acquired shared browser artifact identity is **291 021 bytes / `ba4af1da95514b341a34076f9bd0e5c5a5b75509dd7adb53bf1d2cc0cb1cabab`**, measured from the generated
  output and pinned in the same change; the engine pin stays **424 678 bytes / `fcf8b97c…`** unchanged. The accepted browser
  (3 301 unit tests across 135 files) and Playground (254) suites pass with the module unchanged in behaviour.
- **A-8 / A-10:** the measured worst-case host-encoded chunk for the 60 000-character formatted workload is **65 369 bytes**
  inside the **65 536** usable envelope of the 64 KiB default allowance, and **3 929 bytes** inside the **4 096** minimum. The
  chunk plan is derived from the **host's** JSON encoder cost, not the browser's: the two disagree on the double quote (2 bytes
  vs 6), and planning against the browser's model let a quote-heavy document's live-host messages exceed the allowance in force.
  This **tightens** the plan; no allowance moved.
- **A-5** is satisfied by negative assertions over the HTML a default publication serves (26 development control identities and
  labels), and **A-7** by a live-host case that asserts no request under `/js/playground/` is made while the production adapter
  reaches a document state.

### A-R1 disposition (recorded at WE-M1.6-A-R1)

**Authorized, delivered and submitted for review.** The corrective closes review findings **F-A01** through **F-A07** without
changing any A criterion, and adds no new work item to this plan. Two clarifications were applied while implementing it:

- **A-1 / A-6:** the shared browser artifact identity is **re-acquired** at **298 916 bytes / `90d3b1505b59c3f53e4e9d16d07520d2c790231ff295f896c5f122523a89df8a`**, superseding the
  A-stage identity above under the accepted C05 allowance; both superseded identities are recorded in the isolation gate, and
  the engine pin stays **424 678 bytes / `fcf8b97c…`** unchanged.
- **A-8 / A-10:** the same measured figures hold — **65 369 bytes** inside **65 536** at the 64 KiB default and **3 929 bytes**
  inside **4 096** at the minimum — now with the browser's **receiving** leg measuring the serialized message rather than the
  raw payload, and with **19** exports reconstructed and digest-verified on the .NET side and **10** host-received byte streams
  re-imported into a fresh instance.

### Sequencing risk

The isolation gate is the thing most likely to be left half-updated. If the gate still asserts the browser artifact
absent while the publication contains it, the gate **fails** — which is the safe direction — but if someone flips the
assertion without pinning the acquired digest, the gate passes while proving nothing. A-1 and A-5 are the two rows that must
not be dropped. The second hazard specific to **F-C16-01** is recording an acquired digest as though it were a pre-existing
accepted constant; the gate entry and the checkpoint record must state that it was **measured at A**.

---

## 4. WE-M1.6-B — Reusable Blazor component and host contract

### Scope

1. The component project and markup per ArchitecturePlan **AD-C16-01** and §4, implementing the full contract in
   `WE-M1.6-HostIntegrationContract.md` §§1–9, with the library owning its static web assets per **AD-C16-14**.
2. Lifecycle state machine, instance token, operation sequence numbers, notification coalescing to one pending slot per
   instance, and the browser-layer release latch per **AD-C16-13**.
3. Document loading, replacement and export over the **bounded chunked transfer** mechanism per **AD-C16-06**, with the
   operation-ordering policy per **AD-C16-11**.
4. Read-only enforcement at the session layer, not by hiding controls.
5. Multiple-instance isolation and disposal safety.
6. `IAsyncDisposable` implementation and the per-instance engine root release, with a **typed declined-disposal result**
   rather than a swallowed disconnect.
7. An **independent consumer** project that references only the component library, used as the verification vehicle for
   **F-C16-06** — it must not reference `WebEditor.csproj` or copy JavaScript by hand.

### Exit criteria

| # | Criterion | Contract reference |
|---|---|---|
| B-1 | A host with no editor-specific knowledge can drive the component from the published API alone | HostIntegrationContract §2–3 |
| B-2 | A keystroke burst produces no .NET round trip and at most one coalesced notification carrying the latest token | §5, principle 6 |
| B-3 | The 30 000- and 60 000-character workloads load, edit and **export successfully** through chunked transfer | §6, F-C16-02 |
| B-4 | A document grown past the ordinary export boundary refuses with `documentExportLimitExceeded`, stays dirty, and then exports through the **recovery** path with `RecoveryOnly` reported; a document past the engine's serialization boundary reports `documentNotSerializable` with no partial bytes, and no save is acknowledged in either case | §6.2, §6.5, C01 |
| B-5 | A refused load or replacement leaves snapshot, projection, generations, selection and history untouched | accepted `open()` semantics, §4.2 |
| B-6 | The four operation outcomes are distinguishable — refused before commit, cancelled before commit, committed and acknowledged, and **unknown** because communication was interrupted — with the unknown case reported as `Outcome = Unknown` and reconciled through a retained operation receipt, never as `Committed = true` | §4.2, C03 |
| B-7 | Replacement requires a matching `expectedChangeToken`, checked at the browser-local commit point after the final chunk, and explicit `discardUnexportedEdits`; committed, exported and persisted states are distinguished, and **`NewDocumentAsync()` carries identical protection** | §4.2, §4.4, C02 |
| B-8 | A callback from a retired or disposed instance is dropped by instance token | §4.7, §7.4 |
| B-9 | Two instances edit and dispose independently | §7.7, AD-C16-04 |
| B-10 | `DisposeAsync()` (bare `ValueTask`) is idempotent and `CloseAsync()` returns `EditorDisposeResult`; a declined session dispose reports `DisposeFailed` and keeps ownership; each resource is released exactly once and the root claim is released only with an accepted dispose | §7.8, AD-C16-13, C04 |
| B-11 | A Blazor rerender during active selection changes nothing about interaction state | §7.9 |
| B-12 | A disconnected instance keeps its document, edits and history and **suspends editing**; reconnection to the same circuit re-synchronises **without a second attachment** and resumes only to the host's current editing authorization; browser-side cleanup still runs when interop is unavailable, and the behaviour is exercised through the hosting lifecycle bridge rather than the application's reconnect script | §7.6, §7.10, C04 |
| B-13 | Export emits pinned DJSON v2 (`schema: "djson"`, `version: 2`) and never the `we-content` envelope | §4.5 |
| B-14 | An **independent consumer** project referencing only the library builds at default `WebEditorDevTooling`, serves both artifacts at the acquired digests, contains no development asset or control identity, and initialises the component | AD-C16-14, F-C16-06 |
| B-15 | No publish output is nested inside the consuming application (the `BLAZOR106` condition) | AD-C16-14 |

### Sequencing risk

This checkpoint carries the whole failure-mode surface. The accepted session already declines `dispose()` while an update
is in flight and already refuses reentrant opens; the component must **surface** those refusals rather than paper over them.
A component that retries them silently would recreate exactly the class of defect WE-M1.5's corrective rounds closed. The
second risk specific to **F-C16-05** is treating `JSDisconnectedException` as the lifecycle mechanism: it is only observable
when a call is already attempted, so detection must come from the browser's reconnect-state events, and a successful
reconnect keeps the **same** component instances running.

---

## 5. WE-M1.6-C — Production editing UI and reference article integration

### Scope

1. The component-owned toolbar per ArchitecturePlan §7.1 and §7.2, with availability driven by `toolbarState()` and
   `historyAvailability()`, and **Undo and Redo derived independently** from its `undo` and `redo` fields (**F-C16-07**).
2. The UI states in §7.3 plus the four document states of **AD-C16-15**: attached with no document, valid empty document,
   loaded document, and a refused initial load that is never silently replaced by an empty document.
3. Keyboard accessibility and focus behaviour per §7.4, including focus transfer into the editor and keyboard-only toolbar
   use.
4. The **additive** article-page reference integration per **AD-C16-09** — a new reference route, `/add-article` and
   v1 untouched.
5. Product-owner usability verification against the reference page.

### Exit criteria

| # | Criterion | Evidence |
|---|---|---|
| C-1 | The toolbar exposes exactly the §7.1 control set and nothing else | automated DOM assertion |
| C-2 | Control enabled/disabled state matches `toolbarState()` under selection, read-only and history-unavailable conditions | automated |
| C-3 | Undo and Redo availability reflect `historyAvailability().undo` and `.redo` **independently**, including the undo-available-but-redo-unavailable and reverse cases | automated |
| C-4 | Read-only presentation keeps selection visible and navigable while refusing every mutation at the session layer | automated |
| C-5 | Combined foreground colour plus highlight behaves as accepted | existing accepted suites, re-run |
| C-6 | The reference route initialises in a default production publication and round-trips a canonical document | automated + manual |
| C-7 | `/add-article` and v1 behaviour are unchanged | existing regression evidence |
| C-8 | Product-owner manual walkthrough of the reference page | recorded manual acceptance, not invented |

### Sequencing risk

The temptation here is to reuse the v1 toolbar or to expose Playground controls "because they already work". Both
break AD-C16-08 and both are caught by C-1 and by the gate's negative HTML assertions from A-5.

---

## 6. WE-M1.6-D — Integration verification and milestone closure

### Scope

1. The complete automated integration matrix in `WE-M1.6-VerificationPlan.md`.
2. Default-production **build and publish** verification, including the revised isolation gate end to end.
3. Canonical document round-trip evidence: load → edit → export → re-load the export → byte-identical canonical text.
4. Existing feature regression verification: the TypeScript unit suites, the Chromium Playground suites, the .NET suites.
5. Manual acceptance testing by the product owner against the reference page.
6. Documentation reconciliation: ROADMAP, migration log, functional parity, technical-debt register, ADR-014 status.
7. Final architectural review by the Project Lead.

### Exit criteria

| # | Criterion |
|---|---|
| D-1 | Every row of the verification matrix is executed, with results recorded as executed rather than as expected |
| D-2 | A default-production publication serves the component, the browser artifact and the engine, and excludes every development asset, route and control |
| D-3 | Round-trip evidence shows exported bytes re-loading to a byte-identical canonical document, with `schema: "djson"` and `version: 2` |
| D-4 | The accepted suites pass at the delivered HEAD with the canonical engine artifact byte-identical |
| D-5 | Product-owner manual acceptance is recorded, including the deferred limitations that were **not** exercised |
| D-6 | ADR-014 moves from proposed to accepted, and the ADR-005 and ADR-012 amendments are applied only if the Project Lead accepts them |
| D-7 | WE-M1.6 is closed with its preserved limitations named, not silently carried |

---

## 7. Adjustments to the proposed boundaries, identified at CP0

| Adjustment | Reason |
|---|---|
| **A must not include any .NET component.** The directive's A description ("production-facing browser adapter", "revised development isolation verification") is asset-and-adapter scope; a component would make A's exit criteria uncheckable without B | §1 dependency graph, **F-C16-06** |
| **No B- or C-stage artifact may be an A-stage exit criterion.** A verifies the browser adapter, the acquired asset identity and production asset isolation on their own | §1 dependency graph, **F-C16-06** |
| **The isolation gate revision belongs to A, not D.** A gate that asserts the wrong thing is not a gate, and D should verify a corrected gate rather than correct one | A-1…A-5 |
| **The shared browser artifact's identity is acquired at A, not inherited from CP0.** Adding the adapter and relocating the budget helpers changes the module's bytes | **AD-C16-02**, **F-C16-01** |
| **The bounded chunked transfer mechanism is decided at CP0 and implemented at A; only its component-facing use waits for B.** A raw-size ceiling cannot be implemented at B alone, because the browser layer owns transfer | **AD-C16-06**, **F-C16-02** |
| **Three transport boundaries, not one.** The import allowance, the ordinary export allowance and the engine's serialization bound bound different operations; the chunk size is derived from measured encoding, and a bounded recovery export path covers documents past the ordinary export boundary | **C01**, contract §§6.2/6.4/6.5 |
| **Protocol-boundary evidence is measured in a live Blazor host.** A browser-only case cannot exercise the SignalR envelope, so the existing interop harness is the measurement vehicle at A | **C05**, VerificationPlan 17a |
| **A later checkpoint may re-acquire the shared browser artifact's identity** when its own authorized browser-layer change requires it, recording the previous identity as history; the engine pin never moves | **C05**, **AD-C16-02** |
| **The component library owns its static web assets, and B verifies an independent consumer.** Reuse by RiverAtrium must be a project reference, not build orchestration | **AD-C16-14**, **F-C16-06** |
| **The article-page integration is additive, not a replacement.** The directive asks for a reference integration; the parity matrix forbids removing v1 | **AD-C16-09** |
| **A separate component project is introduced at B, not at A.** A adds no .NET project | **AD-C16-01** |

---

## 8. What this plan does not authorise

No checkpoint above is authorised by CP0. No native IME investigation is restarted (TD-72). No benchmarking is initiated.
No incremental or partial projection, document virtualization, transaction- or snapshot-architecture change, or advanced
history architecture is introduced. No accepted allowance is widened and no SignalR limit is raised. WE-M1.5 is not
reopened. The v1 editor is not removed.
