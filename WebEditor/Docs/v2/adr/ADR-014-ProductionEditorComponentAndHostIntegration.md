
# ADR-014 — Production editor component, host integration contract and production asset boundary

**Status:** **accepted — architecture only, revision 1.4.** The Project Lead formally accepted WE-M1.6-CP0, WE-M1.6-CP0-R1
and the targeted closure at the **WE-M1.6-A directive** review (closure revision `5d178d985b3e07e0f5bbade5698e38fc126e92f9`,
reviewed HEAD `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d`, Linux CI run **215** `53211928043`), together with the revision
1.2 planning documents. Acceptance is of the **architecture**: it is not acceptance of any implementation, and **WE-M1.6-A
is submitted for review, not accepted** and corrected at **WE-M1.6-A-R1**, which adds amendment **14** below, and amended
again by the **WE-M1.6-A-R1 targeted closure**, which adds amendment **15** below pending final Project Lead review. It was
delivered
by **WE-M1.6-CP0** as a proposed document, amended at
**WE-M1.6-CP0-R1** under review findings **F-C16-01** through **F-C16-07**, amended again at the **WE-M1.6-CP0-R1
targeted closure** under conditions **C01**–**C05**, and accepted subject to the **mandatory implementation clarifications
of directive §7**, recorded as amendment **13** below. Where a later review amends this ADR, the amendment is recorded in
the amendments section — the ADR is amended, not replaced, following ADR-011's and ADR-012's precedent. Amended decisions
keep their original identifiers; **AD-E02**, **AD-E06** and **AD-E08** are amended in place and **AD-E11…AD-E15** are added
by the corrective.

**Date:** 2026-12-31
**Revision:** 1.3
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
regression signal. A **later** checkpoint may re-acquire the identity the same way when its own authorized browser-layer
change requires it, recording the previous identity as history (**C05**); the engine digest is never in that class. What may
change narrowly at A: the browser artifact's bytes and its export surface. What may not: the engine digest, the one-engine-module
identity rule, and the accepted browser behaviour its suites assert.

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
| Per-message bound | A `maxTransferChunkBytes` on **encoded payload**, **derived by measurement** rather than fixed: the chunker accumulates canonical text until the measured encoded cost — including the declared response overhead — would exceed the response allowance in force. A fixed 48 KiB is **not** accepted as inherently safe, since the accepted `serializedBytes` / `escapeBytes` model expands markup and non-ASCII text up to six times (`browser/src/limits.ts:372`) |
| Aggregate bound | A bound on the **whole transfer**, host-configurable within reviewed limits; hosts may tighten, never widen |
| SignalR configuration | **Not changed.** No limit is raised |
| Relationship to `maxImportBytes` | **Reconciled, not bypassed** — and **not borrowed**: `maxImportBytes` is the accepted **import** gate, applied to encoded bytes before decode (`browser/src/limits.ts:20`), and is **not** a bound on the serialized size of an edited document |
| Ordinary export bound | `maxDocumentExportBytes`, derived from the transport's effective per-message allowance in force (default `maxInteropResponseBytes` **64 KiB**, ceiling 128 KiB, supported minimum **4 KiB** `MIN_INTEROP_RESPONSE_BYTES` at `browser/src/limits.ts:209`) |
| Recovery export bound | The engine's own canonical serialization bound, `WireLimits.maxEncodedBytes` = **67 108 864** bytes (`src/validation/limits.ts:24`), whose own header records that neither limit family substitutes for a host transport limit |
| Identity, ordering, integrity | A per-instance `transferId`, a chunk sequence, a declared total byte count and a whole-payload digest; a gap, a reorder or a mismatch aborts the transfer |
| Cancellation, cleanup | Cancellable before commit; at most one in-flight transfer per instance; buffers released exactly once on completion, cancellation or disposal |
| Atomicity | A partially transferred document is **never** published; publication goes through the accepted prepare-then-commit `open()` path, so an aborted transfer leaves snapshot, projection and both generations untouched |
| Save acknowledgement | Never on an incomplete or failed transfer |

The effective message ceiling is a **measured** quantity for each supported host configuration, established by boundary
verification at **WE-M1.6-A** using the accepted 30 000- and 60 000-character sparse and formatted workloads as inputs, with
the measured overhead pinned in the gate, and measured **in a live Blazor host** — the existing `npm run test:blazor` harness
(`tools/run-blazor-interop.mjs`, specs in `e2e/blazor/`) — because a browser-only case does not exercise the SignalR envelope
(**C05**). Chunking may be implemented over a host's own streaming primitive where one exists; the contract's requirements —
identity, ordering, integrity, atomic publication, cancellation, cleanup — are what must be verified, not the primitive chosen.

