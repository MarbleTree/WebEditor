
# WE-M1.6-CP0 — Host Integration Contract

**Status:** **proposed.** Every contract in this document is a **proposal awaiting Project Lead approval**. Nothing here
is implemented, and no code in this document exists in any production source file.

**Date:** 2026-12-31 · **Revision:** 1.0 · **Milestone:** WE-M1.6-CP0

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
| Instance identity, lifecycle state, change token, parameter reconciliation, disposal, notification bounding | **The production component** | The engine, the session |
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
	public int?           MaxDocumentTransportBytes = null; // clamped, see §6
	public bool           ShowToolbar           = true;
	public string?        InitialDocumentText   = null;     // canonical DJSON v2 text, or null for empty
	public string?        InitialDocumentName   = null;     // host label only; never persisted by the editor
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
	Created = 0,      // component constructed, nothing attached
	Attached = 1,     // browser module initialised, session exists, no document
	Ready = 2,        // a document is open, or the empty-document state is presented
	ReadOnly = 3,     // Ready, with mutation refused at the session layer
	Suspended = 4,    // projection failed; the session's own safe non-editable state
	Detached = 5,     // circuit lost or the host removed the component
	Disposed = 6,     // terminal, idempotent
};
```

### 3.2 Document loading and replacement

```csharp
// One call covers first load and every replacement, mirroring the accepted open() path.
public Task<EditorLoadResult> LoadAsync(string canonicalDjsonText, CancellationToken ct = default);

public sealed record EditorLoadResult
{
	public bool     Accepted { get set = false };
	public string?  Code     { get set = null };   // refusal code, e.g. "oversizeImport", "documentTransportLimitExceeded"
	public string?  Detail   { get set = null };   // bounded, never document content
	public long     Revision { get set = 0 };      // session-local revision after the load
	public bool     HistoryRetired { get set = false }; // true when the snapshot identity differed
};
```

### 3.3 Explicit export

```csharp
// The only path by which canonical bytes reach the host. Records nothing itself (ADR-013).
public Task<EditorExportResult> ExportAsync(CancellationToken ct = default);

public sealed record EditorExportResult
{
	public bool     Accepted { get set = false };
	public string?  CanonicalText { get set = null }; // pinned DJSON v2: schema "djson", version 2
	public string?  Code     { get set = null };      // "documentTransportLimitExceeded", "disposed", "detached"
	public int      ByteLength { get set = 0 };       // reported even on refusal, so the host can see the shape
	public long     Revision { get set = 0 };
	public string   ChangeToken { get set = "" };     // the token this export corresponds to
};
```

**A save is never acknowledged from a notification.** The host's save path is: `ExportAsync()` → check `Accepted` →
persist → only then consider the save committed. A `false` `Accepted` means the host must not persist.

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
	public string ChangeToken { get set = "" };  // component-minted, opaque, never derived from content or snapshotId
	public long   Revision    { get set = 0 };   // snapshot.getRevision(), session-local, ceiling 2 147 483 647
	public bool   Dirty       { get set = false };
	public EditorMode Mode    { get set = EditorMode.Editable };
	public bool   HistoryAvailable { get set = false };  // from historyAvailability(); no history contents
	public int    DroppedNotifications { get set = 0 };  // coalescing overflow, see §5.3
};
```

Not adopted at WE-M1.6: `selectionChanged`, `diagnostics`, `resourceRequested` (see ArchitecturePlan **AD-C16-05**).

### 3.6 Faults

```csharp
public sealed record EditorFault
{
	public string  Code       { get set = "" };
	public bool    Recoverable { get set = false };  // false => the instance is terminal
	public string? Detail     { get set = null };    // bounded; never document content
	public EditorLifecycleState State { get set = EditorLifecycleState.Created };
};
```

| Code | Recoverable | Meaning |
|---|---|---|
| `missingEngineCapability` | no | The engine module the adapter resolved does not expose the accepted entry points |
| `documentTransportLimitExceeded` | yes | A load or export crossed `maxDocumentTransportBytes`; nothing crossed, nothing was acknowledged |
| `oversizeImport` | yes | The accepted session gate refused before decode; unchanged behaviour |
| `documentInvalid` | yes | The bytes are not valid canonical DJSON v2; the previous document is untouched |
| `reentrant` | yes | A replacement was attempted while `sessionUpdating` is true; surfaced, not retried |
| `projectionFailed` | yes | The session entered `suspendEditing()`; the surface is inert, the document is intact |
| `historyUnavailable` | yes | Undo/redo is unavailable within the accepted retention allowances |
| `jsDisconnected` | no | The Blazor circuit is gone; this instance is terminal (see §7.6) |
| `disposed` | no | The call arrived at a disposed instance |

