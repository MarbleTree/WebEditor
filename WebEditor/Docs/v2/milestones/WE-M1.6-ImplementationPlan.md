
# WE-M1.6-CP0 — Implementation Plan

**Status:** **proposed.** The checkpoints below are **planning boundaries**. Completing CP0 does not authorise any of
them, and nothing in this document has been implemented.

**Date:** 2026-12-31 · **Revision:** 1.0 · **Milestone:** WE-M1.6-CP0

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

The ordering is a dependency ordering, not a preference. A cannot be verified without a component to publish into, but
B cannot build against a production surface A has not made available; A is therefore scoped to the **asset and adapter**
layer only, with no .NET component, so that A's exit criteria are checkable on their own.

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
| Formatting-heavy history retention limitations | Accepted under ADR-013 allowances `maxHistoryUndoGroups` 50 / 200, `maxHistoryRetainedNodes` 32 768 / 131 072, `maxHistoryRetainedPayloadBytes` 8 MiB / 32 MiB, hosts may tighten, never loosen | **Preserved unchanged.** The production component exposes `HistoryAvailable` only |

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
cost per interaction and TD-74's viewport-crossing single-paragraph behaviour remain open, and §6 of
`WE-M1.6-HostIntegrationContract.md` treats an over-allowance document as an expected named refusal.

---

## 3. WE-M1.6-A — Production browser and asset integration

### Scope

1. A **production browser adapter** entry point inside the shared browser module, per ArchitecturePlan **AD-C16-03**:
   engine-module resolution by URL, per-instance engine root claim per **AD-C16-04**, the projection-painter seam, and
   the supported control surface. No .NET component in this checkpoint.
2. Move the response-budget fitting helpers out of `playground/src/host.ts` into the shared browser layer so the
   Playground and the production adapter share one implementation.
3. A **production publication path** for the accepted browser artifact, leaving the Playground bundle and the
   verification-harness asset on their existing development-only paths.
4. The **revised production isolation gate** exactly as specified in ArchitecturePlan §6.3, including the revised
   success message.

### Explicitly not in scope

Any Razor component, any host API, any toolbar, any article page, any change to the engine artifact, any change to
`maxImportBytes` or any other accepted allowance.

### Exit criteria

| # | Criterion | Evidence |
|---|---|---|
| A-1 | A default-`WebEditorDevTooling` publication contains `wwwroot/js/browser/index.mjs` at the accepted digest `3b329933…` / 260 723 B | gate asset assertion |
| A-2 | `/js/browser/index.mjs` is served HTTP 200 in that publication | gate URL assertion |
| A-3 | `/playground`, `/engine-interop`, `wwwroot/js/playground/index.mjs` and `wwwroot/js/engine-interop/verification.mjs` remain absent | unchanged gate rows |
| A-4 | The engine artifact is byte-identical at 424 678 B / `fcf8b97c…` | unchanged gate pin |
| A-5 | The published production HTML contains none of the development control identities or labels listed in ArchitecturePlan §6.3 | new gate negative assertions |
| A-6 | The accepted browser and Playground suites pass with the browser module unchanged in behaviour | existing suites |
| A-7 | A headless check drives the production adapter to `Ready` without importing anything under `playground/` | new automated case |

### Sequencing risk

The isolation gate is the thing most likely to be left half-updated. If the gate still asserts the browser artifact
absent while the publication contains it, the gate **fails** — which is the safe direction — but if someone flips the
assertion without adding the digest pin, the gate passes while proving nothing. A-1 and A-5 are the two rows that must
not be dropped.

---

## 4. WE-M1.6-B — Reusable Blazor component and host contract

### Scope

1. The component project and markup per ArchitecturePlan **AD-C16-01** and §4, implementing the full contract in
   `WE-M1.6-HostIntegrationContract.md` §§1–9.
