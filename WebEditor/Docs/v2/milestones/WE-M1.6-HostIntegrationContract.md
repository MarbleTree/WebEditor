
# WE-M1.6 — Host Integration Contract

**Status:** **proposed, revision 1.1.** Every contract in this document is a **proposal awaiting Project Lead approval**.
Nothing here is implemented, and no code in this document exists in any production source file. Revised at **WE-M1.6-CP0-R1**
under review findings **F-C16-02**, **F-C16-03**, **F-C16-04**, **F-C16-05**, **F-C16-06** and **F-C16-07**; the superseded
CP0 positions are preserved in §11 so the correction is traceable rather than silent.

**Date:** 2026-12-31 · **Revision:** 1.1 · **Milestone:** WE-M1.6-CP0-R1

**This document owns:** the proposed typed host-facing Blazor API (WP3), the browser interop surface, document
ownership and revision identity, change-notification semantics, the bounded transport strategy, and the complete
component lifecycle contract (WP4). The repository inventory and the architectural decision register live in
`WE-M1.6-ArchitecturePlan.md`; the checkpoint breakdown lives in `WE-M1.6-ImplementationPlan.md`; the verification
requirements live in `WE-M1.6-VerificationPlan.md`. Where those documents need a contract from here, they reference it
rather than restate it.

---

## 1. Ownership boundaries

| Concern | Owner | Explicitly not owned by |
|---|---|---|
| Which document is open, opening, saving, storage, tenant, authentication, authorization policy | **Host application** | The component, the browser layer, the engine |
| The live canonical document | **The canonical engine, through the accepted `EditorSession`** | Blazor, the host, the toolbar |
| Interaction, selection, navigation, keyboard handling, clipboard, transient command targets, history | **`EditorSession`** (accepted, unchanged) | The component, the host |
| Instance identity, lifecycle state, parameter reconciliation, notification bounding, host-facing disposal request | **The production component** | The engine, the session |
| Change-token minting, dirty state, commit classification, resource release latches | **The browser layer** (amended at CP0-R1 under F-C16-04, F-C16-05) | The component, .NET |
| Engine-module resolution by fingerprinted URL, per-instance engine root claim, response-budget fitting, the supported control surface | **The production browser adapter** | The Playground driver, .NET |
| The DOM | **Nobody.** It is a disposable projection | Any authority whatsoever |

The editor is **not** responsible for backend persistence, article management, authentication, authorization policy or
document storage. A host that wants those gets them from its own services and passes bytes in and out.

---

## 2. Component parameters

Illustrative only. These types appear in this document and nowhere else at CP0.

```csharp
// The mode is a host decision. There is no in-page edit toggle.
public enum EditorMode { Editable = 0, ReadOnly = 1 };

// Configuration the host may set. It is not a document, and it never carries document bytes.
public sealed record EditorOptions
{
	public int?           MaxDocumentTransferBytes = null; // aggregate bound for one transfer, see §6
	public int?           MaxTransferChunkBytes    = null; // per-message payload bound, see §6
	public bool           ShowToolbar            = true;
	public string?        InitialDocumentText    = null;   // canonical DJSON v2 text, or null for no document
};

// The component. @rendermode InteractiveServer. @implements IAsyncDisposable.
public partial class Editor
{
	[Parameter] public EditorOptions? Options { get set } = null;
	[Parameter] public EditorMode     Mode    { get set } = EditorMode.Editable;

	[Parameter] public Func<EditorDocumentChange, Task>? OnChange { get set } = null;
	[Parameter] public Func<EditorFault, Task>?          OnFault  { get set } = null;
	[Parameter] public Func<Task>?                       OnReady  { get set } = null;
}
```

**Corrected at CP0-R1 under F-C16-07:** `InitialDocumentName` is **removed**. A document name is host metadata that lives
outside the canonical document contract; the host owns it and presents it in its own chrome, and the component neither stores
nor displays it. `InitialDocumentText = null` now means **no document supplied** — the attached-with-no-document state of §7.3
— and not "an empty document", because the accepted session keeps those two states distinct.

`EditorMode` is the only mode axis at WE-M1.6. **A distinct "disabled" state is not adopted**: the directive asks for it
only "if distinct from read-only", and the accepted session already provides the two states the product needs —
editable, and non-editable (`setEditing(false)` / `suspendEditing()`). A third host-facing state would be a third
transition to test and would not change what the user can do. The internal `Suspended` state remains a session concern
surfaced only through `EditorFault` and the lifecycle state, see §7.

---

## 3. Host-facing API

### 3.1 Readiness

```csharp
// Completes when the instance has attached and the browser module has initialised.
// Never completes with a document: initialize() deliberately creates none.
public Task<EditorLifecycleState> WaitReadyAsync(CancellationToken ct = default);
```

```csharp
public enum EditorLifecycleState
{
	Created = 0,          // component constructed, nothing attached
	Attached = 1,         // browser module initialised, session exists, NO document (accepted initialize() state)
	ReadyEmpty = 2,       // a valid empty canonical document is open (accepted newEmpty() state)
	ReadyLoaded = 3,      // a host-supplied canonical document is open
	ReadOnly = 4,         // a document is open, with mutation refused at the session layer
	Disconnected = 5,     // host circuit gone; browser session retained; editing suspended (see §7.6)
	Suspended = 6,        // projection failed; the session's own safe non-editable state
	Detached = 7,         // definitive circuit loss, or the host removed the component
	Disposing = 8,        // disposal requested and not yet completed; ownership retained (see §7.8)
	DisposeFailed = 9,    // bounded disposal attempts exhausted; cleanup is pending, not complete
	Disposed = 10,        // terminal, idempotent, every resource released exactly once
};
```

**Corrected at CP0-R1 under F-C16-07:** CP0 collapsed "no document" and "empty document" into one `Ready` state. The accepted
session keeps them distinct — `initialize()` deliberately creates no document, while `newEmpty()` runs a real canonical
document through the same `open()` boundary — so the contract exposes `Attached`, `ReadyEmpty` and `ReadyLoaded` separately,
and a refused initial load stays at `Attached` rather than falling through to `ReadyEmpty`.

**Corrected at CP0-R1 under F-C16-05:** `Disconnected` is a distinct state from `Detached`. `Disconnected` means the host
lost the circuit while the browser session and its document survive; `Detached` means definitive loss. `Disposing` and
`DisposeFailed` exist because a declined disposal must not be reported as completed cleanup.

### 3.2 Document loading and replacement

```csharp
// One call covers first load and every replacement, mirroring the accepted open() path.
// Replacement is authorized by the token the host believes is current (see §4.2).
public Task<EditorLoadResult> LoadAsync(string canonicalDjsonText,
										string expectedChangeToken,
										bool discardUnexportedEdits = false,
										CancellationToken ct = default);

// Start a new editable document. Maps to the accepted newEmpty(), not to empty text.
public Task<EditorLoadResult> NewDocumentAsync(CancellationToken ct = default);

public sealed record EditorLoadResult
{
	public bool     Accepted { get set = false };
	public string?  Code     { get set = null };   // "oversizeImport", "documentTransferLimitExceeded", "changeTokenMismatch",
												  // "unexportedEditsExist", "documentInvalid", "reentrant", "disposed"
	public string?  Detail   { get set = null };   // bounded, never document content
	public bool     Committed { get set = false }; // false => the prior document and session state are intact
	public long     Revision { get set = 0 };      // session-local revision after the load
	public string   ChangeToken { get set = "" };// the token of the state now in force
	public bool     HistoryRetired { get set = false }; // true when the snapshot identity differed
	public bool     DocumentPreserved { get set = false }; // true when a refusal left the prior document in force
};
```

