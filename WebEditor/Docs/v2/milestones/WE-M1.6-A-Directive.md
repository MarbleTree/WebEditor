# WE-M1.6-A — Directive Record

```
Document:     WE-M1.6-A-Directive
Checkpoint:   WE-M1.6-A
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-A, revision 1.0
Date:         2026-12-31
Status:       Received — delivered as WE-M1.6-A-Completion
Authorization: CP0 final acceptance recording, plus WE-M1.6-A implementation (checkpoint A only)
```

---

## 1. Formal architectural acceptance

WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure are **architecturally accepted and closed**.

| Item | Value |
|---|---|
| Accepted closure revision | `5d178d985b3e07e0f5bbade5698e38fc126e92f9` |
| Reviewed HEAD | `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d` |
| Independently verified Linux CI | run **215**, `53211928043`, successful |
| TypeScript unit tests | 3 207 across 131 files |
| Chromium Playground tests | 254 |
| .NET tests | 130 |
| Engine browser smoke tests | 4 |
| Live Blazor interoperability tests | 9 |
| Default-production isolation | passed |
| Canonical engine artifact | 424 678 bytes, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |

The **revision 1.2** architectural planning documents and **ADR-014** are accepted, **subject to the mandatory
implementation clarifications in §7 of this directive**. Formal acceptance is recorded, the affected governance
documents are reconciled, and the approved ADR dispositions are applied.

**No further planning checkpoint is opened.** CP0-R2 and any other general planning round remain closed.

---

## 2. WE-M1.6-A authorization

WE-M1.6-A — **Production Browser and Asset Integration** — is authorized.

The accepted revision 1.2 `ArchitecturePlan`, `HostIntegrationContract`, `ImplementationPlan` and `VerificationPlan`
are the implementation authority, supplemented by this directive. **Only checkpoint A is authorized**; B, C and D
remain unauthorized.

---

## 3. WP1 — Production browser adapter

Implemented within the accepted shared browser layer:

- One canonical engine module identity; one shared browser implementation for production and Playground.
- One independent `EditorSession` and history owner per editor instance, with per-instance root claims and lifecycle
  ownership.
- The accepted renderer, selection bridge, command dispatcher, navigation, formatting and history are reused.
- **No independent production editor implementation** and **no production dependency on Playground modules**.
- **No canonical engine source or artifact changes.**

The response-budget machinery is relocated out of the Playground driver only where necessary, preserving existing
behaviour and regression coverage.

---

## 4. WP2 — Bounded document transfer

The accepted browser-side document-transfer mechanism, including transfer identity and ownership, ordered chunks,
declared byte count and payload integrity, aggregate and per-message resource bounds, cancellation with bounded
resource cleanup, **atomic publication only after complete validation**, immutable export capture associated with the
correct change token, typed refusal and failure outcomes, and protection against stale operations and unauthorized
replacement.

Mandatory clarifications:

- **Message size is derived from the actual serialized protocol envelope and the effective allowances**, not from a
  fixed raw payload size.
- The existing **64 KiB default** and **4 KiB minimum** `maxInteropResponseBytes` allowances are preserved, **not widened**.
- Unicode chunk boundaries must not corrupt canonical text.
- The existing **session-owned canonical export path** is used. No private canonical model state is exposed and **no
  second serializer** is introduced.

---

## 5. WP3 — Ordinary export and recovery

Separate ordinary import, ordinary export and recovery export boundaries are preserved. **An ordinary export must not
exceed the effective re-import allowance of the same host configuration.**

Bounded recovery of canonical bytes is implemented for documents above the ordinary export limit but still serializable
by the accepted engine. Recovery must:

- preserve exact recoverable canonical bytes;
- remain distinct from ordinary persistence;
- **never falsely clear dirty state**;
- **never claim supported re-import without adequate evidence**;
- release temporary buffers and resources;
- refuse atomically when canonical serialization fails.

A **browser-local recovery mechanism that does not require an active Blazor connection** is provided; its final user-facing
integration belongs to a later authorized checkpoint. No persistent local drafts, no offline editing and no new
serialization allowance are introduced.

---

## 6. WP4 — Browser ownership and operation identity

Browser-side identity and protection mechanisms required by the adapter and the transfer: browser-minted change tokens;
committed, exported and persisted state distinctions; identical-replacement protection for Load and New Document;
expected-token validation **at the actual replacement commit boundary**; explicit discard authorization for unsaved
changes; bounded operation receipts; and unknown-outcome handling.

Mandatory clarifications:

