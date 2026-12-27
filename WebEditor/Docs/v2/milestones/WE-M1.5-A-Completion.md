# WE-M1.5-A — Bounded snapshot history foundation: completion record

**Directive:** WE-M1.5-A revision 1.0, received 2026-12-26 against baseline `390158691f22ae4197310f85dd4efe06a47f04d2`,
authorization **approved for implementation**.
**Disposition at this head:** **implemented and verified locally and on Linux CI; submitted for architectural review.** Implementation
completion, architectural acceptance and verification closure remain distinct: this record claims the first and neither of
the others.
**Date:** 2026-12-26

## 0. What this checkpoint is

WE-M1.5-A puts a real history layer at `src/history/`, replacing the `DEFERRED` stub, and proves it at engine level. It
delivers the **exact** half of the CP0 architecture proposal — bounded immutable snapshot history — and none of the
**cheap** half — inverse records, certification, chains, escalation — which the review preserved as a documented future
alternative. Undo is therefore exact and unconditional from the first checkpoint, and its cost is bounded by reviewed
allowances rather than by hope.

The layer is **DOM-independent and engine-side**. It never reads the projection, never reconstructs a selection from
geometry, and never makes the DOM a document source (AD-H01, restated here as a constraint the code obeys rather than a
claim it makes).

## 1. Work packages

| WP | Deliverable | Where |
|---|---|---|
| **WP1** | ADR-013 and the four WE-M1.5 planning documents amended to adopt bounded immutable snapshot history, with the hybrid preserved as a documented alternative and findings F01–F06 incorporated. | `adr/ADR-013` §Amendments (revision 1.1); `milestones/WE-M1.5-Architecture.md` §11; `milestones/WE-M1.5-HistoryContract.md` §17; `milestones/WE-M1.5-ImplementationPlan.md` §9; `milestones/WE-M1.5-VerificationPlan.md` §11 |
| **WP2** | A reusable, DOM-independent history foundation whose entry is before/after snapshots plus before/after logical selections, reusing engine-owned snapshots and charging a shared adjacent snapshot once, as an explicitly owned instance. | `src/history/{types,limits,grouping,history,index}.ts` |
| **WP3** | Undo and redo semantics: restore, branch invalidation, load and dispose behaviour, isolation, byte-exact canonical restoration, and an ownership-safe restoration seam that mints a fresh activation and rejects stale identity. | `src/history/history.ts`, `tests/m15-a-snapshot-history.test.ts`, `tests/m15-a-selection-and-branching.test.ts`, `tests/m15-a-lifecycle.test.ts` |
| **WP4** | The three named resource allowances with their proposed defaults and ceilings, applied across undo, redo and the pending group, and a committed measurement of what they cost at the primary workload. | `src/history/limits.ts`, `tools/measure-m1-5-snapshot-retention.mjs`, §7 below |
| **WP5** | A bounded grouping policy — inactivity interval and maximum group length, deterministic because the elapsed interval is supplied by the caller — defined at A, with browser grouping left to C. | `src/history/grouping.ts`, `tests/m15-a-grouping.test.ts` |
| **WP6** | Twelve deterministic engine-level properties, and reproducible memory measurements for 30 000- and 60 000-character documents in sparse-prose and heavily-formatted shapes. | five `tests/m15-a-*.test.ts` files (81 cases) and the committed tool |

## 2. The delivered surface

Four names are added to the engine's public surface, and nothing else:

| Export | Purpose |
|---|---|
| `createHistory(options)` | Constructs an **owned** history instance. Options carry the three allowances, the grouping policy and a diagnostics bound; an override above a ceiling is **refused**, never clamped. |
| `isOwnedHistory(value)` | Proves a value is a history this module created, so a caller cannot hand in a look-alike object. |
| `evaluateGrouping(policy, previous, current, elapsedMs)` | The pure grouping decision: continue, boundary, or refuse. |
| `normalizeGroupingPolicy(policy)` | Resolves a grouping policy against the defaults, refusing out-of-ceiling values. |

The history instance publishes `activate`, `recordTransaction`, `undo`, `redo`, `retention`, `groups`, `dispose` and
`currentActivation`. **No engine module holds a stack, a buffer or a session reference** — AD-H02's "no engine singleton"
rule is satisfied structurally, not by inspection.

The layer record at `src/history/index.ts` stays **`DEFERRED`** with milestone `WE-M1.5`. A layer record marks the whole
layer's authorization, and browser integration, Undo/Redo affordances, inverse transactions, incremental projection and
persistent history all remain unauthorized; the repository's precedent is `TRANSACTIONS_LAYER`, which stays `deferred` while
parts of that layer are functional. The record's note names the foundation that now exists and the work that does not.