`NewDocumentAsync()` is the answer to "how does a host start a new editable document": it maps to the accepted `newEmpty()`,
which builds one section with one empty paragraph and runs it through the same boundary as every other open, so its validity
is the boundary's answer rather than an assumption made here.

### 3.3 Explicit export

```csharp
// The only path by which canonical bytes reach the host. Records nothing itself (ADR-013).
// Emits exactly one immutable committed state, with the token it corresponds to.
public Task<EditorExportResult> ExportAsync(CancellationToken ct = default);

// Token-qualified saved-state acknowledgment. See §5.4.
public Task<EditorSavedStateResult> ConfirmSavedAsync(string changeToken, CancellationToken ct = default);

public sealed record EditorExportResult
{
	public bool     Accepted { get set = false };
	public string?  CanonicalText { get set = null }; // pinned DJSON v2: schema "djson", version 2
	public string?  Code     { get set = null };      // "documentTransferLimitExceeded", "transferIncomplete",
												  // "transferIntegrityFailed", "acknowledgementLost", "disposed", "detached"
	public bool     Committed { get set = false }; // true when the browser captured the state, whatever the round trip did
	public int      ByteLength { get set = 0 };       // reported even on refusal, so the host can see the shape
	public long     Revision { get set = 0 };
	public string   ChangeToken { get set = "" };     // the token this export corresponds to
};

public sealed record EditorSavedStateResult
{
	public bool   Accepted { get set = false };
	public string?  Code   { get set = null };        // "staleSavedToken" when a newer state is in force
	public string   SavedToken { get set = "" };      // the token now recorded as saved
	public bool   Dirty    { get set = true };        // the resulting dirty state
};
```

**A save is never acknowledged from a notification.** The host's save path is: `ExportAsync()` → check `Accepted` →
persist → `ConfirmSavedAsync(token)` → only then consider the save committed. A `false` `Accepted` means the host must not
persist. `Committed = true` with `Accepted = false` is the distinguished case F-C16-03 requires: the browser captured and
delivered a state whose acknowledgement was interrupted, and the host recovers by re-exporting rather than by assuming the
save failed.

### 3.4 Mode transitions

```csharp
public Task<EditorModeResult> SetModeAsync(EditorMode mode, CancellationToken ct = default);
```

Editable → read-only is always permitted and takes effect before the next interaction. Read-only → editable re-projects
through the accepted `setEditing(true)` path, which is the accepted guarantee that `contenteditable` is never observed
as an unexpected native change.

### 3.5 Change notification

```csharp
// Bounded scalars only. No document, no DOM, no selection, no engine-owned object.
public sealed record EditorDocumentChange
{
	public string ChangeToken { get set = "" };  // browser-minted at the commit point, opaque, never derived from content
	public string Kind { get set = "" };         // commit | restored | replaced | mode (see §5.1)
	public long   Revision    { get set = 0 };   // snapshot.getRevision(), session-local, ceiling 2 147 483 647
	public bool   Dirty       { get set = false };// browser-owned: a committed state the host has not been given
	public EditorMode Mode    { get set = EditorMode.Editable };
	public bool   CanUndo     { get set = false };// historyAvailability().undo
	public bool   CanRedo     { get set = false };// historyAvailability().redo
	public bool   HistoryAvailable { get set = false };  // the branch's own trustworthiness, not either control's availability
	public int    DroppedNotifications { get set = 0 };  // states coalesced away, see §5.3
	public string SavedToken { get set = "" };    // the token the host last confirmed saving, or "" if never
};
```

**Corrected at CP0-R1 under F-C16-07:** a single `HistoryAvailable` boolean is **not** sufficient to drive both controls.
`historyAvailability()` returns `undo` and `redo` separately, each the conjunction of `historyAvailable`, `authorized` and a
non-zero group count (`session.ts` lines 2359-2389), so `CanUndo` and `CanRedo` are derived independently and `HistoryAvailable`
is carried only as the branch-trustworthiness component. A group count of zero with both halves true is "nothing to undo";
either half false is "not available to this session right now".

Not adopted at WE-M1.6: `selectionChanged`, `diagnostics`, `resourceRequested` (see ArchitecturePlan **AD-C16-05**).

### 3.6 Faults

```csharp
public sealed record EditorFault
{
	public string  Code       { get set = "" };
	public bool    Recoverable { get set = false };  // false => the instance is terminal
	public bool    Committed { get set = false };    // true when an operation did commit despite the fault
	public string? Detail     { get set = null };    // bounded; never document content
	public EditorLifecycleState State { get set = EditorLifecycleState.Created };
};
```

| Code | Recoverable | Meaning |
|---|---|---|
| `missingEngineCapability` | no | The engine module the adapter resolved does not expose the accepted entry points |
| `documentTransferLimitExceeded` | yes | A transfer crossed the **aggregate** bound; nothing was published, nothing was acknowledged |
| `transferIncomplete` | yes | A chunked transfer ended without its declared total; the prior document is untouched |
| `transferIntegrityFailed` | yes | Reassembled bytes did not match the declared total or digest; the prior document is untouched |
| `acknowledgementLost` | yes | An operation committed but its acknowledgement did not reach the host; recover by re-exporting |
| `oversizeImport` | yes | The accepted session gate refused before decode; unchanged behaviour |
| `documentInvalid` | yes | The bytes are not valid canonical DJSON v2; the previous document is untouched |
| `reentrant` | yes | An operation overlapped an in-flight update; the refusal is surfaced, the earlier operation is not disturbed |
| `changeTokenMismatch` | yes | A replacement was authorized by a token that is not current; the current document is preserved |
| `unexportedEditsExist` | yes | A replacement would discard committed edits the host has not been given; explicit discard is required |
| `projectionFailed` | yes | The session entered `suspendEditing()`; the surface is inert, the document is intact |
| `historyUnavailable` | yes | Undo or redo is unavailable within the accepted retention allowances |
| `hostCallbackFailed` | yes | A host `OnChange` threw; the browser commit stands, the latest state is delivered on the next commit |
| `jsDisconnected` | yes | The circuit is gone but the browser session survives; editing is suspended pending reconnection (§7.6) |
| `circuitLost` | no | Definitive circuit loss; this instance is terminal |
| `disposeDeclined` | — | Disposal was declined while an update was in flight; cleanup is **pending**, not complete (§7.8) |
| `disposed` | no | The call arrived at a disposed instance |

**Corrected at CP0-R1 under F-C16-05:** `jsDisconnected` is no longer terminal on its own. Definitive loss is `circuitLost`.

### 3.7 Disposal