- **Operation identities are assigned before dispatch**, so an interrupted operation can be reconciled by its exact identity.
- A particular operation's outcome is **never inferred solely from the current document token**.
- Retained receipts are **resource-bounded**; an unavailable or expired receipt yields an **unknown outcome**, never an
  invented success or refusal.

The full Blazor host API and saved-state acknowledgment integration remain **checkpoint B** responsibilities.

---

## 7. Mandatory requirements for subsequent notification and lifecycle integration

These are recorded in the accepted host contract **before** the relevant implementation begins:

1. **Animation-frame coalescing alone is insufficient** for preventing per-keystroke .NET notifications.
2. Delivery uses a **bounded latest-state policy** with a practical debounce or coalescing interval, a **maximum delivery
   delay while communication is healthy**, **at most one callback in flight**, a **bounded pending slot**, **bounded
   failure recovery**, and **explicit state synchronization**.
3. **Notification identity remains distinct from document commit identity.**
4. For reconnection, browser state is retained and **editing is suspended** while host communication is unavailable;
   editing resumes **only to the confirmed host-authorized mode**.
5. Definitive connection loss must provide an opportunity for **browser-local recovery before destructive reload** when
   the browser session survives.
6. The standard `IAsyncDisposable.DisposeAsync()` contract returns `ValueTask`; **typed close results belong to
   `CloseAsync()`** or an equivalent explicitly named operation.
7. The full RCL lifecycle and production UI are **not** implemented in checkpoint A.

---

## 8. WP5 — Production asset publication

A production publication path for the shared browser module, such that:

- ordinary production builds do **not** require `WebEditorDevTooling=true`;
- the shared browser artifact is production-available;
- the canonical engine artifact remains **byte-identical**;
- Playground-only assets, routes and development verification harnesses remain excluded;
- production and Playground consume the **same resulting reviewed browser artifact**;
- there is **no duplicated canonical engine implementation**;
- asset generation is deterministic and served-asset identity is verified.

The new shared browser artifact identity is **acquired from the actual generated output** — its byte length and SHA-256
are recorded. The previous browser artifact digest is **not** carried forward as an unchanged-artifact expectation.
The RCL project itself remains a **checkpoint B** deliverable.

---

## 9. WP6 — Verification

A-1 through A-11 of ImplementationPlan revision 1.2, including the mandatory clarifications above.

Successful **load, edit, ordinary export and canonical re-import** are required for all four representative workloads:

1. 30 000-character sparse document;
2. 60 000-character sparse document;
3. 30 000-character formatted document;
4. 60 000-character formatted document.

Also verified: Unicode and escaping-heavy transport payloads; **actual protocol-envelope boundaries in a live Blazor
verification host**; default and minimum supported response allowances; truncated, reordered, oversized and digest-mismatched
transfers; cancellation before publication; stale replacement authorization after transfer completion; export while
subsequent editing changes the live document; recovery export above the ordinary export boundary; resource retirement and
transfer cleanup; independent browser adapter instances; browser-local recovery without an active host connection; and
production asset inclusion with development asset exclusion.

The existing development-only live verification harness may be extended as necessary and **must not** enter default-production
publication. **A browser-only simulation is insufficient evidence of Blazor transport compliance.** The checkpoint B Razor
component and the checkpoint C reference route are **not** required for checkpoint A acceptance. All accepted regression
gates are preserved.

---

## 10. Scope exclusions

Not implemented: the production Razor Class Library component; the full public Blazor host API; the production toolbar;
the `/v2-editor` reference route; existing article editor replacement; DJSON v1 compatibility; new editing commands;
native IME corrections; advanced pagination; large-document performance optimization; persistent local draft storage.

No accepted engine, browser or SignalR allowance is widened. **SEC-08 remains open.** **TD-72, TD-73 and TD-74 remain
unchanged.**

---

## 11. Required delivery

`WE-M1.6-A-Directive.md` (this record) and `WE-M1.6-A-Completion.md`, recording formal CP0 acceptance, the implemented
work packages, the actual production adapter contracts, verification evidence for A-1 through A-11, transport-boundary
measurements, representative document round-trip outcomes, recovery export evidence, the new shared browser artifact
identity, the unchanged canonical engine artifact identity, test counts and CI run identity, remaining limitations and
changed files. The roadmap, migration log, accepted architecture records and verification plan are reconciled. The work
is committed, pushed, and Linux CI is confirmed at the delivered HEAD.

**WE-M1.6-A is submitted for architectural review. Its implementation is not declared accepted, and WE-M1.6-B is not
begun.**

**End of directive.**