**The growth case (C01).** A document that loads successfully and later grows past the ordinary export boundary through valid
editing is **not** stranded. An ordinary `ExportAsync()` above that boundary is a named `documentExportLimitExceeded` refusal
with dirty state preserved and no save acknowledged, and the component then offers a bounded **recovery export** which serializes
the current committed state up to the engine's canonical serialization bound and reports `RecoveryOnly` together with whether
the result can be re-imported under the accepted import gate. Recovery bytes are **not** evidence of persistence: dirty stays
set. If the document exceeds even the engine's serialization bound, `documentNotSerializable` names the case, no partial JSON
exists (`src/serialization/writer.ts` refuses `OUTPUT_OVERSIZED`; `serializeDocument` in `src/api.ts` returns empty text), and
the save is not acknowledged. No per-keystroke whole-document serialization check is introduced. The exact remaining boundary
is therefore stated rather than hidden: **documents whose canonical serialization exceeds 67 108 864 bytes are not exportable
under the accepted engine limits**, and the proposed safe policy is the named refusal above, submitted for architectural approval.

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
state and lifts the suspension through the accepted `setEditing(true)` re-projection path — **only** to the host's current
editing authorization, so a previously **read-only** instance stays read-only unless the host explicitly re-authorizes it
(**C04**). Nothing is reconstructed in .NET, which is what "full circuit reconnection support is deferred" actually means: the
deferral is about reconstruction, not about pretending the instance was replaced. On definitive loss (`rejected`, or a reload)
the instance is terminal, and where the host's policy reloads the page the component's obligation is to make unsaved canonical
data visible and exportable **before** that reload, claiming nothing after browser termination or page destruction.

Duplicate attachment is prevented **browser-side**, by the per-instance engine root claim (AD-E04) together with an
attachment record keyed to the instance token, so the rule holds even when .NET interop is unavailable. The component does
not replicate the modal's unbounded visibility-triggered retry loop, and it carries **no dependency on the application's
`Components/Layout/ReconnectModal.razor.js`**: it depends on an interactive host's reconnect-state signalling, which it observes
itself, plus the explicit `noteHostConnectionState` hosting lifecycle bridge through which any host can drive the same state
machine (**C04**).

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
`Completed = false`. The API shape is fixed at the closure (**C04**): `DisposeAsync()` is the `IAsyncDisposable` member and
returns a bare **`ValueTask`**, so it cannot itself carry a declined result; a separately named **`CloseAsync()`** returns
`Task<EditorDisposeResult>` for the host that needs to report cleanup honestly. Both are idempotent on an instance in
`Disposing` or `DisposeFailed`, and browser-side cleanup ownership remains valid when .NET interop is unavailable. The v1
pattern of swallowing `JSDisconnectedException` and proceeding (`Components/WebEditor.razor` lines 256-258 and 274-276) is
explicitly **not** repeated.

### AD-E12 — One operation linearization order per instance

Added at CP0-R1 under **F-C16-03**. Load, export, mode change and dispose are one totally ordered sequence per instance,
each with exactly one **linearization point**: load at the accepted `open()` commit or refusal; export at the capture of the
committed snapshot and its token; mode at the session's editing-authorization commit; dispose at the session's acceptance
(a declined dispose does not linearize — AD-E11).

The rule CP0 stated — that an earlier in-flight response is "rejected as stale once a later one has been issued" — is
**replaced**, because it discards the result of an operation that had already committed. A later issued or refused operation
never undoes or swallows an earlier committed one. The host must be able to distinguish **four** outcomes (**C03**): **refused
before commit** (nothing happened, prior document and session state preserved), **cancelled before commit**, **committed and
acknowledged**, and **commit outcome unknown because communication was interrupted** — the last reported as `Outcome = Unknown`
and **never** as `Committed = true`, since the caller holds no evidence establishing the commit. Each issued operation retains
a bounded per-instance **operation receipt** — `{operationId, expectedToken, resultingToken, sequence, outcome}` — so an unknown
outcome can be reconciled by `SyncStateAsync()` while the browser instance survives; export of a given committed state remains
idempotent (same token, same bytes). If the instance is gone, the outcome stays unknown rather than being inferred.

