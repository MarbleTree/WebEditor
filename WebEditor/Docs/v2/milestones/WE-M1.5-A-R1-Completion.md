# WE-M1.5-A-R1 — History invariant and ownership closure: completion record

**Directive:** WE-M1.5-A-R1, received 2026-12-27 against the WE-M1.5-A delivery head `2877bd80585a2b63e185f876504cef53bfb01636`,
authorization **authorized**, together with the **final targeted closure** of the same checkpoint received 2026-12-28 against
the R1 delivery head `d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938`. The directive states plainly that this is a **targeted
correction checkpoint, not a redesign**, and the closure states plainly that it completes four named corrections **without
introducing another architectural redesign**.
**Disposition at this head:** **implemented and verified locally and on Linux CI; submitted for architectural review.**
Implementation completion, architectural acceptance and verification closure remain distinct: this record claims the first
and neither of the others.
**Date:** 2026-12-28

## 0. What this checkpoint is

WE-M1.5-A put a bounded immutable snapshot history at `src/history/` and proved its architecture. The review that followed
found the architecture sound and the **enforcement around it** incomplete: three of the layer's promised properties were
properties of a well-behaved caller rather than of the code. This checkpoint closes those properties at the boundary and
adds the regression coverage that pins them. It changes no architectural choice: one entry kind, engine-owned snapshots
reused rather than copied, three named allowances, hybrid history still deferred and unimplemented.

The layer remains **DOM-independent and engine-side**. It never reads the projection, never reconstructs a selection from
geometry, and never makes the DOM a document source (AD-H01, obeyed rather than claimed).

## 1. Work packages

