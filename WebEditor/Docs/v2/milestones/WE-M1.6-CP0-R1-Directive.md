# WE-M1.6-CP0-R1 — Directive Record

```
Document:     WE-M1.6-CP0-R1-Directive
Checkpoint:   WE-M1.6-CP0-R1
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-CP0-R1, revision 1.0
Revision:     1.0
Date:         2026-12-31
Status:       Received — delivered as WE-M1.6-CP0-R1-Completion
Authorization: Documentation-only corrective checkpoint
```

---

## 1. Review disposition that opened this checkpoint

WE-M1.6-CP0 is **conditionally accepted**.

| Item | Value |
|---|---|
| Reviewed HEAD | `d4eba8b82b92e1cd883baa533ac8267480de8bfb` |
| Independently verified Linux CI | run 211, `53125914957`, successful |
| TypeScript unit tests | 3 207 across 131 files |
| Chromium Playground tests | 254 |
| .NET tests | 130 |
| Default-production isolation | passed |
| Canonical engine artifact | unchanged at 424 678 bytes, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |

All six required CP0 planning documents were delivered, and the proposed ADR-014 and governance reconciliations were
accepted as appropriate CP0 deliverables. **The overall architecture direction is approved**, subject to the seven
corrections in §3. **No implementation checkpoint is authorised.**

---

## 2. Approved architectural direction

The following decisions are approved and are **not** reopened by this corrective checkpoint:

1. A separate reusable `WebEditor.Component` Razor Class Library.
2. One shared browser editor implementation.
3. Browser-owned canonical document, interaction and history.
4. Explicit host-driven document load and export.
5. No per-keystroke .NET transaction processing.
6. No runtime dependency on DocumentPlatform, ArticleService or StorageService from the reusable component.
7. Host-controlled editable and read-only modes only.
8. Opaque host-facing change identity.
9. Capability-exact production toolbar.
10. Additive `/v2-editor` reference integration.
11. Temporary preservation of the existing v1 article editor without introducing DJSON v1 compatibility obligations.
12. Preservation of all accepted engine, browser interaction and history contracts.

---

## 3. Findings requiring correction

