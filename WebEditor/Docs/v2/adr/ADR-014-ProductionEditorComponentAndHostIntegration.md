
# ADR-014 — Production editor component, host integration contract and production asset boundary

**Status:** **proposed, revision 1.1, awaiting architectural review.** Delivered by **WE-M1.6-CP0** as a proposed
document and amended at **WE-M1.6-CP0-R1** under review findings **F-C16-01** through **F-C16-07**. Nothing in
this ADR is adopted, and no implementation checkpoint is authorised by it. It follows the WE-M1.5-CP0 precedent of
delivering ADR-013 as a proposed document at a planning checkpoint. Where a later review amends this ADR, the amendment
is recorded in the amendments section — the ADR is amended, not replaced, following ADR-011's and ADR-012's precedent.
Amended decisions keep their original identifiers; **AD-E02**, **AD-E06** and **AD-E08** are amended in place and
**AD-E11…AD-E15** are added by the corrective.

**Date:** 2026-12-31
**Revision:** 1.1
**Supersedes:** nothing. It **fills the boundary ADR-012 AD-P08 left open** — AD-P08 established development isolation
and Q-P09 recorded the browser layer as development-only, and neither describes how a production host consumes the
accepted browser layer. It consumes ADR-005's interop baseline, ADR-012's AD-P01…AD-P08 and ADR-013's AD-H01…AD-H12
unchanged.
**Authority:** the accepted WE-M1.5 closure at head `8353044338343894b96da670485291078444d636`, with the accepted
WE-M1.5 implementation revision `4d82f4718b8cec078c6d3b6d64de838c277b9cde`. Companion documents:
`milestones/WE-M1.6-ArchitecturePlan.md` (the inventory and the decision register),
`milestones/WE-M1.6-HostIntegrationContract.md` (the normative host and lifecycle contract),
`milestones/WE-M1.6-ImplementationPlan.md`, `milestones/WE-M1.6-VerificationPlan.md`.

## Context

The accepted engine artifact is published to production unconditionally by `tools/publish-to-blazor.mjs`, and the
default-production isolation gate pins it byte for byte at **424 678** bytes `fcf8b97c…`. The same gate asserts that
`wwwroot/js/browser/index.mjs` is **absent** and that `/js/browser/index.mjs` is **not served**. The result is a
production publication that ships a canonical document engine **nothing in production can drive**. The only driver of
the accepted v2 editing stack is `playground/src/index.ts`, reached through `Components/Pages/Playground.razor` and
`Components/PlaygroundPanel.razor`, both excluded from a default publication by `WebEditor.csproj`.

Meanwhile the working production editor is **v1**: `Components/WebEditor.razor`, used by `Components/Pages/AddArticle.razor`
through `dotnet-sync.js`. So the repository has two editors, and the one that is in production is the one whose
architecture WE-M1.0 through WE-M1.5 replaced.

Three constraints decide the shape of any honest answer:

- **ADR-005** approved whole-document batched transport and recorded the **256 KiB `DotNetSyncMaxBytes` vs 512 KiB
  SignalR frame** mismatch as deliberately unreconciled. **SEC-08** carries that as 🔴 HIGH, Open, resolution milestone
  **WE-M5.3**. A production editor must not silently widen either limit.
- **ADR-012 AD-P03** places editing in TypeScript with Blazor as host only, and **AD-P08** requires isolation at artifact,
  asset-set and route level, because "hiding a navigation link is not sufficient isolation".
- **ADR-013** makes replacement retire history, makes export record nothing, and makes disposal terminal. A component
  lifecycle must inherit those rather than soften them.

## Decision

### AD-E01 — One reusable component project, consumed by the application

The production editor component lives in a Razor Class Library referenced by `WebEditor.csproj` and by future independent
hosts, rather than inside the application project. The reason is reuse identity, not structure: lifecycle, disposal and
notification semantics must be *the same artifact* for RiverAtrium and for this repository's own reference page. The
library's static-web-assets root must follow the existing rule that publish output stays outside `WebEditor/`, because a
nested publish output is enumerated as a second copy of the static web assets and fails the host build with `BLAZOR106`.

### AD-E02 — The shared browser module becomes production-available; its artifact identity is acquired, not preserved

**Amended at CP0-R1 under F-C16-01.** The CP0 wording required the shared browser artifact to be published "unchanged" and
digest-pinned at its CP0 baseline digest. That is **not** achievable: **AD-E03** adds a production adapter to that same
module and moves the response-budget machinery into it, which necessarily changes its bytes. Three identities are therefore
distinguished, and only the second is pinned to a fixed digest:

