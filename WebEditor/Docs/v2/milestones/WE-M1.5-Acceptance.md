# WE-M1.5 — Formal architectural acceptance and milestone closure

**Status:** **accepted and closed.** This record closes the acceptance that the **WE-M1.5-D** and **WE-M1.5-D-R1**
completion records deliberately left open — those records state *"WE-M1.5-D is implemented, CI verified and submitted for
architectural review; formal acceptance of WE-M1.5 as a milestone is not recorded here"*, and this is the record that
removes that qualification. It accepts **WE-M1.5 as a milestone**: the **CP0** planning delivery and the **WE-M1.5-A**,
**WE-M1.5-B**, **WE-M1.5-C** and **WE-M1.5-D** checkpoints together with their **R1** corrective deliveries, and it closes
the three WE-M1.5-D findings **F-D01**, **F-D02** and **F-D03**.
**Date:** 2026-12-31
**Revision:** 1.1 (1.0 is the acceptance as reviewed and closed; **1.1 appends the TD-73 / TD-74 documentary erratum in §Erratum below and changes nothing in the body above, which stands as written**)
**Authority:** the **WE-M1.5 closure directive**, *"Record final architectural acceptance and closure of WE-M1.5, including
WE-M1.5-D and WE-M1.5-D-R1"*, **authorization: documentation-only milestone closure**, received against repository head
`3733ee9638e06565f584684743811279240b93ca` — the **WE-M1.5-D-R1** CI-record head, whose Linux CI run **206**
(`53038313026`) is independently verified green on the first attempt.

*This file is a **documentation-only closure**. It changes no source file, no test, no generated artifact, no retention
allowance and no benchmark evidence, and it initiates no further verification campaign. It is **not** an authorization for
any further WE-M1.5 work: no `WE-M1.5-E`, no `WE-M1.5-D-R2`, no further correction round and no new measurement run is
opened by it. **WE-M1.6 is the next planned milestone and is not authorized for implementation by this directive.** The
previously recorded architectural acceptances of **WE-M1.5-A/R1**, **WE-M1.5-B/R1** and **WE-M1.5-C/R1** are **preserved
as written** — this closure stands on them, it does not re-open, re-argue or restate them.*

---

# Acceptance instruction, as received

> Record final architectural acceptance and closure of WE-M1.5, including WE-M1.5-D and WE-M1.5-D-R1.
> **Authorization: documentation-only milestone closure.**
>
> Accepted implementation revision `4d82f4718b8cec078c6d3b6d64de838c277b9cde`; reviewed head
> `3733ee9638e06565f584684743811279240b93ca`; latest independently verified Linux CI run **206** (`53038313026`), successful.
>
> Final verified baseline: **3 207** TypeScript tests across **131** files; **254** Chromium Playground tests; **130** .NET
> host tests; TypeScript strict type checking passed; production isolation passed; canonical engine bundle unchanged at
> **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.
>
> All three WE-M1.5-D architectural findings are resolved: **F-D01** measurement outcome integrity, **F-D02** browser
> retention boundary evidence, **F-D03** current-document truncation diagnostics. Preserve the previously recorded
> architectural acceptance of WE-M1.5-A/R1, B/R1 and C/R1, including their correction deliveries. The product owner's
> eight manual acceptance tests, completed on 2026-12-30, remain valid; no further manual acceptance cycle is required.
>
> **Accepted architectural posture:** the bounded snapshot-based history architecture is accepted. Preserve the current
> retention allowances — **maxHistoryUndoGroups** default 50 / ceiling 200, **maxHistoryRetainedNodes** default 32 768 /
> ceiling 131 072, **maxHistoryRetainedPayloadBytes** default 8 MiB / ceiling 32 MiB. Distinguish configured history
> allowances from effective undo depth and actual browser memory consumption. The corrected performance evidence is accepted
> as measurement evidence, not as an unrestricted production performance certification. The practical 10–20-page document
> target remains in force.
>
> **Deferred items:** preserve TD-72, TD-73 and TD-74, and the documented limitations concerning formatting-heavy history
> retention, large-document performance and extreme single-paragraph coordinate-index availability. Hybrid history,
> inverse transactions, persistent history and word-level undo remain deferred.
>
> **Required documentation:** create the final WE-M1.5 acceptance record following existing milestone governance conventions;
> reconcile the WE-M1.5 completion and acceptance records, `ROADMAP.md`, `migration-log-v2.md`, and the implementation and
> verification plan acceptance status. Mark WE-M1.5 as formally accepted and closed. Do not modify source code, tests,
> generated artifacts, retention allowances or benchmark evidence. Do not introduce additional performance verification
> campaigns. Commit and push the closure record and confirm CI. WE-M1.6 is the next planned milestone but is not authorized
> for implementation by this closure directive.

