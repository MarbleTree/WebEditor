# WE-M1.6-A — Completion Record

```
Document:     WE-M1.6-A-Completion
Checkpoint:   WE-M1.6-A — Production Browser and Asset Integration
Milestone:    WE-M1.6 — Production Editor and Blazor Integration
Directive:    WE-M1.6-A-Directive, revision 1.0
Revision:     1.1
Date:         2027-01-02
Status:       Delivered — submitted for Project Lead architectural review; not accepted on this repository's behalf
```

> **Reconciliation added at WE-M1.6-A-R1.** Sections 10–14 below describe evidence the corrective found insufficient in
> seven respects. The original text is preserved unchanged; `WE-M1.6-A-R1-Completion.md` **§14** lists each claim, what the
> evidence actually showed, and where the corrective closes it. Nothing in this record was found wrong about the canonical
> engine artifact, the canonical preservation gates, the Playground behaviour or production isolation.

---

## 1. Disposition

WE-M1.6-A is **delivered**. Checkpoints **B**, **C** and **D** were **not** authorised and were **not** started.
This record does **not** claim architectural acceptance of WE-M1.6-A: the Project Lead has not reviewed it, and
**ADR-014** remains the accepted *architecture* record rather than an accepted *implementation* record.

Two things happened in this one checkpoint, and they are kept apart deliberately:

1. The **final acceptance of WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure** was recorded, and the affected
   governance documents were reconciled to that acceptance.
2. The **checkpoint A implementation** was carried out against the accepted revision 1.2 plans, supplemented by the
   directive's mandatory clarifications.

No CP0-R2 and no further general planning checkpoint was opened.

---

## 2. Formal CP0 acceptance

| Item | Value |
|---|---|
| Accepted revisions | WE-M1.6-CP0, WE-M1.6-CP0-R1, and the targeted closure |
| Accepted closure revision | `5d178d985b3e07e0f5bbade5698e38fc126e92f9` |
| Reviewed HEAD at this checkpoint | `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d` |
| Independently verified CI | Linux CI run **215** (`53211928043`) — successful |
| Accepted planning documents | ArchitecturePlan, HostIntegrationContract, ImplementationPlan, VerificationPlan — revision 1.2 accepted, revised in place to **1.3** |
| Accepted ADR | **ADR-014** — *accepted as architecture*, revision 1.3, with amendment **13** carrying the directive §7 clarifications and the measured host-encoder finding |
| ADR dispositions applied | **ADR-005**, **ADR-012**, **ADR-013** amendment dispositions recorded as applied at the CP0 final acceptance |

Verified baseline at the reviewed HEAD, before any WE-M1.6-A change:

- 3 207 TypeScript tests across 131 files.
- 254 Chromium Playground tests.
- 130 .NET tests.
- 4 engine browser smoke tests.
- 9 live Blazor interoperability tests.
- Default-production isolation passed.
- Canonical engine artifact: **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

---

## 3. What this checkpoint produced

| Deliverable | Path | Owns |
|---|---|---|
| Directive record | `Docs/v2/milestones/WE-M1.6-A-Directive.md` | The authorisation as received, the acceptance record and the mandatory clarifications |
| Completion record | this document | Delivery, contracts, evidence, measurements, limitations |
| Production adapter | `EditorEngine/browser/src/adapter.ts` | WP1 — the second consumer of the shared browser layer |
| Document transfer | `EditorEngine/browser/src/transfer.ts` | WP2 — bounded chunked import/export with atomic publication |
| Export boundaries | `EditorEngine/browser/src/limits.ts` | WP3 — ordinary/recovery bounds and the measured host-encoder cost model |
| Operation identity | `EditorEngine/browser/src/identity.ts` | WP4 — change tokens, safety snapshot, bounded operation ledger |
| Shared response budget | `EditorEngine/browser/src/responseBudget.ts` | The response-budget machinery relocated out of the Playground driver |
| Payload digest | `EditorEngine/browser/src/digest.ts` | Per-transfer payload integrity for WP2 |
| Publication | `EditorEngine/tools/publish-to-blazor.mjs`, `EditorEngine/package.json`, `WebEditor.csproj` | WP5 — production availability of the shared browser artifact |
| Isolation gate | `EditorEngine/tools/verify-production-isolation.mjs` | WP5 / A-5 — production inclusion, engine byte-identity, development exclusion |
| Live transport lane | `WebEditor/Components/EngineInterop.razor`, `WebEditor/wwwroot/js/engine-interop/verification.mjs`, `EditorEngine/e2e/blazor/transport.spec.ts`, `EditorEngine/tools/run-blazor-interop.mjs` | WP6 — live Blazor transport measurement and A-8…A-11 evidence |
| Unit suites | `EditorEngine/browser/tests/m16-a-{identity,transfer,recovery,adapter}.test.ts` | WP1–WP4 behaviour, 94 new cases |

