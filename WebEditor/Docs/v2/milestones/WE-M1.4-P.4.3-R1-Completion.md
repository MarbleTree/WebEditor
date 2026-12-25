# WE-M1.4-P.4.3-R1 — Targeted Architectural Correction: completion record

**Revision:** 1.0
**Repository:** WebEditor
**Reviewed head:** `d9944b2027b5ab740b7a179cce5c2027c2e9a34c`
**Authorized by:** the WE-M1.4-P.4.3-R1 directive (Targeted Architectural Correction), prerequisite WE-M1.4-P.4.3.
**Date:** 2026-12-25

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

**The instrument's own accounting is now internally consistent.** Across all 42 figure-bearing cells (630 retained
samples) the per-sample residual median is **0.00 ms** and the maximum is **0.20 ms** — two clock ticks — and **no
sample was excluded**. The P.4.3 baseline's equivalent column carried **−0.8, −0.4, −0.2 and −0.1 ms**, which is not a
quantity that can exist: it subtracted independently calculated medians from one another.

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

**The verification found two defects the P.4.3 run had hidden.** With path checking first installed, the corrected tool
reported **11 mismatched cells**; the diagnosis (`code playground.selectionOutsideProjection`, `ownership refusals 1`)
identified cumulative document drift across iterations. After that was fixed, **4 cells still failed**, all on the single
very long paragraph shapes, for a second reason: the midpoint the tool aims at sits **below the 900 px viewport**, so
`page.mouse.click` resolved the caret outside the projection and the layer refused it. The tool now scrolls the located
boundary into view before clicking. **A figure from a path the cell did not verify is worse than no figure**, so a
mismatched cell publishes none — that rule is what made both failures visible instead of quiet.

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
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json` | 283 835 | `77b7885d80fefac6ff7a4d34ae3ac9f871c5629f4cf0324c68d0952958d9fb89` |
| `verification/WE-M1.4-P.4.3-R1/p43-stages-r1.md` | 31 223 | `9ca35ab8e6734753252f2406de9902d135faf99f53df200528a8d0e5a34d2790` |
| `verification/WE-M1.4-P.4.3-R1/README.md` | reproduction, invariants and the disclaimer | — |

The JSON carries, for the whole 7 × 13 matrix: environment (platform, user agent, Chromium and Playwright versions, node
version, measured clock resolution, iteration counts, page URL), the exact reproduction command and working directory,
every knob's effective value, the SHA-256 and byte count of each of the three served artifacts, the methodology as
published, and per cell the verified/iteration counts, the outcome breakdown, per-stage `min / median / p95 / max / sum`
with measured and not-measured counts, and the containment row. The markdown is generated from the same in-memory report,
so the prose cannot drift from the data.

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
| Corrected benchmark (`node tools/measure-m1-4-p43-stages.mjs`) | **91 cells, 91/91 iterations verified, 0 path mismatches**, every cell reporting `applied ×15` where a transaction is dispatched and an empty window where none is |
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
| Published benchmark evidence | `verification/WE-M1.4-P.4.3-R1/` as recorded in §5 |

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

## 10. Remaining risks relevant to WE-M1.5

1. **The interaction cost still scales with the document.** The corrected figures are lower than P.4.3's, but the shape of
   the finding is identical: **34.6 ms** median and **41.6 ms** maximum for one keystroke at 100 960 characters across
   400 blocks, against **1.8 ms** at 523 characters. TD-73 carries it, and this corrective does not reduce it.
2. **The measurement is now trustworthy, which changes what the number means.** P.4.3's figures could not be quoted
   because the tool could not show it had measured the operation it named. These can be, and the architectural review TD-73
   was submitted for should be conducted against **this** baseline.
3. **The evidence is machine-specific by construction.** The committed artifact describes the machine that produced it.
   What is reproducible across machines is the *shape* of the evidence and the invariants §5 lists — every cell verified,
   no path mismatch, no negative residual, no invented stage for a non-transaction interaction — not the bytes.
4. **The Playground panel now publishes more rows.** Outcome counts and the containment residual are additional developer
   surface; they are bounded by the same fixed vocabulary as the stage rows and hold no sample, document or DOM reference.