---

## 1. What this acceptance closes

| Item | Disposition |
|---|---|
| **WE-M1.5** as a milestone | **formally accepted and closed** at head `3733ee9638e06565f584684743811279240b93ca`. The milestone's five checkpoints — **CP0** (planning), **A** (engine), **B** (browser session), **C** (keyboard and toolbar), **D** (final verification and measurement) — and their corrective deliveries are complete, verified and accepted. **No WE-M1.5 work remains open.** |
| **WE-M1.5-D** — final performance, history retention and verification | **formally accepted**, at its implementation revision `f76f94e464016755234c28cf94e7087ed96f80df` as reviewed by the D-R1 round, and **as corrected by WE-M1.5-D-R1**. The retention verification, the bounded published diagnostics, the workload matrix, the extended editing and memory behaviour, the reproducible evidence and the regression gates are the accepted shape of the milestone's verification layer. |
| **WE-M1.5-D-R1** — targeted measurement and diagnostics correction | **formally accepted** at implementation revision `4d82f4718b8cec078c6d3b6d64de838c277b9cde`. This is the accepted implementation revision of the milestone: it is the tree the closure directive names, and the tree whose evidence is cited in §5 below. |
| **F-D01** (P1) — measurement outcome integrity | **closed and accepted.** A published distribution may now describe **only operations that were confirmed to have happened**. The engine tool prepares a valid restoration for every intended successful sample and alternates undo and redo; every measured stage publishes **attempted / confirmed / other-outcome / guard-expiry** counts beside its distribution; browser completion predicates prove the intended change — generation-qualified state, canonical readback, operation-specific envelopes — rather than a condition that could already hold before the gesture; guard expirations are excluded from latency distributions; and a stage that could only be driven once is labelled **not measured** with its refusal reason. The formatted 60 000-character workload's misleading zero-millisecond median is gone: every timed undo and redo stage now reports **25 attempted, 25 restored, other outcomes none**, and the repeated-cycle stage reports **500, 470, 220, 100 and 40** confirmed restorations with `charge unchanged | true`. |
| **F-D02** (P1) — browser retention boundary evidence | **closed and accepted.** The **90 %-of-allowance** stopping condition is removed. Each editable workload walks from a **fresh history baseline** to the **first allowance that actually binds** and **20 groups past it** — **70 / 68 / 43 / 31** groups walked, binding at group **51 / 48 / 23 / 11** — re-checking all three allowances after **every** group (**0** readings outside them), and reading undo and redo after the boundary (both `restored`). *Allowance reached*, *history record declined* and *forward transaction refused* are recorded as three distinct events, and the workload that cannot be exercised reports its actual refusal rather than a claimed success. |
| **F-D03** (P2) — current-document truncation diagnostics | **closed and accepted.** `HistorySummary.documentTruncated` separates **this document's** truncation from the history instance's **lifetime** telemetry, with the per-document baseline rebased only when an open actually supersedes a different snapshot identity. A newly opened or successfully replaced document reports its **own original empty history** — `state: "at-beginning"`, `truncated: true` beside `documentTruncated: false` in the published reading after a replacement — truncation of the current document stays distinguishable from reaching its original beginning; a failed replacement leaves the current document's reading untouched; lifetime `truncated` / `retiredGroups` / `oversizedEntries` remain cumulative and are explicitly labelled lifetime. The envelope stays a fixed set of scalars, and **no history operation or retained document state was added for the diagnostic.** |
| The **bounded snapshot-based history architecture** | **accepted** as the milestone's architecture, in the amended **ADR-013** form already adopted at revision **1.3**: an explicitly owned `History` per editing session, entries carrying engine-owned immutable before/after snapshots, reuse rather than copying, oldest-first retirement — and **no** inverse transactions, certification, replay chains or checkpoint escalation. |
| The **three retention allowances** | **accepted exactly as written and unchanged** — see §3.2. No allowance was altered by D, by D-R1, or by this closure. |
| The **corrected performance evidence** | **accepted as measurement evidence**, not as an unrestricted production performance certification — see §3.3. |
| The **10–20-page practical target** | **remains in force** as a planning objective, not as an enforced limit and not as a CI timing assertion. |
| The **product owner's eight manual acceptance tests** | **remain valid** as recorded on **2026-12-30** at `milestones/WE-M1.5-C-R1-Acceptance.md` §2. **No further manual acceptance cycle is required or initiated.** Continuous-typing grouping remains accepted as-is; word-level undo remains a possible future enhancement, not a finding. |
| **WE-M1.5-A/R1**, **B/R1**, **C/R1** acceptances | **preserved unchanged** at `milestones/WE-M1.5-A-Acceptance.md`, `WE-M1.5-B-R1-Acceptance.md` and `WE-M1.5-C-R1-Acceptance.md`. |
| **WE-M1.6** | **next planned milestone, not authorized.** No WE-M1.6 or M2 implementation, planning or scaffolding is opened by this closure. |