Each contract has exactly one authoritative home; the other documents reference it rather than restating it.

---

## 4. WP1 — the production browser adapter as delivered

The adapter lives **inside** the shared browser layer (`browser/src/adapter.ts`) and composes the accepted
`EditorSession`, renderer, selection bridge, command dispatcher, navigation, formatting and history. It is not an
editor implementation, and it imports **no** Playground module. The dependency runs one way: Playground → shared layer.

`ProductionEditor` — one instance owns one root claim, one `EditorSession`, one history, one operation ledger and at
most one document transfer in flight.

| Surface | Contract as delivered |
|---|---|
| `constructor(configuration)` | `engine` is injected and validated; `allowances`, `transfer`, `history` and `scheduler` are optional overrides. Nothing is defaulted from the Playground. |
| `instanceId()` / `rootNameOf()` | The instance identity, shared by its root claim and its minted change tokens; the root element name is claimed per instance so two editors cannot collide. |
| `presentationAllowances()` / `transferAllowances()` | The effective allowances in force, so a host can check its own messages against the same numbers the browser used. |
| `attach(painter, document)` | Claims the root, opens the session, attaches editing and clipboard, and paints the projection. Returns `false` rather than half-attaching. |
| `dispose()` / `releaseBrowserResources()` | Idempotent close; reports the chunks and receipts still retained so retirement is observable. |
| `changeToken()` / `safety()` | The current commit identity and the committed / exported / persisted distinctions. |
| `operationReceipt(id)` / `retainedReceipts()` | Bounded receipt lookup, oldest first. |
| `loadBegin` / `loadChunk` / `loadCommit` / `loadCancel` | Bounded import; identities minted before dispatch; authorization checked at the commit boundary. |
| `exportBegin` / `recoveryExportBegin` / `exportChunk` / `exportEnd` | Bounded export with a single immutable capture. |
| `recoverLocal()` | Browser-local canonical recovery with no host connection. |
| `notePersisted(token)` | The only thing that moves the persisted token; export alone never clears dirty state. |
| `onChange` / `requestState` / `syncState` / `cancelTimer` | Bounded latest-state notification policy (§13). |
| `noteHostConnectionState` / `setHostAuthorizedEditing` / `hostConnectionState` | Connection state and the host-authorized editing mode a reconnect must resume to. |

`attach` calling `session.attachEditing` and `session.attachClipboard` was a real gap found during this checkpoint:
the adapter could render and transfer but never edit. It is now covered by the adapter unit suite and by the live-host
A-7 case, which types into the production adapter and asserts the resulting document.

---

## 5. WP2 — bounded document transfer as delivered

`browser/src/transfer.ts` implements the accepted mechanism with these properties, each asserted by a unit case and
exercised in the live host:

- **Identity and ownership.** Transfer identities are minted by the adapter and prefixed with the instance identity, so
  one editor's transfer can never be addressed by another.
- **Ordered chunks.** Out-of-order arrival is refused with `chunkOutOfOrder`; a gap is refused with `transferIncomplete`.
- **Declared byte count and payload integrity.** The declared canonical byte count is checked as chunks arrive; the
  aggregate digest is checked at publication (`digestMismatch`).