## 3. Undo and redo semantics as delivered

| Situation | Outcome |
|---|---|
| An accepted transaction that changed the document | Recorded as one entry in a group; the redo branch is **discarded**, unconditionally — not only when a group is open, because a forward edit makes parked redo states unreachable whatever the grouping context. |
| A refused transaction | Records nothing, discards nothing. Both branches survive. |
| A `no-change` transaction | Records nothing, discards nothing. Both branches survive. |
| `undo()` | Adopts the newest undo group's **before** state, moves the group to the redo branch, and publishes a fresh activation. |
| `redo()` | Adopts the newest redo group's **after** state. |
| A different document identity passed to `activate()` | Both branches are cleared. This is the load and replacement seam. |
| The same identity passed to `activate()` | Only the activation is refreshed; the branches survive. |
| Export | Not a history operation. The layer is not involved and cannot be affected. |
| `dispose()` | Releases every retained snapshot, is terminal and idempotent, and reports how many it released. Afterwards every attempt refuses `disposed`. |
| A stale activation claim | Refused with `history.originStale`. Nothing is served. |
| A selection captured against the wrong snapshot | Reported `invalid`, and the whole restoration is refused atomically. No mapping is fabricated to repair it. |

**Restoration is ownership-safe in a specific sense.** The engine's snapshot identity is never rewritten — snapshots are
immutable and owned (ADR-009). What is fresh is the history's own claim about which state it holds: every adoption mints a
new activation identity over that snapshot, and a caller holding an older activation is told its view is stale rather than
being quietly served the new state. Historical selections are validated against the restored target rather than assumed to
fit it, because `SnapshotAddress` is snapshot-qualified: a `{snapshotId, path}` pair from one state cannot address another.

**Atomicity.** Nothing is mutated until the restoration is known to be safe. The target state must be retained and the
group's stored selection must resolve against it; a failure of either leaves the branch, the active state and the activation
exactly as they were. Three distinguishable "nothing to do" states are kept apart, because the product has to: an **empty
branch** (`no-entry`), a **shortened** branch that reached its trimmed end (`no-entry` with `truncated` published), and a
**severed** chain that cannot reach the current state at all (`unavailable` with `history.anchorUnavailable`).

## 4. Resource allowances as delivered

| Allowance | Default | Ceiling | What it bounds |
|---|---|---|---|
| `maxHistoryUndoGroups` | 50 | 200 | Groups in the undo branch, in the redo branch, and any retained pending group. |
| `maxHistoryRetainedNodes` | 32 768 | 131 072 | Structural nodes across the **unique** snapshots the history retains. |
| `maxHistoryRetainedPayloadBytes` | 8 MiB | 32 MiB | Canonical payload bytes across the same unique snapshots. |

These are **deterministic resource limits on the history layer's own published accounting**, not guarantees of JavaScript
heap consumption, and this record says so rather than implying otherwise.

**Accounting rules.** A snapshot is charged once however many entries share it. A group charges only its two **reachable**
boundaries — undo reaches its before state, redo its after state — so the intermediate states inside a coalesced group are
released as the group grows. The currently active snapshot is **excluded** from the charge, so the budgets bound what a
history adds on top of the document the session already holds; this is what keeps the design from imposing an artificial
document size limit.

**When a limit is reached.** The oldest groups are retired first, from undo and then from redo; released snapshots become
unreachable and are dropped; `truncated`, `retiredGroups` and the resulting counts are published. If even the newest group
alone cannot fit, the entry is reported unretainable with `history.entryOversized`, the chain is **severed** rather than left
describing states that cannot be reached, and **the forward edit is still applied and adopted**. A valid forward edit is
never refused because retention is unavailable.

## 5. The grouping policy

Grouping affects only the **undo boundary**. The subsequent browser integration must still apply each accepted editing
transaction immediately; nothing here defers an edit.

| Policy | Default | Ceiling |
|---|---|---|
| `maxGroupLength` | 64 entries | 4 096 |
| `inactivityIntervalMs` | 1 500 ms | 60 000 |

Only `typing` and `deletion` continue an open group. Navigation, selection displacement, formatting, paste, split and merge
each establish a distinct boundary. The interval is the point **past** which a boundary forms: 1 500 ms continues, 1 501 ms
splits. `elapsedMs` is supplied by the caller — **the engine reads no clock of its own** (AD-10), which is what makes the
whole policy deterministically testable and keeps a grouping decision out of the canonical output.