2. Lifecycle state machine, instance token, operation sequence numbers, notification coalescing and bounded queue.
3. Document loading, replacement and export with the bounded transport allowance per **AD-C16-06**.
4. Read-only enforcement at the session layer, not by hiding controls.
5. Multiple-instance isolation and disposal safety.
6. `IAsyncDisposable` implementation and the per-instance engine root release.

### Exit criteria

| # | Criterion | Contract reference |
|---|---|---|
| B-1 | A host with no editor-specific knowledge can drive the component from the published API alone | HostIntegrationContract §2–3 |
| B-2 | A keystroke burst produces no .NET round trip and at most one notification | §5, principle 6 |
| B-3 | A document over `maxDocumentTransportBytes` refuses in both directions with no bytes crossed and no save acknowledged | §6, §4.8 |
| B-4 | A refused load leaves snapshot, projection, generations and selection untouched | accepted `open()` semantics, §4.2 |
| B-5 | Replacement retires history when the snapshot identity differs, and reports it | §4.4, ADR-013 |
| B-6 | A callback from a retired or disposed instance is dropped by token | §4.3, §7.9 |
| B-7 | Two instances edit and dispose independently | §7.7, AD-C16-04 |
| B-8 | `DisposeAsync()` is idempotent, handles a declined session dispose within a bounded retry, and releases the root claim exactly once | §7.8 |
| B-9 | A Blazor rerender during active selection changes nothing about interaction state | §7.9 |
| B-10 | `JSDisconnectedException` is terminal for the instance and does not re-attach | §7.6 |
| B-11 | Export emits pinned DJSON v2 (`schema: "djson"`, `version: 2`) and never the `we-content` envelope | §4.5 |

### Sequencing risk

This checkpoint carries the whole failure-mode surface. The accepted session already declines `dispose()` while an
update is in flight and already refuses reentrant opens; the component must **surface** those refusals rather than
paper over them. A component that retries them silently would recreate exactly the class of defect WE-M1.5's corrective
rounds closed.

---

## 5. WE-M1.6-C — Production editing UI and reference article integration

### Scope

1. The component-owned toolbar per ArchitecturePlan §7.1 and §7.2, with availability driven by `toolbarState()` and
   `historyAvailability()`.
2. The UI states in §7.3: loading, empty document, editable, read-only, error.
3. Keyboard accessibility and focus behaviour per §7.4.
4. The **additive** article-page reference integration per **AD-C16-09** — a new reference route, `/add-article` and
   v1 untouched.
5. Product-owner usability verification against the reference page.

### Exit criteria

| # | Criterion | Evidence |
|---|---|---|
| C-1 | The toolbar exposes exactly the §7.1 control set and nothing else | automated DOM assertion |
| C-2 | Control enabled/disabled state matches `toolbarState()` under selection, read-only and history-unavailable conditions | automated |
| C-3 | Undo/Redo availability reflects `historyAvailability()` | automated |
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
| **A must not include any .NET component.** The directive's A description ("production-facing browser adapter", "revised development isolation verification") is asset-and-adapter scope; a component would make A's exit criteria uncheckable without B | §1 dependency graph |
| **The isolation gate revision belongs to A, not D.** A gate that asserts the wrong thing is not a gate, and D should verify a corrected gate rather than correct one | A-1…A-5 |
| **The bounded transport allowance is decided at CP0 and implemented at B.** It cannot be deferred to D, because B's export API shape depends on it | AD-C16-06, §6 |
| **The article-page integration is additive, not a replacement.** The directive asks for a reference integration; the parity matrix forbids removing v1 | AD-C16-09 |
| **A separate component project is introduced at B, not at A.** A adds no .NET project | AD-C16-01 |

---

## 8. What this plan does not authorise

No checkpoint above is authorised by CP0. No native IME investigation is restarted (TD-72). No benchmarking is initiated.
No incremental or partial projection, document virtualization, transaction- or snapshot-architecture change, or advanced
history architecture is introduced. No accepted allowance is widened and no SignalR limit is raised. WE-M1.5 is not
reopened. The v1 editor is not removed.