### 3.7 Disposal

```csharp
public ValueTask DisposeAsync();   // idempotent; terminal; releases the per-instance engine root claim
```

---

## 4. Document ownership and replacement

### 4.1 Who may replace the active document

Only the **host**, through `LoadAsync`. There is no in-page "open" control and no browser-side path that changes which
document is open. The toolbar can change the document's *content* (that is editing); it cannot change the document's
*identity*.

### 4.2 How pending edits are protected during replacement

The accepted `open()` path is prepare-then-commit: it gates size **before** decode, and a refused open leaves the snapshot,
the projection, the generation counters and the caller's selection untouched. The component adds one rule on top:

- A replacement is **refused** while `sessionUpdating` is true, and the session's own `reentrant` refusal is surfaced as
  `EditorFault.Code = "reentrant"` rather than retried or queued. The host must wait for the in-flight operation and
  re-issue if it still wants the replacement.

Unexported committed edits are therefore protected in two ways: a refused load cannot destroy them, and an accepted
load is an explicit host decision the host made *knowing* it had not exported (see §4.4).

### 4.3 How stale asynchronous callbacks are rejected

Every instance carries a component-minted **instance token**. Every adapter call and every notification carries it.
The component drops, without invoking the host:

- a notification whose `ChangeToken` was already delivered or superseded;
- an adapter response whose instance token is not the current instance's;
- any callback arriving after `DisposeAsync()` has completed.

`LoadAsync` and `ExportAsync` also carry a monotonically increasing **operation sequence number** per instance. If two
loads are issued and the first is still in flight, the first response is rejected as stale once the second has been
issued. The host never sees an out-of-order document.

### 4.4 How host-driven replacement affects selection and history

Replacement goes through the accepted `open()` path, which releases selection, the transient command target and any
composition record before publishing the new generation, and then calls `history.activate()`. Per ADR-013, a **differing
snapshot identity retires the history and starts a new one**. The component reports this as
`EditorLoadResult.HistoryRetired = true` and as `HistoryAvailable` in the next notification. The host does not choose
this and cannot prevent it; it is the accepted rule.

### 4.5 How the host obtains the latest committed canonical document before saving

`ExportAsync()` is the only path. It returns the pinned canonical DJSON v2 text — `schema: "djson"`, `version: 2` — and
the `ChangeToken` and `Revision` it corresponds to. The legacy `we-content` envelope is not emitted. Export records
nothing in history (ADR-013).

### 4.6 How duplicate notifications and feedback loops are prevented

Three structural rules, not conventions:

1. A notification carries **no document**. A host cannot react to a notification by loading a document, so the
   load → notify → load loop cannot close.
2. `ChangeToken` is minted by the component and is **never** derived from document content, from `snapshotId` or from
   `Revision`. Two different committed states never share a token, and the same committed state never yields two tokens.
3. `ExportAsync` is the only way bytes reach the host, and it is never called by the component.

### 4.7 How host callbacks are batched or otherwise bounded

Notifications are **coalesced at the component boundary**: at most one `OnChange` invocation is delivered per committed
transaction group, and deliveries are serialised — the component awaits one `OnChange` task before starting the next, so
a slow host callback cannot re-enter. A bounded pending queue of **16** records is kept; when it overflows, the oldest
undelivered records are dropped and the delivered record's `DroppedNotifications` counter is incremented, so the host
learns that it missed intermediate states without the component growing without bound.

The host is told that the state is *dirty and newer*, never a stream of every keystroke. A burst of typing produces
one notification, not one per character — which is also how principle 6 (no per-keystroke round trip) is satisfied at
the notification layer.

### 4.8 How transport failures are reported without falsely acknowledging a save

`ExportAsync` measures the encoded document **before** the interop call. If it exceeds the allowance, it returns
`Accepted = false`, `Code = "documentTransportLimitExceeded"`, `CanonicalText = null`, and the actual `ByteLength`. The
host must treat `Accepted = false` as "nothing reached me" and must not persist. The same shape applies in the load
direction. No failure path returns a partial document.

---

## 5. Change-notification semantics

