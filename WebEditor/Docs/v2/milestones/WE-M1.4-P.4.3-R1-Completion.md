# WE-M1.4-P.4.3-R1 — Targeted Architectural Correction: completion record

**Revision:** 1.1
**Repository:** WebEditor
**Reviewed head:** `d9944b2027b5ab740b7a179cce5c2027c2e9a34c`
**Authorized by:** the WE-M1.4-P.4.3-R1 directive (Targeted Architectural Correction), prerequisite WE-M1.4-P.4.3, and the
final evidence closure that followed it.
**Date:** 2026-12-26

## 0. What this corrective was, and what it deliberately was not

This is a **measurement, evidence and lifecycle corrective**. It changes how the browser layer's seven-stage instrument
attributes time, what the benchmark tool is allowed to claim, and what a disposed session is allowed to retain. It is
**not** a performance optimization and does not claim to have made any interaction faster.

| In scope | Explicitly not done |
|---|---|
| Benchmark evidence integrity (F01), measurement semantics (F02), disposal lifecycle (F03), the TD-73 architectural disposition | No general editor performance optimization; no incremental rendering; no document virtualization; no transaction-architecture change; no snapshot-architecture change; no history or undo/redo functionality; no machine-dependent performance threshold in CI; no paragraph alignment authoring (still deferred to M2); no self-declared formal architectural acceptance |

**TD-73 is acknowledged as a valid architectural performance concern and is not closed.** Its implementation resolution
is deferred until the WE-M1.5 history architecture has been established. **TD-72 remains deferred and unchanged.**

## 1. Work packages

| ID | Package | Result |
|---|---|---|
| F01 | Benchmark evidence integrity — `tools/measure-m1-4-p43-stages.mjs` and its reporting methodology | Rewritten: per-iteration preconditions, outcome separation, path verification, fresh command-completion evidence, wall-only rows for non-transaction interactions, and a **published versioned evidence artifact** |
| F02 | Measurement semantics — the stage-accounting contract | P-1 and P-2 made disjoint; P-7 stopped at its documented endpoint; unmeasured kept distinct from measured zero in the published table; P-5 described as synchronous host DOM attachment rather than paint; per-sample containment replacing the invalid median-subtraction reading; attribution tests made deterministic |
| F03 | Disposal lifecycle | A disposed session records no new performance sample; five deterministic regression cases added |
| TD-73 | Architectural disposition | Recorded in `WE-TECHNICAL-DEBT.md` revision 1.71 §48; **the item stays 🟠 MEDIUM and open** |

### 1.1 What changed in the instrument, and what did not

The instrument's stage vocabulary, its bounded retention, its allowance, its panel and its published payload shape are
unchanged in substance. Three things about it were wrong and are now right:

1. **`InteractionTimer.envelope()` reported overlapping spans.** `eventMs` was the whole handler interval, which *contains*
   the resolutions charged to `resolutionMs`. The two stages overlapped by construction, so no sum of them meant anything
   — including the containment relation the contract states for P-7. `eventMs` is now the handler interval **minus** the
   time charged to P-2, which makes the six inner stages disjoint.
2. **P-7's endpoint was the moment the outcome object happened to be assembled**, not the moment the contract says the
   interaction ends. `StageSpan` now carries `endedAt`, set at the end of the last stage that ran, and P-7 is measured
   `enteredAt → endedAt`. On the applied path that is the moment selection restoration finished.
3. **The collector published no outcome accounting and no containment row.** It now publishes `outcomes` (sample counts
   per transaction status — `applied`, `no-change`, and each refusal status separately) and `containment` (the residual
   computed from the seven figures of **one** sample and then aggregated, with samples missing any stage excluded and
   counted). Both are surfaced through the Playground panel beside the stage rows.

**No behaviour, contract, allowance or architecture changed.** The engine artifact is byte-identical before and after.

### 1.2 The disposal gate

`EditorSession.transact` records a sample only when the session is not disposed. The disposed-session refusal is
**unchanged** — same status, same code, same diagnostics, still returned to the caller — but it is not an interaction
that session performed, so it does not enter the window. Without the gate, `dispose()` cleared the window and every
later attempt repopulated it, so a session taken off the page kept measurement data alive for as long as anything held a
reference to it.