---

## 2. The accepted chain

The accepted tree is the **closure head** below. The last commits that changed source, tests or verification tooling are
the **WE-M1.5-D-R1** implementation commit and, before it, the **WE-M1.5-D** implementation commit.

| Role | Commit | Linux CI |
|---|---|---|
| WE-M1.5-A acceptance head | `0eeaf8b844d0a6fdeb74c9d981bac42f7b20b1b2` | run **188** (`52204880682`) — accepted at `milestones/WE-M1.5-A-Acceptance.md` |
| WE-M1.5-B/R1 acceptance | — | accepted at `milestones/WE-M1.5-B-R1-Acceptance.md` |
| WE-M1.5-C-R1 reviewed head | `ef73c29fbfe32fd1efd3c0ca3676f8f968932063` | run **201** (`52646755514`) — accepted at `milestones/WE-M1.5-C-R1-Acceptance.md` |
| WE-M1.5-D WP0 acceptance commit | `bcff19cd1b664cf96fbac5687a678f3353756ee9` | — |
| WE-M1.5-D implementation revision | `f76f94e464016755234c28cf94e7087ed96f80df` | covered by runs **203** and **204** |
| WE-M1.5-D documentation head | `ae54f4172801244ad8f50604a3acdb82b88e392b` | run **203** (`52965384099`) |
| WE-M1.5-D CI record head | `cdeb7a2b2f0aa63aae64078e768f50c3bae3aa02` | run **204** (`52967015021`) — the D-R1 round's reviewed head |
| **WE-M1.5-D-R1 implementation revision** | `4d82f4718b8cec078c6d3b6d64de838c277b9cde` | run **205** (`53036603340`) — the first run covering it, at the documentation head that follows it |
| WE-M1.5-D-R1 documentation head | `d7d6d978cce8e9366f513676a1fd16472a2dc251` | run **205** (`53036603340`), green on the first attempt |
| **Closure directive reviewed head** | `3733ee9638e06565f584684743811279240b93ca` | run **206** (`53038313026`) — engine `164231268787`, host `164231928145`, both `ubuntu-24.04` attempt **1** |
| **Closure delivery head** | `6d25bd931ed199be61858dae41ce0fad7e230270` | run **207** (`53091292831`) — engine `164403200693`, host `164403483643`, both `ubuntu-24.04` attempt **1** (see §8) |

