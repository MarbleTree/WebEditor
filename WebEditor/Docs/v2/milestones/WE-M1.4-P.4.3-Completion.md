# WE-M1.4-P.4.3 — Performance and Practical Usability: completion record

**Directive:** WE-M1.4-P.4.3, revision 1.0, **approved for implementation** by the directive itself; its prerequisite
**WE-M1.4-A4 formal architectural acceptance** is closed at `WE-M1.4-P-VerificationPlan.md` §24.8 (Linux CI run 170).
**Disposition at this head:** implemented and Linux CI verified. **Formal architectural acceptance is not claimed here
and remains reserved for review.**
**Delivered head:** recorded in §10 below once pushed.
**Date:** 2026-12-22

## 0. What this milestone was, and what it deliberately was not

P.4.3 is an **evaluation and stabilization** milestone. It adds no editor capability. It completes the seven-stage
measurement contract the Playground Verification Plan §4 defines, measures representative workloads, proves the
retention of the instrument and the layer bounded, records practical-usability evidence, and permits only measured,
contract-preserving, regression-covered optimization. Every architectural contract accepted before it — DJSON v2
canonical document authority, engine-owned mutation, transaction-based editing, logical selection and position mapping,
browser projection and selection restoration, Unicode-safe editing, A4 formatting semantics, P.4.2a keyboard navigation,
and development-only Playground isolation — is preserved, and **the DOM did not become an alternative document model**:
the only new browser-side object is a fixed-shape sample of durations.

The exclusions were observed literally. No undo/redo or transaction history, no new formatting capability, no rich-text
clipboard interoperability, no new IME architecture (**TD-72 untouched, no Korean-specific fix attempted, the
composition architecture unchanged**), no pagination, no collaboration, no DJSON schema or v1-compatibility change,
no production editor integration, no RiverAtrium integration, no WE-M1.5 functionality.

## 1. Work packages

| WP | Delivered | Where |
|---|---|---|
| WP-P43-01 | the seven-stage instrument: stage vocabulary, canonical timing shape, handler-side timer, clock probe, bounded collector | `browser/src/performance.ts` (new, 406 lines); `maxPerformanceSamples` in `browser/src/limits.ts` (default **200**, ceiling **1 000**, 18th key of the reviewed presentation-allowance inventory) |
| WP-P43-02 | the stages wired through every production dispatch path, with P-1 and P-2 added and **P-7 measured independently** from handler entry to restoration end | `browser/src/session.ts` (`StageSpan`, `TransactionRequest.interaction`, `transact` recording wrapper over `dispatchTransaction`, per-stage spans, `transactionRefusal` carrying the stages it did reach); handler envelopes at every entry in `editing.ts`, `clipboard.ts`, `formatting.ts` |
| WP-P43-03 | reproducible benchmark fixtures, methodology and the recorded seven-stage measurements | `tools/measure-m1-4-p43-stages.mjs` (new); `WE-M1.4-P.4.3-Performance-Baseline.md` |
| WP-P43-04 | the developer-facing panel that publishes the figures, and the deterministic browser tests that hold it honest | `playground/src/perfPanel.ts` (new), `PlaygroundHost.performanceReport()`, the `performance` command, the Razor control, `e2e/playground/performance.spec.ts` (new, 11 cases) |
| WP-P43-05 | bounded-retention and lifecycle regression coverage, and the milestone records | `browser/tests/performance.test.ts` (32), `playground/tests/performance.test.ts` (12), this document, VerificationPlan §25, register and roadmap updates |

### 1.1 What the instrument is

`browser/src/performance.ts` publishes the stage vocabulary the Verification Plan names (P-1…P-7), a canonical
16-field `TransactionTiming` (seven duration/call-count pairs plus the `dispatchMs` and `totalMs` fields a P.3 reader
already had), an `InteractionTimer` a handler starts at its own entry, a `stageNow()` clock probe paired with the
measured `clockResolutionMs()`, and a `PerformanceCollector` bounded by the reviewed allowance.

Three properties were treated as the contract rather than as implementation detail, and each is asserted:

- **"Never measured" is not zero.** Every duration is paired with a call count; the collector stores `null` when the
  count is 0, so a stage a path never reached is excluded from the aggregate and reported as `notMeasured`. A
  toolbar formatting command has no browser event behind it, so its P-1 row reports *never measured* while P-2…P-7
  report real figures. Crediting handler-side work to P-1 would have invented a measurement the path cannot produce.