| Identity | Requirement |
|---|---|
| The **CP0 baseline artifact** — `wwwroot/js/browser/index.mjs`, **260 723** bytes `3b329933…` | A **historical record** of what CP0 verified. Not a forward requirement, and not re-asserted as one |
| The **canonical engine artifact** — `wwwroot/js/engine/index.mjs`, **424 678** bytes `fcf8b97c…` | **Byte-identical** across WE-M1.6. Any change is a regression signal |
| The **future authorized shared browser artifact** | Its identity is **acquired** at **WE-M1.6-A** by the procedure below, then digest-pinned as **present** and re-verified at B, C and D |

**Acquisition procedure (proposed, for WE-M1.6-A).** (1) The adapter and the relocated fitters land and are reviewed.
(2) The browser bundle is rebuilt. (3) The A-stage checkpoint **measures** the generated file's byte length and SHA-256 and
records them in its completion document as the acquired identity. (4) `verify-production-isolation.mjs` is revised **in the
same change** to pin those measured values as a **present** assertion, replacing the absent assertion, with the engine pin
untouched. (5) B, C and D re-verify against the acquired values, and a change outside a reviewed browser-layer change is a
regression signal. What may change narrowly at A: the browser artifact's bytes and its export surface. What may not: the
engine digest, the one-engine-module identity rule, and the accepted browser behaviour its suites assert.

A stripped production variant is **not** adopted: it would create a second artifact identity for one module at one point in
time, which is a different and worse version of the same problem. Production and the Playground consume **the same file** —
one URL, one digest, one module object — and the canonical engine is not duplicated into either.

### AD-E03 — One production browser adapter, inside the browser layer

A production entry point is added to the shared browser module. It owns engine-module resolution by fingerprinted URL,
the per-instance engine root claim, the projection-painter seam and the supported control surface. The response-budget
fitting and engine-capacity refusal currently living in `playground/src/host.ts` move into the shared browser layer so
the Playground and the production adapter share one implementation. .NET does not call `EditorSession` directly.

**Consequence recorded at CP0-R1 (F-C16-01):** this decision is the *cause* of the shared browser artifact's identity
change, and is the reason AD-E02 no longer requires byte-identity. The relocation must be verified as a relocation, not a
rewrite: the accepted browser and Playground suites pass unchanged against the single resulting artifact.

### AD-E04 — The engine root claim is per instance

`PLAYGROUND_ROOT = 'we-playground'` is a single fixed name. Production requires a per-instance root name derived from a
host-supplied instance token, released exactly once on dispose. This is what makes ADR-013's session independence a
property of *components* rather than only of sessions.

### AD-E05 — The host API transports documents only on explicit load and export

`ARCHITECTURE.md`'s conceptual `Execute(command)` is **not** adopted: it would create a second dispatcher and a per-keystroke
round trip, against AD-P03 and against the WE-M1.6 mandatory principles. `selectionChanged` and `resourceRequested` are
not adopted at WE-M1.6. The change notification carries bounded scalars only —
`{changeToken, revision, dirty, mode, historyAvailable, droppedNotifications}` — and never a document.

### AD-E06 — Bounded chunked document transfer, not a raw-document message ceiling

**Amended at CP0-R1 under F-C16-02.** The CP0 proposal — one `maxDocumentTransportBytes` of 256 KiB with a 512 KiB ceiling
compared against the document's encoded bytes — is **replaced**. It fails on two counts: a 512 KiB ceiling is not *strictly*
below a 512 KiB frame, and raw canonical bytes are not the serialized interop message, which adds quoting, escaping and
envelope overhead on top of them.

The adopted shape bounds **messages** and **transfers** separately:

| Property | Value |
|---|---|
| Transfer | A document load or export is one **transfer**, carried as a sequence of bounded interop messages |
| Per-message bound | A reviewed `maxTransferChunkBytes` on **encoded payload**, sized so that payload plus the **measured** protocol overhead stays strictly below the smallest effective message ceiling of the supported host configurations |
| Aggregate bound | `maxDocumentTransferBytes` — a bound on the **whole transfer**, default aligned to the accepted `maxImportBytes` default (**2 MiB**), ceiling aligned to its ceiling (**8 MiB**). Hosts may tighten, never widen |
| SignalR configuration | **Not changed.** No limit is raised |
| Relationship to `maxImportBytes` | **Reconciled, not bypassed**: the load direction's aggregate bound *is* the accepted import allowance, so transport can never accept a document the browser layer would then refuse |
| Identity, ordering, integrity | A per-instance `transferId`, a chunk sequence, a declared total byte count and a whole-payload digest; a gap, a reorder or a mismatch aborts the transfer |
| Cancellation, cleanup | Cancellable before commit; at most one in-flight transfer per instance; buffers released exactly once on completion, cancellation or disposal |
| Atomicity | A partially transferred document is **never** published; publication goes through the accepted prepare-then-commit `open()` path, so an aborted transfer leaves snapshot, projection and both generations untouched |
| Save acknowledgement | Never on an incomplete or failed transfer |

