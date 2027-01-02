
# WE-M1.6 — Host Integration Contract

**Status:** **accepted — architecture only, revision 1.4.** The Project Lead formally accepted this contract with
WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure at the **WE-M1.6-A directive** review, subject to the **mandatory
implementation clarifications of that directive's §7**, which are recorded in **§4.7**, **§6.4** and **§7.6** below. Acceptance
is of the contract, **not** of an implementation: the **browser-side** obligations of checkpoints A (adapter, transfer,
export/recovery and operation identity) are implemented at **WE-M1.6-A**, which is itself **submitted for review and not
accepted**, and corrected at **WE-M1.6-A-R1**, while the typed host API, the Razor component and saved-state acknowledgement
remain **checkpoint B** work. Revised at **WE-M1.6-CP0-R1** under review findings **F-C16-02**, **F-C16-03**, **F-C16-04**,
**F-C16-05**, **F-C16-06** and **F-C16-07**, again at the **WE-M1.6-CP0-R1 targeted closure** under conditions **C01**–**C05**,
again at **WE-M1.6-A** for the §7 clarifications and the measured encoder finding, and again at **WE-M1.6-A-R1** for the
implementation positions in **§12**; the superseded CP0 positions are preserved in §11, the superseded CP0-R1 positions in
**§11.1**, and the R1 additions are recorded rather than folded silently into the earlier sections, so each correction is
traceable.

**Date:** 2027-01-07 · **Revision:** 1.4 · **Milestone:** WE-M1.6-A-R1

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
	public int?           MaxDocumentExportBytes   = null; // ordinary export aggregate bound, see §6.2
	public int?           MaxTransferChunkBytes    = null; // per-message encoded payload bound, see §6.2
	public bool           ShowToolbar            = true;
	public string?        InitialDocumentText    = null;   // canonical DJSON v2 text, or null for no document
};

// The component. @rendermode InteractiveServer. @implements IAsyncDisposable.
public partial class Editor
{
	[Parameter] public EditorOptions? Options { get set } = null;
	[Parameter] public EditorMode     Mode    { get set } = EditorMode.Editable;

