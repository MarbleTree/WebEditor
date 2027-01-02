# WE-M1.6-A-R1 — Completion Record

**Directive:** WE-M1.6-A-R1, revision 1.0 (`milestones/WE-M1.6-A-R1-Directive.md`)
**Date:** 2027-01-07
**Milestone:** WE-M1.6-A corrective
**Status:** **delivered and submitted for Project Lead architectural review.** Not accepted on this repository's behalf.

---

## 1. Disposition

**WE-M1.6-CP0**, **WE-M1.6-CP0-R1** and the **targeted closure** remain formally accepted and closed. **WE-M1.6-A** is
**conditionally accepted**, subject to the seven findings **F-A01** through **F-A07**, all of which are closed here.

| Reviewed item | Identity |
|---|---|
| Implementation revision | `94836671ae8ef44737a3716f89526397cc5a64a7` |
| Reviewed HEAD | `fd1060d7f7a4c6af316338897964092324297724` |
| Independently verified Linux CI | run **217**, `53247099926`, successful |
| Canonical engine artifact | **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **unchanged** |

The approved architecture is unchanged by this corrective. The production adapter inside the shared browser layer, the
shared browser implementation, production asset publication and canonical engine preservation are all preserved; every
correction below is an implementation correction **within** the accepted contract, plus the clarifications §12 records.

**Only WE-M1.6-A-R1 was authorised.** Checkpoints **B**, **C** and **D** remain not authorised, and nothing in this
delivery opens them: no Razor Class Library, no public Blazor host API, no production toolbar, no `/v2-editor` route.

---

## 2. F-A01 — replacement authorization and dirty-state protection

**Finding.** The accepted CP0-R1 **C02** replacement contract was not enforced at the browser-local commit boundary: a
caller that supplied no expected change token bypassed the gate entirely, and a dirty document could be replaced without
an explicit discard authorization.

**Correction.** `session.ts` `openLocked()` is now the single replacement boundary, and it runs four gates in a fixed
order before the engine is asked to parse anything:

| Order | Gate | Code | Why this order |
|---|---|---|---|
| 1 | A replacement of a document that is in force must **name** the state it replaces. `null` and `''` are refused, not skipped. | `replacementUnauthorized` | A missing token is not "no expectation", it is an unqualified request |
| 2 | The named token must be the one in force. | `staleExpectedToken` | Preserved from WE-M1.6-A |
| 3 | A payload identical to the document in force is refused as a no-op. | `identicalReplacement` | Runs **ahead** of the discard gate, so a loss that cannot happen is not reported as a discard the caller failed to declare — the two stay distinguishable, as the directive requires |
| 4 | A **dirty** document may be replaced only with an explicit, token-qualified discard declaration. | `discardUnauthorized` | New code; the gate the finding was about |

- The dirty condition is `current !== null && (persisted === null || persisted.value !== current.value)`
  (`identity.ts` `DocumentSafetyState`), so it covers **both** kinds of work at risk: edits the host was never handed the
  bytes of, and edits it exported but never persisted. `unexportedEditsExist` is published separately because it answers a
  different question, and gating on it as well would refuse a document the host stored and simply never re-exported.
- **Load and New Document share the boundary.** `ProductionEditor.newDocument()` routes through the same `openLocked()`
  gate, so there is no unprotected production path to a fresh document. `NewDocumentResult` is exported from
  `browser/src/index.ts`.
- **Refusal is non-destructive.** Every gate returns before `engine.loadDocument()`, so canonical state, selection,
  composition, history, snapshot and projection generations are untouched, and each refusal is recorded in diagnostics
  with the generation pair it happened at.
- `transfer.ts` `DocumentImport` carries the `discardUnexportedEdits` flag from `loadBegin()` to `commit()`, and maps
  session refusal codes onto transfer codes through `asReplacementCode()` rather than casting.
- The public Blazor API for these operations remains **checkpoint B** scope; the surface corrected here is browser-side.

**Regression evidence.** 7 new cases in `m16-a-transfer.test.ts` (missing token, stale token, current token without the
discard, exported-but-never-persisted document, explicit discard, document changed **after** the final chunk was delivered,
new document under the same boundary) and 7 new cases in `m16-a-adapter.test.ts` proving the same on the production path,
including "a document the host has not confirmed storing cannot be replaced without the discard declaration" and
"an export that completed without a persistence acknowledgment leaves the same protection in force". The live lane's
`transport-refusals` case now reports both new codes: `replacementUnauthorized` and `discardUnauthorized`.

---

## 3. F-A02 — encoded transfer boundary enforcement

**Finding.** `DocumentImport.accept()` compared a chunk's **raw UTF-8 text bytes** against a capacity derived for a
**serialized message**, so a chunk whose raw payload fit could still produce a host message over the allowance in force.

**Correction.** `accept()` now measures the message it is actually being asked to carry:

```
wrapperBytes(transferId, index, count, bytes, digest)
    + hostSerializedBytes({ transferId, index, count, bytes, digest, text })
    ≤ budget.messageBytes
```

The envelope overhead is charged from the identity the message carries, so the bound is about the real message rather than
a fixed guess. The same call validates the **transfer identity**, the **chunk index**, and the **payload shape** — a
non-string payload, or a string containing a lone surrogate, is refused as `payloadInvalid`. At `begin()`, the declared
digest is checked against `/^[0-9a-f]{16}$/` and anything else refused as `digestInvalid`; that check runs **after** the
declared-size gate so the documented "size gate runs before any decode or parse" behaviour is preserved.

**Allowances unchanged.** The 64 KiB default and 4 KiB minimum `maxInteropResponseBytes` allowances are retained. No
SignalR limit and no accepted allowance was widened; the plan only ever gets tighter.

**Regression evidence.** `m16-a-transfer.test.ts`: "a chunk whose raw payload fits but whose serialized message does not
is refused", "a chunk carrying an unpaired surrogate is refused on its payload shape", "a declared digest that is not a
digest is refused at the declaration", and the retained WE-M1.6-A gate "the two encoders disagree about a quote, and the
transfer uses the tighter one". `m16-a-adapter.test.ts` adds the production-path case "a chunk whose message exceeds the
response allowance in force" under a 4 KiB allowance. Unicode correctness is preserved by the retained surrogate-pair and
escaping-heavy workload gates.

---

## 4. F-A03 — export completion and persistence integrity

**Finding.** An export was recorded as successful merely because `exportEnd()` was invoked, without proving the receiver
obtained every chunk; and a recovery-only export could be acknowledged as ordinary persistence.

**Correction.**

- **Immutable capture bound to its token.** `captureExport()` associates the canonical bytes with the exact change token of
  the state they came from, and the capture keeps its bytes while the live document changes underneath it (retained
  WE-M1.6-A gate).