- **Aggregate and per-message bounds.** Aggregate size is bounded by the transfer allowances; each message is bounded by
  the allowance in force, measured against the **receiving** encoder (§10).
- **Cancellation and bounded cleanup.** `cancel` releases the accumulated chunks; a retired transfer answers
  `transferRetired`, never a silent success.
- **Atomic publication.** Nothing becomes the document in force until every chunk validated; a refused publication leaves
  the previous document and projection untouched.
- **Immutable export capture bound to a change token.** The bytes handed out by chunk *n* of an export come from the
  capture taken at `exportBegin`, under that state's change token — even if the person kept typing meanwhile.
- **Typed refusal and failure outcomes.** `TransferCode` values, not exceptions or bare booleans.
- **Stale-operation and unauthorized-replacement protection.** Expected-token validation happens at the actual
  replacement commit boundary (`staleExpectedToken`), and an identical replacement is refused by name
  (`identicalReplacement`).

Message size is derived from the **actual serialized protocol envelope** plus the effective allowance — never from a
fixed raw payload size. The accepted `maxInteropResponseBytes` default of **65 536** and minimum of **4 096** are
unchanged and were not widened; the transfer allowances (`maxDocumentExportBytes`, `maxTransferChunks`,
`maxOperationReceipts`) sit inside their reviewed ceilings.

Unicode is handled at code-unit-safe chunk boundaries so canonical text is never split into invalid sequences. The
export path is the **session-owned canonical export path**; no private canonical model state is exposed and no second
serializer was introduced.

---

## 6. WP3 — ordinary export and recovery as delivered

Three boundaries remain distinct:

| Boundary | Rule as delivered |
|---|---|
| Ordinary import | The accepted presentation gate on encoded import size, unchanged. |
| Ordinary export | Must not exceed the effective re-import allowance of the same host configuration: `ordinaryExportBytes = min(maxDocumentExportBytes, maxImportBytes)`. Exceeding it is refused by name with `aggregateBytesExceeded` and **no bytes** are handed out. |
| Recovery export | Available when the document exceeds the ordinary bound but the accepted engine can still serialize it. Reports `recoveryOnly: true` and states `reimportSupported` honestly. |

Recovery behaviour, all asserted:

- Exact recoverable canonical bytes — the recovery bytes equal the ordinary-path bytes for the same state.
- Distinct from ordinary persistence — a recovery export never calls `notePersisted`.
- Dirty state is never falsely cleared — `dirty` is still `true` after a recovery export.
- No unsupported re-import claim — `reimportSupported` is derived from the measured bytes against the same configuration's
  import allowance.
- Temporary buffers are released — retirement reports the retained chunk count.
- Atomic refusal when canonical serialization fails — `documentNotSerializable` with no partial bytes.

`recoverLocal()` provides browser-local recovery with **no active Blazor connection**: it produces the canonical bytes
whole through the session's own export path. Its user-facing integration is deferred to a later authorised checkpoint.
No persistent local drafts, offline editing or new serialization allowance was introduced.

---

## 7. WP4 — browser ownership and operation identity as delivered

- **Browser-minted change tokens** (`identity.ts`), prefixed by the instance identity.
- **Committed / exported / persisted** distinctions carried in `safety()` and driven by `loadCommit`, `exportEnd` and
  `notePersisted` respectively.
- **Identical replacement protection** for both Load and New Document paths, refused with `identicalReplacement`.
- **Expected-token validation at the actual replacement commit boundary** — after the final chunk, not at begin.
- **Explicit discard authorization** for unsaved changes, carried by the session's replacement authorization.
- **Bounded operation receipts** — 64 retained by default, oldest retired first.
- **Unknown-outcome handling** — a retired or absent receipt yields `OperationOutcome = 'unknown'` with reason `retired`;
  no invented success and no invented refusal.
- **Identities assigned before dispatch** — `loadBegin` mints both the transfer identity and the operation identity before
  the first chunk crosses the wire, so an interrupted operation can be reconciled by the exact identity the host was given.