**The CI sequence is recorded as it happened, not smoothed over.** At run **205** the runner completed the whole **254**-case
Playground suite in a **single** invocation in **4 m 0 s** (`20:55:37Z` → `20:59:37Z`), and at run **206** in **3 m 50 s**
(`21:09:06Z` → `21:12:56Z`). On the reviewing Windows machine the same suite exceeded the 30 s per-test timeout on two
heavy inherited cases in a single invocation; a control run with the F-D03 sources reverted to the reviewed head failed the
**same two** cases and passed the same 252, and both pass in isolation, so the condition is machine load rather than the
correction. **No timeout, assertion or admission policy was changed** to obtain a green run, and **no machine-dependent
timing threshold exists in CI** — which is why the runner's green Playground run is recorded as a fact about the runner
and never as a performance claim.

---

## 3. The accepted posture

### 3.1 The architecture

The **bounded snapshot-based history architecture** is accepted: one explicitly owned `History` instance per editing session
— no global stack, no engine singleton — whose entries carry a before snapshot, an after snapshot and before/after logical
selections where available, **reusing engine-owned immutable snapshots rather than copying to record** and counting a shared
adjacent snapshot once. Undo restores the before state, redo the after state; an accepted document-changing edit discards the
redo branch; refused and no-change transactions preserve both; loading a different document clears history; export does not
touch it; disposal releases every retained reference; independent histories are isolated. The history layer is a **consumer**
of accepted WE-M1.4 transaction results and owns no document state (**H-C01**). The original **CP0 hybrid-history proposal
remains superseded**: inverse transactions, certification, replay chains and checkpoint escalation remain **deferred**, not
rejected, and no pending checkpoint depends on them.

### 3.2 The allowances, and the three quantities that must not be confused with them

| Allowance | Default | Ceiling |
|---|---:|---:|
| `maxHistoryUndoGroups` | **50** | **200** |
| `maxHistoryRetainedNodes` | **32 768** | **131 072** |
| `maxHistoryRetainedPayloadBytes` | **8 MiB** | **32 MiB** |

Hosts may **tighten** these; a figure outside the approved range is **refused, never clamped**. On exhaustion the oldest
entries retire, unreachable snapshots are released, truncation is reported, and **an otherwise valid forward edit is never
refused because history cannot be retained** — there is **no artificial document-size limit**. An unmeasurable retained
snapshot is **not** counted as zero cost.

These allowances are **not** the same as the other two quantities, and the accepted records keep the three apart:

| Quantity | What the accepted evidence says |
|---|---|
| **Configured allowance** | the three figures above, published by the product itself in every retention record and in both committed measurement reports. |
| **Effective undo depth** | what a user can actually undo in a given document shape at the default allowances: the **50-group** allowance binds for sparse prose at ~30 000 characters (binding at group **51**), but the **node** allowance binds first at groups **48**, **23** and **11** in the other editable shapes and at edit **5** in the ~6 003-node formatted stress shape — so the practically reachable depth there is **47, 22, 10 and 4** groups, not 50. **A document's shape, not the allowance alone, sets the reachable depth.** |
| **Actual browser or process heap** | **not bounded by the allowances.** Over 60 published snapshots the Node `heapUsed` delta is **43 776 480 – 89 864 424 B** against **930 000 – 4 026 216 B** of published retained payload — **22–47×** the accounting figure — and Chromium's `usedJSHeapSize` is a coarse, quantized observation, not a per-session one. Any future claim that history memory is bounded in the browser must be made against a heap measurement, never against `retainedPayloadBytes`. |

### 3.3 What the evidence is accepted to prove — and not to prove

**Accepted as proved:** that retention is enforced across all three allowances with the figures of the state each operation
leaves behind; that retirement is oldest-first and reported; that repeated restoration does **not** accumulate retained
states (`charge unchanged | true` across **500, 470, 220, 100 and 40** confirmed restorations); that document replacement
leaves `0` groups, entries, snapshots and bytes with the next undo `no-entry`; that disposal zeroes the charge; that
independent sessions are isolated; that the diagnostics envelope stays bounded — **652–706 B** across the **29** published
browser readings, whatever the history held — and cannot itself become an unbounded history; and that every published
distribution describes only confirmed operations.

**Not accepted as proved, and not to be claimed:** that the product is fast. Per **PF-4** no case asserts a duration
threshold, and per **F08** the absence of a timing failure establishes nothing about acceptability. The corrected figures
are **measurement evidence**; performance acceptability remains a separate architectural and product-owner judgement, and
this closure makes no such judgement.

