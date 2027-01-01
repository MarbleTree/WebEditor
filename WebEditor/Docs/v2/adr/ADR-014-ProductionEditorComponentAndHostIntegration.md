
# ADR-014 — Production editor component, host integration contract and production asset boundary

**Status:** **proposed, revision 1.0, awaiting architectural review.** Delivered by **WE-M1.6-CP0** as a proposed
document. Nothing in this ADR is adopted, and no implementation checkpoint is authorised by it. It follows the
WE-M1.5-CP0 precedent of delivering ADR-013 as a proposed document at a planning checkpoint. Where a later review amends
this ADR, the amendment is recorded in the amendments section — the ADR is amended, not replaced, following ADR-011's and
ADR-012's precedent.

**Date:** 2026-12-31
**Revision:** 1.0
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

### AD-E02 — The accepted shared browser artifact becomes production-available, unchanged

The same module the Playground consumes is published to production, digest-pinned at **260 723** bytes `3b329933…`. There
is no second "production browser bundle". A stripped production variant is **not** adopted: it would create a second
artifact identity for one module and risk the accepted shared-module rule that host, adapter and session resolve one
engine module object. The Playground bundle, the verification-harness asset and the four development `.razor` files
remain excluded, and `WebEditorDevTooling` must not be required for ordinary editor operation.

### AD-E03 — One production browser adapter, inside the browser layer

A production entry point is added to the shared browser module. It owns engine-module resolution by fingerprinted URL,
the per-instance engine root claim, the projection-painter seam and the supported control surface. The response-budget
fitting and engine-capacity refusal currently living in `playground/src/host.ts` move into the shared browser layer so
the Playground and the production adapter share one implementation. .NET does not call `EditorSession` directly.

### AD-E04 — The engine root claim is per instance

`PLAYGROUND_ROOT = 'we-playground'` is a single fixed name. Production requires a per-instance root name derived from a
host-supplied instance token, released exactly once on dispose. This is what makes ADR-013's session independence a
property of *components* rather than only of sessions.

### AD-E05 — The host API transports documents only on explicit load and export

`ARCHITECTURE.md`'s conceptual `Execute(command)` is **not** adopted: it would create a second dispatcher and a per-keystroke
round trip, against AD-P03 and against the WE-M1.6 mandatory principles. `selectionChanged` and `resourceRequested` are
not adopted at WE-M1.6. The change notification carries bounded scalars only —
`{changeToken, revision, dirty, mode, historyAvailable, droppedNotifications}` — and never a document.

### AD-E06 — One bounded production document-transport allowance

`maxDocumentTransportBytes`: default **256 KiB**, ceiling **512 KiB** strictly below the SignalR frame, enforced **before**
the interop call in both directions, refusing with `documentTransportLimitExceeded` and never acknowledging a save. Hosts
may tighten, never widen. `maxImportBytes` (2 MiB / 8 MiB) remains the inner gate and is not widened. **No SignalR limit
is raised.** SEC-08 is **narrowed, not closed**, and its resolution milestone stays **WE-M5.3**. Chunked export via
`IJSStreamReference` is deferred beyond WE-M1.6.

### AD-E07 — Blazor rerendering is inert against the browser-owned surface

The component's markup contains the container element and the toolbar only. The projection is placed exclusively through
`setProjectionPainter()`. There is no lifecycle transition for a rerender, and no rerender may disturb an active selection,
composition or in-flight update.

### AD-E08 — Circuit loss is terminal for the instance

`JSDisconnectedException` moves the instance to `Detached` and raises a non-recoverable fault. The component does **not**
re-attach on circuit recovery; a reconnected circuit is a new instance with a new session and a new history. Re-attaching
would mean reconstructing browser-owned state the disconnected circuit no longer owns.

### AD-E09 — The production toolbar is capability-exact and component-owned

It exposes exactly the supported control set, with availability driven by `toolbarState()` and `historyAvailability()`.
It exposes no diagnostic, no transaction-JSON, no projection or geometry probe, no benchmark control, no Edit On/Off
toggle, no Open or Open File control, and no control for a capability the engine does not have. Mode is a host decision.

### AD-E10 — Document ownership is split, and the change token is component-owned

The host owns the bytes it loaded and the bytes it exported. The session owns the live canonical state. The component owns
an opaque `changeToken` that is never derived from document content, from `snapshotId` or from `revision`. A save is
never acknowledged from a notification; `ExportAsync()` is the only path by which canonical bytes reach a host.

## Consequences

- The default-production isolation gate must be **revised in the same change** that makes the browser artifact available,
  and must be strengthened rather than relaxed: it gains digest-pinned presence for the browser artifact and negative
  assertions that no development control identity or label appears in published production markup.
- A second editor coexists with v1 in the product until a later milestone decides otherwise. `WE-FUNCTIONAL-PARITY.md`
  §6 states that the working v1 editor is not removed by any milestone in the matrix, so this ADR does not retire it.
- Documents above the transport allowance cannot round-trip at WE-M1.6. That is a named, host-visible refusal, not an
  unhandled case.
- TD-72, TD-73 and TD-74 are inherited unchanged. The production component does not resolve them and must not be recorded
  as if it did.

## Amendments

None. This ADR is proposed at revision 1.0 and has not been reviewed.