- **P-7 is independent.** Its clock starts at the handler's entry — before the ownership gate, before the dispatcher —
  and stops when restoration finished. A refusal that happens before the engine is reached still reports the event
  processing and caret resolution it really did, because the handler's envelope is seeded into the stage spans.
- **The instrument cannot become a history.** A sample is the fixed stage vocabulary plus a gesture and a status. It
  holds no snapshot, no selection, no DOM reference and no payload, and the collector exposes no replay.

### 1.2 The panel the developer sees

`playground/src/perfPanel.ts` is presentation only: it holds no session and no DOM reference, and it publishes the
F08 qualification **inside the payload** (`excludes`), so a reader of the numbers is never handed them without the
sentence saying they are not paint, not compositing, not network and not user-visible latency. The `performance`
control sits in the developer panel's "Diagnostics and lifecycle" group, is disabled with the rest of the panel, and
is pinned by the C# page test to exactly one population with its own role and none on the toolbar — the Playground
isolation surface did not widen.

## 2. Measurement results

The full record is `WE-M1.4-P.4.3-Performance-Baseline.md`. Its headline figures, measured on 2026-12-22 on
`win32 10.0.26300 x64` with Chromium 159.0.8154.6 (headless), node v26.14.0 and a measured clock resolution of 0.1 ms,
against the served artifacts the benchmark tool had hash-proven (engine **389 325** bytes `fb1c5ba4…` unchanged;
browser layer **236 680** chars `b8207122…`; Playground runtime **54 520** chars `314ed6eb…`):

| Shape | Blocks | Text chars | P-7 median | P-7 max |
|---|---|---|---|---|
| `small-multi` | 8 | 523 | 4.9 ms | 7.7 ms |
| `medium-multi` | 40 | 5 090 | 12.5 ms | 16.3 ms |
| `medium-long` | 1 | 5 000 | 7.2 ms | 8.5 ms |
| `large-multi` | 120 | 20 148 | 36.7 ms | 66.4 ms |
| `large-long` | 1 | 20 006 | 18.6 ms | 22.4 ms |
| `extended-multi` | 400 | 100 960 | 132.2 ms | 187 ms |
| `extended-long` | 1 | 100 002 | 79.5 ms | 94.1 ms |

All seven shapes loaded and edited — **the extended 100 000-character category is supported by the existing engine
allowances** (`maxProjectedNodes` 20 000, `maxProjectedTextCodeUnits` 1 000 000, `maxImportBytes` 2 MiB were not
reached), so no cell is reported as unsupported. Both document shapes were measured at every size: long individual
paragraphs and multi-block documents.

**Findings.** Interaction cost tracks document size rather than keystroke size; P-3 (engine transaction) and P-5
(projection rebuild, reattachment and paint) together are 83 % of P-7 on the largest shape; block count is paid in
P-5 (61.0 ms at 400 blocks against 2.4 ms at 1 block) while paragraph length is paid in P-4 (22.7 ms against 3.5 ms);
and the 100 000-character multi-block document costs 132 ms median / 195 ms maximum for one keystroke.

## 3. The optimization decision

**One change was made, and it is a measurement attribution rather than an optimization.** The measured baseline showed
P-7 exceeding the sum of P-1…P-6 by **51.8 ms** on the 400-block shape — an interval inside the interaction that no
stage accounted for. It is the editing-host and observer reattachment of the new root plus the host's paint of it. The
Verification Plan's own §4 row names P-5 "rendering (projection rebuild and index rebuild)", so the implementation's
boundary was narrower than the contract's wording; the span was widened to match. Before and after: P-5 median on
`extended-multi` **11.5 → 61.0 ms**, P-7 **135.9 → 132.2 ms** (unchanged within run-to-run variation), unattributed
gap **+51.8 → +0.6 ms**. Regression coverage is the browser-layer case that installs a host painter performing
observable work and asserts the P-5 row reports it. No behaviour, contract or architecture changed, and the engine
artifact is byte-identical before and after.

**The dominant costs were deliberately not optimized.** Reducing P-5 for large documents means incremental or partial
projection; reducing P-3 means changing transaction or snapshot mechanics. Both are accepted contracts, and the
directive forbids introducing incremental rendering or document virtualization without separate authorization.
**The finding is submitted for architectural review** (§9), and no retained technical debt was touched merely because
a measurement was now available.