The effective message ceiling is a **measured** quantity for each supported host configuration, established by boundary
verification at **WE-M1.6-A** using the accepted 30 000- and 60 000-character sparse and formatted workloads as inputs, with
the measured overhead pinned in the gate. Chunking may be implemented over a host's own streaming primitive where one
exists; the contract's requirements — identity, ordering, integrity, atomic publication, cancellation, cleanup — are what
must be verified, not the primitive chosen.

**The growth case.** A document that loads successfully and later grows past an ordinary message limit through valid editing
is **not** stranded. Because export is chunked, the message limit is no longer the document limit, and the aggregate bound
matches the domain the browser layer already accepts. If the aggregate bound is exceeded, the refusal is named
(`documentTransferLimitExceeded`), the component presents a host-visible "too large to save" state, and the document stays
editable — the host decides what to do with it. No per-keystroke whole-document serialization check is introduced.

Export emits **one immutable committed state** together with the change token it corresponds to (AD-E10, AD-E13). SEC-08
is **narrowed, not closed**, and stays **Open** at resolution milestone **WE-M5.3**.

### AD-E07 — Blazor rerendering is inert against the browser-owned surface

The component's markup contains the container element and the toolbar only. The projection is placed exclusively through
`setProjectionPainter()`. There is no lifecycle transition for a rerender, and no rerender may disturb an active selection,
composition or in-flight update.

### AD-E08 — Circuit loss is detected in the browser; reconnection to the same circuit is not a new instance

**Amended at CP0-R1 under F-C16-05.** CP0 relied on `JSDisconnectedException`, which is raised only when .NET attempts a
call. It is not a lifecycle mechanism: it cannot tell the browser that the host went away, and it says nothing about what
the browser should do meanwhile. The repository's own `Components/Layout/ReconnectModal.razor.js` shows what is actually
available: a `components-reconnect-state-changed` event with `show` / `hide` / `failed` / `rejected` states, `Blazor.reconnect()`
returning `true` (same circuit), `false` (circuit gone) or throwing (server unreachable), `Blazor.resumeCircuit()`, and
`location.reload()` on definitive loss.

Adopted: the adapter listens to that event **in the browser layer**. On `show`, the session enters the accepted `suspendEditing()`
safe state and the surface states that it is not live; committed-but-unsaved edits remain in the browser session and dirty
state is preserved rather than lost or falsely cleared. On `hide` — reconnection to the **same** circuit, where the modal
merely closes and **the same component instances continue to exist** — the component re-synchronises from browser-owned
state and lifts the suspension through the accepted `setEditing(true)` re-projection path. Nothing is reconstructed in
.NET, which is what "full circuit reconnection support is deferred" actually means: the deferral is about reconstruction,
not about pretending the instance was replaced. On definitive loss (`rejected`, or a reload) the instance is terminal.

Duplicate attachment is prevented **browser-side**, by the per-instance engine root claim (AD-E04) together with an
attachment record keyed to the instance token, so the rule holds even when .NET interop is unavailable. The component does
not replicate the modal's unbounded visibility-triggered retry loop.

### AD-E09 — The production toolbar is capability-exact and component-owned

It exposes exactly the supported control set, with availability driven by `toolbarState()` and `historyAvailability()`.
It exposes no diagnostic, no transaction-JSON, no projection or geometry probe, no benchmark control, no Edit On/Off
toggle, no Open or Open File control, and no control for a capability the engine does not have. Mode is a host decision.

### AD-E10 — Document ownership is split, and the change token is component-owned

The host owns the bytes it loaded and the bytes it exported. The session owns the live canonical state. The component owns
an opaque `changeToken` that is never derived from document content, from `snapshotId` or from `revision`. A save is
never acknowledged from a notification; `ExportAsync()` is the only path by which canonical bytes reach a host. **Amended
at CP0-R1 under F-C16-04:** the token is minted **browser-locally at the commit linearization point**, not by the .NET
component, so it is available to explicit export without waiting on an asynchronous callback (AD-E13).

