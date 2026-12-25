# WE-M1.4-P.4.3-R1 Corrected Performance Baseline

**Status:** measured, and **correcting** the WE-M1.4-P.4.3 baseline rather than extending it. The P.4.3 document
(`WE-M1.4-P.4.3-Performance-Baseline.md`) is **retained unchanged** as the historical record of what that run measured;
this document is the baseline that should be quoted. **Date:** 2026-12-25.
**Reviewed head:** `d9944b2027b5ab740b7a179cce5c2027c2e9a34c`.
**Environment:** `win32 10.0.26300 x64`, Chromium 159.0.8154.6 (headless, Playwright 1.65.1), node v26.14.0,
`performance.now()` resolution measured by the instrument itself at **0.1 ms**.
**Served artifacts measured against:** engine **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`
(**byte-identical to the WE-M1.4-A4 head — this corrective touched no engine source**), browser layer **238 148** bytes
`9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc`, Playground runtime **55 406** bytes
`02bdd8072fef22f1df82c662c4079acaa38ca85c9b7f5f1c4e8cd1f530ffabd3`. The tool refuses to measure against anything other
than the bytes it has proven, so the figures below belong to these artifacts and no others.

## 1. What is corrected here, and why the P.4.3 figures should not be quoted

The P.4.3 instrument, the stage contract it implements and the panel that publishes it are all sound and unchanged in
substance. What was wrong was **the run**: the tool that produced the P.4.3 figures did not always measure the operation
its row names, and its report did not say so. Five defects were found, and each is corrected in
`tools/measure-m1-4-p43-stages.mjs`:

| # | Defect in the P.4.3 run | Effect on the published figures | R1 correction |
|---|---|---|---|
| 1 | **The document drifted across iterations.** The fixture was opened once per cell; every iteration then edited the document the previous iteration left behind. | A split cell added a paragraph per iteration (so its P-5 rose through the run), a deletion cell shrank the document, and a formatting cell re-applied a mark that was already there. The largest-shape figures were therefore partly the cost of a document that no longer matched the shape's own row. | The fixture is reloaded **through the page's own open control at the start of every iteration**, warm-up and measured alike, so each repetition measures the same representative state. |
| 2 | **A cell could finish without dispatching anything.** Once the caret fell outside the projection the editing layer refused the keystroke, and a refusal publishes without dispatching a transaction, so the performance window stayed empty. | The published figures were the cost of a document that had already drifted away from the shape its row named, and nothing in the report said so. | Every iteration asserts the window held **exactly one** sample and that it ended in the outcome the cell names. A cell that fails this is published as a **path mismatch with its figures withheld**, beside a diagnosis read from the page's own editing report. |
| 3 | **Clear formatting had no established precondition.** The run did not put formatting on the content before clearing it. | The row cost 29.8 ms against bold's 123.6 ms on the same document, which reads as "clear formatting is cheap" when the operation it measured was not the operation the row names. | Bold is measured over the fixture's **unmarked** run and clear formatting over the fixture's **marked** run, located from the fixture geometry, so both cells perform real work. Corrected: **34.1 ms and 33.8 ms** on `extended-multi` — the same order, as they should be. |
| 4 | **Two operations shared one measured window.** The split-and-merge pair cell held 50 samples (the split and the merge), and the paste cell held the separating keystroke as well as the paste. | A row labelled "merge" reported a figure that was half split; a row labelled "paste" reported a figure that was half insertion. | Split and merge are **separate cells**, and the keystroke a paste needs (the session keeps one intent slot, so an identical gesture at an unchanged generation pair is suppressed as the same gesture arriving twice) belongs to the **precondition**, outside the window. Every cell now holds exactly one sample. |
| 5 | **Command completion was accepted from a report already sitting in the page's cell**, matched by its `kind` alone. | A stale envelope from an earlier operation could satisfy a later one, and nothing in the report distinguished them. | Completion is established from a **fresh publication** observed with a `MutationObserver`, plus the page's own projection generation for a control that can republish a byte-identical payload. An envelope already in the cell is never accepted. |

**The verification is what found defects 1 and 2.** When path checking was first installed, the corrected tool reported
**11 mismatched cells** on the multi-block shapes and **4 more** on the long single-paragraph shapes. The first diagnosis
(`code playground.selectionOutsideProjection`, `ownership refusals 1`) led to defect 1; the second — the same code, only
on `large-long` and `extended-long` — led to a further one: for a single very long paragraph the midpoint the tool aims
at sits **below the 900 px viewport**, so the click resolved the caret somewhere else entirely and the layer refused it.
The tool now scrolls the located boundary into view before clicking. **A figure from a path the cell did not verify is
worse than no figure**, so a mismatched cell publishes none; that rule is what made the failure visible instead of
quiet.

## 2. Methodology

Re-measurement command, from `WebEditor/EditorEngine`:

```
node tools/measure-m1-4-p43-stages.mjs
```

The complete report is **published as a versioned evidence artifact** at `verification/WE-M1.4-P.4.3-R1/`
(`p43-stages-r1.json` **283 835** bytes `77b7885d80fefac6ff7a4d34ae3ac9f871c5629f4cf0324c68d0952958d9fb89`,
`p43-stages-r1.md` **31 223** bytes `9ca35ab8e6734753252f2406de9902d135faf99f53df200528a8d0e5a34d2790`, plus a
`README.md` explaining the archive). It sits **outside `WebEditor/`** for the same reason the WE-M1.4-A4 evidence does:
`WebEditor/WebEditor.csproj` is an SDK-style project with default compile items enabled, so anything beneath it is
absorbed by the production host's globs. The tool's default output (`bench/p43-stages.json`) remains ignored scratch;
`PLAYGROUND_BENCH_OUT` publishes here.

| Element | Value |
|---|---|
| Warm-up per cell | **3**, discarded from the recorded figures by the page's own `performance-clear` control |
| Measured per cell | **15**, one retained sample per iteration |
| Percentile method | nearest rank, `rank = ceil(p/100 × n)` one-based and clamped — the rule the collector publishes |
| Statistics recorded | median, p95, maximum, minimum, sum, and the number of measurements behind each |
| Per-iteration isolation | fixture reloaded through the page's own open control, window emptied, precondition established, one operation performed, window read back |
| Outcome accounting | the collector publishes an **outcome breakdown** (`applied`, `no-change`, and each refusal status separately, with sample counts); each cell states the outcome its sample must end in and is checked against it |
| Path verification | every iteration must hold exactly one sample ending in the named outcome; a failure publishes the cell as a mismatch with figures withheld and the editing layer's own diagnosis beside it |
| Caret and selection | real pointer clicks at Range-derived pixel boundaries, with the boundary scrolled into the viewport first, and real Shift-plus-navigation keys |
| Knobs | `PLAYGROUND_BENCH_PORT` 5198, `PLAYGROUND_BENCH_WARMUP` 3, `PLAYGROUND_BENCH_MEASURED` 15, `PLAYGROUND_BENCH_OUT`, `PLAYGROUND_BENCH_SHAPES`, `PLAYGROUND_BENCH_OPERATIONS` — the last two exist for narrowed diagnostic runs and their effective values are recorded inside the artifact |

**Document characteristics actually built** (unchanged from P.4.3 — the shapes were never the problem):

| Shape id | Blocks | Text characters | Serialized bytes | Paragraphs carrying bold and italic runs |
|---|---|---|---|---|
| `small-multi` | 8 | 523 | 1 164 | 1 |
| `medium-multi` | 40 | 5 090 | 7 810 | 5 |
| `medium-long` | 1 | 5 000 | 5 256 | 1 |
| `large-multi` | 120 | 20 148 | 28 089 | 15 |
| `large-long` | 1 | 20 006 | 20 262 | 1 |
| `extended-multi` | 400 | 100 960 | 127 381 | 50 |
| `extended-long` | 1 | 100 002 | 100 258 | 1 |

**Operations measured per shape (13 cells, all 91 cells verified):** text insertion, backspace, forward deletion,
paragraph split, paragraph merge, inline formatting (bold over an unmarked run), clear formatting (over the fixture's
marked run), horizontal navigation, vertical navigation, multi-block selection by Shift-plus-navigation, plain-text
paste, document loading through the page control, and canonical serialization through the page control. **Paragraph
alignment authoring is not measured and remains excluded** — it does not exist in this milestone (deferred to M2), so
the plan's "paragraph formatting" row is measured as split, merge and clear formatting and labelled as that.

## 3. The corrected seven-stage baseline

Median stage durations in ms for a single-character insertion at a caret, per shape. The final column is the
**per-sample** residual: for each retained sample, that sample's `P-7` minus that same sample's `P-1…P-6`, then
aggregated. It is never one stage's median subtracted from another's.

| Shape | Blocks | Text chars | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Per-sample residual (median / p95 / max) |
|---|---|---|---|---|---|---|---|---|---|---|
| `small-multi` | 8 | 523 | 0.0 | 0.0 | 0.7 | 0.1 | 0.5 | 0.4 | **1.8** | 0.00 / 0.10 / 0.10 |
| `medium-multi` | 40 | 5 090 | 0.1 | 0.1 | 1.9 | 0.2 | 2.0 | 0.8 | **5.1** | 0.00 / 0.10 / 0.10 |
| `medium-long` | 1 | 5 000 | 0.0 | 0.1 | 1.1 | 0.5 | 0.3 | 0.6 | **2.7** | 0.00 / 0.10 / 0.10 |
| `large-multi` | 120 | 20 148 | 0.0 | 0.1 | 4.0 | 0.3 | 4.1 | 1.6 | **10.0** | 0.00 / 0.20 / 0.20 |
| `large-long` | 1 | 20 006 | 0.0 | 0.1 | 2.4 | 1.2 | 0.4 | 1.0 | **5.1** | 0.00 / 0.00 / 0.00 |
| `extended-multi` | 400 | 100 960 | 0.0 | 0.1 | 13.1 | 1.0 | 15.4 | 4.9 | **34.6** | 0.00 / 0.20 / 0.20 |
| `extended-long` | 1 | 100 002 | 0.0 | 0.1 | 10.5 | 6.0 | 0.6 | 3.7 | **20.9** | 0.00 / 0.10 / 0.10 |

**The residual is never negative on any cell, and no sample was excluded.** Across all 42 figure-bearing cells (630
samples) the residual median is **0.00 ms** and the maximum is **0.20 ms** — two clock ticks. The P.4.3 table's
equivalent column carried **−0.8, −0.4, −0.2 and −0.1 ms**, which is not a quantity that can exist: it was one stage's
median subtracted from another stage's median, comparing different interactions. F02 removes that reading, and the
corrected run shows the instrument agreeing with it: P-7 does contain the six stages it is defined to contain.

**P-7 by operation, on the two largest shapes.** `n` is now the number of samples the window actually held, and it is
**15 everywhere** — the P.4.3 run's `n = 50` rows were two operations measured in one window, and its `n = 25` rows did
not distinguish which outcome those samples ended in.

| Shape | Operation | n | Outcome | P-7 median | p95 | max | P-3 | P-5 |
|---|---|---|---|---|---|---|---|---|
| `large-multi` | insertion | 15 | applied ×15 | 10.0 | 14.3 | 14.3 | 4.0 | 4.1 |
| `large-multi` | backspace | 15 | applied ×15 | 9.6 | 15.6 | 15.6 | 3.5 | 4.1 |
| `large-multi` | forward delete | 15 | applied ×15 | 9.9 | 13.4 | 13.4 | 3.7 | 4.2 |
| `large-multi` | paragraph split | 15 | applied ×15 | 11.2 | 12.3 | 12.3 | 4.5 | 4.2 |
| `large-multi` | paragraph merge | 15 | applied ×15 | 10.0 | 15.1 | 15.1 | 3.8 | 4.2 |
| `large-multi` | inline formatting (bold, unmarked run) | 15 | applied ×15 | 10.1 | 11.9 | 11.9 | 3.8 | 4.3 |
| `large-multi` | clear formatting (marked run) | 15 | applied ×15 | 9.5 | 10.5 | 10.5 | 3.6 | 4.2 |
| `large-multi` | plain-text paste (separating keystroke outside the window) | 15 | applied ×15 | 10.7 | 14.7 | 14.7 | 4.8 | 4.2 |
| `large-multi` | navigation / selection / load / serialize | 0 | no transaction | not measured | not measured | not measured | — | — |
| `extended-multi` | insertion | 15 | applied ×15 | 34.6 | 41.6 | 41.6 | 13.1 | 15.4 |
| `extended-multi` | backspace | 15 | applied ×15 | 34.8 | 37.4 | 37.4 | 12.3 | 15.4 |
| `extended-multi` | forward delete | 15 | applied ×15 | 35.5 | 36.9 | 36.9 | 12.5 | 16.1 |
| `extended-multi` | paragraph split | 15 | applied ×15 | 37.1 | 40.5 | 40.5 | 14.8 | 16.6 |
| `extended-multi` | paragraph merge | 15 | applied ×15 | 36.1 | 37.6 | 37.6 | 13.5 | 15.8 |
| `extended-multi` | inline formatting (bold, unmarked run) | 15 | applied ×15 | 34.1 | 35.3 | 35.3 | 13.2 | 15.4 |
| `extended-multi` | clear formatting (marked run) | 15 | applied ×15 | 33.8 | 35.1 | 35.1 | 12.4 | 15.9 |
| `extended-multi` | plain-text paste (separating keystroke outside the window) | 15 | applied ×15 | 34.3 | 35.7 | 35.7 | 13.0 | 15.6 |
| `extended-multi` | navigation / selection / load / serialize | 0 | no transaction | not measured | not measured | not measured | — | — |

**Every cell in the matrix reports `applied ×15`.** No figure in this baseline mixes applied work with a `no-change` or
a refusal, and the uniformity is itself the evidence that the preconditions were valid: a formatting cell aimed at
already-marked content, or a deletion cell at an empty paragraph, would have published `no-change ×15` or a mismatch
rather than quietly reporting a cheaper number.

## 4. What the corrected figures say

1. **The interaction cost still tracks the document, not the keystroke.** A single-character insertion costs **1.8 ms**
   at 523 characters and **34.6 ms** at 100 960 — the same qualitative finding P.4.3 registered, and TD-73 stands
   unchanged by this corrective. The corrected magnitudes are lower than P.4.3's because P.4.3's cells measured a
   document that had drifted away from the shape its row named.
2. **Two stages still dominate, and they are the two that touch the whole document.** On `extended-multi`, P-3 (**13.1
   ms**) and P-5 (**15.4 ms**) are **82 %** of P-7 (**34.6 ms**). P-1 and P-2 stay at or below one clock tick; P-4 and
   P-6 stay single-digit.
3. **Block count and paragraph length cost different stages.** At ~100 000 characters, 400 blocks cost **34.6 ms** and
   one paragraph costs **20.9 ms**; the difference is P-5 — **15.4 ms against 0.6 ms** — which is per-block projection,
   reattachment and host DOM attachment. The single-paragraph document pays it in P-4 instead: **6.0 ms against 1.0
   ms**, because mapping a selection inside one 100 000-character block is where that cost moves. Neither fixture
   represents the other.
4. **Formatting operations cost the same as editing operations once their preconditions are real.** Bold (**34.1 ms**)
   and clear formatting (**33.8 ms**) sit inside the same range as insertion (**34.6 ms**) on the same document. The
   P.4.3 gap between them was a precondition defect, not a property of formatting.
5. **Toolbar commands contribute no P-1 measurement, and the report says so rather than showing zero.** Bold, clear
   formatting, load and serialize enter through a host control, not a browser event handler, so their P-1 row reads
   **never measured** with a sample count of 0. Their wall figures (**~31–80 ms**) are dominated by the Playwright
   automation round trip and the C# host round trip, which is exactly why they are not read as stage costs.
6. **The 100 000-character multi-block document remains the practical limit observed** — median **34.6 ms**, maximum
   **41.6 ms** for one keystroke, in the interval this layer spends before the browser is asked to paint anything.
   This is descriptive evidence and the milestone's principal remaining risk for WE-M1.5. **No threshold was asserted,
   no timing failure occurred, and the absence of a timing failure establishes nothing about acceptability** (plan
   F08).

## 5. Non-transaction interactions: wall time only, with the overhead named

Navigation, selection, document loading and serialization dispatch no canonical transaction, so **no stage measurement
exists for them and none is invented**. Their cells prove the absence by reading an empty window after every iteration,
and publish only the wall figure:

| Shape | Interaction | Wall median / p95 / max (ms) | What the figure includes |
|---|---|---|---|
| `small-multi` | horizontal navigation | 1 / 2 / 2 | the Playwright key round trip; no host round trip (a key, not a control) |
| `small-multi` | vertical navigation | 1 / 2 / 2 | as above |
| `small-multi` | multi-block selection | 3 / 3 / 3 | the Shift-plus-navigation round trip |
| `small-multi` | document loading | 31 / 45 / 45 | the control press **plus** the C# host round trip **plus** the document parse |
| `small-multi` | canonical serialization | 32 / 48 / 48 | the control press **plus** the C# host round trip **plus** the serialization |
| `extended-multi` | horizontal navigation | 5 / 7 / 7 | as above, on a 400-block document |
| `extended-multi` | vertical navigation | 5 / 8 / 8 | as above |
| `extended-multi` | multi-block selection | 8 / 11 / 11 | as above |
| `extended-multi` | document loading | 61 / 77 / 77 | as above, on 100 960 characters |
| `extended-multi` | canonical serialization | 47 / 49 / 49 | as above, on 100 960 characters |

These are **not stages, not user-visible latency, and not comparable to the stage columns above**. The automation
round trip is a constant of the harness, not of the editor; what these rows establish is the *absence* of a transaction
and the *presence* of a measurable wall interval, with the overhead identified rather than left for a reader to infer.

## 6. Measurement semantics corrected (F02)

| Contract point | What was wrong | What is now true |
|---|---|---|
| **P-1 and P-2 must not double-count.** | `InteractionTimer.envelope()` reported `eventMs` as the whole handler interval, which *contains* the resolutions charged to P-2. The two stages overlapped by construction, so no sum of them meant anything — including the containment relation the contract states for P-7. | `eventMs` is the handler interval **minus** the time charged to P-2. P-1 is "the handler's event processing that is not selection resolution", and the six inner stages are disjoint. Covered by `browser/tests/performance.test.ts` — "the envelope charges a resolution to P-2 and takes it out of P-1 (R1 F02)". |
| **P-7's endpoint must be the documented one.** | P-7 was stopped when the outcome object happened to be assembled, which folded the diagnostic record and object construction into the interaction interval. | `StageSpan` carries `endedAt`, set at the end of the last stage that ran, and P-7 runs `enteredAt → endedAt`. On the applied path that is the moment selection restoration finished — the endpoint the contract documents. Covered by "P-7 is measured independently and contains the stages it is defined to contain". |
| **Unmeasured must stay distinct from measured zero.** | The console report already distinguished them; the markdown table rendered a never-reached stage as `0.00 / 0.00 / 0.00 (0)`, which reads as a measured zero. | The table renders a zero-sample stage and a zero-sample residual as **`never measured`**. The distinction is asserted in the unit suite ("measured zero is not never measured"). |
| **Synchronous host DOM attachment is not browser paint.** | The P-5 comment and the plan's wording said the stage covers "the host's paint", which invites a reader to think the browser had painted. | P-5 ends when the `painter` callback returns — the host has **attached** the new root. The paint the browser then performs is outside P-5 and outside every stage this layer measures. The published payload carries that sentence in its own `excludes` field. |
| **Stage medians are not additive.** | The P.4.3 baseline's "P-7 minus stages" column subtracted independently calculated medians and produced negative values. | The collector publishes a **`containment`** row computed per sample and then aggregated, with samples missing any of the seven stages excluded and counted. The published disclaimer states the rule beside the figures. |
| **Clock-spin attribution tests.** | Attribution was demonstrated partly by spinning a clock inside the measured span. | The new attribution cases drive **deterministic clock-controlled** fixtures: a wrapped resolution whose value and cost are asserted exactly, a controlled `stageNow` sequence, and a host painter that performs observable work. No case depends on wall-clock elapsed time, and **no case asserts a duration threshold** (plan PF-4). |

## 7. Disposal lifecycle (F03)

`EditorSession.transact` now records a sample **only when the session is not disposed**. `dispatchTransaction` still
refuses with `sessionDisposed` and still returns that refusal to the caller unchanged — the refusal semantics are
untouched — but a refusal from a disposed session is not an interaction that session performed, so it does not enter
the window. Without the gate, `dispose()` cleared the window and every later attempt repopulated it, keeping measurement
data alive for as long as anything held a reference to the session.

Regression coverage in `browser/tests/performance.test.ts`, all deterministic:

* a populated window is empty the moment the session is disposed;
* a transaction attempted after disposal records no sample;
* repeated disposal changes nothing and records nothing;
* the disposed-session refusal keeps its status, code and diagnostics while recording nothing;
* the collector stays empty through the whole disposed lifecycle.

## 8. Measures at this head

| Measure | Value | Against WE-M1.4-P.4.3 |
|---|---|---|
| TypeScript unit tests | **2 946** across **116** files | **+10** tests, same file count (the F02 attribution and F03 lifecycle cases) |
| Chromium Playground cases | **230** | unchanged — this corrective adds no browser case; its coverage is deterministic unit coverage |
| Live Blazor integration tests | **9** | unchanged |
| .NET tests | **130** | unchanged |
| Pinned fixtures | **61** (**23** accept / **37** refuse) | unchanged, provenance verified |
| Engine asset | **389 325** bytes `fb1c5ba4…` | **byte-identical** — no engine source was touched |
| Browser layer asset | **238 148** bytes `9717b2e8…` | moved (instrument and session changes) |
| Playground runtime asset | **55 406** bytes `02bdd807…` | moved (panel publishes the outcome and containment rows) |
| Production isolation | preserved — the default production publication serves only `js/engine/index.mjs` and excludes the Playground, the browser layer and the verification harness | unchanged |
| A4 and P.4.2a regressions | preserved — the full unit suite and the 230-case Playground suite are green at this head | unchanged |

## 9. Governance

**WE-M1.4-P.4.3-R1 is implemented and measured; its formal architectural acceptance is not claimed here.** The
directive authorized implementation, and this document does not declare acceptance. **TD-73 remains 🟠 MEDIUM and open**
— the corrected figures are lower than P.4.3's but the finding is the same, and the architectural disposition recorded
in `WE-TECHNICAL-DEBT.md` §48 defers its resolution until the WE-M1.5 history architecture is established. **TD-72
remains deferred and unchanged.** No incremental rendering, document virtualization, transaction-architecture change,
snapshot-architecture change or history/undo-redo functionality was introduced, and **no machine-dependent performance
threshold was added to CI**. **WE-M1.5, WE-M1.6 and M2 remain unauthorized.**