### 3.4 The product-owner target and the fixtures that stand in for it

The practical target of approximately **10–20 letter-size pages** remains in force as a **planning objective**. The
committed fixtures are recorded by **actual character counts, model-node counts, paragraph counts and formatting
characteristics** and are **not** represented as exact physical page counts:

| Fixture | Characters | Paragraphs | Runs | Marked runs | Structural nodes |
|---|---:|---:|---:|---:|---:|
| sparse prose ~30 000 | 30 060 | 167 | 167 | 0 | 336 |
| sparse prose ~60 000 | 60 120 | 334 | 334 | 0 | 670 |
| run/mark-heavy ~30 000 | 30 184 | 154 | 616 | 616 | 1 388 |
| run/mark-heavy ~60 000 | 60 172 | 307 | 1 228 | 1 228 | 2 765 |
| formatted stress shape, 4 000 runs | 29 780 | **1** | 4 000 | 2 000 | 6 003 |

The last row is the established single-paragraph stress shape; it is where the coordinate-index boundary (**TD-74**) shows
up, and it is reported as refused rather than edited.

---

## 4. What this closure does **not** change

| Area | Disposition |
|---|---|
| **Source, tests and artifacts** | **No file under `WebEditor/` other than documentation was touched.** The canonical engine bundle is byte-for-byte the accepted WE-M1.5-C-R1 artifact — **424 678 B** `fcf8b97c…` — and the shared browser and Playground bundles are unchanged. The **3 207 / 254 / 130** baseline is preserved; no assertion, admission policy or resource bound was weakened. |
| **Retention allowances** | Unchanged, at the figures in §3.2. |
| **Benchmark evidence** | No report was regenerated, edited or re-run. The evidence published by **WE-M1.5-D-R1** is accepted **as it stands** and is cited below by digest, having been re-hashed rather than rewritten. |
| **Verification campaigns** | **None opened.** No new measurement run, no new workload, no new fixture. |
| **Deferred items** | **TD-72** (IME correction), **TD-73** (long-paragraph navigation) and **TD-74** (long-paragraph coordinate-index availability) remain **open deferred items**, and the **~6 003-node** stress shape's refusal is recorded as the accepted boundary — not as a defect to be fixed here. |
| **Deferred architecture** | Hybrid history, inverse transactions, certification, replay chains, checkpoint escalation, persistent history, collaborative history and word-level undo remain **deferred**. |
| **Documented limitations** | Preserved: formatting-heavy history retention charges grow faster than prose at equal character counts; large-document projection cost dominates history cost; the extreme single-paragraph coordinate-index limit is a real product boundary. |
| **Out-of-scope work** | No production editor integration, no DJSON schema change, no incremental projection, no document virtualization, no projection optimization, no IME or navigation correction, no WE-M1.6 or M2 functionality. |
| **Prior acceptances** | WE-M1.5-A/R1, B/R1 and C/R1 acceptance records are **not edited**. Their content stands as written. |

---

## 5. Evidence re-verified against this repository, not asserted

Per **PF-1**, every figure quoted by this record was re-read from the repository at the closure head rather than copied from
the D-R1 conversation.

### 5.1 Published bundles

| Bundle | Bytes | SHA-256 | Result |
|---|---:|---|---|
| `WebEditor/EditorEngine/dist/webeditor-engine.esm.js` | **424 678** | `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` | **matches** |
| `WebEditor/EditorEngine/dist-browser/webeditor-browser.esm.js` | **260 723** | `3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1` | **matches** |
| `WebEditor/EditorEngine/dist-playground/webeditor-playground.esm.js` | **58 921** | `1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60` | **matches** |

All three **re-hashed at the closure head** and equal to the identity recorded by WE-M1.5-D-R1, which is itself the identity
inherited from WE-M1.5-C-R1. **No bundle was rebuilt by this closure** — the canonical engine artifact is byte-for-byte the
accepted WE-M1.5-C-R1 artifact.

### 5.2 WE-M1.5-D measurement evidence, re-hashed at the closure head

