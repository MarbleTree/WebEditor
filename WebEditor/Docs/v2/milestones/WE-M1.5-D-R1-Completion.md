# WE-M1.5-D-R1 — Targeted measurement and diagnostics correction: completion record

**Directive:** WE-M1.5-D-R1 — Targeted Measurement and Diagnostics Correction, three findings **F-D01** (P1), **F-D02**
(P1) and **F-D03** (P2) against the conditionally accepted **WE-M1.5-D** delivery.
**Implementation revision reviewed:** `f76f94e464016755234c28cf94e7087ed96f80df`.
**Reviewed HEAD:** `cdeb7a2b2f0aa63aae64078e768f50c3bae3aa02` — the head whose Linux CI run `52967015021` (**#204**) the
architect independently verified.
**Baseline carried in:** **3 203** TypeScript tests across **131** files, **254** Chromium Playground tests, **130** .NET
host tests, production isolation passed, and the canonical engine and shared browser artifacts unchanged from **C-R1**.
**Date:** 2026-12-31
**Status:** all three findings corrected, the affected evidence regenerated from the corrected tools, every inherited gate
re-run green, the canonical engine bundle confirmed byte-for-byte unchanged; **submitted for architectural review, with
acceptance not claimed by this record.**

---

## 1. What this checkpoint is

WE-M1.5-D's architecture, retention allowances, lifecycle behaviour and the product-owner's manual acceptance are **not**
re-opened. What failed is narrower: two of the checkpoint's own measurement tools counted operations that had not
happened, one retention walk stopped short of the boundary it was built to reach, and one diagnostic answered a question
about a document that was no longer in force.

| Finding | Priority | Where | What was wrong | What this checkpoint does |
|---|---|---|---|---|
| **F-D01** | P1 | `tools/measure-m1-5-d-workloads.mjs`, `tools/measure-m1-5-d-browser.mjs` | Sample durations were aggregated regardless of whether the named operation actually performed. The engine's `timedRestore` timed empty-history answers as restorations — the run/mark-heavy ~60 000 shape reported `restored x7, no-entry x18` with **median 0.00 ms**, and the stress shape `restored x1, no-entry x24` with **p95 0.11 ms**. In the browser tool several completion predicates were already satisfied **before** the gesture ran. | Every stage prepares a valid starting state, performs one named operation, and is closed by a proof of **that** operation's published outcome. Distributions are built only from confirmed samples; attempted, confirmed, other-outcome and guard-expiry counts are published beside them. |
| **F-D02** | P1 | `tools/measure-m1-5-d-browser.mjs` | The retention walk ended when retained nodes reached **90 %** of an allowance, so the browser evidence never showed the first allowance actually binding, never edited past it, and never restored after eviction. | The premature stop is removed. Each editable workload walks from a fresh history baseline to the **first allowance that actually binds**, continues **20 groups beyond it**, re-checks all three allowances after **every** group, and restores undo and redo after the boundary. |
| **F-D03** | P2 | `browser/src/session.ts`, `playground/src/host.ts` | `historyState()` derived its trimmed state from the history instance's **lifetime** truncation flag, so a document opened on top of a truncated history was reported as `trimmed` although that document had never lost a group. | The session keeps the lifetime counters as they stood when the current document's activation was established and publishes `documentTruncated` beside the lifetime `truncated`. The host's `trimmed` rung reads the current-document reading. |

**This is an evidence-integrity and diagnostic-consistency correction.** No history architecture, no inverse transactions,
no allowance value, no projection optimisation, no word-level undo, no IME or long-paragraph navigation change, no
production editor integration and no WE-M1.6 work is introduced. **TD-72, TD-73 and TD-74 remain open**, and **no
machine-dependent timing threshold was added to CI**.

---

## 2. F-D01 — measurement outcome integrity

### 2.1 The defect, stated precisely

Both tools timed an operation and then accepted **any** observable change as its completion.

In the engine tool, `timedRestore` called `history.undo(...)` and pushed the elapsed time whatever the history answered.
Once the retained branch was exhausted — which it always was, because the editing stages had consumed it — every further
sample was an empty-history answer, and an empty-history answer is cheap. The published row therefore mixed 7 real
restorations with 18 refusals and reported the mixture's median:

```
| redo | 25 samples | median 0.00 ms | p95 32.58 ms | min 0.00 ms | max 43.18 ms | restored x7, no-entry x18 |
```

A median of **0.00 ms** for a restoration is not a fast restoration; it is the arithmetic of a distribution that should
not have contained those samples at all.

In the browser tool the same shape of error appeared as predicates that were **already true** before the gesture: typing
was closed by "the projection contains `z`" (the previous sample had typed a `z`), and the restoration stages compared
projected text, which splitting, merging and marking leave unchanged. A refusal could therefore be timed as the operation
it names.

### 2.2 The engine tool correction

`timedRestore` now takes a **preparer** and an **adopter** and separates outcomes:

* **Preparation runs outside the timed span.** Before an undo sample, if the branch holds no group, one separate group is
  seeded at the head of the first paragraph — a position valid in every state the stage can be in, which matters because a
  restoration has already adopted an earlier state of the document and a running offset can sit past the end of that state's
  paragraph. Before a redo sample, if the branch holds no redo group, an undo crossing is performed first (and counted
  separately as a preparation, not as a sample).
* **Alternation.** Undo and redo stages cross the branch in both directions, so a sample consumes what the previous sample's
  preparation produced rather than running the branch out.
* **Adoption.** A restored snapshot is adopted as the stage's current state, so the next sample operates on the document the
  restoration actually produced.
* **Outcome separation.** Each sample is classified `applied`, `restored`, `refused`, `no-entry`, `no-change` or
  `guard-expired`. Only confirmed samples enter the distribution; the rest are tallied beside it, and a stage with no
  confirmed sample is reported **`not measured`** rather than as a zero.

The same discipline was applied to the other stages that can refuse. The corrected run publishes, for **all five**
workloads:

```
| undo | 25 samples | … | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | … | attempted 25 | restored 25 | other outcomes none |
```

and, where the operation genuinely cannot be performed, the refusal instead of a distribution:

```
| splitBlock + record | not measured | attempted 25 | applied 0 | forward edit refused by the engine transaction.budgetExceeded x25 |
```

**No allowance was changed to make the intended operations available** — the preparation creates the state the stage
names, it does not widen the bound.

### 2.3 The browser tool correction

Each stage now states what the page must publish for the gesture to count:

| Stage | Proof of that gesture |
|---|---|
| typing | the presented text is the previous text with **exactly one copy** of the intended character inserted at one position (`insertionProof`) — not "the text contains `z`" |
| group boundary | `pendingGroup` is `false` **and** the published `undoGroups` count grew, so a boundary that failed to close coalesces the next keystroke and the count does not move |
| formatting | the projected **italic element count** changes (a mark leaves the projection text unchanged), beside the page's own `setMarks` envelope |
| paragraph split / merge | the paragraph count is recorded **before and after independently**, and the step must be exactly +1 / −1 |
| undo / redo | the page's own outcome envelope: `status: 'restored'`, `canonicalAdvanced: true`, `projectionFailed !== true`, **and** strictly increasing `snapshotGeneration` **and** `projectionGeneration` |
| restoration cycles | a cycle counts only when both presses restored **and** the generations advanced past the previous cycle's; the projection must return to the shape it started from (text, paragraph count and marked runs) |
| warm-up | held to the same proof as the measured samples, so a stage cannot begin from a state it never reached |
| guard expiry | counted beside the distribution and excluded from it, never timed as the operation |

The generation pair is published beside the figures so a reader can see the advancement rather than trust it:

```
- **undo through the toolbar control**: 25 samples | median 140.81 ms | p95 167.31 ms | … | generations advanced for every confirmed restoration: snapshot 92 -> 119 | projection 92 -> 119
```

Two hazards the corrected walk had to handle are recorded in the tool: the Playground's **single report slot** returns the
previous command's envelope unless the read is keyed to the bytes already in the report (the reviewed tool's own version of
F-D01, reproduced while probing and then fixed), and a **disabled** history control must be reported as
`control-disabled` rather than clicked until Playwright's actionability check times out.