| Rule | Consequence |
|---|---|
| Payload is bounded scalars only | No document, no DOM, no selection, no engine-owned object crosses as data |
| Source is the accepted history/transaction commit, not a keystroke listener | Notifications cannot outrank the engine's own notion of a committed change |
| At most one delivery per committed transaction group | Typing bursts collapse; principle 6 holds |
| Deliveries serialised, queue bounded to 16, overflow counted | A slow or blocking host callback cannot grow memory or re-enter |
| `Revision` is `snapshot.getRevision()` — session-local, ceiling 2 147 483 647 | Bounded, and explicitly *not* an identity (ENGINE_API: "Identity is not revision") |
| `ChangeToken` is component-minted and opaque | The host can compare, deduplicate and reject staleness without learning anything about content |
| `HistoryAvailable` is a boolean from `historyAvailability()` | The host can grey out Undo/Redo; it cannot read, replay or configure history |
| No notification on `LoadAsync` completion beyond the post-load state | Loading is host-initiated; echoing it back would be the feedback loop §4.6 forbids |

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

### 6.2 The proposed allowance

| Property | Value |
|---|---|
| Name | `maxDocumentTransportBytes` |
| Default | **256 KiB** |
| Ceiling | **512 KiB**, strictly below the SignalR frame so a permitted document can never reach a transport-level truncation |
| Direction | Enforced **before** the interop call in **both** directions |
| Host override | May **tighten** only; a host asking above the ceiling is clamped to it, never widened |
| Refusal | Typed `documentTransportLimitExceeded`, `Accepted = false`, no bytes crossed, no save acknowledged |
| Relationship to `maxImportBytes` | `maxImportBytes` (2 MiB / 8 MiB) remains the inner gate and is **not** widened. The transport allowance is the outer gate: 256 KiB < 2 MiB, so the transport refusal fires first and the import gate is never the one that surprises the host |
| SignalR configuration | **Not changed.** No limit is raised |

### 6.3 Why this matters for formatted documents

Formatting-heavy documents inflate through mark runs and payload-bearing marks long through character count. The
practical target remains **10–20 pages**, and the accepted 30 000- and 60 000-character workloads are engineering
evidence, not page-count equivalents or hard limits. A 60 000-character document with heavy colour, highlight and link
marking can exceed 256 KiB of encoded wire form even though its text is modest. The contract therefore treats
"over the allowance" as an **expected, named outcome** the host must handle, not as an impossible case — and the
chunked/streamed export alternative (`IJSStreamReference`) is **deferred** beyond WE-M1.6 rather than silently assumed.

---

## 7. Lifecycle contract (WP4)

### 7.1 States and permitted transitions

| From | To | Trigger |
|---|---|---|
| `Created` | `Attached` | Interactive rendering completes; the adapter resolves the engine URL and creates one `EditorSession` |
| `Attached` | `Ready` | `LoadAsync` accepted, **or** the empty-document presentation is established |
| `Ready` | `Ready` | `LoadAsync` accepted again (replacement); `setProjectionPainter` re-places the projection |
| `Ready` | `ReadOnly` | `SetModeAsync(EditorMode.ReadOnly)` or the `Mode` parameter changes |
| `ReadOnly` | `Ready` | `SetModeAsync(EditorMode.Editable)` |
| `Ready` / `ReadOnly` | `Suspended` | `projectionFailed`; the session enters `suspendEditing()` |
| `Suspended` | `Ready` | A successful re-projection through the accepted `setEditing(true)` path |
| any | `Detached` | Circuit loss, or the host removes the component from the page |
| any | `Disposed` | `DisposeAsync()` |
| `Disposed` | — | **terminal.** No transition out. Idempotent |

There is no transition from `Detached` back to `Attached` (see §7.6).

### 7.2 Creation, prerendering and attachment

The component is `@rendermode InteractiveServer`. Under prerendering the component renders its **shell only** — the
container element and the loading presentation — and performs **no** interop, because prerendered markup has no live
JS connection. Attachment happens once, on the first interactive render, through `Blazor.RegisterBinding`-free
`InvokeAsync` on the adapter. A second interactive render of the same component instance must not create a second
session: attachment is guarded by the instance token and the state machine, so `Attached → Attached` is a no-op.

### 7.3 Initial document loading

`Options.InitialDocumentText` is applied **after** attachment, as one `LoadAsync`. If it is `null`, the component
establishes the **empty-document** presentation and reaches `Ready` — this mirrors the accepted `initialize()` semantics,
which deliberately create no document, so "no snapshot" and "empty document" remain distinguishable states rather than
collapsing into one.