## 2. Measurement results

The corrected baseline is `WE-M1.4-P.4.3-R1-Performance-Baseline.md`. Its headline figures, for a single-character
insertion at a caret:

| Shape | Blocks | Text chars | P-7 median | P-7 max | P-3 | P-5 | Per-sample residual max |
|---|---|---|---|---|---|---|---|
| `small-multi` | 8 | 523 | **1.8 ms** | 3.8 ms | 0.7 | 0.5 | 0.10 ms |
| `medium-multi` | 40 | 5 090 | **5.1 ms** | 7.7 ms | 1.9 | 2.0 | 0.10 ms |
| `medium-long` | 1 | 5 000 | **2.7 ms** | 4.6 ms | 1.1 | 0.3 | 0.10 ms |
| `large-multi` | 120 | 20 148 | **10.0 ms** | 14.3 ms | 4.0 | 4.1 | 0.20 ms |
| `large-long` | 1 | 20 006 | **5.1 ms** | 9.0 ms | 2.4 | 0.4 | 0.00 ms |
| `extended-multi` | 400 | 100 960 | **34.6 ms** | 41.6 ms | 13.1 | 15.4 | 0.20 ms |
| `extended-long` | 1 | 100 002 | **20.9 ms** | 29.7 ms | 10.5 | 6.0 | 0.10 ms |

**The finding TD-73 registers is unchanged by this corrective** — interaction cost still tracks document size, and P-3
and P-5 still dominate (**82 %** of P-7 on `extended-multi`). What changed is that the figures now describe the operation
each row names, on a document that matches the shape each row names, ending in the outcome each row names.

**The instrument's own accounting is now internally consistent.** Across the **56** cells that carry seven-stage
figures — **630** containment samples — the per-sample residual median is **0.00 ms** and the maximum is **0.50 ms**, five
ticks of the measured 0.1 ms clock, at `large-multi` / plain-text paste. **210 samples are excluded, and all 210 belong to
the two formatting cells** (`formatBold`, `clearFormat`: 15 per cell × 7 shapes), which enter through a host control rather
than a browser event handler and so produce no P-1 figure; a sample missing any of the seven stages is excluded and counted,
never turned into a zero. No cell has a negative residual. The P.4.3 baseline's equivalent column carried **−0.8, −0.4,
−0.2 and −0.1 ms**, which is not a quantity that can exist: it subtracted independently calculated medians from one another.

## 3. What the corrected tool verifies

| Check | What it establishes |
|---|---|
| Per-iteration precondition | the fixture is reloaded through the page's own open control at the start of **every** warm-up and measured iteration, so no iteration measures the state the previous one left behind |
| Window isolation | the window is emptied before the operation and read back after, and must hold **exactly one** sample |
| Outcome match | that sample must end in the status the cell names (`applied`, `no-change`, or a specific refusal code) |
| Formatting preconditions | bold is applied over the fixture's **unmarked** run and cleared over the fixture's **marked** run, located from the fixture geometry, so neither cell can be a no-op |
| Split / merge separation | the split that makes a merge reachable belongs to the merge cell's precondition, outside its window |
| Paste separation | the keystroke the session's single intent slot requires so the clipboard dispatch is not suppressed as the same gesture arriving twice belongs to the paste cell's precondition, outside its window |
| Fresh completion evidence | command completion is established from a **fresh publication** of the page's report cell observed with a `MutationObserver`, plus the page's own projection generation for a control that can republish a byte-identical payload; an envelope already sitting in the cell is never accepted |
| Path verification | a cell that fails any of the above is published as a **path mismatch with its figures withheld**, beside a diagnosis read from the page's own `editing` envelope (`lastGesture`, `lastDispatched`, `lastStatus`, `lastCode`, and the dispatched / refused / duplicates-suppressed / ownership-refusals counters) |
| No invented stages | an interaction that dispatches no transaction publishes **wall time only**, with the Playwright automation round trip and the C# host round trip named, and proves the absence by reading an empty window after every iteration |
| **Outcome read-back** | where the operation has an observable product, the cell reads it back through the page's **existing** inspection interfaces — its projection for a block count and a character count, its P.2c selection inspector for the retained logical selection, its export envelope for a serialization — **after** the measurement and **outside** the timed span. A merge must reduce the block count by exactly one without changing the projected character count; a navigation must move the logical caret; a multi-block selection must put its two endpoints in different blocks; a load must leave the fixture's block and character counts in the projection; a serialization must return its own successful envelope. A sample that ended in the expected status without doing that work is a mismatch, not a figure |
| **Not applicable** | a shape that cannot exercise an operation at all — a single-block fixture has no boundary for a multi-block selection to cross — is published as *not applicable*, naming the part of the shape that decides it, rather than as a zero, a skip or a failure |
| **Proven fixture** | the fixture is re-opened through the page's own control and the open is **proven** by reading the projection back before anything is timed; an open that produced no document (the page's session reset underneath the run, leaving the open control empty) is re-armed and retried rather than measured against an empty page |