Single-sample stages are labelled as such rather than presented as distributions:

```
| formatting through the control | 1 samples | … | single successful sample, not a distribution |
```

### 2.4 The 4 000-run stress fixture

The reviewed run probed one keystroke and concluded that the whole shape could not be edited. The corrected tool probes
each keyboard family separately and publishes the page's own reason for each:

```
- **probe: typing a character**: refused (guard-expired) | gesture insertText | … | code playground.oversizeProjection | detail coordinate-index-unavailable:aggregateIndexBudgetExceeded | events 1 | dispatched 0 | refused 1 | ownershipRefusals 1
- **why this shape refuses the gestures**: typing playground.oversizeProjection (…) | split playground.oversizeProjection (…) | merge playground.oversizeProjection (…) | the document opened and projected 29780 characters of presented text, so the refusal is the browser layer's coordinate index for this shape, not the document and not the history layer | the engine tool measures the same fixture and reports the engine's own refusal codes there | TD-74 remains open and is not resolved here
```

The document **does** open and project — 1 paragraph element, 4 003 projected elements, 29 780 characters — so the refusal
is specific to the browser layer's coordinate index for a 4 000-run paragraph. It is not evidence that all editing is
impossible in the shape, and the engine tool measures the same fixture and reports the engine's own code there
(`transaction.budgetExceeded` on `splitBlock`). **Resolving TD-74 or its related constraints is not authorised here**, and
every browser row for this shape is reported `not measured`, never zero.