### AD-E11 — Disposal is exactly-once, and a declined disposal is not completed cleanup

Added at CP0-R1 under **F-C16-05**. The accepted `dispose()` **declines** — it returns `false` — while an update is in
flight. CP0 proposed releasing the engine root claim "regardless" of whether that succeeded, which reports completed resource
cleanup for a session that is still live. That is rejected.

Each owned resource — session, selection, editing host, formatting controller, clipboard controller, command target,
composition record, observers, listeners, retained notification state and the engine root claim — is released **exactly
once**, by a release latch held in the browser layer, and the root claim is released only in the same commit as the session's
successful `dispose()`. A declined disposal leaves the instance in `Disposing` with ownership **retained** and reports
`DisposeResult { Completed = false, Code = "disposeDeclined" }`; the host is told cleanup is pending, not done. Retry is
**bounded** — a bounded number of attempts driven by the browser's own update-completion event, never a timer loop and never
the unbounded visibility retry the reconnect modal uses — and exhaustion takes a named `DisposeFailed` state with
`Completed = false`. `DisposeAsync()` on an instance in `Disposing` or `DisposeFailed` is idempotent and reports current
status. The v1 pattern of swallowing `JSDisconnectedException` and proceeding (`Components/WebEditor.razor` lines 256-258
and 274-276) is explicitly **not** repeated.

### AD-E12 — One operation linearization order per instance

Added at CP0-R1 under **F-C16-03**. Load, export, mode change and dispose are one totally ordered sequence per instance,
each with exactly one **linearization point**: load at the accepted `open()` commit or refusal; export at the capture of the
committed snapshot and its token; mode at the session's editing-authorization commit; dispose at the session's acceptance
(a declined dispose does not linearize — AD-E11).

The rule CP0 stated — that an earlier in-flight response is "rejected as stale once a later one has been issued" — is
**replaced**, because it discards the result of an operation that had already committed. A later issued or refused operation
never undoes or swallows an earlier committed one. The host must be able to distinguish three outcomes: **refused** (nothing
happened, prior document and session state preserved), **committed and acknowledged**, and **committed but acknowledgement
interrupted** (`Committed = true`, `Code = "acknowledgementLost"`), from which it recovers by re-exporting, since export of a
given committed state is idempotent — same token, same bytes.

Replacement requires an explicit **change-token check**: the host supplies the `changeToken` it believes is current, and a
mismatch refuses the load with `changeTokenMismatch` while preserving the current document and session state. Discarding
unexported committed edits is a separate explicit authorization (`unexportedEditsExist` refuses without it). Cancellation
before commit cancels; cancellation after commit is refused as a rollback and reports the commit.

### AD-E13 — A browser-local commit observer, with browser-minted tokens and split dirty/saved ownership

Added at CP0-R1 under **F-C16-04**. The accepted `setHistoryObserver` seam delivers `HistoryAvailability` and fires from
`transact()` on **every** outcome, including refusals that changed nothing, so it is an availability observer and cannot
serve as a document-commit observer.

A narrow **commit observer** is added in the browser layer, invoked at the `transact()` funnel and at the replacement,
restoration and mode linearization points, publishing a bounded classification derived from the accepted `TransactionOutcome`
fields (`status`, `canonicalAdvanced`, `snapshotGeneration`, `projectionGeneration`) — no new engine notion of identity:

| Kind | Meaning |
|---|---|
| `commit` | A canonical document state was replaced |
| `restored` | Undo or redo restored a state |
| `replaced` | The host replaced the document |
| `noChange` / `refused` | Nothing changed; no token is minted and dirty is not set |
| `selection` / `projection` / `mode` / `historyAvailability` | Presentation or authorization only; never dirty |

The `changeToken` is minted **synchronously at the commit point** from a per-instance counter combined with the instance
token, and is available to explicit export because both read the same browser-local current-state record. **Dirty** is owned
by the browser (a committed state the host has not been given); **saved** is owned by the host, and the component's saved-state
acknowledgment is **token-qualified**: it sets the saved token only when the supplied token equals the current one, so saving
an older exported state cannot mark a newer state clean. Notifications **coalesce to the latest state** in one pending slot
per instance rather than queueing intermediates, deliveries are serialised, coalesced-away states are counted, delivery does
not depend on undo-group closure or history-recording success, and a throwing host callback is reported once as
`hostCallbackFailed` without rolling back the browser commit and without a retry loop.

### AD-E14 — The component library owns the assets an independent host needs