A failed initial load leaves the instance at `Attached` with an error presentation and `EditorFault.Code` naming the
refusal. It does not fall back to an empty document, because silently substituting an empty document for a refused one
is the failure mode the accepted refusal behaviour exists to prevent.

### 7.4 Mode transitions and host parameter updates

Parameter changes are reconciled in `OnParametersSetAsync`, which is a **state-machine input**, not a re-initialisation:

| Parameter change | Effect |
|---|---|
| `Mode` | `SetModeAsync`; editable → read-only takes effect before the next interaction |
| `Options.ShowToolbar` | component markup only |
| `Options.MaxDocumentTransportBytes` | clamped to the ceiling; takes effect on the next load or export |
| `Options.InitialDocumentText` | **ignored after the initial load.** Changing it does not replace the document; only `LoadAsync` does |
| `OnChange` / `OnFault` / `OnReady` | rebound; previously queued notifications keep their tokens |

Nothing in `OnParametersSetAsync` touches the projection.

### 7.5 Document replacement

`LoadAsync` after the first load is the same accepted `open()` path: size gated before decode, prepare-then-commit,
selection / command target / composition released before the new generation is published, `history.activate()` retiring
the history when the snapshot identity differs. Refusal while `sessionUpdating` is true is surfaced, not retried (§4.2).

### 7.6 Blazor circuit disconnection and reconnection

`JSDisconnectedException` from any adapter call moves the instance to `Detached` and raises
`EditorFault { Code = "jsDisconnected", Recoverable = false }`. The presentation states that the editor is no longer
live and that the page must be reloaded. **The component does not re-attach on circuit recovery.** `ReconnectModal.razor`
remains the existing circuit-loss surface; a reconnected circuit is a **new component instance** with a new instance
token, a new session and a new history, and the host must re-load the document.

This is a deliberate restriction, not an oversight: re-attaching would mean reconstructing browser-owned selection,
composition and history state that the disconnected circuit no longer owns, which is precisely the class of failure
WE-M1.5's corrective rounds eliminated.

### 7.7 Multiple simultaneous instances

Each instance owns: one instance token, one engine root claim (per **AD-C16-04**), one `EditorSession`, one
`History`, one selection controller, one editing host, one formatting controller, one clipboard controller, and its own
notification queue. The accepted session already scopes all of these to the owner `Document` passed at
`attachSelection` / `attachEditing` / `attachClipboard`, and `dispose()` releases each of them individually. Two editors
on one page must edit independently, and disposing one must not affect the other.

### 7.8 Disposal and asynchronous cleanup

`DisposeAsync()` calls the adapter's dispose, which calls the session's `dispose()`. The accepted `dispose()` **declines**
— it returns `false` — while an update is in flight. The component therefore:

1. marks the instance `Detached` first, so in-flight adapter responses are dropped by token (§4.3);
2. calls `dispose()`;
3. if it declined, retries on the next microtask **up to a bounded number of attempts**, then releases the engine root
   claim and completes `DisposeAsync()` regardless, recording `EditorFault { Code = "disposeDeclined" }` if it never
   succeeded;
4. releases the per-instance engine root claim exactly once.

`DisposeAsync()` is idempotent and never throws for a call on an already-disposed instance; it returns
`EditorFault { Code = "disposed" }` to method calls instead.

### 7.9 Rerender, and initialization/disposal races

**Blazor rerendering is inert against the browser-owned editing surface.** The component's markup contains the container
element and the toolbar only — never the document — because the projection is placed exclusively through
`setProjectionPainter()`. A rerender during an active selection, an active composition or an in-flight update changes
nothing about interaction state. There is no lifecycle transition for a rerender.

Initialization and disposal races resolve through the state machine and the instance token:

| Race | Resolution |
|---|---|
| `DisposeAsync()` during attachment | Attachment completes, sees `Disposed`, disposes the session it just created and releases the root claim |
| `LoadAsync` during disposal | Returns `Accepted = false`, `Code = "disposed"`; nothing is loaded |
| `LoadAsync` and `ExportAsync` concurrently | Serialised per instance; the export sees the state as of its issue point, never a torn state |
| Two `LoadAsync` calls concurrently | The earlier-issued call wins the right to complete; the later one is refused `reentrant` if it overlaps an in-flight update |
| Notification delivered after disposal | Dropped by token; `OnChange` is not invoked |