---

## 3. F-D02 — browser retention boundary evidence

The reviewed walk's completion condition was `retainedNodes >= 0.9 * allowance`, which ends the walk **before** the
allowance binds. The condition is removed. The walk now runs to a cap of **70 groups** — the 50-group allowance plus
**20 groups beyond the first binding** — and its stopping condition is the binding itself plus the past-binding count.

For each editable workload the walk starts from a **fresh history baseline** (the same fixture re-opened, with the
generation recorded), creates distinct confirmed editing groups, and after **every** group re-reads the published retention
record and checks it against all three allowances:

| Workload | First binding | Groups walked | Beyond the binding | Allowance checks | Outside the allowances | After the boundary |
|---|---|---:|---:|---:|---:|---|
| sparse prose ~30 000 | group 51 — `undoGroups 50 of the 50 allowance`, 17 136 of 32 768 nodes | 70 | 19 | 70 | 0 | undo `restored`, redo `restored` |
| sparse prose ~60 000 | group 48 — `undoGroups 47`, 32 160 of 32 768 nodes | 68 | 20 | 68 | 0 | undo `restored`, redo `restored` |
| run/mark-heavy ~30 000 | group 23 — `undoGroups 22`, 31 798 of 32 768 nodes | 43 | 20 | 43 | 0 | undo `restored`, redo `restored` |
| run/mark-heavy ~60 000 | group 11 — `undoGroups 10`, 30 361 of 32 768 nodes | 31 | 20 | 31 | 0 | undo `restored`, redo `restored` |
| formatted stress shape | not reached — the page refused the typing gesture (see §2.4) | not measured | not measured | not measured | not measured | not measured |

**Reaching an allowance, declining a history record and refusing a forward transaction are three different things, and the
report separates them in one row:**

```
- **allowance reached vs record declined vs transaction refused**: reached | group 51: undoGroups 50 of the 50 allowance | … | history records declined | none: every confirmed group grew the branch or was retired by an allowance | forward transactions refused | none: every typed character reached the projection
```