The two numbers are this checkpoint's proposal, not the directive's: the directive asked for a bounded policy with an
interval and a maximum length and named no values. `maxGroupLength`'s ceiling matches the accepted `maxCommands` ceiling of
4 096, so a group can never exceed a bound the engine already enforces.

## 6. Verification evidence

| Suite | Cases | Closes |
|---|---|---|
| `tests/m15-a-snapshot-history.test.ts` | 11 | Properties 1–3: all seven command kinds, atomic multi-command transactions, exact canonical byte restoration. |
| `tests/m15-a-selection-and-branching.test.ts` | 12 | Properties 4–6: before/after selection ownership, redo branch invalidation, refused and no-change outcomes. |
| `tests/m15-a-retention.test.ts` | 17 | Properties 7–8, the allowance tables, and the primary-workload rows: retention limits, observable eviction, shared-snapshot accounting, coalesced-group retention, oversized-entry handling. |
| `tests/m15-a-lifecycle.test.ts` | 18 | Properties 9–12: cross-session isolation, document replacement and disposal, stale identity rejection, atomic restoration failure. |
| `tests/m15-a-grouping.test.ts` | 23 | The WP5 policy and the history boundaries it produces. |

**Governance was reconciled, not bypassed.** `tests/m14-6-public-api-audit.test.ts` was amended to carry the four new
exports in its inventory, to assert the history layer record, and to prove history internals are unreachable from the
public surface. Its forbidden-name regex was narrowed from `/undo|redo|history|inverse|collab|repair|typing|diff|patch|
transform|revert/i` to `/inverse|collab|repair|typing|diff|patch|transform|revert/i` — the `undo|redo|history` alternatives
were what the CP0 stub permitted, and this checkpoint is the authorized arrival of exactly those capabilities; the
remaining alternatives still forbid anything the milestone has not earned. `tests/module-loading.test.ts` needed **no**
change, because the layer record stays `DEFERRED`.

**Baseline preservation.** The WE-M1.4 and WE-M1.4-P suites pass **unmodified**. The unit suite moved from 116 files /
2 946 tests to 121 files / 3 030 tests, with no inherited assertion altered. `npm run typecheck` is clean.

**The published engine artifact changed, and the gate that pins it was re-recorded rather than bypassed.** The history
layer joins the published surface, so the bundle moves from **389 325 bytes** `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` to **414 649 bytes**
`a4a2c9549163cda856885a7edfae1efb0057019710a24e7501b5254d6207e9eb` — a **+25 324 byte** published cost for the layer. `tools/verify-production-isolation.mjs` re-pins the new identity
with the superseded values recorded in its comment, and the default-production isolation gate then passes end to end:
the Playground, the browser layer and the verification harness are neither published nor served, the five development
routes return HTTP **404**, and the served engine asset is byte-identical to what the repository builds. The gate's
wording changed from "accepted" to "pinned" because the identity it holds now tracks the current engine revision while
WE-M1.5-A's acceptance is still pending review — what it proves is unchanged: isolation cannot have been bought by altering
the engine artifact.

**Linux CI.** The first delivery failed CI, and that is recorded rather than hidden: run **183** (`52057797504`) at head
`18720f54e3f6110e7e1a7adfbbf849a36b544105` was **failure** at the `host` job's **Default-production isolation** step, for
exactly the pinned-identity reason above. The follow-up commit re-pins the identity rather than bypassing the gate. **Linux
CI is green at the delivered head `8dec6856a66d09d22ecf5cd61c1e9cfd5812b318` at run 184 (`52059622346`)** — engine job
`160969401042` (`04:56:35Z`–`04:58:25Z`) and host job `160969969798` (`04:58:30Z`–`05:07:43Z`), both `ubuntu-24.04`, attempt
1, with `Upload browser failure diagnostics` the only step that did not run and every other step in both lanes `success`,
including the Playground browser integration suite and the isolation gate at the new artifact identity. Following this
repository's convention, the run of the commit that records this is confirmed green out-of-band rather than transcribed
into a further commit, and no documentation-only CI transcription cycle is initiated.

## 7. The measured cost at the primary workload

`tools/measure-m1-5-snapshot-retention.mjs` is committed, hashes the bundle it imports before printing any figure, and
asserts no threshold. Every figure is the history layer's own published accounting, not a heap measurement.

| Shape | canonical bytes | structural nodes | undo groups kept at the defaults | retained payload | binding allowance |
|---|---|---|---|---|---|
| 30 000 sparse prose | 41 926 | 336 | 50 | 2 097 525 B (50.0×) | group allowance (50) |
| 30 000 formatted prose | 69 155 | 1 388 | 23 | 1 591 439 B (23.0×) | node allowance |
| 60 000 sparse prose | 83 843 | 670 | 48 | 4 025 688 B (48.0×) | node allowance |
| 60 000 formatted prose | 137 852 | 2 765 | 11 | 1 516 856 B (11.0×) | node allowance |