| # | Priority | Subject |
|---|---|---|
| **F-C16-01** | P1 | **Shared browser artifact identity.** The contradiction between AD-C16-02 and AD-C16-03 must be resolved: the accepted shared browser artifact cannot remain byte-identical while a production adapter is introduced and response-budget machinery moves into that module. Distinguish the CP0 baseline artifact, the canonical engine artifact (which must remain byte-identical), and the future authorized shared browser artifact; define the future artifact's identity acquisition and verification procedure. Production and Playground must consume the same resulting reviewed browser artifact, with no second browser implementation and no duplicated engine. |
| **F-C16-02** | P1 | **Bounded transport and document saveability.** The proposed 512 KiB document ceiling is not strictly below a 512 KiB SignalR message limit, and raw canonical document bytes are not the serialized interop message size. Evaluate and recommend a bounded streaming or chunked transfer mechanism for explicit load and export, preserving whole-document semantics, without transaction transport or raised SignalR limits, accounting for protocol envelopes, encoding and escaping, determining effective constraints of supported hosts, preserving accepted import allowances, defining aggregate and per-message bounds, transfer identity, ordering, integrity, cancellation and cleanup, never publishing a partial document, exporting one immutable committed state with its change token, never acknowledging a save on incomplete transfer, and reconciling the existing `maxInteropResponseBytes` allowance rather than bypassing or widening it. A document that grows through valid editing past an ordinary message limit must not strand the user with an unsavable document. No additional per-keystroke whole-document serialization check. The accepted 30 000- and 60 000-character sparse and formatted workloads are verification inputs requiring successful load, edit and export. The practical target remains 10–20 pages, not a hard page count. **SEC-08 remains open**; resolution is not claimable through planning documentation. |
| **F-C16-03** | P1 | **Document replacement and operation ordering.** HostIntegrationContract §§4.2, 4.3 and 7.9 must be reconciled into a single explicit operation-ordering policy for load, export, mode changes and disposal. The result of a successfully committed operation must not be discarded because a later operation was issued and refused. Define linearization points, concurrent load and export behaviour, protection of unexported committed edits, change-token checks or equivalent replacement authorization, intentional discard authorization, cancellation before commit, cancellation or connection failure after commit, recovery from an unknown outcome, and stale instance and operation response rejection. A refused replacement must preserve the prior canonical document and its accepted session state, and the host must be able to distinguish a refused operation from a committed operation whose acknowledgment was interrupted. No second document authority. |
| **F-C16-04** | P1 | **Notifications, change tokens and saved-state semantics.** The accepted history availability observer is not an exclusive document-commit observer. Inspect the existing session summary, snapshot-generation tracking and notification paths, and specify a narrow browser-local mechanism distinguishing successful commits, undo and redo restorations, document replacement, no-change operations, refused operations, selection changes, projection-only changes, mode changes and history availability changes. The opaque change token must correspond to the actual committed state and be consistently available to explicit export, without depending on asynchronous .NET callbacks to mint or discover it. Define dirty-state ownership, a token-qualified saved-state acknowledgment or equivalent, and ensure saving an older exported state cannot mark a newer state clean. Prefer bounded latest-state coalescing over a queue of intermediate states unless repository evidence establishes a need. Define eventual delivery of the latest committed state, bounded callback handling and host-callback failure behaviour. Coalescing must not depend on undo-group closure or history recording success, and the accepted history grouping architecture must not change. |
| **F-C16-05** | P1 | **Circuit disconnection and disposal ownership.** Full circuit reconnection support remains deferred, but the lifecycle must be reconciled with the actual `ReconnectModal.razor.js` behaviour. A `JSDisconnectedException` alone is not a complete browser-side lifecycle notification mechanism. Define detection of host disconnection, browser-side editing authorization while disconnected, treatment of committed but unsaved edits, user-visible failure and recovery presentation, behaviour on transient reconnection to the same circuit, behaviour on definitive circuit loss, prevention of duplicate session attachment, and browser-side resource cleanup when .NET interop is unavailable. Do not assume that successful reconnection necessarily creates a new component instance. Correct the disposal proposal that releases the root claim regardless of session disposal success: a declined disposal must not be reported as completed resource cleanup, and cleanup ownership must stay explicit until the session, listeners, observers, retained state and root claim have been retired. Use bounded and deterministic lifecycle behaviour with a clearly defined failure path and no unbounded retry loops; define exactly-once release of each resource and distinguish successful cleanup from pending or failed cleanup. |
| **F-C16-06** | P2 | **RCL asset ownership and staged verification gates.** The Razor Class Library recommendation is approved. Specify how `WebEditor.Component` owns or distributes the canonical engine artifact, the shared browser artifact, the component interop adapter, component CSS, module resolution and fingerprinted URLs, and static web asset publication. An independent Blazor host must be able to consume the component without referencing the WebEditor application project or manually copying JavaScript files. Keep the accepted one-engine-module identity rule. Define hosting and render-mode requirements, including the relationship between the component, interactive host boundary, callbacks and component references. Reconcile checkpoint sequencing so A verifies the shared browser adapter, generated asset identity and production asset isolation without requiring the production Razor component; B verifies the reusable component and its lifecycle in a suitable consumer; C verifies the production UI and reference route; D verifies the complete production integration. No B- or C-stage component may be an A-stage exit criterion. Include independent-host consumer verification and ensure the RCL does not become an alternative route for leaking development assets. |
| **F-C16-07** | P2 | **Initialization, mode and toolbar interaction.** Define distinct states for an attached session with no document, a valid empty canonical document, a loaded canonical document, and a refused initial document load; the accepted session already provides distinct `initialize()` and `newEmpty()` semantics. Specify how a host starts a new editable document and how the component behaves when no initial document is supplied, without silently substituting an empty document for a failed initial load. Remove unnecessary document-name configuration from the editor component — the host owns names and metadata presentation outside the canonical document contract. Define the precedence and acknowledgment semantics of initial mode configuration, subsequent parameter changes and explicit mode transitions, without claiming synchronous application of a host parameter before browser acknowledgment. The production toolbar may be rendered in Razor, but selection-dependent editing command handling must remain browser-local, preserving the accepted transient command-target capture, authorization, stale-target refusal and release behaviour. Derive Undo and Redo availability independently from accepted session state — a single `HistoryAvailable` boolean is not sufficient. Add verification requirements for focus transfer, keyboard toolbar use, multiple editor instances and correct formatting-target ownership. |

---

## 4. Required deliverables

| Deliverable | Path |
|---|---|
| Directive record | `Docs/v2/milestones/WE-M1.6-CP0-R1-Directive.md` (this document) |
| Completion record | `Docs/v2/milestones/WE-M1.6-CP0-R1-Completion.md` |
| Revised architecture plan | `Docs/v2/milestones/WE-M1.6-ArchitecturePlan.md` |
| Revised host integration contract | `Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md` |
| Revised implementation plan | `Docs/v2/milestones/WE-M1.6-ImplementationPlan.md` |
| Revised verification plan | `Docs/v2/milestones/WE-M1.6-VerificationPlan.md` |
| Revised proposed ADR | `Docs/v2/adr/ADR-014-ProductionEditorComponentAndHostIntegration.md` |
| Reconciled completion and governance records | `WE-M1.6-CP0-Completion.md`, `ROADMAP.md`, `migration-log-v2.md`, and the technical-debt and functional-parity registers where affected |

Traceability from **F-C16-01** through **F-C16-07** to the corrected contract and its proposed verification requirements
is mandatory. Historical evidence is preserved; no new verification results are invented.

**TD-72**, **TD-73** and **TD-74** remain open and outside this corrective implementation scope.

---

## 5. Authorization boundary

This is a **documentation-only** correction.

- No C#, TypeScript, Razor, JavaScript, test, project file, build configuration, CI configuration or generated artifact
  may be modified.
- No streaming, chunked transfer, notification handling, lifecycle change or production component may be implemented
  during CP0-R1.
- No new benchmarking or native IME investigation may be initiated.
- The existing gates must be verified unchanged, then the delivery committed, pushed, and confirmed on Linux CI at the
  delivered HEAD.
- CP0-R1 is submitted for Project Lead architectural review. **CP0 is not declared finally accepted**, and **WE-M1.6-A
  does not begin** until separately authorised.