Replacement requires an explicit **change-token check**: the host supplies the `changeToken` it believes is current, and a
mismatch refuses the load with `changeTokenMismatch` while preserving the current document and session state. The check is
performed at the **browser-local linearization point**, after the final chunk of a multi-chunk transfer, and **identical**
protection applies to the explicit new-document operation (**C02**). Discarding unexported committed edits is a separate explicit
authorization (`unexportedEditsExist` refuses without it), where "unexported" means **not yet persisted**: committed, exported
and persisted are three different states, and export success is not persistence success. Cancellation before commit cancels;
cancellation after commit is refused as a rollback and reports the commit.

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
by the browser (`currentToken != persistedToken`); **persisted** is owned by the host, and the component's saved-state
acknowledgment is **token-qualified**: it sets the persisted token only when the supplied token equals the current one, so saving
an older exported state cannot mark a newer state clean, and a failed acknowledgment neither invalidates a successful backend
persistence nor clears a newer dirty state (**C02**). **Document change identity is separated from non-document state** (**C03**):
only `commit`, `restored` and `replaced` reach the host's document-change callback, while `mode`, `historyAvailability` and
saved-state acknowledgements travel on a separate state callback or in the operation result.

Notifications **coalesce to the latest state** in one pending slot per instance rather than queueing intermediates, deliveries
are serialised, coalesced-away states are counted, delivery does not depend on undo-group closure or history-recording success,
and a throwing host callback is reported once as `hostCallbackFailed` without rolling back the browser commit. The delivery
**schedule** is explicit and bounded rather than an "eventual delivery" claim (**C03**): at most one delivery per animation-frame
window, one callback in flight, at most three attempts, then a `DeliveryFailed` classification with a single fault and
reconciliation through `SyncStateAsync()` — never an unbounded retry loop, and never one .NET call per keystroke.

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
- Documents above the **ordinary export** bound cannot round-trip through ordinary persistence at WE-M1.6; they are refused by
  name with dirty state preserved and are then served by the bounded **recovery export** path up to the engine's canonical
  serialization bound, with `RecoveryOnly` reported and no false save acknowledgement. Only documents whose canonical serialization
  exceeds **67 108 864** bytes (`WireLimits.maxEncodedBytes`) are not exportable at all, and that boundary is stated rather than
  hidden behind a borrowed allowance (**C01**).