**The verification found two defects the P.4.3 run had hidden.** With path checking first installed, the corrected tool
reported **11 mismatched cells**; the diagnosis (`code playground.selectionOutsideProjection`, `ownership refusals 1`)
identified cumulative document drift across iterations. After that was fixed, **4 cells still failed**, all on the single
very long paragraph shapes, for a second reason: the midpoint the tool aims at sits **below the 900 px viewport**, so
`page.mouse.click` resolved the caret outside the projection and the layer refused it. The tool now scrolls the located
boundary into view before clicking. **A figure from a path the cell did not verify is worse than no figure**, so a
mismatched cell publishes none — that rule is what made both failures visible instead of quiet.

**The outcome read-back then found two more things, and both are reported rather than smoothed over.** **(1)** On
`large-long` and `extended-long` — one paragraph of 20 006 and 100 002 characters — `ArrowDown` moves neither the layer's
retained logical selection nor Chromium's own caret, which stays at offset 0; the same keystroke on `medium-long` (5 000
characters) moves the caret 0 → 144, and on every multi-block shape it moves to the next block. Those two cells are
published as path mismatches with their figures withheld, and the mismatch text names the browser's own caret beside the
layer's so a reader can see the finding is not an artefact of reading only the layer. What the layer does with a down-arrow
inside a single paragraph spanning many viewports is a navigation question this corrective does not answer. **(2)** Re-
measuring the paragraph-merge cells with the boundary read-back moved their figures materially — **35.0 ms** on `large-multi`
and **125.7 ms** on `extended-multi`, against an insertion's 10.0 ms and 34.6 ms and a split's 11.2 ms and 37.1 ms on the
same documents — reproduced by a second independent run at 37.4 ms and 123.6 ms. The read-back supports the new figures:
the projection's block count falls by exactly one and its projected character count is unchanged, so the keystroke removed
a paragraph boundary and deleted nothing. The earlier merge figures, published with no read-back, sit at the value a
character deletion produces, and this milestone does not claim they removed a boundary. **A merge is not the mirror image
of a split in this layer** — joining two blocks costs roughly three times what separating them costs — which is TD-73's
finding rather than this corrective's, and does not change TD-73's disposition.

## 4. Deterministic regression coverage