- **No outcome inference from the current document token** — reconciliation reads the receipt, never the live token.

The full Blazor host API and saved-state acknowledgement integration remain **checkpoint B** responsibilities.

---

## 8. WP5 — production asset publication as delivered

| Requirement | Evidence |
|---|---|
| Ordinary production builds do not require `WebEditorDevTooling=true` | `npm run build` runs `vite build`, `npm run build:browser` and `tools/publish-to-blazor.mjs`; the isolation gate publishes with the **default** tooling setting and finds the browser artifact present. |
| The shared browser artifact is production-available | `wwwroot/js/browser/index.mjs` is published by the default chain; the `Content Remove` for `wwwroot/js/browser/**` was dropped from `WebEditor.csproj`. |
| The canonical engine artifact remains byte-identical | **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — unchanged from the accepted baseline, re-asserted by the gate. |
| Playground-only assets, routes and development harnesses remain excluded | The gate asserts the Playground bundle, Playground routes and the development verification harness are absent from the default publication. |
| Production and Playground consume the same reviewed browser artifact | Both import `js/browser/index.mjs`; the live-host lane asserts the served browser artifact's identity before running. |
| No duplicated canonical engine implementation | The adapter receives the engine module; there is no second engine build. |
| Deterministic asset generation and served-asset identity verification | `publish-to-blazor.mjs` reports each artifact's byte length and SHA-256 and fails on a missing input; the gate compares served bytes with published bytes. |

**Acquired shared browser artifact identity** (measured from the generated output, **not** carried forward):

```
bytes:  291 021
sha256: ba4af1da95514b341a34076f9bd0e5c5a5b75509dd7adb53bf1d2cc0cb1cabab
source: EditorEngine/dist-browser/webeditor-browser.esm.js
```

The previous browser artifact digest was **not** reused as an unchanged-artifact expectation. The pinned digest in
`verify-production-isolation.mjs` was re-acquired in the same change that produced the new artifact.

The Razor Class Library project itself remains a **checkpoint B** deliverable.

---

## 9. WP6 — exit criteria A-1 through A-11

| Criterion | Result | Evidence |
|---|---|---|
| A-1 — the shared browser module is production-available | ✅ | Isolation gate: the default publication contains `js/browser/index.mjs` at the acquired identity, and the served bytes equal the published bytes. |
| A-2 — one production adapter inside the shared browser layer, no Playground dependency | ✅ | `browser/src/adapter.ts`; the served-artifact assertion in `PlaygroundTests.cs` now also requires `ProductionEditor` in the same reviewed artifact; the live-host A-7 case asserts no request under `/js/playground/`. |
| A-3 — independent session and history per instance | ✅ | Adapter unit cases plus the live-host case with two independent instances holding different documents. |
| A-4 — per-instance root claim and lifecycle ownership | ✅ | `rootNameOf()` per instance; dispose and retirement cases. |
| A-5 — development controls excluded from production | ✅ | The gate scans served and published HTML: none of the **26** development control identities or labels appear. |
| A-6 — canonical engine byte-identical | ✅ | 424 678 bytes / `fcf8b97c…` re-measured at the delivered tree. |
| A-7 — production adapter reaches a document state without Playground modules | ✅ | Live-host Playwright case: a `/js/browser/*.mjs` request present, no `/js/playground/` request, both instances attached, independent documents, wire messages observed. |
| A-8 — transport measured against real protocol envelopes at both allowances | ✅ | §10 measurements at 65 536 and 4 096, zero over-allowance messages. |
| A-9 — four representative workloads load, edit, export and re-import | ✅ | §11 round-trip table. |
| A-10 — malformed transfers refused by name | ✅ | §10 refusal-code table from the live host. |
| A-11 — recovery export above the ordinary boundary with dirty preserved | ✅ | §12 recovery evidence. |

---

## 10. Transport-boundary measurements