The browser walk's own depth is now stated as a measured number rather than a stopping condition, and the reviewed run's
figures — which stopped at 30 383 and 30 471 of the 32 768-node allowance, at 16 and 5 groups — are superseded by the
rows above. **Where a workload cannot be exercised, the report says so and does not claim post-boundary verification
succeeded.** The accepted engine retention tests and accounting are unchanged.

---

## 4. F-D03 — current-document truncation diagnostics

### 4.1 The defect

`retention.truncated` and `retention.retiredGroups` are **lifetime** telemetry on the history instance: they describe every
document the history has ever held, and `activate` clears the branches without rewinding them. The host derived the
`trimmed` rung from that flag, so after a document replacement the new document — whose branch had never lost a group —
was reported as `state: trimmed`. "This document ran out of history" and "some document in this session's life ran out"
were the same field.

### 4.2 The correction

* `HistorySummary` gains **`documentTruncated`**, computed in `session.ts` as
  `retention.retiredGroups > baseline || retention.oversizedEntries > baseline`.
* The baseline is **two scalars** — `historyDocumentRetiredGroups`, `historyDocumentOversizedEntries` — captured in the
  successful-activation branch of `openLocked`, and **only** when the open supersedes a different snapshot identity
  (`replacedIdentity === null || replacedIdentity !== created.snapshot.identity`). Re-opening the document already in force
  keeps that document's own reading; a **failed** open never reaches the commit, so the document in force keeps its reading
  exactly.
* `host.ts` reads `summary.documentTruncated` for the `trimmed` rung and publishes **both** `truncated` (lifetime) and
  `documentTruncated` (this document) in the same bounded envelope.

**No history operation and no additional retained document state was introduced for the diagnostic** — two numbers are
kept, not a copy of a retention record — and the envelope stays a fixed set of scalars.

### 4.3 The visible difference, in the browser evidence

```
- **retention after the replacement**: { … "undoGroups":0, "entries":0, "retiredGroups":20, "truncated":true, "documentTruncated":false … }
- **replacement reports an original empty history**: yes | this document has never been evicted, even though the session's lifetime chain reports truncated true and retiredGroups 20
```

A newly opened document at the start of a session still reports `truncated: false, documentTruncated: false`, and a
document that is itself truncated reports `documentTruncated: true` — the three states are distinguishable in one read.

---

## 5. Regenerated evidence

Both tools were re-run from the corrected sources, and the served-asset identities were proved **before** measuring.