| Case | File | What it asserts |
|---|---|---|
| The envelope charges a resolution to P-2 and takes it out of P-1 | `browser/tests/performance.test.ts` | a handler that performs a resolution reports P-1 and P-2 as disjoint spans whose sum is the handler interval — no double-counting (F02) |
| P-7 is measured independently and contains the stages it is defined to contain | `browser/tests/performance.test.ts` | P-7's endpoint is the end of the last stage that ran, not the end of outcome assembly (F02) |
| The projection stage covers the synchronous host DOM attachment as well as the renderer rebuild | `browser/tests/performance.test.ts` | a host painter that performs observable work is inside P-5; the browser's paint is not (F02) |
| The summary separates applied, no-change and refused outcomes | `browser/tests/performance.test.ts` | the outcome breakdown counts each status separately over the retained window (F01) |
| The containment residual is computed per sample, not from stage medians | `browser/tests/performance.test.ts` | a window whose stage medians would give a negative difference gives a non-negative per-sample residual (F02) |
| An empty window publishes no outcomes and no containment sample | `browser/tests/performance.test.ts` | absence is reported as absence (F02) |
| The containment row is stable for an identical window | `browser/tests/performance.test.ts` | the published row is a function of the window, not of insertion order (F02) |
| A populated window is empty the moment the session is disposed | `browser/tests/performance.test.ts` | F03 |
| A transaction attempted after disposal records no sample | `browser/tests/performance.test.ts` | F03 |
| Repeated disposal changes nothing and records nothing | `browser/tests/performance.test.ts` | F03 |
| The disposed-session refusal keeps its semantics while recording nothing | `browser/tests/performance.test.ts` | F03, refusal behaviour preserved |
| The collector stays empty through the whole disposed lifecycle | `browser/tests/performance.test.ts` | F03 |

**No case depends on wall-clock elapsed time and no case asserts a duration threshold.** The attribution cases that
previously demonstrated their point by spinning a clock inside the measured span are replaced by **deterministic
clock-controlled** fixtures: a wrapped resolution whose returned value and charged cost are asserted exactly, a
controlled `stageNow` sequence, and a host painter that performs observable work. Plan **PF-4** holds — the suites assert
structure, counts and attribution only, so a slow machine produces a slow run rather than a failure.

## 5. Evidence artifact

The complete benchmark result is **committed**, not left in a session working area:

| Path | Bytes | SHA-256 |
|---|---|---|
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json` | 295 801 | `261df69bef7575efaf5b4a0d12987dd6d0b1edac9d6dde8055820ac7d4aea527` |
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.md` | 39 800 | `31be03f45d279c05ddc7a235d80c67dad53c3d8e83c331efea6fe76f84c9c78c` |
| `verification/WE-M1.4-P.4.3-R1/README.md` | reproduction, coverage, provenance, invariants and the disclaimer | — |

The JSON carries, for the whole 7 × 13 matrix: environment (platform, user agent, Chromium and Playwright versions, node
version, measured clock resolution, **iteration counts — 3 warm-up and 15 measured per cell**, page URL), the exact reproduction
command and working directory, every knob's effective value, the SHA-256 and byte count of each of the three served
artifacts, the methodology as published, and per cell the verified/iteration counts — **`iterations: 15` on all 86 cells
that publish figures, and absent on the 3 not-applicable cells** — the outcome breakdown, per-stage `min / median / p95 / max
/ sum` with measured and not-measured counts, the containment row, the **outcome read-back** and the cell's **provenance**. It
also carries a `coverage` block (91 cells, 42 measured by this run, 49 carried, 86 publishing figures, 56 with stage
figures, 3 not applicable, 2 path mismatches, 0 skipped, 37 read-backs) and a `provenance` block naming the earlier run
the carried cells came from. The markdown is generated from the same in-memory report, so the prose cannot drift from the
data.

**The tree sits outside `WebEditor/` deliberately** — `WebEditor/WebEditor.csproj` is an SDK-style project with default
compile items enabled, so anything beneath it is absorbed by the production host's globs. The `.gitignore` rule for the
tool's in-engine `bench/` scratch location is retained; the comment above it now records that the corrected baseline is
published outside the compiled tree. **The original P.4.3 benchmark and its report are retained unchanged as historical
evidence**; this baseline identifies itself as the corrected one and names what it supersedes.

## 6. Verification