```csharp
public ValueTask<EditorDisposeResult> DisposeAsync();  // idempotent; reports cleanup status honestly

public sealed record EditorDisposeResult
{
    public bool   Completed { get set = false }; // false => resources are still owned; cleanup is pending
    public string?  Code    { get set = null };   // "disposeDeclined" when the session refused while updating
    public int    Attempts  { get set = 0 };      // bounded, see §7.8
    public string?  Outstanding { get set = null };// what is still held, e.g. "session", "rootClaim"
};
```

Disposal is **not** a fire-and-forget `ValueTask`. A declined disposal returns `Completed = false` and keeps ownership
(§7.8, ADR-014 **AD-E11**).

---

## 4. Document ownership and replacement

### 4.1 Who may replace the active document

Only the **host**, through `LoadAsync`. There is no in-page "open" control and no browser-side path that changes which
document is open. The toolbar can change the document's *content* (that is editing); it cannot change the document's
*identity*.

### 4.2 Operation ordering, linearization and protection of unexported edits

**Revised at CP0-R1 under F-C16-03**, reconciling the CP0 §4.2 / §4.3 / §7.9 text into one policy.

Load, export, mode change and disposal form **one totally ordered sequence per instance**. Each operation has exactly one
**linearization point**, and its result is final from that point on:

| Operation | Linearization point | Before it | After it |
|---|---|---|---|
| `LoadAsync` / `NewDocumentAsync` | the accepted `open()` commit, or its refusal | cancellable, supersedeable | final; a later operation cannot undo it |
| `ExportAsync` | capture of the committed snapshot plus its token | cancellable | the captured state is immutable and streamable |
| `SetModeAsync` | the session's editing-authorization commit | cancellable | final until the next mode operation |
| `DisposeAsync` | the session's `dispose()` acceptance | cancellable | final; a **declined** dispose does **not** linearize (§7.8) |

**The rule that replaces CP0's:** CP0 stated that if two loads are issued and the first is still in flight, "the first
response is rejected as stale once the second has been issued". That is the defect F-C16-03 identifies — it discards the
result of an operation that had already committed. The corrected rule is:

- An operation that **has linearized** always delivers its result, whatever was issued afterwards.
- An operation that was **refused** delivers its refusal, and the prior document and accepted session state are intact.
- An operation **abandoned before its linearization point** delivers `Code = "superseded"` or `"cancelled"`, and is
  distinguishable from both of the above.

The host must therefore be able to tell three things apart, and the contract names them:

| Outcome | Signal | Host obligation |
|---|---|---|
| **Refused** | `Accepted = false`, `Committed = false`, `DocumentPreserved = true` | Nothing happened; retry or abandon |
| **Committed, acknowledged** | `Accepted = true`, `Committed = true` | Proceed normally |
| **Committed, acknowledgement interrupted** | `Committed = true`, `Accepted = false`, `Code = "acknowledgementLost"` | Do **not** assume failure; re-export and compare tokens |

**Protection of unexported committed edits** is explicit, not a heuristic. `LoadAsync` requires the host to supply the
`expectedChangeToken` it believes is current:

- Token not current → refused `changeTokenMismatch`, `DocumentPreserved = true`. The current document and its accepted
  selection, composition and history state are preserved.
- Token current but the browser holds a committed state the host has never been given → refused `unexportedEditsExist`.
- The host may proceed only by passing `discardUnexportedEdits = true`, which is the **intentional discard authorization**
  and is recorded as such.

**Concurrent load and export.** The export captures the state at its linearization point; the load linearizes after it.
The export's token identifies what the host received regardless of the load, and the accepted `sessionUpdating` guard
serialises the two in the browser layer — the guard's `reentrant` refusal applies to the **later** operation only.

**Cancellation.** `CancelAsync(sequence)` before the linearization point cancels the operation and delivers
`Code = "cancelled"` with nothing changed. Cancellation **after** the linearization point is not a rollback: it reports
`Committed = true` and refuses to reverse a committed operation, because reversing one would make the component a second
document authority.

**Recovery from an unknown outcome.** Because export of a given committed state is idempotent — same token, same bytes —
a host that cannot tell whether an earlier export reached it re-exports. A returned token equal to the one it holds proves
the same state; a newer token proves the host's save was of an older state, which §5.4 handles. The component never guesses.

**Stale instance and operation response rejection** is retained from CP0 with one correction: the instance token drops
responses belonging to operations that did **not** linearize, and never drops the result of one that did.

### 4.3 How stale asynchronous callbacks are rejected

Every instance carries an **instance token**, minted browser-side at attachment. Every adapter call, every chunk and
every notification carries it. The component drops, without invoking the host:

- a notification whose `ChangeToken` was already delivered or superseded **and** whose operation had not linearized;
- an adapter response whose instance token is not the current instance's;
- any callback arriving after disposal has **completed** (not merely after it was requested — see §7.8).

Operations carry a monotonically increasing **operation sequence number** per instance, and transfers carry a per-instance
**transferId** with a chunk sequence. The host never sees an out-of-order document.

### 4.4 How host-driven replacement affects selection and history

Replacement goes through the accepted `open()` path, which releases selection, the transient command target and any
composition record before publishing the new generation, and then calls `history.activate()`. Per ADR-013, a **differing
snapshot identity retires the history and starts a new one**. The component reports this as
`EditorLoadResult.HistoryRetired = true` and as `HistoryAvailable` in the next notification. The host does not choose
this and cannot prevent it; it is the accepted rule.

### 4.5 How the host obtains the latest committed canonical document before saving

`ExportAsync()` is the only path. It captures **one immutable committed state** at its linearization point together with the
`ChangeToken` and `Revision` it corresponds to, and streams that capture — later edits during the transfer cannot change
what is being exported, and cannot be mistaken for it because the token travels with the transfer. It returns the pinned
canonical DJSON v2 text — `schema: "djson"`, `version: 2` — and never the legacy `we-content` envelope. Export records
nothing in history (ADR-013).

### 4.6 How duplicate notifications and feedback loops are prevented

Three structural rules, not conventions:

1. A notification carries **no document**. A host cannot react to a notification by loading a document, so the
   load → notify → load loop cannot close.
2. `ChangeToken` is minted **browser-locally at the commit linearization point** and is **never** derived from document
   content, from `snapshotId` or from `Revision`. Two different committed states never share a token, and the same committed
   state never yields two tokens.
3. `ExportAsync` is the only way bytes reach the host, and it is never called by the component.

### 4.7 How host callbacks are batched or otherwise bounded

**Revised at CP0-R1 under F-C16-04:** CP0 proposed a bounded queue of 16 intermediate records. That queue is **replaced** by
**latest-state coalescing**, because nothing in the repository establishes a need for intermediate states — the host's only
obligations are "is there something newer to save" and "what is the newest state".

- The component holds **one pending slot per instance**: the latest committed classification and token. A new commit
  overwrites it rather than appending to it.
- Deliveries are serialised: the component awaits one `OnChange` task before starting the next, so a slow or blocking host
  callback cannot re-enter or grow memory.
- States coalesced away are **counted** in `DroppedNotifications`, so the host knows it saw the latest state and not the
  sequence.