| WP | Deliverable | Where |
|---|---|---|
| **WP1** | All three allowances enforced across undo, redo and any retained pending group, with the figures published for the state each operation leaves behind; unique-snapshot accounting that includes the active snapshot when a retained group names it and excludes an active-only document entirely; a failed payload measurement never treated as zero cost; forward edits preserved under retention pressure; truncation and unavailable history observable. | `src/history/history.ts` (`#enforceBudgets`, `#measure`, `#fits`, `#acquire`, `activate`, `retention`), `src/history/types.ts` (`unmeasurableSnapshots`), `tests/m15-a-r1-ownership.test.ts`, `tests/m15-a-retention.test.ts` |
| **WP2** | A fresh engine-owned snapshot identity for every successful undo and redo; historical snapshots preserved unmodified; historical state identity separated from active snapshot identity; historical selections validated and re-bound to the newly activated snapshot; immutable published activation records; activation guards required for recording, undo and redo; no fabricated transaction mappings. | `src/history/history.ts` (`#prepareRestoration`, `#rebindSelection`, `#adopt`, `undo`, `redo`), `src/history/types.ts` (`HistoryActivation.stateId`) |
| **WP3** | Mappings verified through the existing `isOwnedMapping()` ownership API; transaction status, command count, origin identity and result identity verified; before/after selections validated against their corresponding snapshots **at record time**; retained selection data defensively copied and frozen; absent distinguished from invalid; invalid metadata unable to poison the chain or desynchronise it from an accepted forward edit. | `src/history/history.ts` (`#captureTransaction`, `#captureSelection`, `#captureEndpoint`), `src/history/types.ts` (`SELECTION_ADMISSION`, `HistoryRecordResult.beforeSelectionStatus`/`afterSelectionStatus`) |
| **WP4** | Zero-net history groups removed by canonical content equivalence; redo invalidation preserved when a real forward edit occurs; undo and redo never reporting success when content did not change; an explicit group-closing operation that mutates no document and records no entry; the bounded grouping policy preserved unchanged. | `src/history/history.ts` (`closeGroup`, `#prepareRestoration`'s short-circuit), `src/history/types.ts` (`HISTORY_STATUS.noChange`/`closed`/`noGroup`, `HistoryCloseResult`, `zeroNetGroupsRemoved`) |
| **WP5** | The listed regression coverage, and the retention measurement rerun at 30 000 and 60 000 characters in sparse and heavily formatted shapes, committed under `verification/WE-M1.5-A-R1/`, with no machine-dependent performance threshold in CI. | `tests/m15-a-r1-ownership.test.ts`, `tools/measure-m1-5-snapshot-retention.mjs`, `verification/WE-M1.5-A-R1/` |

## 2. The delivered surface

One method and one result type are added to the history instance; the four module-level engine exports
(`createHistory`, `isOwnedHistory`, `evaluateGrouping`, `normalizeGroupingPolicy`) are unchanged, and no new module-level
export is introduced.

| Addition | Purpose |
|---|---|
| `closeGroup()` → `HistoryCloseResult` | The explicit group boundary the directive asks for. It mutates no document, records no entry and moves no branch; it ends the open group and, if that group's before and after states are canonically equal, removes it and reports `zeroNetGroupRemoved`. A second close reports `no-group`; a close on a disposed history reports `disposed`. |
| `SELECTION_ADMISSION` | `stored` / `absent` / `rejected`, published per side on every `recordTransaction` result, so a caller can tell that it supplied nothing from the case where it supplied something the engine could not resolve. |
| `HistoryActivation.stateId` | The historical state a restoration reproduced, deliberately distinct from `snapshotId`, the active snapshot the session now holds. |
| `HistoryRetention.unmeasurableSnapshots` | How many retained snapshots the engine's own canonical writer refused. Any non-zero count leaves the history over budget. |
| `HistoryRetention.zeroNetGroupsRemoved` | How many groups were removed for canonical equivalence — reported apart from `retiredGroups`, because it is not pressure from a limit. |
| `HISTORY_STATUS.noChange` / `closed` / `noGroup`, `HISTORY_CODE.restoreFailed` | The outcomes the correction makes distinguishable: a restoration that would reproduce text the session already holds, a group boundary that was taken, a close with nothing open, and a restoration that failed and changed nothing. |

### 2.1 Interpretation the review should know about

* **Activation guards were optional at the first R1 head and are mandatory from the closure.** `undo(null)` / `redo(null)` and
  `recordTransaction(..., { expectedActivation: null })` were legal and merely checked when supplied; **C01 supersedes that**
  — see §9.1. The wording below describes the first R1 head and is retained so the review can see what changed.
* **The active snapshot is charged when a retained group names it.** This is the direct consequence of "count each unique
  snapshot referenced by retained history once, including an active snapshot if it is referenced by a retained group". The
  paired rule — an active-only document with no retained reference is charged not at all — is what keeps the node and
  payload allowances from becoming the artificial document size limit the directive forbids. The practical effect is that
  the tightest usable node allowance is two states, and the tests that previously used one state's node count now make the
  newest group itself unretainable, which is the correct reading.
* **Selection admission happens at record time, not at undo time.** An invalid selection is refused where it enters the
  layer, so the undo-time selection check that WE-M1.5-A relied on is now a defensive guard rather than the primary line of
  defence. A stored selection that validated at record time re-resolves against the re-published snapshot, so undo of a
  recorded selection no longer depends on the historical snapshot still being addressable.
* **`closeGroup()` was the only trigger for zero-net removal at the first R1 head; the closure widens it to every finalisation**
  (§9.4). Groups are still not eagerly closed when a new one starts, because that would break the `pendingGroup` and
  `boundary: 'pending'` semantics the A checkpoint published and tested.
* **Restoration re-qualifies selection coordinates; it does not map positions.** A stored endpoint is rebuilt as
  `fresh.snapshotAddress(container.path)` and then proved against the fresh snapshot with `getSelectionRange`. No forward
  or inverse position mapping is fabricated, as ADR-013 and contract §5 both require.
* **Ownership of a supplied snapshot is proved through `resolveAddressQuery(..., null)`, not by widening the public
  `Snapshot` surface.** The public interface does not expose the internal ownership probe; the query's `mismatch` status is
  the rejection signal, and everything else is left to `getSelectionRange`. This keeps the public API audit and the bundle
  digest honest rather than adding a method for the history layer's convenience.

## 3. Regression coverage

`tests/m15-a-r1-ownership.test.ts` — **34 cases** in six groups: large↔small document transitions and oversized entries;
budgets after recording, undo, redo and branch replacement; shared-snapshot accounting (active charged, active-only uncharged,
freshly restored uncharged, coalesced pair only); restoration identity (six distinct fresh identities over three undos and
three redos, canonical text and authored ids preserved, historical snapshots untouched, `stateId` ≠ `snapshotId`, records
frozen); admission (wrong-snapshot qualification in both directions, third-snapshot qualification, malformed forms, caller
mutation, fabricated mappings, fabricated counts, unknown statuses, unowned snapshots, no-change leaving both branches intact);
group boundaries (close semantics, new group after close, double close, zero-net removal, close with redo parked, `no-
change` undo); isolation and disposal.

The five WE-M1.5-A suites (**83 cases**) were updated only where R1 legitimately changed observable semantics — fresh
restoration identities, active-snapshot charging, admission at record time, `stateId`, and the primary-workload retention
shape described below — and the grouping suite needed no change. **117 history cases in total** at the first R1 head. The full
engine suite passes at **3 066 cases across 122 files**, and the WE-M1.4 and WE-M1.4-P suites pass **unmodified**.

The closure adds **`tests/m15-a-r1-closure.test.ts` — 19 cases** (§9.5), bringing the history coverage to **136 cases** and
the full engine suite to **3 085 cases across 123 files**. The six history suites were also migrated mechanically to the now
mandatory guard — 35 `recordTransaction`, 61 `undo` and 20 `redo` call sites — which is a signature change, not a semantics
change; one ownership test was rewritten because C04 legitimately changes its outcome (see §9.4).

**One suite had to be re-shaped, and that is recorded rather than smoothed over.** The first delivery's Linux CI run
(186, `52149407467`) failed at head `cc39cc1bc8793b863875052eb933b6aac8a3ef4d`: `tests/m15-a-retention.test.ts >
heavily formatted prose stays inside the node allowance` exceeded the runner's 5 000 ms per-test ceiling at **5 104 ms**
(job `161256559118`), where the same test costs about 300 ms on this machine. The correction's restoration path — printing
the target, printing the held state, re-loading and re-publishing — is what closed an already thin margin, since the test
paid for five full-document transactions over a 60 000-character heavily formatted document. The fix was **not** to raise a
timing threshold: the test now pins the same invariant over three recorded groups at the 30 000-character formatted shape,
and adds the arithmetic the committed measurement reports — one retained state of that shape costs 1 460 nodes and about
71 KiB, so a default 50-group branch (51 reachable states) needs **74 460 nodes**, which the 32 768-node allowance refuses,
while its **3.62 MiB** of payload stays inside 8 MiB. That is the claim "the node allowance is what binds on heavily
formatted prose", stated deterministically. A second case checks the 60 000-character formatted state directly (2 918
nodes, inside the allowance for one state, 148 818 for a full branch). The restructured pair costs **139 ms** and **18 ms**
here, against the 300 ms the single test cost before.