| Suite | Result at this head |
|---|---|
| Strict TypeScript typecheck (`node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`) | **exit 0** |
| Engine and browser-layer unit tests (`npm run test:unit`) | **116 files / 2 946 tests passed** — the inherited **116 / 2 936** plus **10** new F02 attribution and F03 lifecycle cases in the existing `performance.test.ts` |
| Allowance inventory | **18** presentation keys, default **200**, ceiling **1 000** — unchanged; no allowance added, retired or widened |
| .NET tests (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) | **130 passed, 0 failed** — the inherited count |
| Canonical DJSON fixtures (`npm run fixtures:verify`) | **61** pinned files verified against their recorded upstream SHA-256, **23** accept / **37** refuse — unchanged |
| Chromium Playground suite (`npm run test:playground`) | **230 cases, 0 failed** — unchanged; this corrective adds no browser case, its coverage is deterministic unit coverage |
| Live Blazor host interop (`npm run test:blazor`) | **9 passed, 0 failed** — unchanged |
| A4 formatting regressions | green inside the suites above; no formatting semantics changed |
| P.4.2a navigation regressions | green inside the suites above; no navigation behaviour changed |
| Playground deployment isolation (`npm run test:production-isolation`) | green: the default production publication serves `js/engine/index.mjs` and returns **HTTP 404** for `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` |
| Engine artifact integrity | **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — **byte-identical** to the WE-M1.4-A4 and P.4.3 heads; no engine source was touched |
| Corrected benchmark (`node tools/measure-m1-4-p43-stages.mjs`) | **91 cells published: 42 measured by this run and 49 carried from the earlier run under a byte-identical-artifact check; 86 publish figures, 3 are not applicable to their shape, 2 are path mismatches with their figures withheld, 0 are skipped; 37 publish an outcome read-back** |
| Linux CI | **run 178 (`51833497054`)**, `success`, attempt 1, at the delivered head `638f4a404c376e1968ca252d79c15ed37e8923df` — engine job `160247507035` (`19:03:28Z`–`19:05:21Z`) and host job `160248259649` (`19:05:23Z`–`19:14:23Z`), both `ubuntu-24.04`, with `Upload browser failure diagnostics` the only step that did not run and every other step in both lanes `success`, so the runner reproduces the typecheck, unit, fixture-provenance, engine-browser, Blazor-interop, .NET, Playground and isolation measures above |

**No inherited failure was reproduced as a new one, and no test was weakened to obtain a passing run.** The two defects
reported in §3 came out of this corrective's own verification and are reported as corrections to this milestone's
measurement tooling, not as inherited product behaviour. **No machine-dependent threshold was introduced**: the benchmark
asserts structure and attribution, never duration, and the CI suites are unchanged in that respect.

The full Firefox Playground run remains the inherited **202 passed / 11 failed / 6 skipped** set recorded at
VerificationPlan §§21.4, 22.3 and 23.3; Firefox was not re-run for this corrective and no Firefox claim is made.

## 7. Artifact and corpus identities at this head

| Artifact | Identity |
|---|---|
| Engine bundle | **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — **unchanged** |
| Shared browser layer | **238 146** chars `9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc` (superseding **236 680** chars `b8207122…` at P.4.3) |
| Playground runtime | **55 332** chars `02bdd8072fef22f1df82c662c4079acaa38ca85c9b7f5f1c4e8cd1f530ffabd3` (superseding **54 520** chars `314ed6eb…` at P.4.3) |
| Canonical fixtures | **61** pinned files, manifest unchanged, **23** accept / **37** refuse |
| Published benchmark evidence | `verification/WE-M1.4-P.4.3-R1/` as recorded in §5 — **295 801** bytes `261df69b…` (JSON) and **39 800** bytes `31be03f4…` (markdown) |

The benchmark tool proves these identities before measuring and refuses to measure against anything else, so the figures
in §2 belong to these bytes.

## 8. Deliverables

1. Corrected performance baseline — `WE-M1.4-P.4.3-R1-Performance-Baseline.md`, naming the P.4.3 document it supersedes.
2. Corrected benchmark tool — `tools/measure-m1-4-p43-stages.mjs`, with the verification described in §3.
3. Published versioned evidence artifact — `verification/WE-M1.4-P.4.3-R1/` (JSON, markdown, README).
4. Instrument corrections — `browser/src/performance.ts` (disjoint spans, outcome and containment rows), `browser/src/session.ts` (`StageSpan.endedAt`, P-7 endpoint, disposal gate), `playground/src/perfPanel.ts` and `playground/src/host.ts` (publishing the new rows).
5. Deterministic regression coverage — §4.
6. Updated verification plan — `WE-M1.4-P-VerificationPlan.md` §26.
7. Updated milestone records — this document, `ROADMAP.md`, `migration-log-v2.md`.
8. Updated technical debt register — `WE-TECHNICAL-DEBT.md` revision 1.71, §48, with **TD-73 open**.
9. Committed and pushed implementation — §9.
10. CI evidence for the delivered revision — §6 / §9.

