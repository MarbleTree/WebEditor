# WE-M1.5-A — Architectural Acceptance

*Received from the Project Lead as part of the **WE-M1.5-B** browser session history integration directive, against repository
head `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2` — the **WE-M1.5-A-R1 final targeted closure** head, whose Linux CI run is green.
This file is the authority for the **formal architectural acceptance** of **WE-M1.5-A** and of its **WE-M1.5-A-R1** corrective
delivery **including that delivery's final targeted closure C01–C04**. It is **not** an authorization for any further WE-M1.5-A
or A-R1 work: no `WE-M1.5-A-R2`, no further closure round and no new history-engine checkpoint is opened by it. The acceptance
is recorded **as part of the WE-M1.5-B delivery**; the directive is explicit that a separate documentation-only checkpoint is
unnecessary, and none is created.*

---

# Acceptance instruction, as received

> Integrate the accepted history engine into the existing browser editing session without introducing a second document state
> owner or changing the accepted transaction architecture.
>
> Record the formal acceptance of WE-M1.5-A and R1 against the accepted head as part of this delivery. A separate
> documentation-only checkpoint is unnecessary.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| **WE-M1.5-A** bounded snapshot history foundation | **formally accepted** at head `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2`. **ADR-013**'s amendment to **bounded immutable snapshot history** as the initial implementation is the accepted architecture: an explicitly owned `History` instance per editing session (**no global stack, no engine singleton**) whose entries carry a before snapshot, an after snapshot, and before/after logical selections when available, **reusing engine-owned immutable snapshots rather than copying to record**, and counting a shared adjacent snapshot **once**. Undo restores the before state and redo the after state; an accepted document-changing edit discards the redo branch; refused and no-change transactions preserve both; loading a different document clears history; export does not touch it; disposal releases every retained reference; independent histories are isolated. |
| The **hybrid snapshot-and-transaction design** | **accepted as deferred, not rejected.** It remains a documented future alternative in **ADR-013**. No inverse record, inverse certification, replay chain or checkpoint escalation is implemented, and after the A-R1 reconciliation **no pending checkpoint depends on it**. |
| The **three named retention allowances** | **accepted as written** — **50 / 200** undo groups, **32 768 / 131 072** retained structural nodes, **8 MiB / 32 MiB** retained canonical payload, enforced across undo, redo and any retained pending group. Hosts may **tighten** the approved allowances; a figure outside the approved range is **refused, never clamped**. On exhaustion the oldest entries retire, unreachable snapshots are released, truncation is reported, and **a valid forward edit is never refused because history cannot be retained** — there is **no artificial document size limit**. |
| The **grouping policy** | **accepted as written** — typing and deletion may coalesce; navigation, selection displacement, formatting, paste, split and merge establish boundaries; **64**-operation maximum and **1 500 ms** inactivity interval under ceilings of **4 096** and **60 000 ms**, with the clock **caller-supplied** and the engine reading no clock. |
| **WE-M1.5-A-R1** invariant and ownership closure | **formally accepted** — retention enforced across all three boundaries with the figures of the state each operation leaves behind, the active snapshot charged **only when a retained group names it** and an active-only document charged **not at all**; a fresh engine-owned activation identity on every successful restoration with `stateId` and `snapshotId` separated; historical selections re-qualified **by container coordinate** and proved before publication, with **no forward or inverse position mapping fabricated**; admission proved through the existing `isOwnedMapping()` ownership API with per-side `stored` / `absent` / `rejected` reporting; `zeroNetGroupsRemoved` reported apart from limit-driven retirement; and the extended status vocabulary (`no-change`, `closed`, `no-group`) plus the `history.restoreFailed` code. |
| **WE-M1.5-A-R1 final targeted closure C01–C04** | **formally accepted.** **C01** the activation guard is **mandatory** on `recordTransaction`, `undo` and `redo`, evaluated **before** any transaction is read or any branch is touched, so a refused call cannot leave a half-recorded group behind — missing, null or malformed → `invalid` / `history-invalid`; a superseded guard from this history → `refused` / `activation-stale`; a guard from another history → `refused` / `session-mismatch`; `activate()` remains the only guard-free seam. **C02** retained selection ownership is **deep** — the qualified address, path array, each path step, offsets and affinity are rebuilt through the engine's own address construction mechanism, so a caller mutating what it supplied cannot corrupt what history stored. **C03** restoration carries the historical target's **effective model, wire and diagnostic allowances** verbatim into both the re-load and the freshly created snapshot, with canonical equivalence and fresh identity proved in the same operation, so a tightened allowance survives the round trip. **C04** canonically zero-net groups are dropped at **every** finalisation — automatic boundaries, explicit closes and both restoration paths — so no undo step can be spent undoing nothing. |
| The **one legitimately changed test outcome** | **accepted.** The ownership suite's no-change undo case asserts `no-entry` with `zeroNetGroupsRemoved: 1` rather than `no-change`, because C04 removes such a group rather than offering it. The rewritten assertion is the **stronger** claim. |
| The **retention measurement artifact** | **accepted as recorded, not as a threshold.** `verification/WE-M1.5-A-R1/` (JSON, markdown and README with per-file digests) is committed evidence, and **no machine-dependent performance threshold is introduced into CI**. The accepted cost picture: at the default allowances a **60 000-character heavily formatted** document retains only **11** of 50 undo groups because **the node allowance binds**, and the same 50 transactions coalesced into one typing group retain **1 unique snapshot (1.00× payload) instead of 50 (50.0×)** — grouping is a memory control, not only a UX boundary. |
| **TD-72**, **TD-73**, **TD-74** | **preserved unchanged.** Native IME reliability, deferred history performance work and the long-paragraph navigation limitation all remain **open**; the heap deltas price **TD-73's whole-snapshot publication, not history**. |
| Further **A / A-R1** rounds | **none authorized.** No `WE-M1.5-A-R2`, no further closure round, and **WE-M1.5-R1 remains reserved and unallocated**. |
| **WE-M1.5-B** | **authorized and delivered by this same directive** — recorded in `milestones/WE-M1.5-B-Completion.md`. |
| **WE-M1.5-C**, **WE-M1.5-D** | **remain pending.** No keyboard shortcut or toolbar control is authorized by this acceptance. |
| **WE-M1.6**, **M2** | **remain unauthorized.** |