Three findings, and they are the substance WP4 asked for:

1. **The node allowance binds, not the payload allowance and not the group count.** A 60 000-character heavily formatted
   document has 2 765 structural nodes, so 32 768 retained nodes buys only **11** undo groups, where the 8 MiB payload
   budget would have allowed roughly 61 and the group allowance 50. The honest price of choosing the exact design first
   is that on heavily formatted content the user can undo about a dozen gestures rather than fifty. This is a calibration
   observation for the review, not a change to the values the directive named.
2. **Grouping is a memory control, not only a UX boundary.** The same 50 transactions coalesced into one typing group
   retain **one** unique snapshot and cost **1.00×** the document instead of 50×. A group exposes only two reachable
   states, so intermediates are released as it grows. This is the largest single lever available at WE-M1.5-A.
3. **The heap rows price TD-73, not history.** In the recorded run the process `heapUsed` delta over the same 50 published
    snapshots is **70 707 336 / 96 215 528 / 138 025 624 / 255 715 112 bytes** (≈67 / 92 / 132 / 244 MB) across the four
    shapes, while the history accounting retains at most 50 snapshots. **These rows vary between runs and are labelled
    corroboration only** — the allowances bound the accounting, not the heap. The difference is the cost of publishing a
    whole new snapshot per transaction. **TD-73 is not resolved here**, and the rows are exactly the shape its resolution
    has to improve on — which is also where a future hybrid or incremental engine would attach.

## 8. Deviations from the CP0 plan, recorded rather than smoothed over

| Deviation | Why, and what it costs |
|---|---|
| Undo and redo publish a **history-specific status vocabulary** (`restored`, `no-entry`, `unavailable`, `refused`, `invalid`, `mismatch`, `disposed`) rather than the accepted transaction statuses (contract H-08). | An undo is not a transaction: it publishes no mapping, and reusing `applied` would make a restoration indistinguishable from a mutation exactly where the product must distinguish them. **This is the largest surface difference from the contract and the first thing the review should read.** |
| `history.noUndo`, `history.retired` and `history.envelopeInvalid` are not delivered. | The trimmed-end case reports `no-entry` with `truncated` published rather than a distinct code; invalid options report `settings.invalid` / `validation.settingsInvalid`. A distinct "the beginning was trimmed" code was CP0's provisional answer (Q-N02) and is a reasonable ask. |
| `history.sessionMismatch` is not delivered. | A WE-M1.5-A history carries no session reference, so ownership is proved against the instance and the snapshot; a foreign snapshot refuses the accepted `validation.snapshotUnowned`. |
| The `no-change` undo outcome (contract §2.2's last row) is not implemented. | A zero-net coalesced run restores its boundaries and reports `restored`. The distinction has no observable effect at A, because nothing compares the restored bytes to the current ones. |
| The grouping numbers (64 / 1 500 ms) are this checkpoint's proposal. | The directive required a bounded policy with an interval and a maximum length and named no values. |
| The measurement tool prints to stdout and hashes the bundle it imports, rather than publishing a file outside `WebEditor/` and re-verifying a served-asset digest chain. | It follows the existing `tools/measure-*.mjs` convention. If the review wants a published artifact, that is a small explicit follow-up. |
| The CP0 plan's 6 003-node fixture is not reproduced. | The review's own list asked for "heavily formatted content"; the delivered shape reaches 2 765 nodes. A larger fixture is a follow-up, not a substitution. |

## 9. Exclusions kept

No browser session integration, no Undo/Redo UI or keyboard shortcuts, no inverse transactions, no incremental projection,
no DJSON schema change, no persistent history, no IME or navigation corrective work, and no TD-73 performance resolution.
Each is a boundary the review must re-authorize, not a deferral this checkpoint may quietly reverse. **TD-72, TD-73 and
TD-74 remain open and unchanged.**

## 10. Governance

**Implemented and verified locally and on Linux CI; submitted for architectural review.** This record authorizes nothing and accepts
nothing. `adr/ADR-013` §Amendments carries the normative form of the decision; the four planning documents carry their
amendments; `ROADMAP.md` and `migration-log-v2.md` are reconciled at their new revisions. **WE-M1.5-B is re-scoped as the
hybrid path and is not authorized. WE-M1.5-C is now gated on A rather than on B. WE-M1.5-D is unchanged. WE-M1.5-R1
remains reserved and unallocated. WE-M1.6 and M2 remain unauthorized.**