- **Eventual delivery of the latest committed state is guaranteed**: the slot is not cleared until delivered, and the next
  commit re-arms it with the newer state.
- Coalescing is driven by the **commit observer** (§5.1), **not** by undo-group closure or history-recording success, so
  the accepted history grouping architecture is untouched and a history fault cannot suppress document notification.
- A host callback that **throws** is reported once per instance as `EditorFault { Code = "hostCallbackFailed" }`, does not
  roll back the browser commit, and is not retried in a loop; the next commit delivers the latest state again.

The host is told that the state is *dirty and newer*, never a stream of every keystroke. A burst of typing produces
one notification, not one per character — which is how principle 6 (no per-keystroke round trip) is satisfied at the
notification layer.

### 4.8 How transport failures are reported without falsely acknowledging a save

A transfer is bounded per message and per aggregate (§6). Every failure shape returns `Accepted = false` with a named
`Code`, publishes **no** document in the load direction, and delivers **no** bytes the host may persist in the export
direction. `transferIncomplete` and `transferIntegrityFailed` name the two ways a chunked transfer can fail short of a
limit; `acknowledgementLost` names the one way it can succeed in the browser and fail towards the host, and carries
`Committed = true` so the host does not mistake it for a refusal. No failure path returns a partial document, and no
failure path acknowledges a save.

---

## 5. Change-notification semantics

### 5.1 The observer is a commit observer, not an availability observer

**Corrected at CP0-R1 under F-C16-04.** The accepted `setHistoryObserver` seam delivers `HistoryAvailability` and is invoked
from `transact()` on **every** outcome — including refusals that changed nothing, projection failure, authorization change,
restoration and disposal (`session.ts` lines 589, 1243-1244, 2392-2397 and the eleven `notifyHistory()` call sites). It is an
availability observer and **cannot** serve as a document-commit observer.

A narrow **commit observer** is added in the browser layer, invoked at the `transact()` funnel and at the replacement,
restoration and mode linearization points. Its classification is derived from the accepted `TransactionOutcome` fields
(`status`, `canonicalAdvanced`, `snapshotGeneration`, `projectionGeneration`) — no new engine notion of identity is invented:

| Kind | Meaning | Token minted? | Dirty set? |
|---|---|---|---|
| `commit` | A canonical document state was replaced | yes | yes |
| `restored` | Undo or redo restored a state | yes | yes |
| `replaced` | The host replaced the document | yes | yes |
| `noChange` | An accepted operation that changed nothing | no | no |
| `refused` | An operation this layer or the engine refused | no | no |
| `selection` | Selection only | no | no |
| `projection` | Projection re-placed, snapshot generation unmoved | no | no |
| `mode` | Editable / read-only transition | no | no |
| `historyAvailability` | Availability moved; document untouched | no | no |

### 5.2 Token minting is browser-local and synchronous

The `changeToken` is minted **at the commit point**, from a per-instance monotonic counter combined with the instance
token. It is never minted by, discovered through, or awaited from an asynchronous .NET callback, which is what makes it
consistently available to explicit export: the observer and `ExportAsync` read the same browser-local current-state record.

### 5.3 Notification payload rules

| Rule | Consequence |
|---|---|
| Payload is bounded scalars only | No document, no DOM, no selection, no engine-owned object crosses as data |
| Source is the commit observer, not a keystroke listener and not the history availability observer | Notifications cannot outrank the engine's own notion of a committed change, and cannot be suppressed by a history fault |
| One pending slot per instance, latest state wins | A slow host callback cannot grow memory; intermediate states are counted, not retained |
| Deliveries serialised | A blocking host callback cannot re-enter |
| `Revision` is `snapshot.getRevision()` — session-local, ceiling 2 147 483 647 | Bounded, and explicitly *not* an identity (ENGINE_API: "Identity is not revision") |
| `ChangeToken` is browser-minted at the commit point and opaque | The host can compare, deduplicate and reject staleness without learning anything about content |
| `CanUndo` and `CanRedo` are derived independently from `historyAvailability()` | A single `HistoryAvailable` boolean cannot drive both controls (F-C16-07) |
| No notification on `LoadAsync` completion beyond the post-load state | Loading is host-initiated; echoing it back would be the feedback loop §4.6 forbids |

### 5.4 Dirty-state and saved-state ownership

| Concern | Owner | Mechanism |
|---|---|---|
| **Dirty** — a committed state the host has not been given | **The browser layer**, as part of the current-state record | Set by the commit observer on `commit`, `restored` and `replaced` only |
| **Saved** — a state the host has persisted | **The host**, reported back | `ConfirmSavedAsync(changeToken)` |
| The derived `Dirty` the host sees | The component | `dirty = currentToken != savedToken` |

`ConfirmSavedAsync` is **token-qualified**: it records the saved token only when the supplied token equals the token current
at that moment. An older token is refused `staleSavedToken` and dirty stays true, so **saving an older exported state cannot
mark a newer document state clean**. The host remains authoritative for persistence *success*: the component never infers a
save from a notification, and a failed host callback is never a save.

---

## 6. Bounded transport strategy

### 6.1 The discrepancy, as it currently stands

| Source | Fact |
|---|---|
| `ADR-005-BlazorInterop.md` | Approved baseline (a): whole-document batched transport. The **256 KiB `DotNetSyncMaxBytes` vs 512 KiB SignalR frame** mismatch was recorded as deliberately **not** reconciled at WE-M1.0 |
| `WE-SECURITY-REGISTER.md` line 42 | **SEC-08**, 🔴 HIGH, status **Open**, resolution milestone **WE-M5.3**: "SignalR frame limit 512 KiB vs `DotNetSyncMaxBytes` 256 KiB; no document-size limit enforced end-to-end" |
| `browser/src/limits.ts` | `maxImportBytes` default **2 MiB**, ceiling **8 MiB** — the inner gate for the browser layer |
| v1 interop, `dotnet-sync.js` | The existing pattern: `getDotNetSyncMaxBytes`, `reportDotNetSyncLimitExceeded`, `handleDotNetSyncError` (silent when `this.disposed`) |

**Current disposition:** SEC-08 stays **Open** with resolution milestone **WE-M5.3**. WE-M1.6 does **not** close it.
WE-M1.6 **narrows** it: the production editor enforces one reviewed allowance in both directions, so the "no document-size
limit enforced end-to-end" clause no longer describes the production editor path. The register wording is updated to say
that, and the row stays Open.

### 6.2 The bounded transfer architecture

**Revised at CP0-R1 under F-C16-02.** CP0 proposed one raw-document allowance — `maxDocumentTransportBytes` default 256 KiB
with a 512 KiB ceiling — compared against the document's encoded bytes. That is **replaced** on two grounds: a 512 KiB ceiling
is not *strictly* below a 512 KiB frame, and raw canonical bytes are not the serialized interop message, which adds quoting,
escaping and envelope overhead on top of them.

A document load or export is one **transfer**, carried as a sequence of bounded interop messages:

| Property | Value |
|---|---|
| Per-message bound | `maxTransferChunkBytes` — a bound on **encoded payload per chunk**, default **48 KiB**, sized so that payload plus the **measured** protocol overhead stays strictly below the smallest effective message ceiling of the supported host configurations |
| Aggregate bound | `maxDocumentTransferBytes` — a bound on the **whole transfer**, default **2 MiB** aligned to the accepted `maxImportBytes` default, ceiling **8 MiB** aligned to its ceiling. Hosts may tighten, never widen |
| SignalR configuration | **Not changed.** No limit is raised |
| Reconciliation with `maxImportBytes` | The load direction's aggregate bound **is** the accepted import allowance, so transport can never accept a document the browser layer would then refuse. The allowance is reconciled, not bypassed, not widened |
| Transfer identity | A per-instance `transferId`, carried by every chunk, plus a monotonic chunk `sequence` and an `isLast` marker |
| Ordering | The receiver refuses a chunk whose `sequence` is not the expected next value. No gaps, no reordering |
| Integrity | The transfer declares `totalBytes` and a whole-payload digest; the receiver verifies the reassembled bytes against both, and a mismatch aborts |
| Cancellation | `cancelTransfer(transferId)` before commit. After commit, cancellation is not a rollback (§4.2) |
| Cleanup | At most one in-flight transfer per instance; a second is refused `transferInFlight`. Buffers released exactly once on completion, cancellation or disposal |
| Atomicity | The receiver assembles into a buffer and **never** publishes a partial document; publication goes through the accepted prepare-then-commit `open()` path, so an aborted transfer leaves snapshot, projection and both generations untouched |
| Export | Emits **one immutable committed state** with its `changeToken`; edits made during the transfer do not change what is being exported |
| Acknowledgement | A save is never acknowledged on an incomplete or failed transfer |

**The effective message ceiling is measured, not assumed.** The contract does not take 512 KiB from ADR-005 as a working
number: WE-M1.6-A must determine the effective transport constraints of each supported host configuration by boundary
verification, using the accepted **30 000-** and **60 000-character sparse and formatted workloads** as inputs, and pin the
measured envelope overhead in the gate. `chunkBytes + measuredOverhead ≤ effectiveCeiling`, with margin.

**The growth case, addressed explicitly.** A document that loads successfully and later grows past an ordinary message
limit through valid editing must not silently strand the user. Because export is chunked, the message limit is no longer the
document limit: the **aggregate** bound is, and it matches the domain the browser layer already accepts. So the supported
editable document domain round-trips. If the aggregate bound is exceeded, the refusal is named
(`documentTransferLimitExceeded`), the component presents a host-visible **"document too large to save"** state, and the
document stays editable and recoverable — the host decides what to do. No additional per-keystroke whole-document
serialization check is introduced to enforce transport size; size is measured at transfer time only.

### 6.3 Why this matters for formatted documents

Formatting-heavy documents inflate through mark runs and payload-bearing marks long before their character count does. The
practical target remains **10–20 pages**, and the accepted 30 000- and 60 000-character workloads are engineering evidence,
not page-count equivalents or hard limits. A 60 000-character document with heavy colour, highlight and link marking can
exceed a single message's capacity even though its text is modest — which is exactly why the contract bounds **messages**
rather than documents, and requires **successful load, edit and export** for the supported representative workloads as a
verification requirement rather than treating "over the limit" as an expected outcome for them.

---

## 7. Lifecycle contract (WP4)

### 7.1 States and permitted transitions

| From | To | Trigger |
|---|---|---|
| `Created` | `Attached` | Interactive rendering completes; the adapter resolves the engine URL, claims the engine root and creates one `EditorSession`, then calls the accepted `initialize()` — **no document** |
| `Attached` | `ReadyLoaded` | `LoadAsync` accepted |
| `Attached` | `ReadyEmpty` | `NewDocumentAsync` accepted, mapping to the accepted `newEmpty()` |
| `ReadyEmpty` / `ReadyLoaded` | `ReadyLoaded` | `LoadAsync` accepted again (replacement); `setProjectionPainter` re-places the projection |
| `ReadyEmpty` / `ReadyLoaded` | `ReadOnly` | `SetModeAsync(EditorMode.ReadOnly)` or the `Mode` parameter changes |
| `ReadOnly` | `ReadyEmpty` / `ReadyLoaded` | `SetModeAsync(EditorMode.Editable)`, returning to whichever document state was in force |
| document state | `Suspended` | `projectionFailed`; the session enters `suspendEditing()` |
| `Suspended` | prior document state | A successful re-projection through the accepted `setEditing(true)` path |
| document state | `Disconnected` | Browser-detected host circuit loss; the session and document survive, editing suspended |
| `Disconnected` | prior document state | Reconnection to the **same** circuit (§7.6) |
| `Disconnected` | `Detached` | Definitive circuit loss |
| any | `Detached` | Definitive circuit loss, or the host removes the component from the page |
| any | `Disposing` | `DisposeAsync()` requested |
| `Disposing` | `Disposed` | The accepted `dispose()` accepted; every resource released exactly once |
| `Disposing` | `DisposeFailed` | Bounded attempts exhausted; cleanup is **pending**, ownership retained |
| `DisposeFailed` | `Disposed` | A later accepted dispose, or browser-side release at page teardown |
| `Disposed` | — | **terminal.** No transition out. Idempotent |

There is no transition from `Detached` back to any live state. `Disconnected` is **not** `Detached`: it is a survivable
state in which the browser session, its document and its history remain intact (§7.6, F-C16-05).

### 7.2 Creation, prerendering and attachment

The component is `@rendermode InteractiveServer`. Under prerendering the component renders its **shell only** — the
container element and the loading presentation — and performs **no** interop, because prerendered markup has no live
JS connection. Attachment happens once, on the first interactive render, through `Blazor.RegisterBinding`-free
`InvokeAsync` on the adapter. A second interactive render of the same component instance must not create a second
session: attachment is guarded by the instance token and the state machine, so `Attached → Attached` is a no-op. The
guard is held **in the browser layer** as well, so it still holds when .NET interop is unavailable (§7.6, F-C16-05).

### 7.3 Initial document loading, and the four document states

**Revised at CP0-R1 under F-C16-07.** CP0 said a `null` `InitialDocumentText` "establishes the empty-document presentation
and reaches `Ready`", while also claiming that mirrors `initialize()` — which deliberately creates **no** document. Those
are two different states and the CP0 text collapsed them. The accepted session keeps them distinct, and so does the
contract:

| State | How it is reached | What the accepted session holds |
|---|---|---|
| **Attached, no document** | Attachment with `InitialDocumentText = null`, or a refused initial load | `initialize()` ran; `snapshot === null`; `historyAvailability()` reports "this session has no document in force" |
| **Valid empty document** | `NewDocumentAsync()`, mapping to the accepted `newEmpty()` | one section with one empty paragraph, run through the same `open()` boundary as every other document; a supported caret target |
| **Loaded document** | `LoadAsync()` accepted | the host's canonical DJSON v2 text |
| **Refused initial load** | `InitialDocumentText` present but refused | the prior state — there is none, so the instance stays `Attached` with a named `EditorFault` |

Consequences the contract states explicitly:

- **No silent substitution.** A refused initial load never falls through to `ReadyEmpty`. Silently substituting an empty
  document for a refused one is the failure mode the accepted refusal behaviour exists to prevent.
- **Starting a new editable document is explicit.** The host calls `NewDocumentAsync()`, which maps to `newEmpty()`; it is
  not achieved by supplying empty text, and nothing invents a caret itself.
- **No initial document supplied is a legitimate configuration**, not an error: the instance sits at `Attached`, presents
  "no document open", and the host may then call `NewDocumentAsync()` or `LoadAsync()`.
- **Mode precedence.** `Options.Mode` at attachment is the **initial** mode; `SetModeAsync` is the authoritative later
  transition; a `Mode` parameter change is reconciled in `OnParametersSetAsync` as a state-machine input. Application is
  **acknowledged by the browser**, not assumed: the component does not claim a host parameter took effect before the
  adapter's `setMode` call has returned (F-C16-07).

### 7.4 Mode transitions and host parameter updates

Parameter changes are reconciled in `OnParametersSetAsync`, which is a **state-machine input**, not a re-initialisation:

| Parameter change | Effect |
|---|---|
| `Mode` | `SetModeAsync`; editable → read-only takes effect before the next interaction |
| `Options.ShowToolbar` | component markup only |
| `Options.MaxDocumentTransferBytes` / `Options.MaxTransferChunkBytes` | clamped to their ceilings; take effect on the next transfer |
| `Options.InitialDocumentText` | **ignored after the initial load.** Changing it does not replace the document; only `LoadAsync` does |
| `OnChange` / `OnFault` / `OnReady` | rebound; the single pending slot keeps its token and is re-delivered to the new callback |
| `Options.Mode` | initial mode only at attachment; later changes are `SetModeAsync` transitions, acknowledged by the browser rather than assumed (F-C16-07) |

Nothing in `OnParametersSetAsync` touches the projection.

### 7.5 Document replacement

`LoadAsync` after the first load is the same accepted `open()` path: size gated before decode, prepare-then-commit,
selection / command target / composition released before the new generation is published, `history.activate()` retiring
the history when the snapshot identity differs. Refusal while `sessionUpdating` is true is surfaced, not retried (§4.2).

### 7.6 Circuit disconnection, reconnection and browser-side cleanup

**Revised at CP0-R1 under F-C16-05.** CP0 relied on `JSDisconnectedException`, which is raised only when .NET attempts a
call. It is not a lifecycle mechanism: it cannot tell the browser that the host went away, and it prescribes nothing the
browser should do meanwhile. It also asserted that "a reconnected circuit is a **new component instance**", which the
repository's own reconnect script shows is not always true.

| What `Components/Layout/ReconnectModal.razor.js` actually does | Consequence for the component |
|---|---|
| Listens for `components-reconnect-state-changed` with `show` / `hide` / `failed` / `rejected` | This is the browser-side detection mechanism the component uses; no .NET call is needed to learn that the circuit went away |
| `Blazor.reconnect()` returning `true` — same circuit reached and accepted — and merely closing the modal | **The same component instances continue to exist.** The contract must not assume replacement |
| `Blazor.reconnect()` returning `false`, then `Blazor.resumeCircuit()`, then `location.reload()` | Definitive circuit loss: the instance is terminal |
| `rejected` state → `location.reload()` | Definitive circuit loss |
| `retryWhenDocumentBecomesVisible` re-registering on every visibility change (lines 17, 44, 59-63) | An **unbounded** retry loop. The component must not replicate it |

Adopted behaviour:

| Event | Detection | Editing | Committed but unsaved edits | Presentation |
|---|---|---|---|---|
| **Host disconnection** | The adapter's browser-side listener on `components-reconnect-state-changed` (`show`), not a .NET exception | The session enters the accepted `suspendEditing()` safe state; the browser refuses editing rather than accepting edits that cannot be saved | Retained in the browser session; `Dirty` stays true and is **not** falsely cleared | "Editor not live — reconnecting"; the document remains visible |
| **Transient reconnection to the same circuit** | `hide` on the same instance token | Editing re-authorized through the accepted `setEditing(true)` re-projection path | Delivered to the host as the latest state through the pending slot (§4.7) | Loading presentation clears; no reload |
| **Definitive circuit loss** | `rejected`, or `reconnect()` false with `resumeCircuit()` failing and a reload following | None; the instance is `Detached` | Lost with the page. The contract states this rather than implying recovery | "Editor closed; reload the page" |
| **Duplicate attachment attempt** | Browser-side: the per-instance engine root claim (AD-C16-04) plus an attachment record keyed to the instance token | Refused — same token is a no-op, a different token on a claimed container is refused `containerInUse` | n/a | n/a |
| **Cleanup while .NET interop is unavailable** | Browser-side release driven by the browser's own knowledge of definitive loss and by page teardown | Each owned resource released exactly once by the browser-layer release latch | n/a | n/a |

**What "full circuit reconnection support is deferred" still means:** the component never *reconstructs* browser-owned
selection, composition or history in .NET. On same-circuit reconnection there is nothing to reconstruct — the browser session
was retained throughout — so the component only re-synchronises and lifts the suspension. That is a narrow, bounded behaviour,
not the deferred feature.

### 7.7 Multiple simultaneous instances

Each instance owns: one instance token, one engine root claim (per **AD-C16-04**), one `EditorSession`, one `History`, one
selection controller, one editing host, one formatting controller, one clipboard controller, one transfer buffer, and **one
pending notification slot** (not a queue — §4.7). The accepted session already scopes all of these to the owner `Document`
passed at `attachSelection` / `attachEditing` / `attachClipboard`, and `dispose()` releases each of them individually. Two
editors on one page must edit independently, and disposing one must not affect the other.

### 7.8 Disposal and asynchronous cleanup

**Revised at CP0-R1 under F-C16-05.** CP0 released the engine root claim "regardless" of whether the session's `dispose()`
succeeded, which reports completed resource cleanup for a session that may still be live. That is rejected.

The accepted `dispose()` **declines** — it returns `false` — while an update is in flight (`session.ts` line 3267). The
component therefore:

1. moves the instance to `Disposing`, so in-flight adapter responses belonging to operations that had not linearized are
   dropped by token (§4.3) while results that **had** linearized are still delivered;
2. calls the adapter's dispose, which calls the session's `dispose()`;
3. if it declined, retries on a **bounded** schedule driven by the browser's own update-completion event — a bounded number
   of attempts, never a timer loop and never the reconnect modal's unbounded visibility retry;
4. on acceptance, releases **each** owned resource exactly once through the browser-layer release latch — session, selection
   controller, editing host, formatting controller, clipboard controller, command target, composition record, observers,
   listeners, transfer buffer, pending notification slot and the engine root claim — and the root claim is released **in the
   same commit** as the session's successful `dispose()`;
5. on exhaustion, enters `DisposeFailed` and returns `DisposeResult { Completed = false, Code = "disposeDeclined", Outstanding
   = … }`. **A declined disposal is not reported as completed cleanup**, and ownership stays explicit until every item above
   has been retired.