> **R1 note (F-A02):** the figures below are sound — each direction is counted by the encoder that produced it. The defect
> was that the browser's own receiving leg did not *use* that measurement: it compared raw payload bytes with an
> encoded-message capacity. Corrected at `WE-M1.6-A-R1-Completion.md` **§3**.

All figures below are **measured in the live Blazor host**, not simulated. Each direction is counted by the encoder that
produced it: browser→host records by `utf8Length(JSON.stringify(record))`, host→browser arguments by
`Encoding.UTF8.GetByteCount(JsonSerializer.Serialize(args))`. `hostOverAllowance` was **0** in every case.

| Live case | Host→browser | Browser→host | Notes |
|---|---|---|---|
| `transport-identity` | 2 messages, max **454** B | 19 messages, max **380** B | import n=1 (213 B), export n=1 (241 B) |
| `transport-unicode` | 9 messages, max **28 765** B | 40 messages, max **16 253** B | host `c` at the 4 096 allowance: import n=8 max **4 096**, export n=8 max **4 043** (15 240 B total); host `b` at 65 536: import n=1, export n=1 max **28 881** |
| `transport-refusals` | 22 messages, max **3 929** B | 69 messages, max **4 009** B | codes observed: `committed`, `transferIncomplete`, `chunkOutOfOrder`, `transferRetired`, `aggregateBytesExceeded`, `digestMismatch`, `transferRetired`, `committed`, `staleExpectedToken`, `identicalReplacement` |
| `transport-recovery` (host `d`: 4 096 allowance, 8 192 ordinary bound) | ordinary export refused `aggregateBytesExceeded` at **12 188** B | recovery export n=4, max **4 043** B, `recoveryOnly=true`, `reimportSupported=true` | browser-local recovery bytes equal the host export bytes; `dirty` still `true` |
| `transport-retirement` | receipts retained **4**, oldest `unknown` with reason `retired` | chunks retained **2**, lookup code `transferUnknown` | an expired receipt yields unknown, never an invented outcome |

**The measurement that changed the implementation.** The chunk plan was first costed with the browser's own JSON cost
model, which charges **2 bytes** for a double quote. The live host's serializer charges **six** (`\u0022`) and additionally
escapes U+007F, U+2028 and U+2029. A quote-heavy 60 000-character formatted document therefore planned inside the 64 KiB
allowance while its actual host messages exceeded it — the browser model reported **65 354 bytes** where the host measured
**76 789**. The transfer layer now plans against a measured **host** encoder model (`hostSerializedBytes` in `limits.ts`)
while the accepted presentation-layer `escapeByteFor` is left intact so every accepted R1 regression gate keeps its meaning.
The plan only ever gets **tighter**; no allowance was widened. A browser-only simulation cannot detect this class of error,
which is the concrete evidence for the live-host requirement in the verification plan.

---

## 11. Representative document round-trips

> **R1 note (F-A07 item 2):** the "byte-identical, digest match" comparison below was made **browser-side** — one instance
> exported and another imported. The .NET side never reconstructed the bytes it received, so the claim was not corroborated
> across the transport. Closed at `WE-M1.6-A-R1-Completion.md` **§10**.

Each workload was loaded, edited, exported and re-imported in the live Blazor host, with canonical bytes and digests
compared at each boundary.

| Workload | Canonical export | Host messages | Largest host message | Re-import |
|---|---|---|---|---|
| 30 000-character sparse document | **30 189** bytes | 1 | **30 416** B | byte-identical, digest match |
| 60 000-character sparse document | **60 189** bytes | 1 | **60 416** B | byte-identical, digest match |
| 30 000-character formatted document | **39 388** bytes | 1 | **51 575** B | byte-identical, digest match |
| 60 000-character formatted document | **78 613** bytes | **2** | **65 369** B (≤ 65 536 usable) | byte-identical, digest match; export message max **65 483** B, import envelope overhead **184** B |

The formatted 60 000-character workload is the case that crosses the single-message boundary: it exports in **two**
chunks, each inside the 64 KiB default allowance, and re-imports byte-identically.

---

## 12. Recovery export evidence