### 7.10 Failure behaviour summary

| Failure | Presentation | Instance |
|---|---|---|
| Invalid or over-limit document | Named, bounded error presentation; previous document untouched | Survives |
| Projection failure | Inert surface via `suspendEditing()`; document intact | Survives, can recover |
| Transport refusal | Named refusal; host must not persist | Survives |
| Missing engine capability | Error presentation naming the missing capability | Terminal |
| Circuit loss | "Editor no longer live; reload" presentation | Terminal for the instance |
| Disposal | Nothing | Terminal, idempotent |

---

## 8. Proposed browser interop surface

Illustrative. The adapter is one entry point of the shared browser module (ArchitecturePlan **AD-C16-03**), so these
names belong to the browser layer, not to a new bundle.

| Adapter call | Component direction | Session call it wraps |
|---|---|---|
| `create(instanceToken, engineUrl, options)` | .NET → browser | engine module import by fingerprinted URL, engine root claim, `new EditorSession()`, `initialize()` |
| `attach(instanceToken, containerElementId, dotNetRef)` | .NET → browser | `setProjectionPainter()`, `attachSelection()`, `attachEditing()`, `attachClipboard()`, `setHistoryObserver()` |
| `load(instanceToken, sequence, text)` | .NET → browser | `open()` — size gate before decode, prepare-then-commit, `history.activate()` |
| `export(instanceToken)` | .NET → browser | `exportCanonical()` |
| `setMode(instanceToken, mode)` | .NET → browser | `setEditing()` / `setEditingLocked()` / `suspendEditing()` |
| `toolbarState(instanceToken)` | .NET → browser | `toolbarState()`, `historyAvailability()` |
| `dispose(instanceToken)` | .NET → browser | `detachEditing()`, `detachClipboard()`, `dispose()` |
| `onChange(change)` | browser → .NET | the history observer's commit signal, coalesced per §5 |

The component resolves the engine asset's fingerprinted URL through Blazor's `Assets[...]` map and passes that URL to
`create`; the browser module itself carries **no** engine import, so host, adapter and session resolve one engine module
object (Q-P05, D-P01-02). Response-budget fitting (`wrapperBytes`, `fitTextResponse`, `fitFindingsList`) moves from
`playground/src/host.ts` into the shared browser layer so the production adapter and the Playground share one
implementation rather than two.

---

## 9. Host responsibilities, and what the component refuses to do

| Host must do | Component guarantees | Component refuses |
|---|---|---|
| Choose and open the document | Reaches `Ready` only through an accepted load or the explicit empty state | Fetching, opening, listing or storing documents |
| Call `ExportAsync()` before persisting | Returns the pinned DJSON v2 text with its token and revision | Emitting the legacy `we-content` envelope |
| Handle `Accepted = false` as "do not save" | Never returns partial bytes | Acknowledging a save it did not deliver |
| Own authentication, authorization, tenant, storage | Never contacts a backend | Depending on DocumentPlatform, ArticleService or StorageService |
| Decide editable vs read-only | Enforces it at the session layer, not by hiding controls | Providing an in-page edit toggle |
| Re-load after a terminal failure | Reports terminality honestly | Silently re-attaching or reconstructing lost state |

---

## 10. Open questions for Project Lead review

| # | Question | Position taken here |
|---|---|---|
| 1 | Should a "disabled" host state exist alongside read-only? | **No** — see §2. The accepted session's `Suspended` is an internal safety state, surfaced through faults, not a host mode |
| 2 | Is `Revision` (session-local) or `ChangeToken` the host's persistence identity? | **`ChangeToken`** — `Revision` is explicitly not an identity (ENGINE_API: "Identity is not revision") |
| 3 | Should the notification queue bound be 16? | Proposed; the number is a review input, the *existence* of a bound is not |
| 4 | Is 256 KiB the right default allowance? | Proposed; the ceiling (512 KiB, below the SignalR frame) is the constraint, the default is a review input |
| 5 | Should `disposeDeclined` be retried or reported? | Both: bounded retry, then a named fault. An unbounded retry loop would be a hang |
| 6 | Does the host need a document *name*? | `InitialDocumentName` is a host label only and is never persisted by the editor; if the Project Lead prefers the host to hold it entirely, the field is simply removed |
| 7 | Should `IJSStreamReference` chunked export be part of WE-M1.6? | **Deferred** — see §6.3. It is the honest answer to documents above the allowance, and it is a larger change than a bounded refusal |

---