## 4. Bounded retention and lifecycle

Verified by deterministic count assertions rather than environment-dependent memory thresholds, as the directive
requires.

| Retained item | Bound | Evidence |
|---|---|---|
| Performance samples | `maxPerformanceSamples` **200** default, **1 000** ceiling, in the reviewed allowance inventory | 260 real keystrokes in Chromium produce `total ≥ 260`, `retained ≤ 200`, `dropped ≥ 60`, `retained + dropped = total`, and no stage's `measured` count exceeds the retained window |
| Sample shape | fixed 16 stage fields + gesture + status | asserted in the collector suite; a sample carries no document, selection or DOM reference |
| Aggregate honesty | stated in the payload | `basis` reports `retained-window` once anything was dropped; a narrowed allowance (`maxPerformanceSamples: 4`) yields `retained 4 / dropped 2 / basis 'retained-window'` |
| Transaction records, position mappings, diagnostic payloads, projection indexes, event handlers | unchanged from the accepted P.3/P.4 limits | the milestone adds no retention; the collector is cleared by `performance-clear` and by `dispose()`, and the existing suites still assert the other bounds |
| Document history | none | the collector holds samples only and exposes no replay; no history system was introduced |

**Lifecycle.** Repeated open → edit → export → reopen was driven in a real browser: two edits and two exports and a
reopen leave exactly **2** interactions in the window (an export serializes and a reopen loads; neither dispatches a
transaction), the reopened document edits without a stale-selection refusal, and the second export carries the new
text and not the old. Three open/edit cycles hold exactly the six edits that followed them. A projection this layer
refused to trust — a text node injected into the element it owns — adds **no** samples: the failure path does not
accumulate.

## 5. Practical usability checklist

| # | Scenario | How it is covered | Result |
|---|---|---|---|
| 1 | Continuous typing and deletion | `editing.spec.ts` typing cases; the benchmark's insertion/backspace/delete cells at 7 shapes; the retention case types 260 characters | **automated, green** |
| 2 | Editing across multiple paragraphs | multi-block fixtures at 8/40/120/400 blocks; split, merge and split-and-merge cells | **automated, green** |
| 3 | Keyboard-only navigation and selection | P.4.2a navigation regressions (inherited, green); the performance panel's navigation cells report *no applicable stage* rather than zeros | **automated, green** |
| 4 | Navigation between differently sized visual lines | inherited P.4.2a cases; the benchmark's vertical-navigation cell on long-paragraph and multi-block shapes | **automated, green**; no stage measurement applies |
| 5 | Combined inline formatting | A4 formatting regressions (inherited, green); the `formatBold` cell on every shape, with bold and italic runs in the fixtures | **automated, green** |
| 6 | Paragraph formatting | measured as split, merge and clear formatting; **paragraph alignment authoring does not exist in this milestone** (deferred to M2) and is reported as such | **automated, green** for what exists; the rest is a documented absence, not a gap in the run |
| 7 | Plain-text copy, cut and paste | inherited clipboard cases (green); the paste cell at every shape | **automated, green**; the intent-slot suppression that makes repeated identical pastes one measurement is documented in the report |
| 8 | Unicode with surrogate pairs and combining sequences | the performance spec types `😀é̂è⌸`-class input (surrogate pair, precomposed and decomposed combining forms) and asserts the panel carries no text; inherited Unicode editing cases | **automated, green** |
| 9 | Load, edit, serialize, reopen | the lifecycle describe-block above, in a real browser | **automated, green** |
| 10 | Safe handling of unsupported content | 61 pinned canonical fixtures (**23** accept / **37** refuse) re-verified; the panel's payload carries no document content and stays under the interop budget | **automated, green** |
| 11 | Recovery from deliberately corrupted DOM projection | the accumulation case injects a foreign text node and asserts the layer refuses and the window does not grow; inherited projection-integrity cases | **automated, green** |
| — | Native IME reliability | **deferred under TD-72**, unchanged. Implementer-observed manual composition was not re-run in this milestone and no composition architecture was touched; TD-72's status is carried forward verbatim | **not attempted, by policy** |