## 9. Governance

**WE-M1.4-P.4.3-R1 is implemented, measured and verified. Its formal architectural acceptance is not claimed here and
is not initiated** — the directive authorized implementation, and this record does not declare acceptance. **Stop after
delivery and await review.**

**Delivered head:** `638f4a404c376e1968ca252d79c15ed37e8923df`, pushed to `master` on 2026-12-25 on top of the reviewed
head `d9944b2027b5ab740b7a179cce5c2027c2e9a34c`. **Linux CI run 178 (`51833497054`) is `success` at that head** on attempt
1, on two `ubuntu-24.04` jobs — engine `160247507035` (`19:03:28Z`–`19:05:21Z`) and host `160248259649` (`19:05:23Z`–`19:14:23Z`) —
with **`Upload browser failure diagnostics` the only step that did not run**, and every step in both lanes `success`: the
engine lane's strict type check, engine build, upstream fixture provenance, Vitest unit suite, Playwright browser smoke
tests and live Blazor host interop test, and the host lane's .NET build and publish with the generated engine asset verified
in the publish output, the .NET test lane, the Playground browser integration tests and the default-production isolation
gate. **Following this repository's established convention, a run is recorded one commit behind itself:** this transcription
is that record, and the run of the commit that adds it is confirmed green out-of-band rather than transcribed into a further
commit — **no repetitive documentation-only CI transcription cycle is initiated.**

**TD-73 remains 🟠 MEDIUM and open.** It is acknowledged as a valid architectural performance concern; its implementation
resolution is deferred until the WE-M1.5 history architecture has been established, and the disposition is recorded in
`WE-TECHNICAL-DEBT.md` §48 rather than closing the item. **TD-72 remains deferred and unchanged.** **WE-M1.5, WE-M1.6
and M2 remain unauthorized.** No incremental rendering, document virtualization, transaction-architecture change,
snapshot-architecture change or history/undo-redo functionality was introduced, and **no machine-dependent performance
threshold was added to CI**.

**The final evidence closure (§11) is delivered on top of that head**, pushed to `master`, with its Linux CI run confirmed
green out-of-band on both `ubuntu-24.04` lanes. Following this repository's established convention a run is recorded one
commit behind itself; because the closure changes no product artifact — the engine, browser layer and Playground runtime
digests are identical to the ones recorded above — **no further documentation-only CI transcription commit is initiated.**
The closure's own artifact identities are the two evidence files in §5.

## 10. Remaining risks relevant to WE-M1.5

1. **The interaction cost still scales with the document.** The corrected figures are lower than P.4.3's, but the shape of
   the finding is identical: **34.6 ms** median and **41.6 ms** maximum for one keystroke at 100 960 characters across
   400 blocks, against **1.8 ms** at 523 characters. TD-73 carries it, and this corrective does not reduce it.
2. **The measurement is now trustworthy, which changes what the number means.** P.4.3's figures could not be quoted
   because the tool could not show it had measured the operation it named. These can be, and the architectural review TD-73
   was submitted for should be conducted against **this** baseline.
3. **The evidence is machine-specific by construction.** The committed artifact describes the machine that produced it.
   What is reproducible across machines is the *shape* of the evidence and the invariants §5 lists — every cell that
   publishes figures verified against its own outcome read-back, a cell that did not exercise its path publishing no figures
   at all, no negative residual, no invented stage for a non-transaction interaction, and a shape that cannot exercise an
   operation published as not applicable rather than as a zero — not the bytes.
4. **The Playground panel now publishes more rows.** Outcome counts and the containment residual are additional developer
   surface; they are bounded by the same fixed vocabulary as the stage rows and hold no sample, document or DOM reference.