> **R1 notes (F-A03, F-A07 items 5 and 7):** "succeeded: 4 chunks" below described a **call**, not a delivery — the lane
> never retrieved the chunks, and `exportEnd()` did not verify ordered complete delivery. "Re-import supported" was derived
> from a byte-count check alone, without the budget in force or the chunk count. "Without any host connection" was not
> actually exercised with the host disconnected. All three are closed at `WE-M1.6-A-R1-Completion.md` **§4**, **§8** and
> **§10**.

On host `d` (4 096-byte response allowance, 8 192-byte ordinary export bound):

1. The document was grown past the ordinary bound.
2. `exportBegin()` refused with `aggregateBytesExceeded` at **12 188** bytes and handed out **no** bytes.
3. `recoveryExportBegin()` succeeded: **4** chunks, largest message **4 043** bytes, `recoveryOnly = true`,
   `reimportSupported = true` — derived from the measured bytes against that host's own import allowance.
4. `recoverLocal()` produced the same canonical bytes **without any host connection**, proving the browser-local path.
5. `dirty` remained **true** after both the refusal and the recovery export; no persisted token moved.
6. Retirement released the accumulated chunks, and the retained chunk count was reported rather than assumed.

---

## 13. Notification and lifecycle requirements recorded before implementation

> **R1 note (F-A06):** "at most one callback in flight" below was recorded as a **requirement**, not enforced — an
> asynchronous or rejecting listener could overlap, and a maximum-delay delivery could leave a duplicate scheduled callback.
> Closed at `WE-M1.6-A-R1-Completion.md` **§7**.

The directive §7 requirements were recorded in the accepted **HostIntegrationContract** (revision 1.3) before the
relevant implementation begins, and the browser-side half was implemented in the adapter:

- Animation-frame coalescing alone is **insufficient** — a frame fires per painted keystroke, so it still means one
  .NET call per keystroke.
- Bounded latest-state delivery: **250 ms** debounce, **1 000 ms** maximum delay while communication is healthy, **at most
  one callback in flight**, **one pending slot** holding the *latest* state (payload read at delivery time, not at request
  time), bounded failure recovery (**8** consecutive failures, after which explicit synchronisation is required), and
  explicit `syncState()` for the cases that must not wait.
- **Notification identity is distinct from document commit identity** — a separate strictly increasing sequence; one
  commit may produce no notification, and two notifications may carry the same document state.
- Reconnection: browser state is retained and editing is **suspended** while host communication is unavailable; resume is
  only to the confirmed host-authorized mode (`setHostAuthorizedEditing`).
- Definitive connection loss gives an opportunity for **browser-local recovery** before a destructive reload when the
  browser session survives (`recoverLocal()`).
- `IAsyncDisposable.DisposeAsync()` returns `ValueTask`; typed close results belong to `CloseAsync()` or an equivalent
  named operation. The browser side mirrors this: `dispose()` is idempotent and `releaseBrowserResources()` is the typed,
  observable retirement path.

The full RCL lifecycle and production UI were **not** implemented in checkpoint A.

---

## 14. Test counts and CI identity

> **R1 note:** the counts below are superseded by `WE-M1.6-A-R1-Completion.md` **§13** (3 350 unit tests, 20 live transport
> lane tests, 130 .NET tests).

At the delivered tree:

| Suite | Count |
|---|---|
| `npm run typecheck` | clean |
| `npm run test:unit` | **3 301** tests across **135** files (94 new WE-M1.6-A cases; 131 → 135 files) |
| `npm run test:playground` | **254** Chromium Playground tests |
| `npm run test:e2e` | **4** engine browser smoke tests |
| `npm run test:blazor` | **19** live Blazor lane tests — 2 interop smoke, 7 engine transaction, **10** WE-M1.6-A transport cases — with blocking served-asset identity assertions for the engine, the harness and the browser artifact |
| `dotnet build WebEditor.slnx -p:WebEditorDevTooling=true` | succeeded, 0 errors |
| `dotnet test WebEditor.slnx` | **130** .NET tests |
| `npm run test:production-isolation` | green, including the 26 development control markers and byte-identical served engine and browser artifacts |