- **Delivery is recorded, not assumed.** `ChunkedExport` now keeps `deliveredThrough`, `delivered`, `deliveredBytes` and
  `deliveryFault`. `exportChunk()` routes through `deliver(index)`, which refuses an index outside the messages this export
  produces (`chunkInvalid`), a repeat, or a skip. The **accepted end-of-stream probe** — the host asking for one message
  past the last chunk and receiving `null` — is short-circuited and is **not** recorded as a delivery fault; without that
  short-circuit every multi-chunk export was being refused at `exportEnd()`.
- **`exportEnd()` verifies.** It succeeds only when `deliveryComplete()` holds: every index delivered, in order, nothing
  skipped, nothing out of range. It never advances the exported token on an incomplete delivery.
- **Cancellation is bounded.** `exportCancel()` retires the export, finalizes its receipt as `cancelled` and releases its
  buffers, so an interrupted export is closable rather than permanently open.
- **Recovery-only is not persistence.** `DocumentSafetyState.noteExport(token, recoveryOnly)` records the recovery-only
  fact, and `notePersist(token)` **refuses** a recovery-only token and refuses a backwards revision, so an older save
  acknowledgment can never clear a newer dirty state. `session.notePersisted()` propagates that refusal instead of reporting
  success.
- **The separate supported acknowledgment is preserved.** A document the host independently knows is persisted — an
  initially loaded document, or any token the host can name — is still acknowledged by `notePersisted()` and clears the dirty
  state exactly once.