5. **A paragraph merge is materially more expensive than the split that made it reachable** — **125.7 ms** against **37.1
   ms** on `extended-multi`, **35.0 ms** against **11.2 ms** on `large-multi`. This was not visible until the merge cell
   read its own boundary back, and it is the same TD-73 cost centre (P-3 and P-5 over the whole document) seen from an
   operation the P.4.3 figures could not separate. TD-73 carries it; this corrective does not reduce it.
6. **Vertical navigation does not move the caret inside a single paragraph long enough to span many viewports.** Verified
   on both the layer's retained logical selection and Chromium's own caret, at 20 006 and 100 002 characters, and at offset
   1 000 as well as offset 0; it works at 5 000 characters and on every multi-block shape. The benchmark publishes those
   two cells as mismatches with their figures withheld. It is a navigation behaviour question, not a performance question,
   and it is recorded here rather than answered — no navigation behaviour was changed by this corrective.

## 11. Final evidence closure

The architectural review accepted **F02**, **F03** and the **TD-73** disposition and asked for the remaining **F01**
evidence work to be closed. That is the whole scope of this section.

| # | Closure item | What was done |
|---|---|---|
| 1 | Verify operation-specific outcomes rather than relying on transaction status and sample counts alone | Every cell with an observable product reads that product back. The merge's block count must fall by exactly one with the projected character count unchanged (`blocks 401 -> 400, projected text unchanged at 100960 character(s)` on `extended-multi`); navigation must move the retained logical caret; multi-block selection must place its two endpoints in different blocks (`sections/0, blocks/0 @255 -> sections/0, blocks/1 @0 (forward)`); loading must leave the fixture's block and character counts in the projection; serialization must return its own successful envelope (`canonical export ok: 135971 character(s), 135971 byte(s), preview 512 of them (truncated view, the document itself is not)`) |
| 2 | Mark multi-block selection not applicable for single-block fixtures | `medium-long`, `large-long` and `extended-long` publish **NOT APPLICABLE** naming their 1-block projection, with no figure of any kind |
| 3 | Use existing inspection and readback interfaces, with verification outside measured intervals | The projection's own `data-we-role="block"` roles, the P.2c selection inspector (`#we-playground-selection`, `{"action":"inspect"}`) and the export envelope — no new inspection surface was added to the product. Every read is dispatched after the window is read and outside the timed span, and none of them dispatches a transaction, so the window is still proven empty for every non-transaction iteration |
| 4 | Remeasure only affected cells; preserve unaffected evidence | 42 cells measured (6 operations × 7 shapes), 49 carried from the run generated `2026-12-25T17:41:04.677Z` behind a check that throws unless the two runs' served artifact digests are byte-identical. Every cell carries `provenance` |
| 5 | Reconcile the completion record with the committed JSON | §2 and §5 now state **56** containment cells, **630** samples, **210 excluded — all from the two formatting cells**, and a maximum residual of **0.50 ms** (five clock ticks), replacing the earlier "42 figure-bearing cells", "no sample was excluded" and "0.20 ms" |
| 6 | Record the product owner's performance objectives | Added to `WE-M1.4-P.4.3-R1-Performance-Baseline.md` §4: a **primary target** of comfortable editing of **10–20 US Letter page equivalents (≈30 000–60 000 characters)** and a **desirable capability** of usable editing **beyond 50 pages**. Recorded as **planning objectives** — not enforced document limits, not CI timing assertions, and nothing in this milestone asserts or fails on them. The band falls between the two largest measured shapes, so the honest statement is that it is *bracketed*, not measured |
| 7 | Preserve TD-72 and TD-73 dispositions | Both unchanged: **TD-73 🟠 MEDIUM and open**, its implementation resolution deferred until the WE-M1.5 history architecture is established; **TD-72 deferred and unchanged**. The technical debt register was not edited by this closure |
| 8 | Do not modify the editing engine, transaction architecture, projection architecture or history functionality | The engine artifact is **byte-identical** (`389 325` bytes `fb1c5ba4…`); the browser layer and Playground runtime are unchanged from the R1 delivery, because the only source file this closure touched is `tools/measure-m1-4-p43-stages.mjs`, which is not compiled, published or referenced by any product artifact |
| 9 | Commit, push, verify CI and stop | §9 |