| Item | Value |
|---|---|
| Engine run | `2026-12-31T19:27:59.628Z`, 3 warmup / 25 measured samples, 60 editing groups, heap corroboration taken with `--expose-gc` |
| Browser run | `2026-12-31T19:15:49.414Z`, 3 warmup / 25 measured samples, group walk cap 70 (allowance 50 + 20 past the first binding), stage guard 30 000 ms, probe guard 10 000 ms, host on port 5199 |
| Environment | `win32 x64`, Node `v26.14.0`, Chromium `159.0.8154.6` |
| Served engine | 424 678 B `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **unchanged** |
| Served browser layer | 260 723 B `3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1` — the F-D03 session change |
| Served Playground | 58 921 B `1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60` — the F-D03 host change |
| Effective allowances | defaults 50 groups / 32 768 nodes / 8 MiB, ceilings 200 / 131 072 / 32 MiB — **published in both reports, changed by neither run** |

**One further integrity point found while regenerating:** the engine tool's heap-corroboration closure is skipped when
`--expose-gc` is absent, which left the accounting row beside it reading `0 retained payload bytes, 0 retained nodes` for a
session that had never been edited. The publishing loop now runs whether or not a synchronous collection point exists, so
the accounting row describes the session it names and only the delta is reported `not measured`.

**Heap stays separate from accounting.** The regenerated `--expose-gc` rows are:

| Workload | `heapUsed` delta over 60 published snapshots | Published accounting for the same session |
|---|---:|---:|
| sparse prose ~30 000 | 47 841 352 B | 2 140 011 payload bytes, 17 136 nodes |
| sparse prose ~60 000 | 89 864 424 B | 4 026 216 payload bytes, 32 160 nodes |
| run/mark-heavy ~30 000 | 55 078 376 B | 1 588 104 payload bytes, 31 786 nodes |
| run/mark-heavy ~60 000 | 52 373 296 B | 1 515 261 payload bytes, 30 349 nodes |
| formatted stress shape | 43 776 480 B | 930 000 payload bytes, 30 015 nodes |

Chromium's `usedJSHeapSize` is recorded per workload as a coarse observation (for example `116 000 000` of `177 000 000`
total, quantized) and is explicitly **not** a per-session figure. **No actual heap consumption is inferred from canonical
payload size**, and where a figure could not be obtained it reads `not measured`.

**Committed evidence, all outside `WebEditor/`** (`verification/**` is LF-pinned by `.gitattributes`, so the digests below
are the committed bytes):

| File | Bytes | SHA-256 |
|---|---:|---|
| `verification/WE-M1.5-D/workloads.json` | 506 864 | `e5b5974998a40a83939e6d253baf29e435fbfaf5d096cb86adfe716a7a35d13b` |
| `verification/WE-M1.5-D/workloads.md` | 34 343 | `46e081244e21c3a377ca4ca509a3e4509340533feab49c12a2cbf1b19eeb9ec2` |
| `verification/WE-M1.5-D/workloads-manifest.json` | 589 | `1d3ba19a4da99411641d4c89f7e44b026a64fa54845ba9f02c57fe3a94c2b395` |
| `verification/WE-M1.5-D/browser.json` | 72 053 | `327ff3b8c42041bcc4706b62f2f1c9e42d6f6f54c4093ea9ec8fe40f9b8c8bac` |
| `verification/WE-M1.5-D/browser.md` | 57 767 | `b0df185f7ae9d4340f4f6b52a5f4bbce97a03dede603e1523d4faafe0968481a` |
| `verification/WE-M1.5-D/browser-manifest.json` | 526 | `09d40dcee2112d24962a2fbb8aa0a5422a7d3514789585d4c03de5d5648002cb` |

---

## 6. New regression coverage

| Case | File | What it pins down |
|---|---|---|
| a successfully replaced document reports its own empty branch, not the truncation of the document it replaced | `playground/tests/history-state.test.ts` | `state: at-beginning`, `documentTruncated: false` while `truncated: true` and `retiredGroups` stay cumulative |
| a refused replacement leaves the diagnostic state of the document in force exactly as it was | `playground/tests/history-state.test.ts` | a failed `open` changes no field of the current document's reading |
| the replacement document can be truncated in its own right, and only then does the flag return | `playground/tests/history-state.test.ts` | the flag follows the current document binding, not the lifetime one |
| the replacement document is bounded in its own right, and a refused open keeps the current reading | `browser/tests/m15-d-lifecycle.test.ts` | the same three readings at the session layer, with the retention invariants re-checked after every step |
| V-D-R-11 (extended) | `browser/tests/m15-d-lifecycle.test.ts` | the existing replacement-after-truncation case now also asserts `documentTruncated === false` beside the cumulative `retiredGroups: 3` and `truncated: true` |

The count moves **3 203 → 3 207** by **addition**; no inherited assertion was changed or weakened.

---

## 7. Verification gates at the delivered head

| Gate | Result |
|---|---|
| Strict typecheck | `tsc -p tsconfig.json --noEmit` exit **0** |
| TypeScript unit suite | **131 files / 3 207 cases pass** — the accepted **3 203** plus the four F-D03 cases |
| Playwright smoke tests | exit **0**, **4 passed** |
| Live Blazor interop | `tools/run-blazor-interop.mjs` exit **0** |
| Chromium Playground suite | `tools/run-playground.mjs` — **254** cases, all green, in two invocations (see the note below) |
| .NET host suite | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` — **130 passed**, 0 failed |
| Default-production isolation | `tools/verify-production-isolation.mjs` exit **0**, `/playground` not served |
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged**, **no re-pin**: no file under `WebEditor/EditorEngine/src/` was modified |
| Performance thresholds | **none added**; no duration assertion and no machine-dependent figure in CI (**PF-4**, **F08**) |
| Linux CI | see §8 |

**Playground gate note.** The full 254-case suite run as a single invocation on this Windows machine currently exceeds the
30 s per-test timeout on the two heaviest inherited cases — `e2e/playground/performance.spec.ts` ("repeated editing retains
at most the allowance and reports the rest as dropped", 260 `page.keyboard.type` calls) and `e2e/playground/playground.spec.ts`
("navigating away and back leaves one host, one root and one projection (R1 F05)"). A **control run** with the F-D03 sources
(`browser/src/session.ts`, `playground/src/host.ts`) reverted to the reviewed head fails the **same two** cases and passes the
same 252, so the condition is machine load rather than this correction: the same fixtures and the same unchanged engine bundle
measured about four times slower in pure Node on the same day, and the F05 case consumes 28–29 s of its 30 s budget even when
run completely alone. The suite was therefore run in two invocations — **252 passed** with those two cases excluded and **2
passed** for the two cases alone — which is the whole 254-case suite green. **No timeout, assertion or admission policy was
changed**, and Linux CI runs the same suite in a single invocation as the authoritative gate.

---

## 8. Delivery record

| Item | Value |
|---|---|
| Reviewed HEAD | `cdeb7a2b2f0aa63aae64078e768f50c3bae3aa02` (Linux CI run 204, `52967015021`) |
| Implementation commit | `4d82f4718b8cec078c6d3b6d64de838c277b9cde` |
| Delivered HEAD | `d7d6d978cce8e9366f513676a1fd16472a2dc251` (the documentation commit that follows the implementation commit; see §8.1) |
| Linux CI at the delivered head | run **205** (`53036603340`), **success** (see §8.1) |

**Changed:** `browser/src/session.ts`, `playground/src/host.ts`, `browser/tests/m15-d-lifecycle.test.ts`,
`playground/tests/history-state.test.ts`, `tools/measure-m1-5-d-workloads.mjs`, `tools/measure-m1-5-d-browser.mjs` and the
six files under `verification/WE-M1.5-D/`. **Reconciled:** `milestones/WE-M1.5-D-Completion.md` (§6, §7, §8, §11, §13
updated to the regenerated evidence), `WE-M1.5-VerificationPlan.md` (**1.10**, new §20), `WE-M1.5-ImplementationPlan.md`
(**1.10**, new §18 with **AC-DR1-01…AC-DR1-03**), `ROADMAP.md` (**1.76**) and `migration-log-v2.md` (**1.90**).

### 8.1 The delivered head and the Linux CI run at it

| Item | Value |
|---|---|
| Delivered head | `d7d6d978cce8e9366f513676a1fd16472a2dc251` |
| Linux CI run | **205** — `53036603340` (`WE-M1 toolchain verification`, `master` push, attempt **1**) |
| Result | **success**, `2026-12-31T20:53:04Z` → `2026-12-31T20:59:43Z` (6 m 39 s) |

Both jobs passed on the **first** attempt at that head:

* **engine** (`ubuntu-24.04`) — strict TypeScript type check, the editor engine build that publishes the Blazor asset,
  upstream fixture provenance, the Vitest unit suite (**131 files / 3 207 cases**), the Playwright browser smoke tests and
  the live Blazor host browser interop test all succeeded.
* **host** (`ubuntu-24.04`) — the engine bundle published into the Blazor asset root, the development-only browser and
  Playground artifacts published, the .NET host built with development tooling enabled, the publish output verified to
  contain the generated engine asset, the **.NET tests (130)**, the **Playground browser integration tests**
  (`20:55:37Z` → `20:59:37Z`, 4 m 0 s) and **Default-production isolation** all succeeded.

The runner completed the whole **254**-case Playground suite in a **single** invocation in 4 m 0 s — the same suite that
exceeded the 30 s per-test timeout on two heavy cases in a single local invocation on this Windows machine (§7 note). The
local condition is machine load, not this correction, and no timeout or assertion was altered to accommodate it.

No further CI transcription cycle is initiated by this revision. **WE-M1.5-D-R1** remains **implemented and submitted for
architectural review**; formal acceptance of **WE-M1.5-D-R1**, **WE-M1.5-D** or **WE-M1.5** as a milestone is not recorded,
and **WE-M1.6** is not authorized.

---

## 9. What this record does **not** claim

* It does **not** accept **WE-M1.5-D-R1**, **WE-M1.5-D**, or **WE-M1.5** as a milestone; it submits this correction for
  architectural review.
* It does **not** change any retention allowance, and it does not re-open the accepted history architecture, lifecycle
  behaviour or the product-owner's manual acceptance.
* It does **not** claim satisfactory performance. The corrected figures are evidence; acceptability remains a separate
  architectural and product-owner judgement, and no threshold was added to CI.
* It does **not** claim that the allowances bound browser or process heap — the heap rows remain labelled corroboration.
* It does **not** resolve **TD-72**, **TD-73** or **TD-74**, and it does not edit the technical-debt register.
* It does **not** revive hybrid history, inverse transactions, certification, replay chains or checkpoint escalation, and
  it does not advance to **WE-M1.6**.

---

## 10. Formal architectural acceptance (2026-12-31)

**This section supersedes the header's reservation sentence and §9's first bullet.** Both record the disposition *at the
delivered head* — correction submitted for architectural review — and are retained as written because completion records are
historical. As of 2026-12-31 the reservation no longer stands.

**WE-M1.5-D-R1 is formally accepted and closed**, and with it **WE-M1.5-D** and **WE-M1.5** as a milestone, by
`milestones/WE-M1.5-Acceptance.md` (revision 1.0) at closure head `3733ee9638e06565f584684743811279240b93ca`, whose Linux
CI run **206** (`53038313026`) is green on the first attempt. **`4d82f4718b8cec078c6d3b6d64de838c277b9cde` is the accepted
implementation revision of the milestone** — the tree the closure directive names, and the tree whose published evidence
(§5) is accepted as it stands, having been re-hashed rather than regenerated.

**What acceptance adopts as the accepted shape:** the outcome-separated measurement contract — every published distribution
built only from confirmed operations, with attempted, confirmed, other-outcome and guard-expiry counts beside it, and with
unavailable measurements reported as unavailable rather than as zero; the fresh-baseline retention walk that runs to the
first allowance that actually binds and **20 groups past it**, re-checking all three allowances after every group, and that
separates *allowance reached* from *history record declined* from *forward transaction refused*; and the current-document
truncation reading `documentTruncated` beside the lifetime `truncated`, with the post-replacement browser reading
`truncated: true` and `documentTruncated: false` as its visible proof.

**What acceptance does not change here:** the allowances remain **50 / 32 768 / 8 MiB** with ceilings **200 / 131 072 / 32
MiB**; the history architecture, lifecycle behaviour and the product-owner's eight manual acceptance tests of 2026-12-30
stand as previously accepted, with **no further manual cycle required**; **TD-72**, **TD-73** and **TD-74** remain **open
and unchanged**; and **no further WE-M1.5 corrective, measurement or benchmark cycle is authorized or initiated**. The
corrected figures are accepted as **measurement evidence**, not as a production performance certification.

**Governance.** **WE-M1.5 is closed** and **WE-M1.6 is not authorized for implementation by that closure.** The canonical
engine bundle is byte-for-byte unchanged at **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`,
the shared browser and Playground layers carry the F-D03 change recorded in §5, and the acceptance itself changes no source,
test, fixture or artifact.