- Protocol-boundary evidence must be measured **in a live Blazor host**; a browser-only measurement of chunk encoding is not
  evidence about SignalR transport compliance (**C05**). **Measured at WE-M1.6-A:** the two directions of a transfer are
  encoded by different encoders that **disagree** — `JSON.stringify` escapes a double quote as `\"` (2 bytes) while this
  SDK's `System.Text.Json` escapes it as `\u0022` (6 bytes) and additionally escapes U+007F, U+2028 and U+2029. A chunk
  plan costed with the browser-side model under-charges a quote-heavy document by four bytes per quote: a 60 000-character
  formatted document measured **65 354 bytes** under that model and **76 789 bytes** as the live host actually encoded it.
  The transfer layer therefore derives its chunk capacity from a **measured host-encoder cost** (`hostEscapeByteFor`,
  `hostSerializedBytes`) while the accepted `escapeByteFor` is left intact for the accepted gates. This **tightens** the
  plan; no allowance is widened.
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
| 8 | **C01** | **AD-E06** amended again: three distinct boundaries — ordinary import (`maxImportBytes`, an import gate and not a bound on an edited document's serialized size), ordinary export (`maxDocumentExportBytes`, derived from the response allowance in force: 64 KiB default, 128 KiB ceiling, 4 KiB supported minimum) and recovery export (the engine's `maxEncodedBytes` = 67 108 864 bytes). A fixed 48 KiB chunk is not accepted as safe; the chunk bound is derived from the measured wire encoding. A bounded recovery export path covers documents past the ordinary boundary, with `RecoveryOnly` and dirty preserved, and the exact remaining boundary is stated |
| 9 | **C02** | **AD-E12** amended: identical replacement protection for the explicit new-document operation, the change token validated at the browser-local linearization point after the final chunk, and committed / exported / persisted distinguished so export success is never persistence success; **AD-E13** amended so a failed saved-state acknowledgment neither invalidates persistence nor clears a newer dirty state |
| 10 | **C03** | **AD-E12** amended: four distinguishable outcomes with `Outcome = Unknown` never reported as committed, and a retained per-instance operation receipt enabling reconciliation while the browser instance survives; **AD-E13** amended: document-change and non-document state channels separated, and an explicit bounded delivery schedule replacing any eventual-delivery claim |
| 11 | **C04** | **AD-E08** amended: editing is **suspended** while host communication is unavailable, resumed only to the host's current authorization, with a hosting lifecycle bridge instead of a dependency on the application's reconnect script, and unsaved data exportable before a destructive reload; **AD-E11** amended: `DisposeAsync()` returns a bare `ValueTask` and `CloseAsync()` returns `EditorDisposeResult` |
| 12 | **C05** | **AD-E02** amended: a later checkpoint may re-acquire the shared browser artifact's identity when its authorized browser-layer change requires it, with the engine pin unchanged; **AD-E06** amended: protocol-boundary measurement is performed in a live Blazor host, and the A/B/C/D gate staging is recorded in the companion plans |
| 13 | **WE-M1.6-A directive §7 clarifications (accepted with mandatory clarifications)** | **AD-E06** clarified by measurement: message cost is derived from the **actual serialized protocol envelope under the encoder that carries it**, not from a fixed raw payload size or from the opposite direction's encoder (amendment above). **AD-E13** clarified: animation-frame coalescing alone is **insufficient** — a practical debounce interval, a **maximum delivery delay while communication is healthy**, one callback in flight, one bounded pending slot, bounded failure recovery and explicit synchronization are required, and **notification identity is distinct from document commit identity**. **AD-E08** clarified: browser-local recovery must be reachable **without an active host connection**, so definitive loss leaves a recovery opportunity before destructive reload. **AD-E11** clarified: `DisposeAsync()` returns `ValueTask` and typed close results belong to `CloseAsync()`. These are recorded in `WE-M1.6-HostIntegrationContract.md` §4.7, §6.4 and §7.6 before the corresponding implementation begins |
| 14 | **WE-M1.6-A-R1 (findings F-A01…F-A07)** | **AD-E12** amended: replacement authorization is enforced at the **browser-local commit boundary** for both document replacement and explicit new document, a null or empty expected change token is an unqualified request and is refused rather than treated as no expectation, and the protected condition is **dirty** — which already covers work that was exported but never persisted. **AD-E06** amended: the per-message bound is measured against the **serialized message in the direction that carries it on the receiving leg**, not against raw payload bytes compared with the sending direction's capacity. **AD-E12** amended again: an export is complete only on **complete ordered chunk delivery**, the accepted end-of-stream probe is not a delivery fault, and a **recovery-only** export cannot be acknowledged as ordinary persistence. **AD-E13** amended: operation identity is a **bounded arithmetic namespace** distinguishing retained, retired and never-minted identities with **immutable terminal outcomes**, and "one callback in flight" means one genuinely outstanding asynchronous callback, including a listener that returns a thenable or rejects. **AD-E11** amended: a **declined** disposal neither closes the adapter nor releases its root claim, and a later valid disposal must succeed. **AD-E08** amended: a host authorization issued while the connection is unavailable does **not** take effect, then or on reconnection. **AD-E02** amended: the shared browser artifact identity is re-acquired at R1 under the C05 allowance, with the engine pin unchanged. |
| 15 | **WE-M1.6-A-R1 targeted closure (conditions C01…C04)** | **AD-E12** amended: identical-replacement protection compares the incoming payload with the **document in force**, not with the payload that first arrived for it — the payload digest is sufficient evidence only while nothing has been committed against that document since it arrived, otherwise the payload must equal the **canonical serialization of the document in force**; where this layer cannot establish either fact it **declines to claim identity** and the discard authorization gate decides, and the comparison is made at the replacement boundary rather than per keystroke. **AD-E13** amended: a saved-state acknowledgment for a document **edited since it was established** requires evidence of a **completed ordinary export** of that state, qualified by the **receiver's own byte count and digest**; the separately defined acknowledgment of an **initially loaded** document the host independently knows is stored remains a distinct branch, and a **recovery-only** export never qualifies. **AD-E12** amended: a **terminally refused** transfer releases both its retained payload buffers **and** its active transfer ownership, so a subsequent transfer may begin without a redundant cancellation; a chunk beyond the completed declared payload **retires** the transfer rather than leaving it publishable; and a **cancellation** is not a definite terminal refusal, so the honest answer about such an identity remains **unknown**. **AD-E06** amended: protocol-boundary evidence distinguishes **raw canonical bytes**, **serialized interop arguments and response records** counted by the encoder that produced them, and the **complete applicable protocol message envelope**, and reports maxima **per direction and per allowance in force** — a maximum reached under one allowance is never attributed to a transfer running under another. |