**What the closure changed, in one line:** the benchmark tool. It gained an outcome read-back per cell, a not-applicable
answer for shapes that cannot exercise an operation, a projection-proven and re-armed fixture open, a partial-run merge mode
with an artifact-identity guard, a coverage and provenance block, and a report schema revision (**1.1**) that says so.

**What the closure did not change:** the instrument, the stage contract, the panel, the session lifecycle, the engine, the
transaction or projection architecture, the history surface, the TD-72 and TD-73 dispositions, or any test's assertions.

**Two findings the read-back produced, and how they are held.** The merge cost asymmetry (§10.5) belongs to **TD-73**,
whose disposition is unchanged; the vertical-navigation behaviour (§10.6) is recorded as an open question with its two
cells' figures withheld, and no navigation behaviour was changed. Neither was smoothed over in the evidence: the merge
figures moved because the read-back supports the new ones and cannot support the old ones, and the navigation cells publish
no figures because they did not do the thing they claim to measure.

**Governance for the closure.** F02, F03 and the TD-73 disposition are **accepted by the reviewing architect**; **F01
was not**, and this section is the response. **Formal architectural acceptance of WE-M1.4-P.4.3-R1 as a whole is still not
claimed here.** Stop after delivery and await review.

## 12. Formal architectural acceptance (2026-12-26)

**This section supersedes §11's closing sentence.** §11 is retained as written — completion records are historical — and
the reservation it states no longer stands as of 2026-12-26.

**WE-M1.4-P.4.3-R1 and its final evidence closure are formally accepted and closed**, together with **WE-M1.4-P.4.3**, by
`milestones/WE-M1.4-P.4.3-Acceptance.md` (revision 1.0) at acceptance head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`.
**F01**, **F02** and **F03** are all closed: **F02** and **F03** and the **TD-73** disposition were accepted by the
reviewing architect at the R1 round, and **F01**'s remaining evidence work — the whole scope of §11 — is accepted as
delivered.

**What acceptance adopts as the accepted shape of the measurement layer:** a transaction status is not an outcome, so
every benchmark cell with an observable product reads that product back through the product's own published interfaces,
always outside the measured interval; a shape that cannot exercise an operation publishes **NOT APPLICABLE** rather than a
zero; a cell that did not exercise its path publishes a **path mismatch with its figures withheld**; gap accounting is
**per-sample containment**, never subtraction of independently calculated medians; a stage a path never reached renders as
**never measured**; and a disposed session cannot acquire new retained samples while its refusal semantics are unchanged.

**Evidence re-verified at the acceptance head rather than restated:** `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json`
**295 801** bytes `261df69bef7575efaf5b4a0d12987dd6d0b1edac9d6dde8055820ac7d4aea527` and `p43-stages-r1.md` **39 800**
bytes `31be03f45d279c05ddc7a235d80c67dad53c3d8e83c331efea6fe76f84c9c78c` were re-hashed on disk and match; the engine is
byte-identical at **389 325 bytes** `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`.

**What acceptance does not change:** **TD-73 remains 🟠 MEDIUM and open**, acknowledged as a valid architectural performance
concern with its implementation resolution deferred until the WE-M1.5 history architecture has been established — **not
closed, not re-scoped and not reduced**, and the merge-cost asymmetry §10.5 records belongs to it unchanged. **TD-72
remains 🟠 MEDIUM, deferred and unchanged.** The vertical-navigation limitation §10.6 records is promoted from an open
question to registered deferred debt **TD-74** in `WE-TECHNICAL-DEBT.md` §49, with **no resolution milestone allocated** and
**no navigation behaviour changed** by this milestone, its closure, or the acceptance.

**Governance.** **No further P.4.3 corrective or benchmark cycle is authorized or initiated** — no `WE-M1.4-P.4.3-R2`, no
further R1 round, no new benchmark run. **WE-M1.5 is authorized at CP0 planning scope only**, and the architecture it
proposes is what TD-73's deferral was waiting for; **proposing it is not resolving TD-73**. **WE-M1.6 and M2 remain
unauthorized.** The acceptance changes no source, test, fixture or artifact and initiates no CI transcription cycle.