## 4. Measurement evidence

`tools/measure-m1-5-snapshot-retention.mjs` was updated for the new accounting (its methodology note no longer claims the
active snapshot is excluded) and now publishes its report instead of only printing it:

| Path | Bytes | SHA-256 |
|---|---|---|
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.json` | 18 222 | `c8e3c0aa71e5b916d5a39040c9e0e7ab7a00c595d1a94c532b6ab1fb86fe21e8` |
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.md` | 9 035 | `f2d3e1076d13bfcfd2d3b029b3ac6f58e8f1b483f5746683c7cc93f13427f1c3` |
| `verification/WE-M1.5-A-R1/README.md` | the archive's own statement of scope, reproduction command and per-file digests | — |

Reproduce with `npm run build && node --expose-gc tools/measure-m1-5-snapshot-retention.mjs`. Without `--expose-gc` the
heap rows report **not measured** rather than publish a delta the tool cannot trust — the previous version published
before/after `heapUsed` differences with no collection point, which produced negative figures.

The run adds a **restoration scenario** the A run did not have: 20 undo and redo steps over a 20-group chain, showing the
retained charge **unchanged** before and after. Restorations mint fresh live snapshots but accumulate no retained state, so
the correction's extra work does not appear as growth in the budget the allowances police. The bundle the first R1 run hashed
was 421 282 bytes, `c094e73621b6c5a72a04726805cd91831e51d3c0c7ec4cb9981196d407e107d1`; the closure re-ran the tool against the
closure bundle, **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`, which is the identity now
pinned by `tools/verify-production-isolation.mjs`. **Every deterministic row is identical across the two runs** — the same
retained snapshot counts and canonical byte charges at 30 000 and 60 000 characters in sparse and heavily formatted shapes,
and the same unchanged charge across 20 restorations. Only the timestamp, the elapsed-time rows and the heap-delta rows (which
jitter by tens of thousands of bytes on a 90 MiB delta) moved. That is the evidence that C01–C04 changed no retention accounting.

**No machine-dependent performance threshold is introduced into CI.** The measurement publishes figures and compares none
of them to a target.

## 5. Roadmap reconciliation

| Checkpoint | Scope | Status |
|---|---|---|
| **WE-M1.5-CP0** | Architecture and planning | **Complete** |
| **WE-M1.5-A** | History engine foundation | **Delivered** |
| **WE-M1.5-A-R1** | Architectural correction | **Authorized**, delivered by this record together with its final targeted closure (C01–C04), submitted for review |
| **WE-M1.5-B** | Browser session integration | **Pending** |
| **WE-M1.5-C** | Keyboard and toolbar integration | **Pending** |
| **WE-M1.5-D** | Final verification and performance | **Pending** |
| **Hybrid history** | Future alternative | **Deferred** |

The original inverse-transaction checkpoint is **not retained as a mandatory dependency**: `WE-M1.5-ImplementationPlan.md`
§9.1 had re-scoped *B* to mean the hybrid path, and §10 of that document restores B/C/D to integration work and moves the
hybrid machinery onto its own deferred track. `WE-M1.5-HistoryContract.md` §18 adds the two rules the correction establishes
(H-60 admission at the boundary, H-61 explicit group closure and no-change restoration), §19 adds the four the closure
establishes (H-62 mandatory activation guard, H-63 deep selection ownership, H-64 constraint inheritance on restoration,
H-65 universal zero-net finalisation), and `adr/ADR-013` Amendments 2 and 3 carry their normative form.

## 6. Explicit exclusions, honoured

No browser session integration, no Undo/Redo toolbar or keyboard bindings, no inverse transactions, no hybrid history,
no persistent history, no DJSON schema change, no deferred IME correction, no unrelated performance optimisation. All
previously accepted WE-M1.4 behaviour is preserved, with the WE-M1.4 and WE-M1.4-P suites passing unmodified.

## 7. Linux CI at the delivered head

The first delivery's run **failed**: run **186** (`52149407467`) at head `cc39cc1bc8793b863875052eb933b6aac8a3ef4d` was
`failure` at the engine job's **Vitest unit tests** step for the timeout described in §3, and the host job was skipped.
The follow-up commit — the test re-shape and this record — reached green at `d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938`, the
head the closure was made against. The closure's own head is confirmed green out-of-band per the established convention; that
run is not transcribed into a further documentation-only commit, and no repetitive CI transcription cycle is initiated.

## 8. Governance

This record completes the checkpoint; it does not accept it. **TD-72, TD-73 and TD-74 remain open and unchanged**, and
this checkpoint resolves none of them — it raises the cost of a restoration slightly, and §3 and §4 above price that
rather than hiding it.

## 9. The final targeted closure (C01–C04)

Received against the R1 delivery head `d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938`, scoped to four corrections inside the same
checkpoint. No architectural choice is revisited: one entry kind, engine-owned snapshots reused rather than copied, three
named allowances with the same figures, hybrid history still deferred and unimplemented, and no new module-level export.

### 9.1 C01 — the activation guard is mandatory

`recordTransaction`, `undo` and `redo` now require a guard naming the activation the caller believes is current, evaluated
**before** any transaction is read or any branch is touched, so a refused call cannot leave a half-recorded group behind. The
three failure shapes are reported differently on purpose: missing, null or malformed → `invalid` / `history-invalid` (a
programming defect, not a session state); a guard this history issued that the session has superseded → `refused` /
`activation-stale`; a guard issued by another history → `refused` / `session-mismatch`. The activation identity format
`activation:<historyIdentity>:<sequence>` makes stale and cross-session decidable without any registry. `activate()` remains
the only guard-free seam — it is the operation that establishes the guard — and initialization through it is unchanged.

### 9.2 C02 — selection ownership is deep

Freezing the stored selection record left the caller holding the address inside it. A retained selection is now **rebuilt**
through the engine's own address construction mechanism — qualified address, path array, each path step, offsets and affinity
— after the supplied qualifier has been proved to belong to the snapshot it names, using the existing ownership probe rather
than a new public snapshot method. A caller that mutates an address, a path array or a path step it previously supplied cannot corrupt what the history stored.

### 9.3 C03 — restoration preserves constraints

The restoration seam now reads the historical target's effective model, wire and diagnostic allowances with the engine's
existing constraint-ownership APIs and passes them verbatim into both the re-load and the freshly created snapshot. Canonical
equivalence and a fresh snapshot identity are verified inside the same operation, so inheritance cannot be bought by silently
relaxing a limit. A session that restored a state produced under `maxTextRunCodePoints: 8` still has a 20-code-point run refused
afterwards with `validation.limit-exceeded` — the tightened allowance survives the round trip.

### 9.4 C04 — zero-net groups are dropped at every finalisation

The first R1 head dropped a canonically equal group only at `closeGroup()`. An automatic boundary — a policy break, the
inactivity interval, the maximum group length — could still publish one, an undo could then park it in the redo branch, and the
user would spend an undo step that undid nothing. Every finalisation now drops such a group: automatic boundaries, explicit
closes, and both restoration paths (undo skips forward past zero-net groups, redo finalises the open group first). `no-change`
therefore survives as a defensive backstop rather than the primary mechanism. Redo invalidation on a real forward edit is
preserved, and a dropped group releases exactly the snapshots it owned — reference accounting for every other snapshot is
unchanged.

**One test outcome legitimately changed.** `m15-a-r1-ownership.test.ts`'s "a no-change undo is never reported as a restoration"
previously asserted `status: 'no-change'` on an undo of a zero-net group. Under C04 that group is no longer in the undo branch
at all, so the undo now reports `no-entry` with `undoGroups: 0`, `redoGroups: 0` and `zeroNetGroupsRemoved: 1`. The rewritten
assertion is the stronger claim: the group was removed, not merely refused.

### 9.5 Closure regression coverage

`tests/m15-a-r1-closure.test.ts` — **19 cases** in four groups: C01 missing / null / malformed / stale / cross-session guards,
refusal atomicity, and `activate` as the guard-free seam (6); C02 caller-mutable address step, path array and offsets against a
retained selection (3); C03 undo and redo re-publishing under tightened model, wire and diagnostic allowances with canonical
equivalence, fresh identity and a subsequent over-limit refusal (4); C04 zero-net removal at automatic boundaries, no redo
parking, no consumed undo step, reference accounting, real groups preserved and redo invalidation intact (6).

The six history suites were also migrated mechanically to the now mandatory guard — 35 `recordTransaction`, 61 `undo` and 20
`redo` call sites — which is a signature change, not a semantics change.

### 9.6 Production isolation at the closure head

`tools/verify-production-isolation.mjs` was re-pinned to the closure bundle (421 282 → **424 678 bytes**, sha256 `fcf8b97c…`)
and re-run: the default publication excludes the Playground, the browser layer and the verification harness, serves no
development-only route, and preserves the pinned engine asset byte for byte. The bundle necessarily changes because the history
layer is part of the published engine surface; the gate's purpose — proving isolation was not bought by altering the artifact —
is unchanged.

### 9.7 Governance of the closure

The closure completes the checkpoint; it does not accept it. `adr/ADR-013` Amendment 3 and `WE-M1.5-HistoryContract.md` §19
(1.2 → **1.3**, rules H-62…H-65) carry the normative form. **TD-72, TD-73 and TD-74 remain open and unchanged.**