| File | Bytes | SHA-256 | Result |
|---|---:|---|---|
| `verification/WE-M1.5-D/workloads.json` | **506 864** | `e5b5974998a40a83939e6d253baf29e435fbfaf5d096cb86adfe716a7a35d13b` | **matches** |
| `verification/WE-M1.5-D/workloads.md` | **34 343** | `46e081244e21c3a377ca4ca509a3e4509340533feab49c12a2cbf1b19eeb9ec2` | **matches** |
| `verification/WE-M1.5-D/workloads-manifest.json` | **589** | `1d3ba19a4da99411641d4c89f7e44b026a64fa54845ba9f02c57fe3a94c2b395` | **matches** |
| `verification/WE-M1.5-D/browser.json` | **72 053** | `327ff3b8c42041bcc4706b62f2f1c9e42d6f6f54c4093ea9ec8fe40f9b8c8bac` | **matches** |
| `verification/WE-M1.5-D/browser.md` | **57 767** | `b0df185f7ae9d4340f4f6b52a5f4bbce97a03dede603e1523d4faafe0968481a` | **matches** |
| `verification/WE-M1.5-D/browser-manifest.json` | **526** | `09d40dcee2112d24962a2fbb8aa0a5422a7d3514789585d4c03de5d5648002cb` | **matches** |

**All six files re-hashed at the closure head — every byte count and digest equals the identity recorded by WE-M1.5-D-R1
§5.** The engine retention accounting published by the earlier checkpoint is likewise intact:

| File | Bytes | SHA-256 | Result |
|---|---:|---|---|
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.json` | **18 222** | `c8e3c0aa71e5b916d5a39040c9e0e7ab7a00c595d1a94c532b6ab1fb86fe21e8` | **matches** |
| `verification/WE-M1.5-A-R1/snapshot-retention-r1.md` | **9 035** | `f2d3e1076d13bfcfd2d3b029b3ac6f58e8f1b483f5746683c7cc93f13427f1c3` | **matches** |

— both equal to the identity recorded by `milestones/WE-M1.5-A-R1-Completion.md`, so the deterministic retention accounting
that WE-M1.5-D was required to preserve is intact and unmodified.

The evidence lives **outside `WebEditor/`**, which is what preserves the project compilation and production-isolation
boundaries; the three committed measurement tools (`tools/measure-m1-5-snapshot-retention.mjs`, `tools/measure-m1-5-d-workloads.mjs`,
`tools/measure-m1-5-d-browser.mjs`) are likewise outside the compiled tree, and each report carries its reproduction
command, environment and toolchain, fixture identities, served-asset digests, effective allowances, sample counts and
methodology, timing distributions, retention accounting, limitations, and its own byte count and digest.

### 5.3 Gates at the closure head

The gate results below are those recorded against this head by the **WE-M1.5-D-R1** delivery (§7 of that record) and by
Linux CI runs **205** and **206**; this documentation-only closure re-verifies the **artifact and evidence identities**
(§5.1–§5.2) rather than re-running the suites, and the tree under `WebEditor/` is unchanged since that delivery.

| Gate | Result |
|---|---|
| TypeScript strict type checking | `tsc -p tsconfig.json --noEmit` exit **0** |
| Vitest | **131 files / 3 207 cases** passed |
| Playwright browser smoke tests | exit **0**, **4 passed** |
| Live Blazor interop | `tools/run-blazor-interop.mjs` exit **0** |
| .NET host suite | **130 passed**, 0 failed |
| Production isolation | `tools/verify-production-isolation.mjs` exit **0**, `/playground` not served |
| Chromium Playground | **252 passed** in the batched run + **2 passed** in isolation = **254**, with the batched-run timeouts attributed to the local machine as recorded in §2 |
| Performance thresholds | **none added** — no duration assertion and no machine-dependent figure in CI (**PF-4**, **F08**) |
| Linux CI | run **206** (`53038313026`) — engine job `164231268787` and host job `164231928145`, both `ubuntu-24.04`, both green on attempt **1** |

---

## 6. Deferred items and preserved limitations

| Item | Status |
|---|---|
| **TD-72** — IME correction | **open deferred item.** |
| **TD-73** — long-paragraph navigation | **open deferred item.** |
| **TD-74** — long-paragraph coordinate-index availability | **open deferred item.** The ~6 003-node single-paragraph stress shape is refused with `playground.oversizeProjection` / `coordinate-index-unavailable:aggregateIndexBudgetExceeded` (engine-side `transaction.budgetExceeded` on `splitBlock`). This is recorded as the **accepted boundary of the current architecture**, and the refusal reason is recorded rather than inferred: the probe gesture's refusal does **not** establish that all editing of that shape is impossible. |
| **Formatting-heavy retention** | Retention charges grow far faster in run/mark-heavy content than in prose at equal character counts; the node allowance binds first there. Accepted as a documented limitation, not a defect. |
| **Large-document performance** | Projection cost dominates history cost at the upper fixtures. Accepted as a documented limitation; no projection optimization is authorized. |
| **Extreme single-paragraph coordinate index** | A real product boundary at the current architecture. |
| **Hybrid history / inverse transactions / certification / replay chains / checkpoint escalation** | **Deferred**, superseded by the approved A-R1 sequence, not rejected. |
| **Persistent history, collaborative history, word-level undo** | **Deferred.** Word-level undo is a possible future enhancement, not an outstanding finding. |

---

## 7. Governance and reconciliation

| Document | Change |
|---|---|
| `milestones/WE-M1.5-Acceptance.md` | **this record** — the milestone-level acceptance, revision **1.0**. |
| `milestones/WE-M1.5-D-Completion.md` | **§15 appended** — *"Formal architectural acceptance (2026-12-31)"*, superseding the header's reservation sentence in the way the WE-M1.4-P.4.3 completion record's §11 does. The historical body is left intact. |
| `milestones/WE-M1.5-D-R1-Completion.md` | **§10 appended** — *"Formal architectural acceptance (2026-12-31)"*, naming `4d82f471…` as the accepted implementation revision. |
| `milestones/WE-M1.5-ImplementationPlan.md` | revision **1.10 → 1.11**; status line extended to record that the plan is **complete and accepted**; **§19 appended** — acceptance status. |
| `milestones/WE-M1.5-VerificationPlan.md` | revision **1.10 → 1.11**; status line extended to record that the plan is **complete and accepted**; **§21 appended** — acceptance status, including the standing rule that no machine-dependent timing threshold enters CI. |
| `ROADMAP.md` | revision **1.76 → 1.77**; the **WE-M1.5** parent entry changed from *"authorized at CP0 planning scope only"* to **formally accepted and closed**; the **WE-M1.5-D** and **WE-M1.5-D-R1** entries' status phrases updated to accepted; **WE-M1.6** remains planned and unauthorized. |
| `migration-log-v2.md` | revision **1.90 → 1.91**; the header chain extended with the closure clause; a **new appended entry** records the closure. No existing entry is edited. |
| `adr/ADR-013-HistoryOwnershipUndoRedoAndRetention.md` | **unchanged** — already **adopted at revision 1.3**; the closure directive requires no ADR change. |
| `milestones/WE-M1.5-Architecture.md`, `WE-M1.5-HistoryContract.md` | **unchanged** — their status lines describe their own reconciliation history, and the directive's reconcile list does not include them. |
| `milestones/WE-M1.5-A-Acceptance.md`, `WE-M1.5-B-R1-Acceptance.md`, `WE-M1.5-C-R1-Acceptance.md` | **unchanged** — preserved as written. |

**WE-M1.5 is closed.** The next planned milestone is **WE-M1.6**, and it is **not authorized for implementation by this
closure** — it requires its own authorization directive.

---

## 8. The closure delivery head and the Linux CI run at it

| Item | Value |
|---|---|
| Closure directive reviewed head | `3733ee9638e06565f584684743811279240b93ca` — Linux CI run **206** (`53038313026`) |
| Closure delivery head | `6d25bd931ed199be61858dae41ce0fad7e230270` |
| Linux CI at the delivery head | run **207** (`53091292831`), **success**, `2027-01-01T04:56:19Z` → `2027-01-01T05:01:54Z` (5 m 35 s) |

Both jobs passed on the **first** attempt at that head:

* **engine** (`ubuntu-24.04`, job `164403200693`) — strict TypeScript type check, the editor engine build that publishes
  the Blazor asset, upstream fixture provenance, the Vitest unit suite (**131 files / 3 207 cases**), the Playwright browser
  smoke tests and the live Blazor host browser interop test all succeeded.
* **host** (`ubuntu-24.04`, job `164403483643`) — the engine bundle published into the Blazor asset root, the development-only
  browser and Playground artifacts published, the .NET host built with development tooling enabled, the publish output
  verified to contain the generated engine asset, the **.NET tests (130)**, the **Playground browser integration tests**
  (`04:58:27Z` → `05:01:47Z`, **3 m 20 s**, the full **254**-case suite in a single runner invocation) and
  **Default-production isolation** all succeeded.

The closure commit touched **only** the seven documentation files listed in §7, so run **207** is a regression check that the
closure text did not disturb any gate: the counts are unchanged at **3 207 / 254 / 130**, and the canonical engine bundle is
unchanged at **424 678 bytes** with SHA-256 `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`.

No further CI transcription cycle is initiated by this revision. **WE-M1.5** is **formally accepted and closed**; **WE-M1.6**
is the next planned milestone and remains **unauthorized**.

---

## Erratum — TD-73 and TD-74 descriptions (appended at revision 1.1, 2026-12-31)

**Scope.** Narrowly documentary. Identified during **WE-M1.6-CP0** planning. **WE-M1.5 is not reopened**, its acceptance
is not amended, no gate is re-run, no artifact changes, and **the body of this record above stands exactly as written**
— including the two sentences corrected below, which are left in place rather than rewritten so that the historical record
of what the acceptance said remains inspectable.

**What the record says.** §5 ("what this closure does not change") states:

> | **Deferred items** | **TD-72** (IME correction), **TD-73** (long-paragraph navigation) and **TD-74**
> (long-paragraph coordinate-index availability) remain **open deferred items** … |

and §6 ("Deferred items and preserved limitations") lists:

> | **TD-73** — long-paragraph navigation | **open deferred item.** |
> | **TD-74** — long-paragraph coordinate-index availability | **open deferred item.** … |

**Correction.** Both parenthetical labels are wrong. Per `WE-TECHNICAL-DEBT.md`, which is the authoritative register:

| Item | Correct description |
|---|---|
| **TD-72** | Native IME reliability, deferred with unresolved native functional acceptance. **Described correctly in the record.** |
| **TD-73** | **Whole-document interaction cost** — an interaction costs time proportional to the document rather than to the keystroke, with the engine transaction (P-3) and the projection rebuild, observer reattachment and host paint (P-5) dominating. **Not** "long-paragraph navigation". |
| **TD-74** | **Long-paragraph vertical navigation** — vertical navigation inside a single paragraph spanning more than the viewport moves neither the layer's retained logical selection nor Chromium's own caret, verified at 20 006 and 100 002 characters at offsets 0 and 1 000, working at 5 000 characters and on every multi-block shape. **This is the long-paragraph navigation item.** |
| Extreme coordinate-index availability | A separate accepted limitation, recorded as such; it is **not** TD-74. The §6 row's substance about the ~6 003-node stress shape and its `coordinate-index-unavailable:aggregateIndexBudgetExceeded` refusal is correct as evidence — only the **TD-74 label** attached to it is wrong. |

**Why it matters.** The register states in TD-74's own wording that the item "is a navigation behaviour question, not a
performance question, and it is not a TD-73 symptom". Carrying the labels forward in their transposed form would merge a
performance-cost item and a navigation-behaviour item into one, and would point a future reader at the wrong subsystem when
they went looking for either.

**Disposition.** **TD-72, TD-73 and TD-74 all remain open deferred items**, unchanged in substance, severity and status.
**WE-M1.6 inherits all three and resolves none of them.** The register records the corresponding note at
`WE-TECHNICAL-DEBT.md` revision 1.73. No CI transcription cycle is initiated by this erratum.