	[Parameter] public Func<EditorDocumentChange, Task>? OnChange { get set } = null;
	[Parameter] public Func<EditorStateChange, Task>?    OnState  { get set } = null;  // non-document state, see §5.5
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
// Replacement is authorized by the token the host believes is current (see §4.2). The token is validated at the
// browser-local commit point, after the last chunk of a multi-chunk transfer has arrived — not at transfer start (§4.2, C02).
public Task<EditorLoadResult> LoadAsync(string canonicalDjsonText,
										string expectedChangeToken,
										bool discardUnexportedEdits = false,
										CancellationToken ct = default);

// Start a new editable document. Maps to the accepted newEmpty(), not to empty text.
// C02: identical replacement protection. A new document also discards the one in force, so it authorizes against
// the current token and must declare discard in exactly the same way LoadAsync does.
public Task<EditorLoadResult> NewDocumentAsync(string expectedChangeToken,
										bool discardUnexportedEdits = false,
										CancellationToken ct = default);

// The four outcomes every operation returns. C03: the caller is never handed a commit it has no evidence for.
public enum EditorOperationOutcome
{
	Refused = 0,                  // refused before commit; the prior state is in force
	Cancelled = 1,                // abandoned before commit at the host's request; the prior state is in force
	CommittedAcknowledged = 2,    // committed, and the host has the result
	Unknown = 3,                  // communication was interrupted; no evidence establishes either side
};

public sealed record EditorLoadResult
{
	public bool     Accepted { get set = false }; // true only when Outcome = CommittedAcknowledged
	public EditorOperationOutcome Outcome { get set = EditorOperationOutcome.Refused }; // §4.2 taxonomy (C03)
	public string?  Code     { get set = null };   // "oversizeImport", "documentExportLimitExceeded", "changeTokenMismatch",
											  // "unexportedEditsExist", "documentInvalid", "reentrant", "disposed", "disposing"
	public string?  Detail   { get set = null };   // bounded, never document content
	public long     Revision { get set = 0 };      // session-local revision after the load
	public string   ChangeToken { get set = "" };// the token of the state now in force
	public bool     HistoryRetired { get set = false }; // true when the snapshot identity differed
	public string   OperationId { get set = "" };  // the retained receipt that can reconcile an Unknown outcome (§4.2)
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

// Bounded recovery export for a document above the ordinary export bound, up to the engine's own
// canonical serialization bound. Distinguished from normal persistence; see §6.2 (C01).
public Task<EditorExportResult> ExportForRecoveryAsync(CancellationToken ct = default);

// Token-qualified saved-state acknowledgment. See §5.4.
public Task<EditorSavedStateResult> ConfirmSavedAsync(string changeToken, CancellationToken ct = default);

// Explicit state synchronization: one bounded read of the browser's current-state record, used to reconcile an
// Unknown outcome or a failed final notification when no further editing occurs (§4.2, §5.5, C03).
public Task<EditorStateSnapshot> SyncStateAsync(CancellationToken ct = default);

public sealed record EditorExportResult
{
	public bool     Accepted { get set = false };
	public string?  CanonicalText { get set = null }; // pinned DJSON v2: schema "djson", version 2
	public string?  Code     { get set = null };      // "documentTransferLimitExceeded", "transferIncomplete",
												  // "transferIntegrityFailed", "acknowledgementLost", "disposed", "detached"
	public bool     RecoveryOnly { get set = false }; // true when the bytes came from the recovery path (§6.2, C01)
	public bool     ReimportSupported { get set = false }; // false when a re-load under this configuration would refuse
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
persist.

**Corrected at the targeted closure under C03.** CP0-R1 reported this case as `Committed = true` with `Accepted = false`,
which asserts a commit the caller has no evidence for. The corrected contract reports `Outcome = Unknown` with an
`OperationId`, and the host reconciles it against the **retained operation receipt** (§4.2): while the browser instance
survives, `SyncStateAsync()` or an idempotent re-export resolves the receipt to a committed state or to a refusal. If the
browser instance is gone, the outcome **stays Unknown** and the host must not assume either side.

**Corrected at the targeted closure under C02.** Export success is **not** persistence success. The three states —
committed, exported and persisted — are distinct, and only a token-qualified `ConfirmSavedAsync` moves the third (§5.4).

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
// C03: this record carries document-change identity ONLY — kinds commit | restored | replaced.
public sealed record EditorDocumentChange
{
	public string ChangeToken { get set = "" };  // browser-minted at the commit point, opaque, never derived from content
	public string Kind { get set = "" };         // commit | restored | replaced — never mode, never saved-state (C03)
	public long   Revision    { get set = 0 };   // snapshot.getRevision(), session-local, ceiling 2 147 483 647
	public bool   Dirty       { get set = false };// browser-owned: a committed state the host has not been given
	public int    DroppedNotifications { get set = 0 };  // states coalesced away, see §5.3
	public bool   DeliveryFailed { get set = false }; // the bounded retry on this slot was exhausted (§5.5, C03)
};

// Non-document state travels separately, so a mode change can never be mistaken for a document commit (C03).
public sealed record EditorStateChange
{
	public EditorMode Mode    { get set = EditorMode.Editable };
	public bool   CanUndo     { get set = false };// historyAvailability().undo
	public bool   CanRedo     { get set = false };// historyAvailability().redo
	public bool   HistoryAvailable { get set = false };  // the branch's own trustworthiness, not either control's availability
	public string SavedToken { get set = "" };    // the token the host last confirmed saving, or "" if never
	public bool   Dirty       { get set = false };
	public string Reason { get set = "" };       // mode | savedState | historyAvailability | lifecycle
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
| `documentExportLimitExceeded` | yes | The **ordinary export** bound was crossed; nothing was published, nothing was acknowledged, and the recovery path of §6.2 is offered instead |
| `documentNotSerializable` | yes | The canonical encoding exceeds the engine's own `maxEncodedBytes`; `serializeDocument` refuses atomically and no bytes exist to save (§6.2, C01) |
| `transferIncomplete` | yes | A chunked transfer ended without its declared total; the prior document is untouched |
| `transferIntegrityFailed` | yes | Reassembled bytes did not match the declared total or digest; the prior document is untouched |
| `operationOutcomeUnknown` | yes | Communication was interrupted around an operation; **no commit is asserted**; reconcile through the retained receipt (§4.2, C03) |
| `oversizeImport` | yes | The accepted session gate refused before decode; unchanged behaviour |
| `documentInvalid` | yes | The bytes are not valid canonical DJSON v2; the previous document is untouched |
| `reentrant` | yes | An operation overlapped an in-flight update; the refusal is surfaced, the earlier operation is not disturbed |
| `changeTokenMismatch` | yes | A replacement was authorized by a token that is not current; the current document is preserved |
| `unexportedEditsExist` | yes | A replacement would discard committed edits the host has not been given; explicit discard is required |
| `projectionFailed` | yes | The session entered `suspendEditing()`; the surface is inert, the document is intact |
| `historyUnavailable` | yes | Undo or redo is unavailable within the accepted retention allowances |
| `hostCallbackFailed` | yes | A host callback threw; the browser commit stands and the slot is retried on the bounded schedule of §5.5 |
| `notificationDeliveryFailed` | yes | The bounded retry on one slot was exhausted; the host reconciles through `SyncStateAsync()` — no unconditional eventual-delivery claim (C03) |
| `jsDisconnected` | yes | The circuit is gone but the browser session survives; editing is suspended pending reconnection (§7.6) |
| `circuitLost` | no | Definitive circuit loss; this instance is terminal |
| `disposeDeclined` | — | Disposal was declined while an update was in flight; cleanup is **pending**, not complete (§7.8) |
| `disposed` | no | The call arrived at a disposed instance |

**Corrected at CP0-R1 under F-C16-05:** `jsDisconnected` is no longer terminal on its own. Definitive loss is `circuitLost`.

### 3.7 Disposal

```csharp
// IAsyncDisposable.DisposeAsync has no result type. It requests the close and is idempotent; the cleanup
// status is read from the lifecycle state, never invented by this member (C04).
public ValueTask DisposeAsync();

// The named typed close operation, so a host can ask for the cleanup result by name.
public Task<EditorDisposeResult> CloseAsync();

public sealed record EditorDisposeResult
{
    public bool   Completed { get set = false }; // false => resources are still owned; cleanup is pending
    public string?  Code    { get set = null };   // "disposeDeclined" when the session refused while updating
    public int    Attempts  { get set = 0 };      // bounded, see §7.8
    public string?  Outstanding { get set = null };// what is still held, e.g. "session", "rootClaim"
};
```

`DisposeAsync()` is the interface member and returns a bare `ValueTask`; **`CloseAsync()`** is the named operation that
returns `EditorDisposeResult`. A declined disposal returns `Completed = false` and keeps ownership (§7.8, ADR-014
**AD-E11**), and browser-side cleanup ownership stays valid when .NET interop is unavailable (§7.6, C04).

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
| `LoadAsync` / `NewDocumentAsync` | the accepted `open()` commit, or its refusal — **with `expectedChangeToken` checked at this point**, after the last chunk of a multi-chunk transfer has arrived, not at transfer start (C02) | cancellable, supersedeable | final; a later operation cannot undo it |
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

**Corrected at the targeted closure under C03.** CP0-R1 named three outcomes and reported an interrupted acknowledgement as
`Committed = true`. That asserts a commit the caller cannot have evidence for. The contract now names **four**:

| Outcome | Signal | Host obligation |
|---|---|---|
| **Refused before commit** | `Outcome = Refused`, `Accepted = false`, `DocumentPreserved = true` | Nothing happened; retry or abandon |
| **Cancelled before commit** | `Outcome = Cancelled`, `Accepted = false`, `DocumentPreserved = true` | The host abandoned it; nothing changed |
| **Committed and acknowledged** | `Outcome = CommittedAcknowledged`, `Accepted = true` | Proceed normally |
| **Commit outcome unknown** | `Outcome = Unknown`, `Code = "operationOutcomeUnknown"` | **Neither side may be assumed**; reconcile through the retained receipt |

**Bounded operation identity and outcome reconciliation (C03).** Every operation mints a per-instance **`operationId`**
and leaves a **retained receipt** — `{operationId, expectedToken, resultingToken, sequence, outcome}` — in the browser
layer's per-instance record. While the browser instance survives, the host reconciles an `Unknown` outcome by
`SyncStateAsync()` or an idempotent re-export: a returned token equal to the receipt's expected token proves the same
state, a newer token proves the host's save was of an older state, and a receipt still marked refused proves nothing
committed. **If the browser instance is gone, the outcome stays `Unknown`** and the contract says so rather than guessing.

**Protection of unexported committed edits** is explicit, not a heuristic. `LoadAsync` requires the host to supply the
`expectedChangeToken` it believes is current:

- Token not current → refused `changeTokenMismatch`, `DocumentPreserved = true`. The current document and its accepted
  selection, composition and history state are preserved.
- Token current but the browser holds a committed state the host has never been given → refused `unexportedEditsExist`.
- The host may proceed only by passing `discardUnexportedEdits = true`, which is the **intentional discard authorization**
  and is recorded as such.

**Corrected at the targeted closure under C02.** The same protection applies unchanged to **`NewDocumentAsync`**: starting
a new document discards the one in force, so it carries the same `expectedChangeToken` and `discardUnexportedEdits` pair.
Ordinary replacement is refused whenever the document is **dirty**, which includes edits the host exported but never
persisted — export success is not persistence success. Three states are therefore distinct:

| State | Meaning | Who establishes it | Effect on replacement |
|---|---|---|---|
| **Committed** | The browser holds a canonical state | The commit observer, at the commit point | The live state; never cleared by an operation refusal |
| **Exported** | The host has received that token's bytes | An accepted `ExportAsync` for that token | Does **not** clear dirty; does not make replacement safe |
| **Persisted** | The host stored that token's bytes successfully | The host, through token-qualified `ConfirmSavedAsync(token)` | `dirty = currentToken != persistedToken`; replacement is safe only when dirty is false |

A **failed** saved-state acknowledgment does not retroactively invalidate a persistence operation the host knows succeeded,
nor may it clear the dirty state of a **newer** document — the acknowledgment is token-qualified in both directions (§5.4).

**Concurrent load and export.** The export captures the state at its linearization point; the load linearizes after it.
The export's token identifies what the host received regardless of the load, and the accepted `sessionUpdating` guard
serialises the two in the browser layer — the guard's `reentrant` refusal applies to the **later** operation only.

**Cancellation.** `CancelAsync(sequence)` before the linearization point cancels the operation and delivers
`Code = "cancelled"` with nothing changed. Cancellation **after** the linearization point is not a rollback: it reports
`Committed = true` and refuses to reverse a committed operation, because reversing one would make the component a second
document authority.

**Recovery from an unknown outcome.** The receipt of §4.2 is the mechanism. Because export of a given committed state is
idempotent — same token, same bytes — a host that cannot tell whether an earlier export reached it re-exports, and the
token it is handed resolves the receipt. The component never guesses, and it never reports a commit it has no evidence for.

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
- Coalescing is driven by the **commit observer** (§5.1), **not** by undo-group closure or history-recording success, so
  the accepted history grouping architecture is untouched and a history fault cannot suppress document notification.

**Corrected at the targeted closure under C03 — the actual bounded delivery schedule.** "Eventual delivery" is not a
policy; the following is:

| Rule | Effect |
|---|---|
| One delivery per coalescing window | The browser layer signals at most once per **animation-frame boundary**; commits inside the window overwrite the slot, so a burst of N keystrokes produces **one** `OnChange` |
| One callback in flight | The component awaits the current `OnChange` before scheduling the next; no re-entry, no queue growth |
| Bounded retry | A failed delivery is retried at most **two** further times on the same slot — three attempts in total — never a timer loop and never an unbounded retry |
| Retry exhaustion | The slot is marked `DeliveryFailed` and `EditorFault { Code = "notificationDeliveryFailed" }` is reported **once** per slot |
| Reconciliation without further editing | The host calls `SyncStateAsync()` — one bounded read of the browser's current-state record — rather than waiting for a commit that may never arrive |
| No unconditional claim | The contract promises a **bounded schedule plus an explicit synchronization path**, not eventual delivery |

**Recorded at WE-M1.6-A (directive §7) — mandatory before lifecycle integration.** These requirements bind the checkpoint
B/C implementation; they are stated here so no later checkpoint can quietly weaken them:

1. **Animation-frame coalescing alone is insufficient.** A frame boundary is a render cadence, not a delivery policy: at
   ~16 ms it can fire several times inside one typing burst, and it never fires at all when the tab is backgrounded. The
   coalescing window must therefore be a **practical debounce interval** (a deliberate, bounded delay, not the frame clock),
   with the frame clock used only to place work on the render loop.
2. **A maximum delivery delay while communication is healthy.** Debouncing must not become indefinite deferral: while the
   host link is healthy, a dirty latest state is delivered no later than a stated maximum delay after the commit that made
   it dirty. Suspension of delivery is permitted only when communication is *not* healthy (§7.6), never as a side effect of
   the debounce.
3. **At most one callback in flight, one bounded pending slot, bounded failure recovery, and explicit state synchronization**
   — the four rows above; a failed delivery is retried a bounded number of times and then reported once, and the host can
   always force reconciliation through `SyncStateAsync()`.
4. **Notification identity is distinct from document commit identity.** A notification carries an identity of its *own*
   (which delivery of which coalesced state it is), so a dropped, retried or superseded notification can be reconciled
   without reinterpreting the `ChangeToken` of the document state it describes. The token identifies the committed state;
   the notification identity identifies the delivery. They are never the same value and never substituted for one another.

- A host callback that **throws** is reported once per instance as `EditorFault { Code = "hostCallbackFailed" }`, does not
  roll back the browser commit, and is not retried in a loop; the next commit re-arms the slot with the latest state.

The host is told that the state is *dirty and newer*, never a stream of every keystroke. A burst of typing produces
one notification, not one per character — which is how principle 6 (no per-keystroke round trip) is satisfied at the
notification layer.

### 4.8 How transport failures are reported without falsely acknowledging a save

A transfer is bounded per message and per aggregate (§6). Every failure shape returns `Accepted = false` with a named
`Code`, publishes **no** document in the load direction, and delivers **no** bytes the host may persist in the export
direction. `transferIncomplete` and `transferIntegrityFailed` name the two ways a chunked transfer can fail short of a
limit; `documentExportLimitExceeded` and `documentNotSerializable` name the two ways an export can be bounded (§6.2, C01);
and `operationOutcomeUnknown` names the one shape the host must **not** read as either a refusal or a commit — it is
reconciled through the retained receipt of §4.2 (C03). No failure path returns a partial document, and no failure path
acknowledges a save.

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

**Corrected at the targeted closure under C03:** only `commit`, `restored` and `replaced` reach `OnChange`. `mode`,
`historyAvailability` and saved-state facts reach **`OnState`** (§5.5) or the operation's own result, so a document-change
token is never carried alongside a non-document transition.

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
| **Persisted** — a state the host has stored | **The host**, reported back | `ConfirmSavedAsync(changeToken)` |
| The derived `Dirty` the host sees | The component | `dirty = currentToken != persistedToken` |

`ConfirmSavedAsync` is **token-qualified**: it records the saved token only when the supplied token equals the token current
at that moment. An older token is refused `staleSavedToken` and dirty stays true, so **saving an older exported state cannot
mark a newer document state clean**. The host remains authoritative for persistence *success*: the component never infers a
save from a notification, and a failed host callback is never a save.

**Corrected at the targeted closure under C02:** a successful **export** does not clear dirty — only a persisted state does.
The three states of §4.2 are the whole model: committed, exported, persisted. A failed saved-state acknowledgment neither
invalidates a persistence the host knows succeeded nor clears the dirty state of a newer document.

---

## 6. Bounded transport strategy

### 6.1 The discrepancy, as it currently stands

| Source | Fact |
|---|---|
| `ADR-005-BlazorInterop.md` | Approved baseline (a): whole-document batched transport. The **256 KiB `DotNetSyncMaxBytes` vs 512 KiB SignalR frame** mismatch was recorded as deliberately **not** reconciled at WE-M1.0 |
| `WE-SECURITY-REGISTER.md` line 42 | **SEC-08**, 🔴 HIGH, status **Open**, resolution milestone **WE-M5.3**: "SignalR frame limit 512 KiB vs `DotNetSyncMaxBytes` 256 KiB; no document-size limit enforced end-to-end" |
| `browser/src/limits.ts` | `maxImportBytes` default **2 MiB**, ceiling **8 MiB** — the inner gate for the browser layer |
| v1 interop, `dotnet-sync.js` | The existing pattern: `getDotNetSyncMaxBytes`, `reportDotNetSyncLimitExceeded`, `handleDotNetSyncError` (silent when `this.disposed`) |
| `src/validation/limits.ts` | The engine's own canonical bound: `WireLimits.maxEncodedBytes` default **67 108 864 B (64 MiB)** with `MAX_ENCODED_BYTES_CEILING`. The file's header states that neither the wire nor the model limit family "is a stand-in for a host transport limit (SignalR, browser buffers), which stay deferred to the host-integration milestones" |
| `src/serialization/writer.ts` | Serialization charges its **own output** against `wire.maxEncodedBytes` (`push()`, lines 174-189), reports `OUTPUT_OVERSIZED` and stops emission — **no partial JSON is ever returned as success** |
| `src/api.ts` `serializeDocument` | The existing whole-document serialization capability, returning `{ ok, text, diagnostics, truncated }` with `text: ''` on failure |
| `browser/src/engine.ts` | The `EngineModule` type (lines 31-90) declares `loadDocument`, `createSnapshot`, `registerRoot`, `disposeRoot`, `resolvePosition`, `moveCursor`, `createSelection`, `collapseSelection`, `applyTransaction` and `mapPosition` — **not** `serializeDocument`, although the pinned bundle exports it (`src/index.ts:42`). Production export therefore needs a **type-only declaration of an existing engine capability**, not an engine change |
| `browser/src/limits.ts` `serializedBytes` / `escapeBytes` | The accepted wire-size model: the host JSON encoder renders `<`, `>`, `&`, `'`, control characters without a short form and every non-ASCII character as **six-byte `\uXXXX` escapes**, so a payload can cost **six times** its character count on the wire |
| `MIN_INTEROP_RESPONSE_BYTES` | **4 KiB** is the supported minimum for `maxInteropResponseBytes` (default **64 KiB**, ceiling **128 KiB**); below it is a configuration fault, and `playground/tests/response-budget.test.ts` measures the fixed part of every published envelope against that figure |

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
| Ordinary **import** bound | The accepted `maxImportBytes` — default **2 MiB**, ceiling **8 MiB**, applied to the encoded aggregate **before any decode**. **Unchanged**, and it is the load direction's bound: no new allowance replaces it |
| Ordinary **export** bound | A separate reviewed allowance `maxDocumentExportBytes` — proposed default **2 MiB**, ceiling **8 MiB**, hosts may tighten, never widen. It bounds the **supported re-import domain**: bytes the host receives on the normal save path are bytes the same configuration can load back |
| **Recovery** export bound | The engine's own canonical serialization bound `WireLimits.maxEncodedBytes` — default **67 108 864 B (64 MiB)** — **unchanged and not widened**, reached only through `ExportForRecoveryAsync` (§6.5) |
| Per-message bound | `maxTransferChunkBytes` — a bound on the **encoded payload of one message**, **derived by measurement** rather than fixed: the chunker accumulates canonical text until `serializedBytes(envelope)` would exceed the budget in force (§6.4) |
| SignalR configuration | **Not changed.** No limit is raised |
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
verification **against a live Blazor host** — the accepted `npm run test:blazor` harness, which starts the real host on its
own port and drives the Playwright specs in `e2e/blazor/` through the served `/engine-interop` page — using the accepted
**30 000-** and **60 000-character sparse and formatted workloads** as inputs, and pin the measured envelope overhead in the
gate. A browser-only test does **not** establish SignalR transport compliance (C05).

**The growth case, in one sentence.** A document that loads successfully and later grows past an ordinary bound through
valid editing must not strand the user: the ordinary export bound refuses by name, and a bounded **recovery export** path covers
the rest of the editable domain up to the engine's own serialization bound. The full treatment is **§6.5**.

### 6.3 Why this matters for formatted documents

Formatting-heavy documents inflate through mark runs and payload-bearing marks long before their character count does. The
practical target remains **10–20 pages**, and the accepted 30 000- and 60 000-character workloads are engineering evidence,
not page-count equivalents or hard limits. A 60 000-character document with heavy colour, highlight and link marking can
exceed a single message's capacity even though its text is modest — which is exactly why the contract bounds **messages**
rather than documents, and requires **successful load, edit and export** for the supported representative workloads as a
verification requirement rather than treating "over the limit" as an expected outcome for them.

### 6.4 Chunk size is derived from measured encoding, not assumed

**Corrected at the targeted closure under C01.** CP0-R1 proposed a default `maxTransferChunkBytes` of **48 KiB** of encoded
payload. That figure is **not inherently safe**: under the accepted `serializedBytes` model, 48 KiB of markup-heavy or non-ASCII
canonical text can cost up to **six times** that on the wire — roughly 288 KiB — which is over the **64 KiB** default
`maxInteropResponseBytes` the browser layer already publishes within. A chunk bound stated as a fixed byte count is unsound
for the same reason the CP0 raw-document ceiling was.

| Rule | Basis |
|---|---|
| Measure, do not assume | Each candidate chunk is costed with the accepted `serializedBytes` helper (`browser/src/limits.ts:372`), which models the host JSON encoder's six-byte escape expansion |
| Declare the envelope | The fixed cost of the envelope around the payload is passed as `responseOverheadBytes` and **measured**, following the accepted `publish(responseOverheadBytes)` pattern in `browser/src/diagnostics.ts:162` |
| Fit the allowance in force | A chunk message must fit inside `min(effective host message ceiling, maxInteropResponseBytes in force)`, with margin. Default **64 KiB**, ceiling **128 KiB**, supported minimum **4 KiB** (`MIN_INTEROP_RESPONSE_BYTES`); WE-M1.6 **widens none of them** |
| Derive, do not fix | The chunker accumulates canonical text until the measured cost would exceed that budget. A conservative default for review is **8 KiB of canonical text** (8 KiB × 6 = 48 KiB, leaving envelope margin inside the 64 KiB default); at the 4 KiB supported minimum the derived payload bound falls to roughly 600 bytes — small but valid, and the reason the bound is computed from the allowance in force rather than fixed |
| Aggregate stays separate | The per-message bound never substitutes for the ordinary export or recovery aggregate bounds of §6.2 |

**Measured at WE-M1.6-A — cost the encoder that carries the message.** The two directions of a transfer are encoded by
*different* encoders, and they do not agree. `JSON.stringify` (browser → host) escapes a double quote as `\"` — **2 bytes**
— while this SDK's `System.Text.Json` (host → browser arguments) escapes it as `\u0022` — **6 bytes** — and additionally
escapes U+007F, U+2028 and U+2029. A chunk plan costed with the browser-side model under-charges a quote-heavy document by
four bytes per quote, and the live Blazor host then publishes messages over the allowance in force: a 60 000-character
formatted document measured **65 354 bytes** under the browser model and **76 789 bytes** as the host actually encoded it.
The accepted `escapeByteFor` (`browser/src/limits.ts:439`) is **not** rewritten — the accepted R1 gates depend on it — and
instead the transfer layer derives its chunk capacity from a separate measured host-encoder cost (`hostEscapeByteFor`,
`hostSerializedBytes`). This is a **tightening**: allowances are unchanged, and the derived payload bound only ever gets smaller.

### 6.5 The growth case: ordinary export, recovery export, and the exact remaining boundary

**Corrected at the targeted closure under C01.** CP0-R1 claimed that aligning the aggregate bound to `maxImportBytes` made
the supported editable domain round-trip. That claim conflated two different quantities: `maxImportBytes` is a **browser
presentation gate on encoded import size, checked before any decode** (`browser/src/limits.ts:20`, default 2 MiB at line 101,
ceiling 8 MiB at line 171). It bounds what may be **imported**. It says nothing about the serialized size of a document the
browser has **edited**, which is bounded by the engine's own canonical serialization allowance instead.

1. **Ordinary export is bounded by its own allowance.** A document above `maxDocumentExportBytes` refuses with
   `documentExportLimitExceeded`, stays dirty, and no save is acknowledged. The accepted **30 000-** and **60 000-character
   sparse and formatted workloads** must load, edit and export **within** this bound — required successes, not expected refusals.
2. **A bounded recovery export path covers the rest of the editable domain.** When the current canonical document exceeds the
   ordinary export bound, `ExportForRecoveryAsync()` serializes it through the accepted `serializeDocument` and streams the
   bytes in bounded chunks up to the engine's own `maxEncodedBytes` bound. Where serialization succeeds, the recoverable
   canonical bytes are preserved; where it does not, nothing is produced. Recovery export is **distinguished from normal
   persistence and from the supported re-import domain**: the result carries `RecoveryOnly = true`, carries
   `ReimportSupported = false` when a re-load under the host's current configuration would be refused, and acknowledging a
   recovery-only state **does not clear dirty**, because the state is outside the round-trip domain the host can prove. An
   incomplete or unusable document is never acknowledged as saved.
3. **The exact remaining boundary is the engine's serialization bound.** A document whose canonical encoding exceeds
   `WireLimits.maxEncodedBytes` is **not serializable at all** under the accepted limits: `serializeDocument` refuses atomically
   (`OUTPUT_OVERSIZED`, `text: ''`, no partial JSON). The proposed safe policy is a named `documentNotSerializable` refusal,
   the document staying live and editable in the browser, a host-visible "cannot be exported under the configured canonical
   limit" presentation, and **no silent widening** of the allowance — widening would be a separate decision for Project Lead
   approval. **SEC-08 stays Open** at WE-M5.3; this narrows the production path and does not close the row.

No additional whole-document serialization pass is added per keystroke: serialization happens only at an explicit export or
recovery boundary, and the writer's own output charging (`src/serialization/writer.ts`) is internal to that operation.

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
| `Disconnected` | prior document state | Reconnection to the **same** circuit, and only after the **host's current editing authorization** has been re-applied — a read-only instance stays read-only (§7.6, C04) |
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
- **An initial host-supplied document is an unsaved imported document** (C02). Successful loading establishes no persistence
  fact: the state is committed and dirty. A host that opened the document from its own store declares that fact explicitly with
  a token-qualified `ConfirmSavedAsync(token)` after the initial load; nothing is inferred from load success, and `NewDocumentAsync()`
  likewise leaves the new document dirty.
- **Mode precedence.** The `Mode` **parameter** at attachment is the **initial** mode; `SetModeAsync` is the authoritative later
  transition; a `Mode` parameter change is reconciled in `OnParametersSetAsync` as a state-machine input. Application is
  **acknowledged by the browser**, not assumed: the component does not claim a host parameter took effect before the
  adapter's `setMode` call has returned (F-C16-07).

### 7.4 Mode transitions and host parameter updates

Parameter changes are reconciled in `OnParametersSetAsync`, which is a **state-machine input**, not a re-initialisation:

| Parameter change | Effect |
|---|---|
| `Mode` | `SetModeAsync`; editable → read-only takes effect before the next interaction |
| `Options.ShowToolbar` | component markup only |
| `Options.MaxDocumentExportBytes` / `Options.MaxTransferChunkBytes` | clamped to their ceilings; take effect on the next transfer |
| `Options.InitialDocumentText` | **ignored after the initial load.** Changing it does not replace the document; only `LoadAsync` does |
| `OnChange` / `OnState` / `OnFault` / `OnReady` | rebound; the single pending slot keeps its token and is re-delivered to the new callback |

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
| Listens for `components-reconnect-state-changed` with `show` / `hide` / `failed` / `rejected` | The **events** belong to an interactive Blazor host and are what the component detects through; the **script** belongs to this application and is **not** an RCL dependency — the bridge is stated below |
| `Blazor.reconnect()` returning `true` — same circuit reached and accepted — and merely closing the modal | **The same component instances continue to exist.** The contract must not assume replacement |
| `Blazor.reconnect()` returning `false`, then `Blazor.resumeCircuit()`, then `location.reload()` | Definitive circuit loss: the instance is terminal |
| `rejected` state → `location.reload()` | Definitive circuit loss |
| `retryWhenDocumentBecomesVisible` re-registering on every visibility change (lines 17, 44, 59-63) | An **unbounded** retry loop. The component must not replicate it |

Adopted behaviour:

| Event | Detection | Editing | Committed but unsaved edits | Presentation |
|---|---|---|---|---|
| **Host disconnection** | The adapter's browser-side listener on `components-reconnect-state-changed` (`show`), not a .NET exception | The session enters the accepted `suspendEditing()` safe state; the browser refuses editing rather than accepting edits that cannot be saved | Retained in the browser session; `Dirty` stays true and is **not** falsely cleared | "Editor not live — reconnecting"; the document remains visible |
| **Transient reconnection to the same circuit** | `hide` on the same instance token, **plus** the browser confirming the surviving instance token | Editing resumes **only** to the host's current authorization: an editable instance is re-authorized through the accepted `setEditing(true)` re-projection path, and a **read-only instance stays read-only** unless the host explicitly re-authorizes it (C04) | The latest committed state is offered to the host through the pending slot (§4.7), with dirty preserved until a token-qualified save | Loading presentation clears; no reload |
| **Definitive circuit loss** | `rejected`, or `reconnect()` false with `resumeCircuit()` failing and a reload following | None; the instance is `Detached` | **Before** a destructive reload the component presents the unsaved canonical data as recoverable and the host may export it (the §6.5 path); after browser termination or page destruction nothing is recoverable, and the contract says so | "Editor closed — unsaved edits present; export, then reload the page" |
| **Duplicate attachment attempt** | Browser-side: the per-instance engine root claim (AD-C16-04) plus an attachment record keyed to the instance token | Refused — same token is a no-op, a different token on a claimed container is refused `containerInUse` | n/a | n/a |
| **Cleanup while .NET interop is unavailable** | Browser-side release driven by the browser's own knowledge of definitive loss and by page teardown | Each owned resource released exactly once by the browser-layer release latch | n/a | n/a |

**What "full circuit reconnection support is deferred" still means:** the component never *reconstructs* browser-owned
selection, composition or history in .NET. On same-circuit reconnection there is nothing to reconstruct — the browser session
was retained throughout — so the component only re-synchronises and lifts the suspension. That is a narrow, bounded behaviour,
not the deferred feature. Offline editing, automatic persistent drafts and full circuit reconstruction remain deferred.

**Recorded at WE-M1.6-A (directive §7) — recovery must not depend on the host.** The recovery path of §6.5 must be reachable
**browser-locally, without an active Blazor connection**: when the circuit is gone but the browser session survives, the
recoverable canonical bytes are produced by the browser layer itself (the accepted `serializeDocument` path plus the §6.3
chunking), not by an interop call that would itself fail. Definitive connection loss must therefore leave an opportunity for
browser-local recovery **before** any destructive reload, and the checkpoint A mechanism is browser-local by construction —
its user-facing presentation belongs to a later authorized checkpoint. What remains deferred is *persistent* local draft
storage and automatic reload-time restoration, not the ability to obtain the bytes while the host is absent.

**Hosting lifecycle bridge (C04).** The component does **not** depend on `Components/Layout/ReconnectModal.razor.js`: that
script belongs to this repository's application, ships no part of the Razor Class Library, and its retry and reload policy is
the host's own business. What the component depends on is an **interactive host's reconnect-state signalling**, which it
listens for itself, plus the explicit bridge call `noteHostConnectionState(instanceToken, state)` through which any host —
including one with a different reconnect UI, or none — can drive the same state machine. Where the host's policy reloads the
page on definitive loss, the component's obligation is bounded to making unsaved canonical data visible and exportable **before**
that reload, and to claiming nothing afterwards. The component never replicates the script's unbounded visibility-triggered
retry.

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
5. on exhaustion, enters `DisposeFailed` and returns `EditorDisposeResult { Completed = false, Code = "disposeDeclined", Outstanding
    = … }` from **`CloseAsync()`**. **A declined disposal is not reported as completed cleanup**, and ownership stays explicit until every item above
    has been retired.

`DisposeAsync()` — the `IAsyncDisposable` member, returning a bare `ValueTask` — is idempotent, never throws for a call on an
instance already in `Disposing`, `DisposeFailed` or `Disposed`, and requests the same close as `CloseAsync()`. Method calls on a
disposed instance return `Code = "disposed"`. The v1 pattern of swallowing `JSDisconnectedException` and proceeding (`Components/WebEditor.razor` lines 256-258
and 274-276) is explicitly **not** repeated: a failed interop during disposal leaves cleanup pending and says so, and the browser-layer
release latch still owns the resources (§7.6, C04).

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
| Document above the ordinary export bound | Named refusal; the recovery export path of §6.5 is offered; document stays editable and dirty | Survives |
| Document above the engine serialization bound | "Cannot be exported under the configured canonical limit"; no bytes exist to save | Survives, not exportable |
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
| `loadCommit(instanceToken, transferId, expectedChangeToken, discardUnexportedEdits)` | .NET → browser | **the linearization point** (C02): re-validates the expected token against the live current token, applies the three-state protection of §4.2, then `open()` on the reassembled bytes — size gate before decode, prepare-then-commit, `history.activate()` |
| `loadCancel(instanceToken, transferId)` | .NET → browser | releases the buffer; nothing published, prior state untouched |
| `exportBegin(instanceToken, recovery)` | .NET → browser | captures one immutable committed state and its `changeToken`; declares `totalBytes` and digest. `recovery = true` selects the §6.5 recovery path, which serializes through the engine's canonical bound instead of the ordinary export bound |
| `exportChunk(instanceToken, transferId, sequence)` | .NET → browser | streams the captured state in bounded chunks |
| `exportEnd(instanceToken, transferId)` | .NET → browser | closes the transfer and returns the outcome record (§4.2): integrity, `RecoveryOnly`, `ReimportSupported` |
| `newDocument(instanceToken, expectedChangeToken, discardUnexportedEdits)` | .NET → browser | `newEmpty()` — a real canonical empty document through the same `open()` boundary, under the same protection as `loadCommit` |
| `setMode(instanceToken, mode)` | .NET → browser | `setEditing()` / `setEditingLocked()` / `suspendEditing()` |
| `noteHostConnectionState(instanceToken, state)` | .NET or host script → browser | the hosting lifecycle bridge of §7.6: suspends editing on disconnection, resumes to the host's current authorization on same-circuit reconnection |
| `syncState(instanceToken)` | .NET → browser | returns the current token, revision, dirty flag and outstanding operation receipts (§4.7, C03) |
| `toolbarState(instanceToken)` | .NET → browser | `toolbarState()`, `historyAvailability()` including `undo` and `redo` separately |
| `dispose(instanceToken)` | .NET → browser | `detachEditing()`, `detachClipboard()`, `dispose()`; returns whether the session **accepted** |
| `releaseBrowserResources(instanceToken)` | browser-initiated | the release latch, for the case where .NET interop is unavailable (§7.6) |
| `onChange(change)` | browser → .NET | the **commit observer's** classification, coalesced to the latest state per §4.7 |
| `onState(state)` | browser → .NET | non-document state changes (§4.7, C03) |

The export path needs one **type-only** addition to the browser layer's engine-module declaration: the pinned bundle already
exports `serializeDocument` (`src/index.ts:42`), but `EngineModule` (`browser/src/engine.ts:31-90`) does not declare it. Adding
the declaration changes no engine bytes and no runtime behaviour; it is listed here so the A-stage change is not mistaken for an
engine change (C01).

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
| **Interactive render mode.** The consuming application must render the component interactively — Blazor Web or an equivalent server-hosted interactive mode (`@rendermode InteractiveServer`). Static SSR or a non-interactive page gives the component markup but no `@JS` module, no .NET instance for instance-method invocations and no `IAsyncDisposable` call | Every method in §3 and every callback in §5 crosses the interop boundary |
| **The component instance is the callback channel.** Notifications are received by invoking methods on the component's own .NET object through a `DotNetObjectReference` created by the component and passed to the browser adapter, which calls them with `invokeMethodAsync` — the mechanism the v1 editor already uses (`Components/WebEditor.razor:122`, `wwwroot/js/editor/serialization.js:31`) | A page-level global callback would let a second instance steal another's notifications (§7.7) and would survive instance retirement (§4.3) |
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
| Handle `Accepted = false` as "do not save", and `Outcome = Unknown` as "re-check, do not assume" | Never returns partial bytes; names the uncertain case distinctly and retains a receipt for it | Acknowledging a save it did not deliver, or asserting a commit it has no evidence for |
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
| 3 | What are the right chunk and aggregate defaults? | The **derivation method** is normative (measure the encoding, fit the response allowance in force — §6.4); the numbers are review inputs. A fixed 48 KiB is **not** accepted as inherently safe |
| 4 | Should the ordinary export bound equal the accepted import allowance, or be tighter? | Proposed: the ordinary export bound is set from the transport allowance, and the **recovery** bound is the engine's `maxEncodedBytes`; the import allowance governs neither. A wider ordinary export bound is not permitted; a tighter one is a review input |
| 5 | Should same-circuit reconnection re-authorize editing, or should the instance stay terminal? | Proposed: **suspend while disconnected**, then resume to the host's current authorization from retained browser state (§7.6, C04). Full reconnection **reconstruction** stays deferred. This remains the sharpest question and needs explicit approval |
| 6 | Should a document above the ordinary export bound get a dedicated save-recovery path at WE-M1.6? | **Yes, as a contract requirement** (C01, §6.5): a bounded recovery export up to the engine's canonical serialization bound, marked recovery-only. Whether it gets bespoke UI beyond a named presentation is a review input |
| 7 | Is `DisposeFailed` recoverable, or should the host be told to reload? | Proposed recoverable-by-retry with a bounded schedule, and browser-side release at teardown; the number of attempts is a review input |
| 8 | Does the host need a document *name*? | **No** — removed from the component at CP0-R1 under F-C16-07. The host owns names and metadata outside the canonical document contract |
| 9 | Should `IJSStreamReference` be the chunking mechanism where available? | The contract is **transport-agnostic**; a host's streaming primitive may implement it. What must be verified is identity, ordering, integrity, atomic publication, cancellation and cleanup |
| 10 | SEC-08's resolution milestone is recorded as **WE-M1.2** in ADR-005 and **WE-M5.3** in the security register | **Unresolved documentation discrepancy.** This contract follows the register (WE-M5.3) and submits the discrepancy for reconciliation; no file is edited to settle it here, and SEC-08 remains **Open** |
| 11 | Is an initial host-supplied document already persisted, or unsaved? | Proposed **unsaved imported** state — dirty until a token-qualified save (§7.3, C02). A host that wants a persisted baseline must declare it by confirming the token after loading |
| 12 | After a recovery-only export, should the document stay dirty? | Proposed **yes** — recovery bytes are not evidence of persistence (§3.3, C02). Whether a host may treat a recovery archive as persisted is a review input, and the default is that it may not |
| 13 | Should `SyncStateAsync()` be the general reconciliation tool, or only for unknown outcomes? | Proposed: available always, **required** after `Outcome = Unknown` and after a failed final notification (§4.7, C03) |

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

## 11.1 CP0-R1 positions superseded by the targeted closure

The corrective round's direction was approved; the closure below refines five of its positions. Historical text above is
left in place; these rows record what changed.

| # | Condition | CP0-R1 position | Superseded by |
|---|---|---|---|
| 1 | C01 | An aggregate transfer allowance "equal to the accepted import allowance", and a default 48 KiB chunk | §6.2 / §6.4 / §6.5: three distinct boundaries (ordinary import, ordinary export, recovery export); chunk size derived from measured wire encoding against the response allowance in force; recovery export up to the engine's `maxEncodedBytes` |
| 2 | C02 | Protection applied to `LoadAsync()` only; "unexported" as the protected condition | §3.2 / §4.2 / §7.3: identical protection for `NewDocumentAsync()`; committed / exported / persisted distinguished; dirty defined against the persisted token; token validated at the browser-local commit point |
| 3 | C03 | `Committed = true` with `Acknowledged = false` as the uncertain case; "eventual delivery" of the latest state | §3.3 / §4.2 / §4.7: four outcomes with `Outcome = Unknown` and a retained operation receipt; an explicit bounded delivery schedule with bounded retry and `SyncStateAsync()` reconciliation |
| 4 | C04 | "Editing remains authorised while disconnected"; `DisposeAsync()` returning `ValueTask<EditorDisposeResult>` | §7.6 / §7.8: editing suspended while host communication is unavailable, resumed to the host's current authorization; hosting lifecycle bridge instead of the application reconnect script; `DisposeAsync(): ValueTask` plus `CloseAsync(): Task<EditorDisposeResult>` |
| 5 | C05 | A browser-only protocol-boundary test; `Options.Mode` naming; a single gate row for the shared browser layer | §6.2 / §8.1: measurement in a live Blazor host; `Mode` as the public parameter; A-stage adapter, B-stage library and C-stage production-UI gates separated |

---

## 12. Positions pinned by WE-M1.6-A-R1

Each row below was **already required** by this contract; **WE-M1.6-A-R1** records the wording the shared browser layer now
implements, so a later checkpoint cannot read the earlier prose more loosely. Nothing here changes an accepted allowance.

| # | Position | Finding |
|---|---|---|
| 1 | A replacement of a document that is in force must **name** the state it replaces. A null or empty expected change token is an unqualified request and is refused; it is not the absence of an expectation. | F-A01 |
| 2 | The **identical-replacement** refusal runs ahead of the **discard** refusal, so a no-op is never reported as an unauthorized loss. | F-A01 |
| 3 | The protected condition is **dirty**, which already covers work that was exported but never persisted. "Unexported" is not the boundary. | F-A01 |
| 4 | The per-message transfer bound is measured against the **serialized message in the direction that carries it** — the host's response allowance on the import leg, the browser's request allowance on the export leg — on the receiving leg as well as the sending leg. | F-A02 |
| 5 | An export is complete only when the receiver has obtained **every chunk in order**. The accepted end-of-stream probe — one index past the last chunk, answered with no chunk — is not a delivery fault. | F-A03 |
| 6 | A **recovery-only** export cannot be acknowledged as ordinary persistence, and a saved-state acknowledgment cannot move the persisted token backwards. | F-A03 |
| 7 | Operation identity is a **bounded arithmetic namespace** that distinguishes retained, retired and never-minted identities, and a terminal outcome is immutable once recorded. | F-A04 |
| 8 | A **declined** disposal neither closes the adapter nor releases its root claim; a later valid disposal must succeed. | F-A05 |
| 9 | A host authorization issued while the connection is unavailable does **not** take effect, then or on reconnection. Editing resumes only after a confirmed restoration plus a fresh valid authorization. | F-A06 |
| 10 | A re-import claim is justified only by the byte gate, the budget **in force**, and the derived chunk count within `maxTransferChunks`. A byte-count check alone is insufficient. | F-A07 |

---