## 2. The accepted chain

The accepted tree is the **acceptance head** below — the WE-M1.5-A-R1 final targeted closure head. Nothing after it changed
engine source, tests or verification tooling.

| Role | Commit | Linux CI |
|---|---|---|
| WE-M1.5-CP0 planning head | `390158691f22ae4197310f85dd4efe06a47f04d2` | — |
| WE-M1.5-A implementation head | `18720f54e3f6110e7e1a7adfbbf849a36b544105` | run **183** (`52057797504`) **failure** at the production-isolation step — the gate was **re-pinned, not bypassed** |
| WE-M1.5-A delivered head | `8dec6856a66d09d22ecf5cd61c1e9cfd5812b318` | run **184** (`52059622346`) **success** — engine `160969401042`, host `160969969798` |
| WE-M1.5-A CI record commit | `2877bd80585a2b63e185f876504cef53bfb01636` | — |
| WE-M1.5-A-R1 implementation head | `cc39cc1bc8793b863875052eb933b6aac8a3ef4d` | run **186** (`52149407467`) **failure** at the Vitest step (job `161256559118`) — the runner's wall-clock ceiling, **recorded rather than hidden** |
| WE-M1.5-A-R1 CI correction head | `d2dda8ce7c279d0a9a63a1dec289cdfe0e7a0938` | run **187** (`52154150463`) **success** |
| **Acceptance head** | `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2` | run **188** (`52204880682`) **success** — engine `161434961746`, host `161435555372`, both `ubuntu-24.04` attempt 1 |

Both jobs at the acceptance head run the full contract: `npm ci`, strict typecheck, build, fixture verification, the unit
suite, Chromium end-to-end and the Blazor suite on the `engine` job; restore, build, `publish:playground`, the .NET test pass
with `WebEditorDevTooling=true`, the Playground suite and the production-isolation gate on the `host` job.

## 3. What acceptance does not change

- **The transaction architecture is unchanged.** WE-M1.4's accepted transaction contract, ownership, budgets and identity
  rules stand exactly as accepted. History is a **consumer** of accepted transaction results: it does not own document state,
  and the canonical model remains the only authoritative document source (**H-C01**).
- **No new engine surface.** The closure introduced **no new module-level export**, and `tests/m14-6-public-api-audit.test.ts`
  continues to prove history internals unreachable from the public surface.
- **The engine artifact identity is unchanged by WE-M1.5-B.** The published engine bundle stays at **424 678 bytes**
  `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`, and `tools/verify-production-isolation.mjs` needed **no
  re-pin** for this delivery — the browser layer moved, the engine did not.
- **Acceptance is of the engine, not of a user interface.** Undo and redo remain unreachable from the keyboard and the toolbar
  until **WE-M1.5-C**.
- **Deferred work stays deferred.** Hybrid history, persistent history, DJSON schema change, IME correction (**TD-72**),
  performance resolution (**TD-73**) and the navigation limitation (**TD-74**) are untouched.
- **WE-M1.6 and M2 remain unauthorized.**

## 4. Governance effect of this acceptance

| Document | Effect |
|---|---|
| `Docs/v2/ROADMAP.md` | revision **1.68 → 1.69**; the WE-M1.5-A, WE-M1.5-A-R1 and A-R1 closure entries move from "acceptance not claimed" to **formally accepted at head `0eeaf8b…`**; a **WE-M1.5-B** entry is added. |
| `Docs/v2/migration-log-v2.md` | revision **1.82 → 1.83**; a WE-M1.5-B section is appended, recording the acceptance alongside the integration. |
| `milestones/WE-M1.5-HistoryContract.md` | revision **1.3 → 1.4**; **§20** adds the session-layer rules **H-66…H-71**. |
| `milestones/WE-M1.5-ImplementationPlan.md` | revision **1.3 → 1.4**; **§12** records the browser session integration. |
| `milestones/WE-M1.5-VerificationPlan.md` | revision **1.3 → 1.4**; **§14** records the browser-layer regression contract. |
| `milestones/WE-M1.5-A-Acceptance.md` | **new** — this record. |
| `milestones/WE-M1.5-B-Completion.md` | **new** — the WE-M1.5-B delivery record. |
| `adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md` | **unchanged** — the accepted architecture is the one Amendment 3 already describes. |