**Regression evidence.** 5 new adapter cases ("ending an export that delivered nothing does not advance the exported token",
"a skipped chunk leaves the sequence broken, and the export is closable only by cancelling it", "an index outside the
messages this export produces is refused rather than answered", "the accepted way of ending an export is not mistaken for a
broken delivery", "an interrupted export has a receipt that says cancelled, not one that still says unknown") and 4 new
recovery cases ("a recovery-only acknowledgment cannot clear the dirty state", "an older save acknowledgment cannot clear a
newer dirty state", "only a persistence acknowledgment clears the dirty state", "browser-local recovery works with no host
connection at all"). Existing tests that had treated an export as complete without retrieving its chunks were corrected to
deliver every chunk before `exportEnd()`.

---

## 5. F-A04 — bounded receipts and terminal cleanup

**Finding.** `OperationLedger` retained every operation identity it had ever minted, and a terminal outcome could be
rewritten by a later step.

**Correction.** `identity.ts` `OperationLedger` no longer stores identities outside its receipt window. It keeps a
**monotonic arithmetic namespace** — `mintedUpTo`, `retainedFrom`, `retiredCount` — and answers three questions exactly:

| Question | Answer |
|---|---|
| Inside the retained band? | the sequence is looked up in the window and its receipt is returned |
| Retired — minted, but evicted? | `sequence < retainedFrom`, reported as `unknown` with reason `retired` |
| Never minted at all? | `sequence > mintedUpTo`, reported as `unknown` with reason `neverMinted` |

`accounting()` publishes the scalars so a caller can see the bound rather than infer it. `record()` refuses to overwrite a
terminal outcome: once an identity is `committed`, `refused`, `cancelled` or `retired`, a later terminal step cannot silently
rewrite it.

**Terminal paths reviewed and proven to release.** Every import and export terminal path was swept: invalid declarations
(not a positive byte count; a digest this layer cannot verify), an unavailable budget, truncation and premature commit,
digest mismatch, reordered, duplicate and oversized chunks, cancellation, and disposal with resource retirement. On refusal,
`DocumentImport.refuse()` calls `release()` — the retained chunk array and received-byte count go to zero — and
`ProductionEditor.loadChunk()` finalizes the receipt as `refused` when the transfer has retired, so the ledger never carries
a stale `unknown` for an operation already known to have ended. The (now empty) transfer is deliberately kept so the instance
can keep answering honestly about an identity it really was given; `loadCancel()` is what lets the host start the next one.

---

## 6. F-A05 — disposal and root ownership

**Finding.** `ProductionEditor.dispose()` marked the adapter permanently closed and released its engine root even when
session disposal was refused, so a declined disposal left the instance unable to release anything on a later attempt.

**Correction.** `dispose()` now consults the session first. If the session declines — because it is still completing an
update — the adapter **does not** set its closed flag and **does not** release the root it claimed (`rootClaimed`), so a
subsequent valid attempt succeeds. Attachment failure cleans up the claim it had just made, and root release happens
**exactly once** per instance. `isDisposed()` was added to `session.ts` so the adapter can ask rather than assume.

**Regression evidence.** 4 new `m16-a-adapter.test.ts` cases: "a disposal attempted while the session is still completing an
update is declined, and can be retried"; "an engine that declines the root claim leaves the instance owning nothing to
release"; "two instances own their lifecycles independently"; "a host that disposes the adapter from inside a notification
leaves it closed, not half-closed". Timer, transfer and callback retirement remain asserted on the accepted
`releaseBrowserResources()` path, which was retained.

The Razor Class Library was **not** introduced by this corrective.

---

## 7. F-A06 — browser notification and connection safety

**Finding.** The notification primitives did not survive an asynchronous listener: a listener returning a promise, or
rejecting one, could produce more than one outstanding callback; a maximum-delay delivery could leave a duplicate scheduled
callback; and a mode authorization request arriving while the connection was unavailable lifted the editing suspension
retroactively on reconnect.

**Correction.**

- `deliver()` is asynchronous and awaits a thenable listener. `notificationOutstanding()` reports the single in-flight
  callback, and no second delivery is scheduled while it is held.
- A **rejected** promise enters the same bounded failure budget (8 consecutive failures) as a thrown one, after which
  explicit `syncState()` is required. `notificationFailures()` publishes the count rather than hiding it.
- One bounded pending slot holds the **latest** state, read at delivery time.
- Maximum-delay delivery now runs `cancelTimer()` **before** `deliver()`, so the debounced callback it replaces cannot also
  fire.
- `setHostAuthorizedEditing(enabled)` returns `false` **before recording anything** while `connection !== 'connected'`. An
  authorization issued into a broken transport is not a valid authorization, and it must not take effect when the connection
  later returns. Editing stays suspended regardless of the request; resume requires a confirmed restoration **and** a valid
  host authorization. A read-only posture survives a disconnect and a reconnect.

**Regression evidence.** 6 new `m16-a-adapter.test.ts` cases: "an asynchronous listener holds the one slot until it settles,
and no second callback overtakes it"; "a rejected host callback enters the same bounded failure budget a thrown one does";
"a maximum-delay delivery retires its slot, leaving no duplicate scheduled callback"; "a mode request issued into a broken
transport cannot lift the suspension"; "a read-only posture survives a disconnect and a reconnect"; and the disposal-during-
notification case listed under F-A05. The live lane's `transport-recovery` case now measures `suspendedWhileLost`,
`authorizationWhileLostRefused`, `stillSuspendedAfterRefusedAuthorization`, `editingResumedOnReconnect`,
`readOnlyAuthorizedWhileConnected` and `readOnlySurvivesReconnect`.

The production Blazor lifecycle bridge and public component integration remain **checkpoint B** responsibilities.

---

## 8. F-A07 — targeted evidence correction

Each of the directive's seven evidence requirements is now executed by the live lane, not asserted in prose.

1. **Actual transport envelope sizes at the default and minimum allowances.** The .NET side measures the message it actually
   sends: `Encoding.UTF8.GetByteCount(JsonSerializer.Serialize(args))` for every host→browser call, and
   `MeasureHostMessage(JsonSerializer.Serialize(new object?[] { transferId, index, text }))` for the exact chunk argument
   array. Figures are in §9.
2. **The .NET receiving side reconstructs the exported bytes.** `EngineInterop.razor` accumulates each export's chunks in
   arrival order per transfer, then reports the reassembled **byte count**, the **chunk count**, an **order check**, and a
   **digest recomputed from the received bytes** — a C# port of `browser/src/digest.ts`, cross-checked against the browser's
   own `digestOf` over 9 samples including astral pairs, combining marks and 70 000-character payloads (**9/9 match**). The
   host then **re-imports those received bytes** into a fresh instance (`e`, 4 KiB allowance) and reports whether the re-import
   was accepted and committed.
3. **A real editing-driven growth case.** `growth-load` loads a 7 184-byte document whose canonical export is **7 188 bytes**,
   inside the 8 192-byte ordinary bound. Real keystrokes are typed in the page. `growth-export` then measures the same document
   at **9 188 bytes** — past that bound.
4. **Atomic refusal and exact recovery.** The ordinary export refuses with `aggregateBytesExceeded` and hands out **zero**
   chunks (`count: 0`). Browser-local recovery returns **9 188 bytes** with digest `6c6c4f6d00c2dbe8`, equal to the host's own
   readback of the recovery export (`localRecoveryEqualsHostReadback: true`).
5. **Re-import support is reported only when justified by all applicable boundaries.** `ProductionEditor.reimportJustified(capture)`
   requires the byte gate **and** a usable chunk budget at the allowance in force **and** the derived chunk count within
   `maxTransferChunks`. The same answer is reported on every refusal path and by `recoverLocal()`, so a claim cannot appear on
   one path and disappear on another. An import byte-count check alone is no longer sufficient.
6. **A recovery-only acknowledgment cannot clear dirty state.** Measured live: `recoveryAcknowledgmentRefused: true` and
   `dirtyAfterRecoveryAcknowledgment: true`, alongside `dirtyStillTrue` after the recovery export.
7. **Browser-local recovery without an active host connection.** The lane disconnects the host before the local recovery leg
   (`recoveredWithHostDisconnected: true`), and the unit case "browser-local recovery works with no host connection at all"
   covers it without a transport at all.

   > **Corrected by the targeted closure (§24).** The host was not actually disconnected. `recoveredWithHostDisconnected` reports
   > the adapter's own `hostConnectionState()`, which the harness sets to `lost` before the leg. What the lane does prove is that
   > browser-local recovery produces the exact canonical bytes with **no host call** on that leg, and the unit case proves it with
   > no transport at all. A live circuit disconnection is a checkpoint B hosting-lifecycle behaviour and is not claimed here.

---

## 9. Live transport measurement

All figures are measured in the live Blazor host at the delivered tree. **Host→browser** is counted by the host's own
serializer; **browser→host** is counted by the browser's own encoder, which is the encoder that produced those bytes.
`hostOverAllowance` and `chunkHostEncodedOverAllowance` were **0** in every case.

| Live case | Allowance in force | Host→browser | Browser→host | Largest host chunk message |
|---|---|---|---|---|
| `transport-identity` | 65 536 | 2 msgs, max **454** B | 20 msgs, max **380** B | 454 B |
| `transport-unicode` | 4 096 | 17 msgs, max **28 765** B | 49 msgs, max **16 253** B | 28 765 B (8 chunks) |
| `transport-refusals` | 4 096 | 30 msgs, max **3 929** B | 91 msgs, max **4 009** B | 3 929 B |
| `transport-recovery` | 4 096 | 4 msgs, max **3 929** B | 21 msgs, max **4 009** B | 3 929 B |
| `growth-load` | 4 096 | 2 msgs, max **3 929** B | 14 msgs, max **3 852** B | 3 929 B |
| `growth-export` | 4 096 | 3 msgs, max **3 929** B | 12 msgs, max **4 008** B | 3 929 B |
| `transport-retirement` | 4 096 | 8 msgs, max **3 929** B | 38 msgs, max **4 009** B | 3 929 B |
| `workload-sparse30000` | 65 536 load / 4 096 re-import | 1 msg, max **30 401** B; 9 msgs, max **30 416** B | 11 msgs, max **30 329** B; 23 msgs, max **30 330** B | 30 416 B |
| `workload-sparse60000` | 65 536 load / 4 096 re-import | 1 msg, max **60 401** B; 17 msgs, max **60 416** B | 11 msgs, max **60 329** B; 31 msgs, max **60 330** B | 60 416 B |
| `workload-formatted30000` | 65 536 load / 4 096 re-import | 1 msg, max **45 069** B; 15 msgs, max **51 575** B | 11 msgs, max **41 920** B; 29 msgs, max **41 921** B | 51 575 B |
| `workload-formatted60000` | 65 536 load / 4 096 re-import | 2 msgs, max **65 369** B; 29 msgs, max **65 369** B | 14 msgs, max **55 701** B; 46 msgs, max **53 125** B | **65 369 B** ≤ 65 536 usable |

The formatted 60 000-character workload remains the case that sits closest to the single-message boundary: its largest host
chunk message is **65 369 bytes** inside the **65 536-byte** usable envelope, and its export runs in **two** chunks with a
maximum browser-side export message of **65 483 bytes**. The 4 KiB minimum is exercised by the same documents re-imported
through instance `e`: the same 78 613-byte payload arrives in **27** host messages with a maximum of **65 369 bytes** and
zero over-allowance.

> **Superseded by the targeted closure (§24).** The rows above mix the two allowances a case can pass through into one row and
> give one maximum per direction per case. The closure re-measures the same lane at three explicit levels — raw canonical bytes,
> serialized interop arguments and response records, and complete interop protocol message envelopes — with the maxima reported
> separately per direction **and** per allowance. The `65 483` browser-side export figure is not reproduced by the closure run,
> which measures that case's browser-direction maximum at the 65 536 allowance as **53 125 B** (serialized records) and **53 170 B
> (complete frames).

---

## 10. Canonical readback and host re-import

Every export the live lane performs is now read back **on the .NET receiving side**: the chunks are accumulated in arrival
order, the byte count and digest are recomputed from the received bytes, and both are compared against what the browser
reported. `orderOk` was **true** for every readback, `exportReadbacksMatch` was **true** for every case that produced one, and the
run read back **19** exports in total across the 14 live transport cases.

| Document | Canonical export | Chunks | Host digest of received bytes | Host re-import |
|---|---|---|---|---|
| sparse 30 000 | **30 189** B | 1 | `649d230e99becf55` | accepted, 8 chunks at 4 096, byte-identical |
| sparse 60 000 | **60 189** B | 1 | `9787536c48b05937` | accepted, 16 chunks at 4 096, byte-identical |
| formatted 30 000 | **39 388** B | 1 | `1e910be1a6548430` | accepted, 14 chunks at 4 096, byte-identical |
| formatted 60 000 | **78 613** B | **2** | `f6b0bbe9a82c885e` | accepted, 27 chunks at 4 096, byte-identical |
| unicode/escaping | **15 240** B | 8 | `777320bb26124d20` | accepted, 8 chunks at 4 096, byte-identical |
| recovery export | **12 188** B | 4 | `b05e463970fca354` | not re-imported — recovery-only, and the ordinary bound is 8 192 |
| growth recovery | **9 188** B | 3 | `6c6c4f6d00c2dbe8` | accepted, 3 chunks at 4 096, byte-identical |

The re-import leg deliberately targets a **fresh** instance (`e`) rather than the instance that produced the export: re-
importing into the instance already holding those exact bytes is refused as `identicalReplacement`, which is F-A01 working
as designed and would not be evidence of anything.

> **Superseded by the targeted closure (§24 and §25).** The closure run reads back **20** exports across **16** report objects
> rather than 19 across 14, because the identity case runs twice and each workload case reports its load and export legs apart.
> The digests and byte counts in the table above are reproduced unchanged by that run.

---

## 11. Artifact identities and production isolation

| Artifact | Identity at the delivered tree |
|---|---|
| Canonical engine | **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-identical to the reviewed baseline**; no canonical engine source changed |
| Shared browser artifact | **298 916 bytes**, SHA-256 `90d3b1505b59c3f53e4e9d16d07520d2c790231ff295f896c5f122523a89df8a` — **acquired from the generated output** |

> Superseded by the targeted closure: the shared browser artifact at the closure's delivered tree is **302 679 bytes**,
> SHA-256 `b8ad24997003a161340c7799a8cb006a0c42c4ef4ad3ec09f1396239a41b713c` (§26). The canonical engine identity is unchanged
> by both.

The re-acquired browser identity supersedes two earlier figures, both recorded in `tools/verify-production-isolation.mjs`
rather than silently replaced: **291 021 bytes** / `ba4af1da95514b341a34076f9bd0e5c5a5b75509dd7adb53bf1d2cc0cb1cabab` (the
WE-M1.6-A delivery) and **298 807 bytes** / `8e457fc26aff30fb29b42043cd85acd0e0c4e2b2c8c04d83661fe95c86c088b4` (measured
mid-R1, before the end-of-stream probe correction).

The live lane asserts served-asset identity for all three assets before running: the engine at 424 678 characters with the
pinned digest, the verification harness, and the shared browser artifact at 298 914 characters with the pinned digest — each
**identical to the bundle built this run**.

`npm run test:production-isolation` is **green** at the delivered tree: the default production publication serves the pinned
engine and shared browser artifacts byte for byte, excludes the Playground, its routes and the verification harness, and the
served and published HTML carries **none** of the 26 development control identities or labels.

---

## 12. Contract clarifications recorded by this corrective

The findings below were **already required** by the accepted HostIntegrationContract; the implementation did not honour them.
Where a finding pins a normative statement the contract had left implicit, it is recorded in **§12** of
`milestones/WE-M1.6-HostIntegrationContract.md` and as **amendment 14** of **ADR-014**, in the house amend-in-place style —
superseded positions are preserved rather than deleted.

| # | Clarification |
|---|---|
| 1 | A replacement of a document that is in force must **name** the state it replaces; a null or empty token is an unqualified request, not an absence of expectation (**F-A01**) |
| 2 | The identical-replacement refusal runs **ahead of** the discard refusal, so a no-op is never reported as an unauthorized loss (**F-A01**) |
| 3 | Dirty — not "unexported" — is the protected condition, and it already covers exported-but-never-persisted work (**F-A01**) |
| 4 | The per-message transfer bound is measured against the **serialized message in the direction that carries it**, on the receiving leg as well as the sending leg (**F-A02**) |
| 5 | An export is complete only when the receiver has obtained **every chunk in order**; the accepted end-of-stream probe is not a delivery fault (**F-A03**) |
| 6 | A **recovery-only** export cannot be acknowledged as ordinary persistence, and a saved-state acknowledgment cannot move the persisted token backwards (**F-A03**) |
| 7 | Operation identity is a **bounded arithmetic namespace** distinguishing retained, retired and never-minted, and a terminal outcome is immutable (**F-A04**) |
| 8 | A **declined** disposal neither closes the adapter nor releases its root claim (**F-A05**) |
| 9 | A host authorization issued while the connection is unavailable does **not** take effect, then or on reconnection (**F-A06**) |
| 10 | A re-import claim is justified only by the byte gate, the budget in force **and** the chunk count within `maxTransferChunks` (**F-A07**) |

---

## 13. Test counts and CI identity

At the delivered tree:

| Suite | Count |
|---|---|
| `npm run typecheck` | clean |
| `npm run test:unit` | **3 350** tests across **135** files — **49** new cases over the 3 301 baseline, all inside the four WE-M1.6-A test files |

> Superseded by the targeted closure (§25): **3 374** tests across **136** files at the closure's delivered tree.
| `npm run test:playground` | **254** Chromium Playground tests (inherited gate, unchanged) |
| `npm run test:e2e` | **4** engine browser smoke tests (inherited gate, unchanged) |
| `npm run test:blazor` | **20** live Blazor lane tests — 2 interop smoke, 7 engine transaction, **11** transport cases — with blocking served-asset identity assertions for the engine, the harness and the browser artifact |
| `dotnet build WebEditor.slnx -p:WebEditorDevTooling=true` | succeeded, 0 errors, 0 warnings |
| `dotnet test WebEditor.slnx` | **130** .NET tests |
| `npm run test:production-isolation` | green, with the re-acquired browser pin |

New cases by file: `m16-a-transfer.test.ts` **47** (was 40), `m16-a-adapter.test.ts` **64** (was 29), `m16-a-recovery.test.ts`
**14** (was 10), `m16-a-identity.test.ts` **18** (was 15). The live lane grew from 19 to **20** tests: the new case is
"a document that grows past the ordinary export bound by editing refuses atomically and recovers exactly", and the existing
transport cases were strengthened rather than replaced.

All inherited regression gates from WE-M1.6-A, WE-M1.6-CP0-R1 and the targeted closure are retained. Two existing tests were
**corrected** because they exercised a path F-A01 and F-A03 close: a load helper now supplies the expected change token by
default, and the recovery test delivers every chunk before `exportEnd()`. No gate was weakened, and no allowance was widened.

---

## 14. Reconciliation of the WE-M1.6-A completion record

The following claims in `milestones/WE-M1.6-A-Completion.md` exceeded the evidence that checkpoint actually produced. They
are reconciled here and annotated in place in that record; the original text is preserved rather than deleted.

| § | Claim | What the evidence actually showed | Where R1 closes it |
|---|---|---|---|
| 11 | Workload re-imports were "byte-identical, digest match" | The comparison was browser-side: one instance exported and another imported, and the **host never reconstructed the bytes it received** | §10 — .NET readback with an order check, byte count and recomputed digest, then a host-driven re-import |
| 12 | `reimportSupported = true`, "derived from the measured bytes against that host's own import allowance" | A byte-count check alone; the budget in force and the chunk count were not part of the claim | §8 item 5 — `reimportJustified()` requires all three |
| 12 | An ordinary export "refused … and handed out no bytes", and a recovery export "succeeded: 4 chunks" | The lane treated the export as complete without retrieving its chunks, so "succeeded" described a call, not a delivery | §4 — `exportEnd()` verifies complete ordered delivery; the lane retrieves every chunk |
| 12 | `recoverLocal()` proved the browser-local path "without any host connection" | The lane did not disconnect the host for that leg | §8 item 7 — `recoveredWithHostDisconnected: true`, plus a unit case with no transport at all |
| 13 | "at most one callback in flight" | Recorded as a requirement; the implementation did not enforce it against an asynchronous or rejecting listener | §7 — `notificationOutstanding()`, thenable completion, rejection into the failure budget |
| 10 | The `transport-refusals` code list | Did not include the replacement or discard refusals, because neither was reachable | §2 — `replacementUnauthorized` and `discardUnauthorized` are now reported by the live case |
| 14 | "3 301 tests across 135 files" and a 19-test live lane | Superseded by this corrective | §13 — 3 350 tests, 20 live tests |

Nothing in the WE-M1.6-A record was found to be **wrong about the engine or the canonical model**: the canonical engine
artifact, the canonical preservation gates, the Playground behaviour and the production isolation results all stand.

---

## 15. Changed files

**Shared browser layer (6):** `browser/src/codes.ts`, `identity.ts`, `session.ts`, `transfer.ts`, `adapter.ts`, `index.ts`.

**Shared browser tests (4):** `browser/tests/m16-a-transfer.test.ts`, `m16-a-adapter.test.ts`, `m16-a-recovery.test.ts`,
`m16-a-identity.test.ts`.

**Live verification lane (4):** `WebEditor/Components/EngineInterop.razor`, `WebEditor/wwwroot/js/engine-interop/verification.mjs`,
`WebEditor/EditorEngine/e2e/blazor/transport.spec.ts`, `WebEditor.Tests/EngineInteropTests.cs`.

**Gate (1):** `WebEditor/EditorEngine/tools/verify-production-isolation.mjs` — the re-acquired browser pin.

**Documents (10):** `milestones/WE-M1.6-A-R1-Directive.md` and `milestones/WE-M1.6-A-R1-Completion.md` (new);
`ROADMAP.md`, `migration-log-v2.md`, `milestones/WE-M1.6-ArchitecturePlan.md`, `milestones/WE-M1.6-ImplementationPlan.md`,
`milestones/WE-M1.6-VerificationPlan.md`, `milestones/WE-M1.6-HostIntegrationContract.md`, `adr/ADR-014-ProductionEditorComponentAndHostIntegration.md`
(amended in place, not replaced) and `milestones/WE-M1.6-A-Completion.md` (annotated in place). `architecture.md` is **not**
changed — it carries no WE-M1.6 content.

No canonical engine source file is among the changed files.

---

## 16. Governance boundary

| Area | Status |
|---|---|
| Public Blazor host API surface (`ExportAsync`, `ImportAsync`, `DocumentRecovery`, `EditorDocument`) | **checkpoint B** — unchanged here |
| Razor Class Library component, the production reference route, the toolbar | **checkpoint B** — not introduced |
| Backend persistence orchestration and the host-side save transaction | **checkpoint B** — the browser-local contract is closed, the host half is not built |
| DJSON v1 compatibility, IME correction, pagination, large-document optimization | **out of scope** — untouched |
| Canonical engine source | **forbidden** — untouched, artifact identity unchanged |
| SignalR and every accepted allowance | **unchanged** — nothing was widened |
| SEC-08 | **Open** |
| TD-72, TD-73, TD-74 | **unchanged** |
| Checkpoints B, C, D | **remain unauthorized** |

---

## 17. Delivered head and CI record

| Item | Value |
|---|---|
| Delivered head | `7361e58d1522240c9d833616d627fefb1940bc26` |
| Branch | `master` |
| Linux CI run | **218** (`53269490371`) — **successful**, first attempt, `ubuntu-24.04` |
| Engine job | `164966527062` |
| Host job | `164967008080` |

The engine job succeeds through strict typecheck, the engine build publishing the Blazor asset, upstream fixture provenance,
the **3 350**-case Vitest unit suite across **135** files, the Playwright browser smoke tests and the live Blazor host
interop lane. The host job succeeds through the .NET build and publish with the development tooling enabled, the **130**
.NET tests, the **254** Chromium Playground browser integration tests and Default-production isolation.

Every gate in §13 was executed by that run, and the same gates were run locally at the delivered tree with the same results.

---

## 18. Residual limitations

| # | Limitation | Why it remains |
|---|---|---|
| 1 | The replacement contract is enforced at the **browser-local** commit boundary only | The public Blazor host API that would carry a token and a discard authorization is checkpoint B |
| 2 | Host-side persistence is not orchestrated | Checkpoint B; the browser side now refuses to be lied to about it |
| 3 | The live lane measures the **Blazor Server WebSocket** envelope, not a hosted SignalR deployment | The verification host is the accepted live surface; a hosted deployment is checkpoint B |
| 4 | The .NET readback digest is a **port** of the browser digest algorithm, cross-checked against the browser implementation over astral, combining-mark and 70 000-character inputs rather than by a shared specification test | A shared digest conformance suite is checkpoint B scope |
| 5 | The F-A04 stress regression exercises the ledger directly; the live lane does not mint 4 000 operations | The lane's own operation count is bounded by its scenario count |
| 6 | The growth case crosses the boundary by **editing**, not by host-driven import growth | Host-driven growth across the boundary is a checkpoint B import path |

---

## 19. Submission

WE-M1.6-A-R1 is submitted for **Project Lead architectural review**.

This corrective does **not** declare final architectural acceptance of WE-M1.6-A, and **WE-M1.6-B has not begun**.

---
---

# Part 2 — WE-M1.6-A-R1 targeted architectural closure

**Directive:** WE-M1.6-A-R1 targeted architectural closure, conditions **C01**–**C04**
**Date:** 2027-01-08
**Status:** **delivered and submitted for final Project Lead architectural review.** Not accepted on this repository's behalf.

---

## 20. Closure disposition

**WE-M1.6-A-R1** is **conditionally accepted**. The production adapter architecture, shared browser ownership, production asset
publication, the encoded chunk receiver checks, the bounded identity namespace, the root-ownership correction, the asynchronous
notification implementation and the representative workload verification are **approved**.

| Reviewed item | Identity |
|---|---|
| Implementation revision | `7361e58d1522240c9d833616d627fefb1940bc26` |
| Reviewed HEAD | `a4470fe5f37903d344062c86b56bdabc94e2e57a` |
| Independently verified Linux CI | run **219**, `53270412313`, successful |
| Canonical engine artifact | **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **unchanged** |

Only the four conditions above were authorised. No general A-R2 milestone was opened, **CP0 was not reopened**, and checkpoint
**B** remains unauthorized pending final acceptance.

---

## 21. C01 — intentional replacement semantics

**Condition.** The digest of the *originally loaded payload* was being used as evidence that the *current edited document* is
identical to the incoming document. That is not the same fact: a document the person had since edited still looked unchanged,
so an intentional reload of the original payload was refused as a no-op.

**Correction.** `session.ts` `openLocked()` now decides "is this the document already in force?" from two facts, **neither
cached across commits**:

| Fact | What it proves | How it is established |
|---|---|---|
| The incoming payload is byte-for-byte the payload that **established** this document, **and** nothing has been committed against that document since it arrived | the accidental duplicate request | `digestOf(input)` against `documentDigest`, gated on `!safety.editedSinceLoad` |
| The incoming payload is the **canonical serialization of the document now in force** | the actual no-op replacement, including bytes that came back from an export of the document already on screen | `digestOf(input)` against `canonicalOfDocumentInForce()` |

Where neither can be established — a document this layer cannot serialize — the boundary **declines to claim identity** and the
discard gate decides. `canonicalOfDocumentInForce()` is called at the replacement boundary only: nothing is serialized or digested
per keystroke, and it is deliberately separate from `exportCanonical` because it is an internal comparison that records no findings
and credits no export.

The scenario the condition requires now succeeds: a new empty document is created, valid canonical editing is performed, New
Document is requested with the **current** expected token and **explicit discard authorization**, and a new empty document is
established through the accepted replacement boundary.

**Preservation.** A stale request, and a current token without the discard declaration, still preserve the document and its
history. Measured live in `transport-refusals`: the sequence ends `staleExpectedToken` then `identicalReplacement`, with
`documentStillInForce: true`, `tokenAfterRefusals: we-i1-2` and `tokenEqualsLastCommit: true`. Intentional reloading of the
original payload after editing is covered by the case "an edited document may be reloaded from the payload it was originally
loaded from".

**Regression evidence.** 8 cases in `m16-a-closure.test.ts` under `C01: intentional replacement against the current change
token`: an edited empty document is replaced by a new empty document when authorized; an edited document may be reloaded from
the payload it was originally loaded from; a replacement identical to the document in force is refused as a no-op; an unedited
document reloaded from its own payload stays refused; a stale token preserves the edited document and its history; an authorized
token without discard authorization preserves the edited document; the adapter refuses to re-import the canonical bytes of the
document in force; the adapter accepts an intentional reload with the current token and discard.

---

## 22. C02 — persistence acknowledgment qualification

**Condition.** A current change token alone was sufficient to acknowledge an edited document whose ordinary export failed, was
incomplete or was cancelled.

**Correction.** `identity.ts` `DocumentSafetyState` now keeps three facts a bare token cannot fake:

| Field | Set by | Read by |
|---|---|---|
| `loaded`, `editedSinceLoad` | `noteCommit(token, kind)` — `kind === 'replaced'` establishes them, `'commit'` and `'restored'` set `editedSinceLoad` | `notePersist` |
| `ordinaryExported`, `ordinaryExportBytes`, `ordinaryExportDigest` | `noteExport(token, recoveryOnly = false, bytes, digest)` — a recovery-only capture never touches them | `notePersist` |
| `receiverBytes`, `receiverDigest` | the receiver's own measurement of the bytes it obtained | `notePersist` |

`notePersist` accepts in exactly two situations:

1. **Initial-loaded-document attestation** — `token.value === loaded.value && !editedSinceLoad`. The host is reporting its own
   storage of a document it handed this browser. This is the separately defined branch and needs no export.
2. **Qualified acknowledgment** — otherwise `ordinaryExported.value === token.value` **and**, where the receiver reported figures,
   `receiverBytes === ordinaryExportBytes` and `receiverDigest === ordinaryExportDigest`.

No ordinary export, an incomplete one, a cancelled one, one refused by the configured bound, a receiver figure mismatch, or a
recovery-only export leaves the state dirty. An older acknowledgment still cannot move a newer state backwards: the revision
check runs ahead of both branches.

**Receiver-qualified completion in the live lane.** `EngineInterop.razor` selects the export leg to acknowledge only from a
readback that reassembled **in order**, whose recomputed byte count and digest **agree with what the browser claimed**, that the
browser declared complete (`terminalOk`), that was **not** recovery-only, and whose state was **edited since load**. It then
sends the acknowledgment carrying **its own** measured byte count and digest — and first sends the same acknowledgment with
deliberately wrong figures as a negative control.

Measured live at the delivered tree, in all four workload export cases:

| Case | Acknowledged export | Bytes | Host digest | Corrupt control | Dirty transition |
|---|---|---|---|---|---|
| `workload-sparse30000-export` | `i1-export3` | **30 189** B | `649d230e99becf55` | refused, kept dirty | `dirtyBefore: true` → `dirty: false` |
| `workload-sparse60000-export` | `i1-export3` | **60 189** B | `9787536c48b05937` | refused, kept dirty | `dirtyBefore: true` → `dirty: false` |
| `workload-formatted30000-export` | `i1-export3` | **39 388** B | `1e910be1a6548430` | refused, kept dirty | `dirtyBefore: true` → `dirty: false` |
| `workload-formatted60000-export` | `i1-export3` | **78 613** B (2 chunks) | `f6b0bbe9a82c885e` | refused, kept dirty | `dirtyBefore: true` → `dirty: false` |

`persistenceAckSent: false` — the rule refusing, not an unattempted call — in the other **12** report objects, including
`transport-recovery` (whose only readback is recovery-only, `b05e463970fca354` at 12 188 B) and `growth-export` (recovery-only
`6c6c4f6d00c2dbe8` at 9 188 B with `editedSinceLoad: true`), and in every load-only case.

**The attestation leg is measured separately**, so the two branches are never read as one claim: `attestationAckSent: true` and
`attestationAckOk: true` in **12** of the 16 report objects — `transport-identity` ×2, `transport-unicode`, `growth-load` and all
eight workload cases — each aimed at a readback that was validated, complete, not recovery-only and whose state was **not** edited
since load; and `attestationAckSent: false` in `transport-refusals`, `transport-recovery`, `growth-export` and `transport-retirement`.

**Regression evidence.** 9 cases under `C02: persistence acknowledgment qualification`: editing alone leaves nothing that can
be acknowledged; an ordinary export that never finished its chunks cannot be acknowledged; a cancelled ordinary export cannot
be acknowledged; an ordinary export refused by the configured bound cannot be acknowledged; a receiver report that disagrees with
the exported bytes is refused; a completed ordinary export qualifies the acknowledgment; the initial loaded document may be
acknowledged with no export at all; an older acknowledgment arriving after further editing does not clear the newer state; a
recovery-only export never qualifies as persistence.

---

## 23. C03 — terminal transfer cleanup and receipts

**Correction.**

- **A terminally refused transfer releases both its buffers and its ownership.** `adapter.ts` clears `activeImport` and
  `activeImportOperation` at the moment the import retires. An earlier revision kept the emptied import in the active slot, so
  the host had to send a redundant cancel or commit before it could start the next transfer. Measured live in `transport-refusals`:
  `chunkOutOfOrder` → `transferRetired` → the **next** `loadBegin` is accepted, with no cleanup step in between.
- **Bounded terminal receipts.** `ProductionEditor.terminalTransfers` is one small record per transfer inside a window the size
  of the reviewed receipt allowance (**64**), plus two scalars. A late step against a recorded identity is answered `transferRetired`
  naming the code that ended it; an identity that has aged out of the window is answered `transferUnknown`, which is the same
  honesty the operation ledger applies to a retired receipt. `transferReceiptAccounting()` publishes `retained`, `window`, `retired`,
  `mintedUpTo` and `retainedFrom` as scalars a regression can assert against.
- **Definite refusals finalize the receipt**, including an unavailable chunk budget at both `loadBegin` and `beginExport`.
- **Extra and duplicate chunks after the declared payload is whole retire the transfer.** `transfer.ts` `accept()` in the `complete`
  phase returns `chunkDuplicate` for an index already taken and `chunkCountExceeded` otherwise; either retires the transfer, so no
  later step can acknowledge an invalid transfer as a successful publication.
- **A cancellation is not a definite refusal** this browser established about the payload, so it produces no terminal receipt: the
  honest answer about a cancelled identity is `transferUnknown` for `loadChunk`, `loadCommit` and `exportEnd` alike.
- **Terminal outcomes remain immutable** — the ledger refuses to rewrite a finalized receipt, and the terminal transfer record is
  written once (`recordTerminalTransfer` returns early on a repeat).

**Stress regression.** "the terminal receipts stay bounded however many transfers the session runs" mints **400** transfers against
the **64**-receipt window and asserts `retained === 64`, `retired === 336`, `mintedUpTo === 400` and `retainedFrom === 337`; the
oldest identity answers `transferUnknown`, the newest `transferRetired`, and the operation ledger beside it stays within 64.

**Honest limitation.** The `budgetUnavailable` branch is not reachable through any host configuration this contract permits — the
resolver clamps the response allowance up to the reviewed 4 KiB floor, far above the envelope's own overhead — so its receipt
finalization is written and unit-asserted but not exercised end-to-end.

---

## 24. C04 — transport evidence and documentation reconciliation

**Three measurement levels, reported apart from one another.**

| Level | What it measures | Measured by |
|---|---|---|
| 1 | Raw canonical **UTF-8 bytes** of the document | `declaredBytes`, `exportedBytes`, and the host's own reassembled byte count |
| 2 | Serialized interop **arguments** (host→browser) and **response records** (browser→host) | `MeasureHostMessage` on the host's own `JsonSerializer` output; `wireRecord` on the browser's own encoder |
| 3 | **Complete applicable interop protocol message envelopes** | `wwwroot/js/engine-interop/wire-recorder.js` — a development-only classic script that records the byte length of every frame the page's transport actually framed, stamped with the allowance in force at that moment |

The two encoders escape differently — System.Text.Json expands `/`, `+` and every non-ASCII code point, the browser's transport
encoder leaves most of them alone — so each direction is counted by the encoder that **produced** it. Re-encoding the other side's
bytes would charge bytes the wire never carried.

**Level 3 maxima, per direction and per allowance** (every bucket reports `overAllowance: 0`):

| Allowance | Host→browser frame max | Browser→host frame max | Headroom |
|---|---|---|---|
| **4 096** (minimum) | **3 980** B | **4 053** B | 116 B / **43 B** |
| **65 536** (default) | **65 420** B | **55 745** B | 116 B / 9 791 B |

**Level 2 maxima, per direction and per allowance:**

| Allowance | Host→browser max | Browser→host max |
|---|---|---|
| **4 096** | **3 930** B | **4 009** B |
| **65 536** | **65 369** B | **60 330** B |

The protocol's own framing adds **44–51 B** on top of level 2 depending on direction, and the tightest margin anywhere in the
lane is **43 B** in the browser direction at the 4 KiB minimum. **The complete applicable envelope fits inside the project's
per-message allowance at both allowances; no limit was widened.** Per-case maxima are printed by the lane itself for every case
(`[wire-frames]` and `[transport-envelope] … allowance=… messages=… maxBytes=…`), so a maximum reached at the 64 KiB default is
never attributed to a transfer that ran at the 4 KiB minimum.

**Preserved unchanged** from the round-1 delivery: the .NET-side export reconstruction with order, byte-count and digest
verification; the host-driven re-import of the received bytes; and the editing-driven growth case that starts inside the ordinary
export boundary and crosses it. The four required 30 000- and 60 000-character sparse and formatted workload successes all remain
green, with host digests `649d230e99becf55`, `9787536c48b05937`, `1e910be1a6548430` and `f6b0bbe9a82c885e`.

**Reconciled claims.**

| Claim | What the evidence actually shows |
|---|---|
| §9's per-case rows mixing "65 536 load / 4 096 re-import" | Superseded — §24 reports each allowance's own maximum, per direction |
| §9's "maximum browser-side export message of **65 483** bytes" | Not reproduced by the closure run, which measures that case's browser-direction maximum at the 65 536 allowance as **53 125 B** serialized (level 2) and **53 170 B** as a complete envelope (level 3); the lane's overall browser-direction maxima at that allowance are **60 330 B** and **55 745 B** |
| §10's "19 exports … across the 14 live transport cases" | The closure run reads back **21** exports across **16** report objects; the digests and byte counts are unchanged |
| §8 item 7's "the lane **disconnects the host** before the local recovery leg" | **Overstated.** `recoveredWithHostDisconnected` reports the adapter's own `hostConnectionState()`, which the harness sets to `lost` before the leg. What is proven is that browser-local recovery returns the exact canonical bytes with **no host call** on that leg, and the unit case proves it with no transport at all. A live circuit disconnection is a checkpoint B hosting-lifecycle behaviour and is **not** claimed |
| `frameTransport: "websocket+webtransport"` | Renamed `websocket+webtransport-available`: Chromium merely exposes the WebTransport constructor; the non-zero WebSocket frame counts are what prove the WebSocket carried this traffic |

**Re-import justification** remains gated on all three boundaries — the byte gate, a usable chunk budget at the allowance in force,
and the derived chunk count within `maxTransferChunks` — and an import byte-count check alone remains insufficient.

---

## 25. Closure test counts and CI identity

At the closure's delivered tree:

| Suite | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run test:unit` | **3 374** tests across **136** files — **24** new cases over the 3 350 baseline, all in `m16-a-closure.test.ts` |
| `npm run test:playground` | **254** Chromium Playground tests (inherited gate, unchanged) |
| `npm run test:e2e` | **4** engine browser smoke tests (inherited gate, unchanged) |
| `npm run test:blazor` | **20** live Blazor lane tests — 2 interop smoke, 7 engine transaction, **11** transport cases |
| `dotnet build WebEditor.slnx -p:WebEditorDevTooling=true` | succeeded |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130** .NET tests |
| `npm run test:production-isolation` | green, with the re-acquired browser pin |

New cases by file: `m16-a-closure.test.ts` **24** (new file) — **C01 8**, **C02 9**, **C03 7**. The live lane remains at **20**
tests; its transport cases were strengthened rather than replaced, and the existing gates from WE-M1.6-A, WE-M1.6-CP0-R1 and the
targeted closure are all retained.

---

## 26. Closure artifact identities and production isolation

| Artifact | Identity at the closure's delivered tree |
|---|---|
| Canonical engine | **424 678 bytes**, SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — byte-identical to the reviewed baseline; no canonical engine source changed |
| Shared browser artifact | **302 679 bytes**, SHA-256 `b8ad24997003a161340c7799a8cb006a0c42c4ef4ad3ec09f1396239a41b713c` — acquired from the generated output, superseding the 298 916-byte figure in §11 |

`wwwroot/js/engine-interop/wire-recorder.js` is pinned **development-only** in `verify-production-isolation.mjs` (`EXCLUDED_ASSETS`
and `EXCLUDED_URLS`): it is served to the verification page and is absent from the default production publication, which the
isolation gate asserts alongside the Playground, its routes, the verification harness and the 26 development control identities.

---

## 27. Closure governance boundary

| Area | Status |
|---|---|
| Public Blazor host API surface and backend persistence orchestration | **checkpoint B** — unchanged here; the browser-local contract is closed, the host half is not built |
| Razor Class Library component, production reference route, toolbar | **checkpoint B** — not introduced |
| Canonical engine source | **forbidden** — untouched, artifact identity unchanged |
| SignalR and every accepted allowance | **unchanged** — nothing was widened |
| New editor features, performance optimization, DJSON v1, IME, pagination | **out of scope** — untouched |
| SEC-08 | **Open** |
| TD-72, TD-73, TD-74 | **unchanged** |
| Checkpoints B, C, D | **remain unauthorized** |

---

## 28. Closure residual limitations

| # | Limitation | Why it remains |
|---|---|---|
| 1 | The live lane's disconnection leg is a **harness-driven connection state**, not a real circuit loss | The production hosting lifecycle bridge is checkpoint B; the browser-local recovery proof does not depend on it |
| 2 | `budgetUnavailable` receipt finalization is not exercised end-to-end | No host configuration this contract permits can produce an unavailable chunk budget |
| 3 | The .NET readback digest remains a **port** of the browser digest algorithm, cross-checked over astral, combining-mark and 70 000-character inputs | A shared digest conformance suite is checkpoint B scope |
| 4 | The C03 stress regression exercises the adapter directly; the live lane mints far fewer transfers | The lane's operation count is bounded by its scenario count |
| 5 | The growth case crosses the boundary by **editing**, not by host-driven import growth | Host-driven growth across the boundary is a checkpoint B import path |

---

## 29. Closure delivered head and CI record

| Item | Value |
|---|---|
| Closure commit | `e8ef5ee621b4611073c11e43e731ee99bdda1081` — pushed to `master` |
| Linux CI | run **220** (`53285962823`), **successful**, first attempt, `ubuntu-24.04` |
| Engine job | `165019373315` — strict typecheck, engine build publishing the Blazor asset, upstream fixture provenance, the **3 374**-case Vitest unit suite across **136** files, Playwright browser smoke tests, live Blazor host interop lane |
| Host job | `165019900443` — .NET build and publish with the development tooling, **130** .NET tests, **254** Chromium Playground browser integration tests, Default-production isolation |

The governance reconciliation — this record's closure sections, `ROADMAP.md` 1.85 → 1.86, `migration-log-v2.md` 1.99 → 1.100
and **ADR-014** amendment **15** — is delivered in the following commit, which is itself CI-verified.

---

## 30. Submission

WE-M1.6-A-R1's four targeted closure conditions are submitted for **final Project Lead architectural review**.

This closure does **not** declare final architectural acceptance of WE-M1.6-A, and **WE-M1.6-B has not begun**.