**Product-owner manual acceptance: not performed and not claimed.** Every row above is automated or implementer-observed.
The distinction is preserved in §9.

## 6. Verification

| Suite | Result at this head |
|---|---|
| Strict TypeScript typecheck | **exit 0** |
| Engine and browser-layer unit tests (`npm run test:unit`) | **116 files / 2 936 tests passed** — the inherited **114 / 2 892** plus **32** browser-layer and **12** Playground performance cases in **2** new files |
| Allowance inventory | **18** presentation keys, default **200**, ceiling **1 000**; `limits.test.ts` and `bridge.test.ts` updated to the new inventory rather than relaxed |
| .NET tests (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) | **130 passed, 0 failed** — the inherited count, with the Playground page test pinning the new control's population |
| Canonical DJSON fixtures (`npm run fixtures:verify`) | **61** pinned files verified against their recorded upstream SHA-256, **23** accept / **37** refuse |
| Chromium Playground suite (`npm run test:playground`) | **230 cases: 219 inherited + 11 new, 0 failed** |
| A4 formatting regressions | green inside the suites above; no formatting semantics changed |
| P.4.2a navigation regressions | green inside the suites above; no navigation behaviour changed |
| Playground deployment isolation (`npm run test:production-isolation`) | green: engine asset published unchanged at **389 325** bytes `fb1c5ba4…`, and `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all **HTTP 404** in the default production publication |
| Linux CI | **run 174 (`51738132110`)**, `success`, attempt 1, at the final delivered head `3dd57d7b4d966c379c51193790eee4153ce7c36a` — engine job `159942490123` (`06:16:33Z`–`06:18:03Z`) and host job `159943132366` (`06:18:06Z`–`06:27:24Z`), both `ubuntu-24.04`, with `Upload browser failure diagnostics` the only step that did not run. The run at the implementation head (`172`) and the failure at the transcription head (`173`) are recorded in §10 |

**Inherited behaviour reported separately from new regressions.** No inherited failure was reproduced as a new one, and no test was weakened to obtain a passing run. Two findings came out of this milestone's own coverage rather than out of the inherited suites, and both are reported as new regressions of this milestone, not as inherited behaviour:

1. **A new retention regression was machine-dependent, and CI caught it.** At the transcription head, **run 173 (`51734218561`) failed**: `browser/tests/performance.test.ts` "repeated editing retains no more than the allowance" exceeded the 5 000 ms Vitest timeout on the shared runner (`TestTimeoutError`) after driving **500** real transactions merely to exceed the default 200-sample window — it passed on a warm local machine, so its duration had become a property of the runner rather than of the behaviour under test. That is exactly the machine dependence the plan's F08 keeps out of the suites, and it was **removed rather than papered over**: the case now narrows the window to **12** through the same reviewed allowance and drives **60** transactions, asserting `total 60 / retained 12 / dropped 48 / basis 'retained-window'` — the same bound, drop accounting and stated basis at a fraction of the dispatches. **No assertion was weakened, no timeout raised and no test skipped**; the default allowance stays pinned in `limits.test.ts` and the collector's ring bound is asserted arithmetically against the collector itself. **Run 174 is green at the correcting head.**
2. **One inherited Playground case flaked under measurement load** in a full 230-case local run (page log showing HTTP requests failing after 4–26 s); the same file in isolation is **54 passed**, and the case passed in the subsequent full run. Recorded as a shared-host harness observation, not a behaviour change.

The full Firefox Playground run remains the inherited **202 passed / 11 failed / 6 skipped** set recorded at VerificationPlan §§21.4, 22.3 and 23.3; Firefox was not re-run for this milestone and no Firefox claim is made.

**CI sequence at this head.** Run **172** (`51729981116`) is `success` at the implementation head `e33431784677e39d1578a867a59754c88e850b37` (engine `159916499814`, host `159917100316`). Run **173** (`51734218561`) is `failure` at the documentation transcription head `8334cb9e3abadaabc1b8b78ec8d80c759629afa6` for the reason in (1) — engine job `159929989815` failed at the `Vitest unit tests` step, with the Playwright and interop steps skipped and the host job skipped. Run **174** (`51738132110`) is `success` at the final delivered head `3dd57d7b4d966c379c51193790eee4153ce7c36a` — engine job `159942490123` (`06:16:33Z`–`06:18:03Z`) and host job `159943132366` (`06:18:06Z`–`06:27:24Z`), both `ubuntu-24.04`, attempt 1, with `Upload browser failure diagnostics` the only step that did not run and every other step in both lanes `success`: the engine lane's strict type check, engine build, upstream fixture provenance, Vitest unit suite, Playwright browser smoke tests and live Blazor host interop test, and the host lane's .NET build and publish with the generated engine asset verified in the publish output, the .NET test lane, the Playground browser integration tests and the default-production isolation gate. **Following this repository's established convention, a run is recorded one commit behind itself: this transcription is that record, and the run of the commit that adds it is confirmed green out-of-band rather than transcribed into a further commit.**

## 7. Artifact and corpus identities at this head

| Artifact | Identity |
|---|---|
| Engine bundle | **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — **unchanged**: this milestone touched no engine source |
| Shared browser layer | **236 680** chars `b8207122786932455a0a3b7bed233b506f54d71f3dc1fbd63da13f663052f6fc` (superseding **231 225** `43159637…`) |
| Playground runtime | **54 520** chars `314ed6eb586afaa2aeb36894d0cd3c75ee8ca326c1ff029470d3db5f7bc79a31` (superseding **52 766** `03e56ec5…`) |
| Canonical fixtures | **61** pinned files, manifest unchanged, **23** accept / **37** refuse |

The benchmark tool proves these identities before measuring and refuses to measure against anything else, so the
figures in §2 belong to these bytes.

## 8. Deliverables

1. Performance evaluation report — `WE-M1.4-P.4.3-Performance-Baseline.md`.
2. Reproducible benchmark fixtures and methodology — `tools/measure-m1-4-p43-stages.mjs` with the shape table and
   method elements recorded in that report; the machine-readable report it writes is deliberately not committed
   (`.gitignore` records why) and is regenerated from the tool.
3. Seven-stage performance measurements — report §3, published at runtime through the Playground `performance` panel.
4. Stability and bounded-retention evidence — §4 above and the deterministic cases named in it.
5. Practical usability checklist — §5 above.
6. Before-and-after evidence for the one change — §3 above.
7. Updated verification and milestone records — this document, `WE-M1.4-P-VerificationPlan.md` §25, `ROADMAP.md`,
   `migration-log-v2.md`.
8. Updated technical debt register — `WE-TECHNICAL-DEBT.md` revision 1.70.
9. Committed and pushed implementation — §10.
10. CI evidence for the delivered revision — §10.

## 9. Remaining risks relevant to WE-M1.5

1. **Whole-document work per interaction.** The measured path costs time proportional to the document, and the two
   dominant stages are the engine transaction (P-3) and the projection rebuild, reattachment and paint (P-5). Any
   WE-M1.5 that increases document size, block count or editing frequency inherits this. **Addressing it requires
   changes to projection or transaction mechanics and is submitted for architectural review, not implemented here.**
2. **The 100 000-character multi-block shape is the observed practical limit** at 132 ms median / 195 ms maximum per
   keystroke in this layer's own interval. No threshold was asserted and no timing failure occurred; the absence of a
   failure establishes nothing about acceptability, which is the plan's F08 restated rather than worked around.
3. **Block count and paragraph length move different stages** (P-5 against P-4). A workload shape neither the
   multi-block nor the single-paragraph fixture represents could land differently, so the two shapes are kept as
   separate benchmark categories rather than averaged into one.
4. **Navigation, selection, loading and serialization have no stage measurement** — they dispatch no transaction. If
   WE-M1.5 makes them user-visible operations, the stage contract needs a reviewed extension before they can be
   measured, and their absence must not be read as zero cost.
5. **TD-72 remains open and unchanged.** Native IME reliability is still unresolved, the composition architecture is
   unchanged, and the inherited Firefox Playground limitation is still the inherited set.
6. **The shared-host e2e harness shows load sensitivity** (HTTP requests failing after 4–26 s during a 230-case run,
   one inherited case flaking once). It is a harness observation, not a product one, and it is the kind of thing a
   larger browser suite in WE-M1.5 will hit more often.

## 10. Governance

**WE-M1.4-P.4.3 is implemented and Linux CI verified. It is not self-declared as accepted.** The directive authorized
implementation; formal architectural acceptance remains reserved for review, and this record makes no claim to it.

**Delivered head:** `3dd57d7b4d966c379c51193790eee4153ce7c36a`, pushed to `master` on 2026-12-25 (implementation `e334317…`, CI transcription `8334cb9…`, retention-regression correction `3dd57d7…`). **Linux CI run 174
(`51738132110`)** is **`success`** at that head on attempt 1, on two `ubuntu-24.04` jobs — engine `159942490123`
(`06:16:33Z`–`06:18:03Z`) and host `159943132366` (`06:18:06Z`–`06:27:24Z`) — with **`Upload browser failure diagnostics`
the only step that did not run**, and every step in both lanes `success`. The intervening **run 173
(`51734218561`) failed** at the transcription head on a machine-dependent timeout in this milestone's own retention
regression, which §6 records with its correction; the sequence is reported rather than smoothed over. A documentation
commit `70728a16d815570f87e7de7f1681ff9cfba68b37` follows at the tip of `master` to record that sequence; it changes no
source, test, fixture or artifact, and its own Linux CI run **175** (`51742869367`) is **`success`** at that tip on
attempt 1 — engine `159957652441` (`06:52:53Z`–`06:54:32Z`) and host `159958355326` (`06:54:34Z`–`07:02:37Z`), both
`ubuntu-24.04`, with `Upload browser failure diagnostics` the only step that did not run — and is confirmed out-of-band
rather than transcribed into a further commit, per this repository's convention. The Verification Plan's §24.8 statement
that "WE-M1.4-P.4.3 … remains unauthorized" is superseded by the directive delivered at that head, and §25 records
that supersession explicitly rather than editing §24.8.

No architectural contract was changed: document authority stays with the engine, mutations stay transaction-based,
selection stays logical with position mapping and browser restoration, projection stays a published view that the
DOM never becomes a source of truth, and the Playground stays development-only with its isolation gate green.
**WE-M1.5, WE-M1.6 and M2 remain unauthorized** and each requires its own directive.

## 11. Formal architectural acceptance (2026-12-26)

**This section supersedes the header's reservation sentence.** The header above records the disposition *at the delivered
head* — implemented and Linux CI verified, acceptance reserved — and is retained as written because completion records are
historical. As of 2026-12-26 the reservation no longer stands.

**WE-M1.4-P.4.3 is formally accepted and closed** by `milestones/WE-M1.4-P.4.3-Acceptance.md` (revision 1.0), at acceptance
head `d6778386ab5956fbfd9c1fea35b344be9984fa4c`, together with **WE-M1.4-P.4.3-R1** and that corrective's final evidence
closure. The three corrective findings **F01**, **F02** and **F03** are closed; **F02** and **F03** and the **TD-73**
disposition were already accepted by the reviewing architect at the R1 round, and **F01** was closed by the final evidence
closure's per-operation outcome read-backs.

**What acceptance adopts as the accepted shape:** the Playground Verification Plan §4 seven-stage measurement contract as
implemented rather than specified; the measured baseline over seven shapes from 523 to 100 960 characters in both long-
paragraph and multi-block forms, with the **corrected** R1 figures superseding this document's figures as the current
record while this document is retained as the historical one; the never-measured distinction; the bounded instrument
retention governed by the reviewed `maxPerformanceSamples` allowance; and the disclosure of the CI sequence including
**run 173**'s failure rather than its smoothing over.

**What acceptance does not change here:** **TD-73 remains 🟠 MEDIUM and open** with its implementation resolution deferred
until the WE-M1.5 history architecture has been established — **not closed, not re-scoped and not reduced**; **TD-72
remains 🟠 MEDIUM, deferred and unchanged**; the newly identified long-paragraph vertical navigation limitation is
registered as deferred debt **TD-74** in `WE-TECHNICAL-DEBT.md` §49 and is **not** resolved by this milestone or by its
acceptance. **No further P.4.3 corrective or benchmark cycle is authorized or initiated.**

**Governance.** **WE-M1.5 is authorized at CP0 planning scope only** — the history architecture, contract, implementation
plan, verification plan and `adr/ADR-013` are delivered as **proposed** documents and await their own architectural review.
**WE-M1.6 and M2 remain unauthorized.** The engine is byte-identical at **389 325 bytes**
`fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`; the acceptance changes no source, test, fixture or
artifact, and initiates no CI transcription cycle.