Added at CP0-R1 under **F-C16-06**. `WebEditor.Component` distributes the canonical engine artifact, the shared browser
artifact, its own interop adapter surface and its component CSS as **static web assets of the library**, so an independent
Blazor host consumes the component by referencing the library alone — without referencing `WebEditor/WebEditor.csproj` and
without copying JavaScript by hand. The component resolves the engine URL through the **consuming host's** asset manifest and
passes it to the adapter; the browser module carries no engine import, so the one-engine-module identity rule holds in the
consumer as it does in this repository. The library has no publish output nested inside a consuming application, which is the
`BLAZOR106` static-web-assets rule AD-E01 already records. The library must contain no Playground bundle, no verification
harness and no development control identity, and the isolation gate gains assertions over an **independent consumer's**
published output so the library cannot become an alternative route for leaking development assets.

### AD-E15 — Four document states, and Undo and Redo availability are separate

Added at CP0-R1 under **F-C16-07**. The accepted session already distinguishes `initialize()`, which deliberately creates
**no** document, from `newEmpty()`, which runs a real canonical empty document through the same `open()` boundary. The
component exposes four states and does not collapse them: **attached with no document**, **valid empty document**, **loaded
document**, and **refused initial load** — the last staying at attached with a named fault, never silently substituted with an
empty document. A host starts a new editable document through an explicit new-empty operation, not by supplying empty text.

Undo and Redo availability are derived **independently**. `historyAvailability()` already returns separate `undo` and `redo`
booleans, each the conjunction of `historyAvailable`, `authorized` and a non-zero group count; a single `HistoryAvailable`
boolean in the notification payload cannot drive both controls and is **not** sufficient. The toolbar may be Razor markup,
but selection-dependent command handling stays browser-local, with the accepted transient command-target capture,
authorization, stale-target refusal and release behaviour preserved unchanged.

## Consequences

- The default-production isolation gate must be **revised in the same change** that makes the browser artifact available,
  and must be strengthened rather than relaxed: it gains digest-pinned presence for the browser artifact at its **acquired**
  identity (AD-E02) and negative assertions that no development control identity or label appears in published production
  markup.
- A second editor coexists with v1 in the product until a later milestone decides otherwise. `WE-FUNCTIONAL-PARITY.md`
  §6 states that the working v1 editor is not removed by any milestone in the matrix, so this ADR does not retire it.
- Documents above the **aggregate** transfer bound cannot round-trip at WE-M1.6. That is a named, host-visible refusal with
  a stated presentation, not an unhandled case, and it is not reached by the accepted representative workloads.
- TD-72, TD-73 and TD-74 are inherited unchanged. The production component does not resolve them and must not be recorded
  as if it did.
- **Recorded documentation discrepancy (not resolved here):** `ADR-005-BlazorInterop.md` records SEC-08's resolution milestone
  as **WE-M1.2**, while `WE-SECURITY-REGISTER.md` records **WE-M5.3**. This ADR follows the register. The discrepancy is
  submitted for Project Lead reconciliation at CP0-R1 and no file is edited to settle it.

## Amendments

| # | Finding | Amendment |
|---|---|---|
| 1 | **F-C16-01** | **AD-E02** amended: the shared browser artifact's identity is **acquired** at WE-M1.6-A, with only the canonical engine artifact required to remain byte-identical; the CP0 baseline digest is preserved as historical record. **AD-E03** gains the consequence that it is the cause of that identity change |
| 2 | **F-C16-02** | **AD-E06** replaced: the raw-document 256 KiB / 512 KiB ceiling is superseded by bounded chunked transfer with a per-message bound, an aggregate bound reconciled to `maxImportBytes`, transfer identity, ordering, integrity, cancellation, cleanup and atomic publication |
| 3 | **F-C16-05** | **AD-E08** amended: disconnection is detected browser-side through the reconnect state event, same-circuit reconnection keeps the same instance, and duplicate attachment is prevented browser-side. **AD-E11** added: exactly-once release, and a declined disposal is not completed cleanup |
| 4 | **F-C16-03** | **AD-E12** added: one operation linearization order per instance, three distinguishable outcomes, explicit change-token replacement authorization and explicit discard authorization |
| 5 | **F-C16-04** | **AD-E10** amended and **AD-E13** added: browser-local commit observer, browser-minted tokens, split dirty/saved ownership with token-qualified saved-state acknowledgment, latest-state coalescing |
| 6 | **F-C16-06** | **AD-E14** added: the component library owns the assets an independent host needs, under the existing one-engine-module and `BLAZOR106` rules |
| 7 | **F-C16-07** | **AD-E15** added: four document states, explicit new-empty, and independent Undo and Redo availability |