`DisposeAsync()` is idempotent, never throws for a call on an instance already in `Disposing`, `DisposeFailed` or `Disposed`,
and reports the current cleanup status. Method calls on a disposed instance return `Code = "disposed"`. The v1 pattern of
swallowing `JSDisconnectedException` and proceeding (`Components/WebEditor.razor` lines 256-258 and 274-276) is explicitly
**not** repeated: a failed interop during disposal leaves cleanup pending and says so.

### 7.9 Rerender, and operation races

**Blazor rerendering is inert against the browser-owned editing surface.** The component's markup contains the container
element and the toolbar only — never the document — because the projection is placed exclusively through
`setProjectionPainter()`. A rerender during an active selection, an active composition or an in-flight update changes
nothing about interaction state. There is no lifecycle transition for a rerender.

Races resolve through the operation order and the linearization points of §4.2, not through a staleness rule that discards
committed results:

| Race | Resolution |
|---|---|
| `DisposeAsync()` during attachment | Attachment completes, sees `Disposing`, and disposes the session it just created; if the session declines, the instance goes to `DisposeFailed` with the root claim **retained** |
| `LoadAsync` during disposal | Returns `Accepted = false`, `Code = "disposed"` or `"disposing"`; nothing is loaded |
| `LoadAsync` and `ExportAsync` concurrently | The export captures the state at its linearization point and the load linearizes after it; the export's token identifies what the host received. The accepted `sessionUpdating` guard serialises them, and its `reentrant` refusal applies to the **later** operation only |
| Two `LoadAsync` calls concurrently | Both are ordered. The earlier one completes or refuses on its own terms and **its result is delivered**; the later one is refused `reentrant`, or `superseded` if it was abandoned before its linearization point |
| A mode change during an in-flight update | Refused `reentrant`; the update's committed result is untouched |
| Notification due after disposal completed | Dropped by token; `OnChange` is not invoked. A notification due while merely `Disposing` is still delivered if its operation linearized |
| A host callback still running when the next commit lands | Deliveries are serialised; the next commit overwrites the single pending slot with the latest state (§4.7) |

### 7.10 Failure behaviour summary

| Failure | Presentation | Instance |
|---|---|---|
| Invalid or over-limit document | Named, bounded error presentation; previous document untouched | Survives |
| Incomplete or corrupt transfer | Named refusal; no document published; host must not persist | Survives |
| Projection failure | Inert surface via `suspendEditing()`; document intact | Survives, can recover |
| Refused replacement | Named refusal with `DocumentPreserved = true`; prior document and session state in force | Survives |
| Committed operation whose acknowledgement was lost | "Save state uncertain — re-check" presentation; host re-exports and compares tokens | Survives |
| Document above the aggregate transfer bound | "Document too large to save" presentation; document stays editable | Survives |
| Missing engine capability | Error presentation naming the missing capability | Terminal |
| Host disconnection | "Editor not live — reconnecting"; editing suspended, document visible | Survives; may return to prior state |
| Definitive circuit loss | "Editor closed; reload the page" | Terminal for the instance |
| Declined disposal | Cleanup reported **pending**, with what is still held | `DisposeFailed`, not `Disposed` |
| Disposal | Nothing | Terminal, idempotent, exactly-once release |

---

## 8. Proposed browser interop surface

Illustrative. The adapter is one entry point of the shared browser module (ArchitecturePlan **AD-C16-03**), so these
names belong to the browser layer, not to a new bundle.

| Adapter call | Component direction | Session call it wraps |
|---|---|---|
| `create(instanceToken, engineUrl, options)` | .NET → browser | engine module import by fingerprinted URL, engine root claim, `new EditorSession()`, `initialize()` |
| `attach(instanceToken, containerElementId, dotNetRef)` | .NET → browser | `setProjectionPainter()`, `attachSelection()`, `attachEditing()`, `attachClipboard()`, `setHistoryObserver()`, **`setCommitObserver()`**, reconnect-state listener |
| `loadBegin(instanceToken, transferId, totalBytes, digest)` | .NET → browser | opens a transfer buffer; the accepted size gate is applied to the **aggregate** before any decode |
| `loadChunk(instanceToken, transferId, sequence, bytes)` | .NET → browser | appends to the buffer; refuses a sequence gap or an over-bound aggregate |
| `loadCommit(instanceToken, transferId)` | .NET → browser | `open()` on the reassembled bytes — size gate before decode, prepare-then-commit, `history.activate()` |
| `loadCancel(instanceToken, transferId)` | .NET → browser | releases the buffer; nothing published, prior state untouched |
| `exportBegin(instanceToken)` | .NET → browser | captures one immutable committed state and its `changeToken`; declares `totalBytes` and digest |
| `exportChunk(instanceToken, transferId, sequence)` | .NET → browser | streams the captured state in bounded chunks |
| `newEmpty(instanceToken)` | .NET → browser | `newEmpty()` — a real canonical empty document through the same `open()` boundary |
| `setMode(instanceToken, mode)` | .NET → browser | `setEditing()` / `setEditingLocked()` / `suspendEditing()` |
| `toolbarState(instanceToken)` | .NET → browser | `toolbarState()`, `historyAvailability()` including `undo` and `redo` separately |
| `dispose(instanceToken)` | .NET → browser | `detachEditing()`, `detachClipboard()`, `dispose()`; returns whether the session **accepted** |
| `releaseBrowserResources(instanceToken)` | browser-initiated | the release latch, for the case where .NET interop is unavailable (§7.6) |
| `onChange(change)` | browser → .NET | the **commit observer's** classification, coalesced to the latest state per §4.7 |

The component resolves the engine asset's fingerprinted URL through the **consuming host's** asset manifest and passes that
URL to `create`; the browser module itself carries **no** engine import, so host, adapter and session resolve one engine
module object (Q-P05, D-P01-02). Response-budget fitting (`wrapperBytes`, `fitTextResponse`, `fitFindingsList`) moves from
`playground/src/host.ts` into the shared browser layer so the production adapter and the Playground share one implementation
rather than two — and that relocation is precisely why the shared browser artifact's identity is **acquired** at WE-M1.6-A
rather than preserved (ArchitecturePlan **AD-C16-02**, ADR-014 **AD-E02**, F-C16-01).

### 8.1 Hosting and render-mode requirements (F-C16-06)

The host-facing API above only works where a live circuit exists. The requirements are stated here so a host cannot
adopt the component into a configuration where it silently degrades:

| Requirement | Why |
|---|---|
| **Interactive render mode.** The consuming application must render the component interactively — Blazor Web or an equivalent server-hosted interactive mode. Static SSR, `@rendermode RenderMode.Static` or a non-interactive page gives the component markup but no `@JS` module, no `DotNet.DotNetCallback` receiver and no `IAsyncDisposable` call | Every method in §3 and every callback in §5 crosses the interop boundary |
| **Component references are the callback channel.** `onChange`, `onFault` and the saved-state acknowledgement are received through `DotNet.DotNetCallback` on a `@ComponentReference`-style handle owned by the component instance | A page-level global callback would let a second instance steal another's notifications (§7.7) and would survive instance retirement (§4.3) |
| **`@JS` module resolution is by fingerprinted URL from the consumer's own manifest.** The component resolves the engine and browser artifact URLs itself; the host supplies nothing | Keeps the one-engine-module rule (Q-P05) and prevents hand-copied JavaScript |
| **The artifacts arrive as the component library's static web assets.** Engine artifact, shared browser artifact, adapter surface and component CSS are distributed by `WebEditor.Component`; an independent host consumes them by project reference alone | F-C16-06: reuse must not require referencing `WebEditor.csproj` or copying files |
| **Exactly one copy of each artifact per host.** No nested publish output inside the consumer (the `BLAZOR106` condition the isolation gate already encodes) | Two copies mean two module identities, which Q-P05 forbids |
| **Prerendering must not attach.** The component attaches only after the interactive boundary, per §7.2 | Otherwise a prerender pass would claim an engine root it never releases |

