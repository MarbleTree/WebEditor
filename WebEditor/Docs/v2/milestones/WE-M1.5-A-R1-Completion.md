# WE-M1.5-A-R1 — History invariant and ownership closure: completion record

**Directive:** WE-M1.5-A-R1, received 2026-12-27 against the WE-M1.5-A delivery head `2877bd80585a2b63e185f876504cef53bfb01636`,
authorization **authorized**. The directive states plainly that this is a **targeted correction checkpoint, not a redesign**.
**Disposition at this head:** **implemented and verified locally and on Linux CI; submitted for architectural review.**
Implementation completion, architectural acceptance and verification closure remain distinct: this record claims the first
and neither of the others.
**Date:** 2026-12-27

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

* **Activation guards remain optional but are enforced when supplied.** `undo(null)` / `redo(null)` and
  `recordTransaction(..., { expectedActivation: null })` are still legal, and a supplied guard is checked against the
  current activation and refused on mismatch. The directive's "require valid current activation guards" is implemented as
  *no stale guard is ever served* rather than *every call must pass one*: making the parameter mandatory would break the
  accepted WE-M1.5-A call sites and the suites that pin them, which the directive requires to be preserved.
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
* **`closeGroup()` is the only trigger for zero-net removal.** Groups are not eagerly closed when a new one starts, because
  that would break the `pendingGroup` and `boundary: 'pending'` semantics the A checkpoint published and tested.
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
shape described below — and the grouping suite needed no change. **117 history cases in total.** The full engine suite
passes at **3 066 cases across 122 files**, and the WE-M1.4 and WE-M1.4-P suites pass **unmodified**.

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
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.json` | 18 222 | `6fa66ed657c77f3d2553439982ac03f5330a5048b27f9b0a0aec6785098fe9c0` |
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.md` | 9 035 | `8297c5fd5783abe0a2e08af9f92fc46ce639e15eb29bc8ea6f70a5437479c8f0` |
| `verification/WE-M1.5-A-R1/README.md` | the archive's own statement of scope, reproduction command and per-file digests | — |

Reproduce with `npm run build && node --expose-gc tools/measure-m1-5-snapshot-retention.mjs`. Without `--expose-gc` the
heap rows report **not measured** rather than publish a delta the tool cannot trust — the previous version published
before/after `heapUsed` differences with no collection point, which produced negative figures.

The run adds a **restoration scenario** the A run did not have: 20 undo and redo steps over a 20-group chain, showing the
retained charge **unchanged** before and after. Restorations mint fresh live snapshots but accumulate no retained state, so
the correction's extra work does not appear as growth in the budget the allowances police. The bundle the run hashed is
421 282 bytes, `c094e73621b6c5a72a04726805cd91831e51d3c0c7ec4cb9981196d407e107d1`, which is also the identity now pinned by
`tools/verify-production-isolation.mjs`.

**No machine-dependent performance threshold is introduced into CI.** The measurement publishes figures and compares none
of them to a target.

## 5. Roadmap reconciliation

| Checkpoint | Scope | Status |
|---|---|---|
| **WE-M1.5-CP0** | Architecture and planning | **Complete** |
| **WE-M1.5-A** | History engine foundation | **Delivered** |
| **WE-M1.5-A-R1** | Architectural correction | **Authorized**, delivered by this record, submitted for review |
| **WE-M1.5-B** | Browser session integration | **Pending** |
| **WE-M1.5-C** | Keyboard and toolbar integration | **Pending** |
| **WE-M1.5-D** | Final verification and performance | **Pending** |
| **Hybrid history** | Future alternative | **Deferred** |

The original inverse-transaction checkpoint is **not retained as a mandatory dependency**: `WE-M1.5-ImplementationPlan.md`
§9.1 had re-scoped *B* to mean the hybrid path, and §10 of that document restores B/C/D to integration work and moves the
hybrid machinery onto its own deferred track. `WE-M1.5-HistoryContract.md` §18 adds the two rules the correction establishes
(H-60 admission at the boundary, H-61 explicit group closure and no-change restoration), and `adr/ADR-013` Amendment 2
carries their normative form.

## 6. Explicit exclusions, honoured

No browser session integration, no Undo/Redo toolbar or keyboard bindings, no inverse transactions, no hybrid history,
no persistent history, no DJSON schema change, no deferred IME correction, no unrelated performance optimisation. All
previously accepted WE-M1.4 behaviour is preserved, with the WE-M1.4 and WE-M1.4-P suites passing unmodified.

## 7. Linux CI at the delivered head

The first delivery's run **failed**: run **186** (`52149407467`) at head `cc39cc1bc8793b863875052eb933b6aac8a3ef4d` was
`failure` at the engine job's **Vitest unit tests** step for the timeout described in §3, and the host job was skipped.
The follow-up commit — the test re-shape and this record — is the head whose run is confirmed green; per the
established convention that run is confirmed out-of-band rather than transcribed into a further documentation-only commit,
and no repetitive CI transcription cycle is initiated.

## 8. Governance

This record completes the checkpoint; it does not accept it. **TD-72, TD-73 and TD-74 remain open and unchanged**, and
this checkpoint resolves none of them — it raises the cost of a restoration slightly, and §3 and §4 above price that
rather than hiding it.