One accepted gate needed a timing accommodation. The R1 F05 test *navigating away and back leaves one host, one root
and one projection* navigates to the article editor's own root page, whose handler blocks on outbound article-service
calls that fail in this sandbox; one such request costs 23-26 s, and the test sits within a fraction of a second of the
default 30 s cap **at the reviewed baseline as well** — the same test was measured at 30.2 s in a worktree checked out at
`f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d` with none of this checkpoint's changes present. It now calls
`test.setTimeout(90_000)`; its host, root and projection counts are unchanged, and no wait was weakened.

Heavy gates were run **sequentially**. A chained concurrent run of the isolation gate and the Playground suite produced
two load-contention timeouts that do not reproduce sequentially; that is recorded here so a future checkpoint does not
mistake contention for regression.

CI identity for the delivered head is recorded in **§18**.

---

## 15. Remaining limitations

- **Checkpoint B is not started.** There is no Razor Class Library component, no public Blazor host API, no saved-state
  acknowledgement integration and no production toolbar. The adapter's host-facing surface is browser-side only.
- **The recovery path has no user-facing integration.** `recoverLocal()` exists and is verified, but no UI offers it yet;
  that belongs to a later authorised checkpoint.
- **Notification delivery is browser-side only.** The bounded policy exists in the adapter; the .NET callback that receives
  it is a checkpoint B surface, so end-to-end delivery cadence is not yet measured across the wire.
- **The accepted presentation-layer cost model still charges 2 bytes for a quote.** It bounds Playground diagnostic
  responses, which are small and never re-parsed as document payloads, so no accepted gate is wrong; any later checkpoint
  reusing that model for a host-parsed payload must re-measure against the host encoder.
- **The live transport lane is a development harness.** It is excluded from default-production publication, and its
  assertions are only as current as the pinned digests; changing `browser/src/**` requires re-measuring and re-pinning.
- **Document-scale performance is not claimed.** The four workloads prove correctness at 30 000 and 60 000 characters;
  large-document performance optimization remains out of scope.
- **SEC-08 remains Open. TD-72, TD-73 and TD-74 are unchanged.**

---

## 16. Changed files

**Added**

- `WebEditor/Docs/v2/milestones/WE-M1.6-A-Directive.md`
- `WebEditor/Docs/v2/milestones/WE-M1.6-A-Completion.md`
- `WebEditor/EditorEngine/browser/src/adapter.ts`
- `WebEditor/EditorEngine/browser/src/transfer.ts`
- `WebEditor/EditorEngine/browser/src/identity.ts`
- `WebEditor/EditorEngine/browser/src/digest.ts`
- `WebEditor/EditorEngine/browser/src/responseBudget.ts`
- `WebEditor/EditorEngine/browser/tests/m16-a-adapter.test.ts`
- `WebEditor/EditorEngine/browser/tests/m16-a-identity.test.ts`
- `WebEditor/EditorEngine/browser/tests/m16-a-transfer.test.ts`
- `WebEditor/EditorEngine/browser/tests/m16-a-recovery.test.ts`
- `WebEditor/EditorEngine/e2e/blazor/transport.spec.ts`

**Modified**