The staging consequence is recorded in `WE-M1.6-ImplementationPlan.md` and `WE-M1.6-VerificationPlan.md`: **A** verifies
the adapter, the acquired asset identity and production asset isolation **without** the Razor component; **B** verifies
this contract's lifecycle in an **independent consumer** that references only the library. See ArchitecturePlan
**AD-C16-14** and ADR-014 **AD-E14**.

---

## 9. Host responsibilities, and what the component refuses to do

| Host must do | Component guarantees | Component refuses |
|---|---|---|
| Choose and open the document | Reaches a document state only through an accepted load, an accepted new-empty, or stays at `Attached` | Fetching, opening, listing or storing documents |
| Authorize replacement with the token it believes is current | Refuses a mismatch and preserves the prior document and session state | Replacing the document on the host's behalf, or silently discarding unexported edits |
| Call `ExportAsync()` before persisting | Returns one immutable committed state with its token and revision | Emitting the legacy `we-content` envelope |
| Handle `Accepted = false` as "do not save", and `Committed = true` as "re-check, do not assume" | Never returns partial bytes; names the uncertain case distinctly | Acknowledging a save it did not deliver, or calling a committed operation a failure |
| Confirm the saved state with `ConfirmSavedAsync(token)` | Records saved only for the current token; refuses an older one | Marking a newer state clean, or inferring a save from a notification |
| Own authentication, authorization, tenant, storage | Never contacts a backend | Depending on DocumentPlatform, ArticleService or StorageService |
| Decide editable vs read-only | Enforces it at the session layer, not by hiding controls | Providing an in-page edit toggle |
| Report cleanup status honestly when disposal was declined | Says what is still held; keeps ownership explicit | Reporting completed cleanup for a session it did not retire |
| Re-load after definitive circuit loss | Reports terminality honestly; survives a transient disconnection without losing the document | Silently reconstructing browser-owned state in .NET |

---

## 10. Open questions for Project Lead review

| # | Question | Position taken here |
|---|---|---|
| 1 | Should a "disabled" host state exist alongside read-only? | **No** — see §2. The accepted session's `Suspended` is an internal safety state, surfaced through faults, not a host mode |
| 2 | Is `Revision` (session-local) or `ChangeToken` the host's persistence identity? | **`ChangeToken`** — `Revision` is explicitly not an identity (ENGINE_API: "Identity is not revision") |
| 3 | What are the right `maxTransferChunkBytes` and aggregate defaults? | Proposed 48 KiB and 2 MiB / 8 MiB aligned to `maxImportBytes`; the **effective message ceiling is a measured quantity** and the numbers are review inputs, the *measurement requirement* is not |
| 4 | Should the aggregate bound equal the accepted import allowance, or be tighter? | Proposed equal, so transport never accepts what the browser layer would refuse. A tighter bound is a review input; a **wider** one is not permitted |
| 5 | Should same-circuit reconnection re-authorize editing, or should the instance stay terminal? | Proposed re-authorize from retained browser state (§7.6). Full reconnection **reconstruction** stays deferred. This is the sharpest question in the corrective and needs explicit approval |
| 6 | Should a document above the aggregate bound get a dedicated save-recovery UX at WE-M1.6? | Proposed: a named refusal and a stated presentation only. A recovery flow is a larger change and is not authorised here |
| 7 | Is `DisposeFailed` recoverable, or should the host be told to reload? | Proposed recoverable-by-retry with a bounded schedule, and browser-side release at teardown; the number of attempts is a review input |
| 8 | Does the host need a document *name*? | **No** — removed from the component at CP0-R1 under F-C16-07. The host owns names and metadata outside the canonical document contract |
| 9 | Should `IJSStreamReference` be the chunking mechanism where available? | The contract is **transport-agnostic**; a host's streaming primitive may implement it. What must be verified is identity, ordering, integrity, atomic publication, cancellation and cleanup |
| 10 | SEC-08's resolution milestone is recorded as **WE-M1.2** in ADR-005 and **WE-M5.3** in the security register | **Unresolved documentation discrepancy.** This contract follows the register (WE-M5.3) and submits the discrepancy for reconciliation; no file is edited to settle it here |

---

## 11. CP0 positions superseded by CP0-R1

Preserved so the correction is traceable. Each was delivered at CP0 and is superseded above.

| # | Finding | CP0 position | Superseded by |
|---|---|---|---|
| 1 | F-C16-01 | The shared browser artifact is published "unchanged", digest-pinned at 260 723 bytes `3b329933…` | §8 / ADR-014 **AD-E02**: three identities; the browser artifact's identity is **acquired** at WE-M1.6-A; only the engine stays byte-identical |
| 2 | F-C16-02 | One `maxDocumentTransportBytes` of 256 KiB with a 512 KiB ceiling compared against document bytes; chunked export deferred | §6.2: bounded chunked transfer with a per-message bound and an aggregate bound reconciled to `maxImportBytes` |
| 3 | F-C16-03 | "If two loads are issued and the first is still in flight, the first response is rejected as stale once the second has been issued" | §4.2: linearization points; a committed result is always delivered; three distinguishable outcomes; explicit token-authorized replacement and discard |
| 4 | F-C16-04 | A bounded queue of 16 notification records; the history observer as the commit source; component-minted tokens | §4.7 / §5: latest-state coalescing in one slot; a browser-local commit observer; browser-minted tokens; token-qualified saved-state acknowledgment |
| 5 | F-C16-05 | `JSDisconnectedException` as the detection mechanism; "a reconnected circuit is a new component instance"; root claim released regardless of dispose success | §7.6 / §7.8: browser-side reconnect-state detection; same-circuit reconnection keeps the instance; exactly-once release with `Disposing` / `DisposeFailed` |
| 6 | F-C16-07 | `Ready` covering both "no document" and "empty document"; `InitialDocumentName`; a single `HistoryAvailable` boolean | §2 / §3.1 / §3.5 / §7.3: four distinct document states, `NewDocumentAsync()`, name removed, `CanUndo` and `CanRedo` derived independently |
| 7 | F-C16-06 | The contract was **silent** on asset ownership and hosting: it assumed the host application supplies the JavaScript and said nothing about render mode | §8.1: the Razor Class Library owns and publishes the engine artifact, shared browser artifact, adapter surface and CSS as its own static web assets; interactive render mode required; independent hosts consume the component without referencing the application project |

---