- `WebEditor/EditorEngine/browser/src/index.ts` — shared-layer re-exports
- `WebEditor/EditorEngine/browser/src/limits.ts` — transfer allowance family, measured host-encoder cost model
- `WebEditor/EditorEngine/browser/src/codes.ts` — `staleExpectedToken`, `identicalReplacement`
- `WebEditor/EditorEngine/browser/src/engine.ts` — `editorRootName()`
- `WebEditor/EditorEngine/browser/src/session.ts` — WE-M1.6-A seams for transfer, identity and notification
- `WebEditor/EditorEngine/playground/src/host.ts` — response-budget machinery relocated to the shared layer
- `WebEditor/EditorEngine/e2e/playground/playground.spec.ts` — the R1 F05 navigation test's own 90 s cap (assertions unchanged)
- `WebEditor/EditorEngine/package.json` — `build:browser` in the production chain
- `WebEditor/EditorEngine/tools/publish-to-blazor.mjs` — two-artifact publication with measured identity
- `WebEditor/EditorEngine/tools/verify-production-isolation.mjs` — browser artifact pin, development control scan
- `WebEditor/EditorEngine/tools/run-blazor-interop.mjs` — served browser artifact identity assertion
- `WebEditor/wwwroot/js/engine-interop/verification.mjs` — live transport lane (development-only)
- `WebEditor/Components/EngineInterop.razor` — live transport host and measurement driver (development-only)
- `WebEditor/WebEditor.csproj` — browser assets production-available
- `WebEditor.Tests/EngineInteropTests.cs` — transport lane wiring
- `WebEditor.Tests/PlaygroundTests.cs` — the served artifact must also carry `ProductionEditor`
- `WebEditor/Docs/v2/ROADMAP.md` — revision 1.82, CP0 final acceptance and A delivery
- `WebEditor/Docs/v2/migration-log-v2.md` — WE-M1.6-A entry
- `WebEditor/Docs/v2/TOOLCHAIN.md` — build chain and browser artifact identity
- `WebEditor/Docs/v2/milestones/WE-M1.6-ArchitecturePlan.md` — revision 1.3, dispositions applied, superseded positions
- `WebEditor/Docs/v2/milestones/WE-M1.6-HostIntegrationContract.md` — revision 1.3, §4.7 / §6.4 / §7.6 amendments
- `WebEditor/Docs/v2/milestones/WE-M1.6-ImplementationPlan.md` — revision 1.3, A-stage disposition
- `WebEditor/Docs/v2/milestones/WE-M1.6-VerificationPlan.md` — revision 1.3, §12 evidence
- `WebEditor/Docs/v2/adr/ADR-014-ProductionEditorComponentAndHostIntegration.md` — accepted as architecture, revision 1.3, amendment 13
- `WebEditor/Docs/v2/adr/ADR-005-BlazorInterop.md`, `ADR-012-BrowserEditorSessionAndDOMProjection.md`,
  `ADR-013-HistoryOwnershipUndoRedoAndRetention.md` — amendment dispositions applied at the CP0 final acceptance

---

## 17. Governance boundary

**WE-M1.6-A** is submitted for **architectural review**. It is **not** declared implemented-and-accepted on this
repository's behalf, and **WE-M1.6-B**, **-C** and **-D** remain **not authorised**.

Out of scope and untouched: the production Razor Class Library component, the full public Blazor host API, the production
toolbar, the `/v2-editor` reference route, existing article editor replacement, DJSON v1 compatibility, new editing commands,
native IME corrections, advanced pagination, large-document performance optimization and persistent local draft storage.
No accepted engine, browser or SignalR allowance was widened. **SEC-08** remains **Open**; **TD-72**, **TD-73** and
**TD-74** are unchanged.

---

## 18. Delivered head and CI record

**Delivered head:** `94836671ae8ef44737a3716f89526397cc5a64a7`, pushed to `master`.

**Linux CI run 216** (`53246077931`) is **successful** at that head on the **first attempt**, `ubuntu-24.04`:

| Job | Identity | Conclusion |
|---|---|---|
| engine | `164892312005` | success |
| host | `164892738624` | success |

The engine job succeeds through strict typecheck, the engine build publishing the Blazor asset, upstream fixture
provenance, the **3 301**-case Vitest unit suite across **135** files, the Playwright browser smoke tests and the live
Blazor host interop lane. The host job succeeds through the .NET build and publish with the development tooling enabled,
the **130** .NET tests, the **254** Chromium Playground browser integration tests and Default-production isolation.

Those runs are the authoritative execution of the TypeScript, Chromium Playground, Blazor interop and production isolation
suites at the delivered head; the local measurements in §14 are the same suites run on the delivering machine. No further
CI transcription cycle is initiated.
