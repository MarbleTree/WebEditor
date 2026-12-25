# WE-M1.4-P.4.3 Performance Baseline

**Status:** measured for the served Playground at the WE-M1.4-P.4.3 delivery, through the browser layer's seven-stage
instrument, against the artifacts the running host actually served. **This is the first WebEditor performance record
whose subject is the interaction path rather than the engine's transaction path**, and the first whose figures come from
a real browser driving the real page rather than from a Node harness calling the published bundle.
**Date:** 2026-12-22
**Environment:** `win32 10.0.26300 x64`, Chromium 159.0.8154.6 (headless, Playwright), node v26.14.0,
`performance.now()` resolution measured at **0.1 ms** by the instrument itself (`clockMs` in the published panel).
**Served artifacts measured against:** engine **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`
(unchanged from the WE-M1.4-A4 head — the engine was not touched by this milestone), browser layer **236 680** chars
`b8207122786932455a0a3b7bed233b506f54d71f3dc1fbd63da13f663052f6fc`, Playground runtime **54 520** chars
`314ed6eb586afaa2aeb36894d0cd3c75ee8ca326c1ff029470d3db5f7bc79a31`. The benchmark tool refuses to measure against
anything other than the bytes it has proven, so the figures below belong to these artifacts and no others.

## 1. What is and is not measured here

The seven stages are the Playground Verification Plan's §4 contract. Each is a duration **inside the browser layer**,
charged to the code that performs it, and each duration is paired with a **call count** so a stage a path never reached
is reported as *never measured* rather than as a duration of zero.

| Stage | What the instrument charges | What it does not include |
|---|---|---|
| P-1 browser event processing | the handler-side work behind a real browser event (key, composition, clipboard) | any host command that entered through interop, which reports P-1 as never measured |
| P-2 DOM-to-logical selection resolution | every `establishCaret` the handler performed **plus** the dispatcher's own re-derivation of the native selection | the engine's coordinate arithmetic, which is P-4 |
| P-3 engine transaction execution | `applyTransaction` on the origin snapshot, nothing else | validation done earlier in the handler, mapping, projection |
| P-4 position and selection mapping | the post-transaction mapping of the selection the contract §6 table defines | the engine's internal step count, which is reported separately as `mappingSteps` |
| P-5 projection and index rebuilding | `renderer.render` **and** the editing-host and observer reattachment **and** the host's paint of the new root | browser paint and compositing of that paint |
| P-6 selection restoration | `adopt` / `clearSelection` / `restore`, on the applied, unmappable and refused paths alike | the browser's own rendering of the restored caret |
| P-7 total interaction-processing interval | an independent clock started at the handler's own entry and stopped when restoration finished | the C# round trip around a toolbar command, browser paint, compositing, network |

**Neither P-3 nor P-7 is user-visible latency.** P-3 is one call into the engine. P-7 is the interval this layer
processed an interaction; it excludes browser paint, compositing and network. The published panel carries that
sentence inside its own payload (`excludes`), so a reader of the numbers is never handed them without it — the
Verification Plan's F08 qualification is part of the artifact, not a caption added to it here.

**No figure below is a pass/fail assertion.** The Verification Plan's PF-4 makes timing descriptive: the same edit is
a different number on every machine, and a suite that turns that into a verdict fails on a busy one. The automated
suites assert structure and counts; the durations are recorded here.

## 2. Methodology

Re-measurement command: `node tools/measure-m1-4-p43-stages.mjs` from `WebEditor/EditorEngine`. The tool publishes the
browser and Playground artifacts, starts a host **it owns** on port 5198 (`PLAYGROUND_BENCH_PORT`), refuses to borrow
an occupied port, proves the SHA-256 of each of the three served assets against the bytes on disk before measuring,
drives a real Chromium through the page's real controls, reads the figures from the page's own `performance` panel,
and stops only the process tree it started. The machine-readable report it writes (`bench/p43-stages.json`, ~316 KB)
is **not committed** — it describes the machine that produced it — and `.gitignore` records why.

| Method element | Recorded value |
|---|---|
| Warm-up iterations per cell | **5**, discarded from the recorded figures by the page's own window control (`performance-clear`) before the measured phase, which is PF-1 in the plan |
| Measured iterations per cell | **25** |
| Percentile method | nearest rank, `rank = ceil(p/100 × n)` one-based and clamped — the same rule the collector publishes |
| Statistics recorded | median, 95th percentile, maximum, minimum, and the number of measurements behind each |
| Cell isolation | every cell reopens the fixture through the page's own open control, so one cell's edits cannot leak into the next cell's figures |
| Caret and selection | real pointer clicks at Range-derived pixel boundaries, and real Shift-plus-navigation keys — the caret measured is the caret a person would have |
| Report reads | the page's report cell is waited for by change; a control that can publish an identical payload twice (reopening the same document) is settled on the status strip's projection generation instead |

**Document characteristics actually built** (the target sizes are the directive's; the recorded columns are what the
fixture really contains):

| Shape id | Blocks | Text characters | Serialized document | Paragraphs carrying bold and italic runs |
|---|---|---|---|---|
| `small-multi` | 8 | 523 | 1 164 | 1 |
| `medium-multi` | 40 | 5 090 | 7 810 | 5 |
| `medium-long` | 1 | 5 000 | 5 256 | 1 |
| `large-multi` | 120 | 20 148 | 28 089 | 15 |
| `large-long` | 1 | 20 006 | 20 262 | 1 |
| `extended-multi` | 400 | 100 960 | 127 381 | 50 |
| `extended-long` | 1 | 100 002 | 100 258 | 1 |

Formatting complexity is uniform across shapes: every eighth paragraph carries a bold run and an italic run as separate
canonical content items with `marks`, which is the shape the accepted fixtures publish and the engine's writer round-trips.
The extended shapes are reported because **the existing allowances permit them**: all seven loaded and edited, and no
cell was skipped. `maxProjectedNodes` (20 000), `maxProjectedTextCodeUnits` (1 000 000) and `maxImportBytes` (2 MiB)
were not reached by the 100 000-character fixtures.

**Operations measured per shape** (13 cells): text insertion, backspace, forward deletion, paragraph split, split-and-merge
pair, inline formatting (bold over a selection), clear formatting over a multi-run selection, horizontal navigation,
vertical navigation, multi-block selection by Shift-plus-navigation, plain-text paste, document loading through the page
control, and canonical serialization through the page control.

Three of those cells measure **nothing**, and that is the honest result rather than a gap in the report: navigation,
selection and document loading dispatch no canonical transaction, so there is no interaction to charge. Their rows
report `interactions 0` with every stage `not measured`, and the wall figure beside them (which includes the automation
round trip) is the only thing observable for them. **Paragraph alignment authoring does not exist in this milestone** —
it is deferred to M2 — so the directive's "paragraph formatting" row is measured as split, merge and clear-formatting,
and is labelled as that rather than as something else under the directive's name.

## 3. The seven-stage baseline

Median stage durations in ms, for a single-character insertion at a caret, per shape. `P-7` is the independently
measured interaction interval; the gap column is `P-7` minus the sum of `P-1…P-6`, which is what the instrument leaves
unattributed.

| Shape | Blocks | Text chars | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | P-7 minus stages |
|---|---|---|---|---|---|---|---|---|---|---|
| `small-multi` | 8 | 523 | 0.2 | 0.2 | 1.9 | 0.2 | 1.5 | 0.9 | **4.9** | 0.0 |
| `medium-multi` | 40 | 5 090 | 0.2 | 0.2 | 5.2 | 0.5 | 5.2 | 2.0 | **12.5** | −0.8 |
| `medium-long` | 1 | 5 000 | 0.1 | 0.2 | 3.5 | 1.5 | 0.8 | 1.5 | **7.2** | −0.4 |
| `large-multi` | 120 | 20 148 | 0.2 | 0.2 | 13.8 | 1.2 | 16.1 | 5.4 | **36.7** | −0.2 |
| `large-long` | 1 | 20 006 | 0.2 | 0.2 | 9.2 | 4.8 | 1.0 | 3.3 | **18.6** | −0.1 |
| `extended-multi` | 400 | 100 960 | 0.2 | 0.2 | 48.7 | 3.5 | 61.0 | 18.0 | **132.2** | 0.6 |
| `extended-long` | 1 | 100 002 | 0.2 | 0.2 | 41.9 | 22.7 | 2.4 | 11.9 | **79.5** | 0.2 |

The gap is within ±0.8 ms on every shape, which is the noise of comparing medians taken from different iterations of
the same cell. Before the P-5 boundary decision recorded in §5, the same column on `extended-multi` was **+51.8 ms** —
work inside P-7 that no stage accounted for.

**P-7 by operation, on the two largest shapes.** `n` is the number of interactions the window actually held, which is
reported rather than assumed: a cell whose iterations the layer refused before dispatch holds fewer than the 25
iterations that were attempted.

| Shape | Operation | n | P-7 median | P-7 p95 | P-7 max |
|---|---|---|---|---|---|
| `large-multi` | insertion | 25 | 36.7 | 46.0 | 66.4 |
| `large-multi` | backspace | 25 | 36.8 | 55.7 | 61.3 |
| `large-multi` | forward delete | 25 | 36.5 | 57.6 | 64.2 |
| `large-multi` | paragraph split | 25 | 39.8 | 44.9 | 59.9 |
| `large-multi` | split-and-merge pair | 50 | 38.8 | 47.7 | 52.1 |
| `large-multi` | inline formatting | 25 | 36.6 | 42.0 | 56.0 |
| `large-multi` | clear formatting | 25 | 8.6 | 12.0 | 15.9 |
| `large-multi` | plain-text paste (with separating keystroke) | 50 | 37.1 | 46.0 | 53.2 |
| `large-multi` | navigation / selection / load / serialize | 0 | not measured | not measured | not measured |
| `extended-multi` | insertion | 25 | 132.2 | 173.9 | 187.0 |
| `extended-multi` | backspace | 25 | 127.5 | 180.2 | 187.0 |
| `extended-multi` | forward delete | 25 | 127.3 | 144.5 | 153.0 |
| `extended-multi` | paragraph split | 25 | 133.0 | 160.0 | 174.1 |
| `extended-multi` | split-and-merge pair | 50 | 136.5 | 181.5 | 195.5 |
| `extended-multi` | inline formatting | 25 | 123.6 | 139.4 | 145.5 |
| `extended-multi` | clear formatting | 25 | 29.8 | 33.1 | 36.8 |
| `extended-multi` | plain-text paste (with separating keystroke) | 50 | 129.4 | 166.8 | 187.9 |
| `extended-multi` | navigation / selection / load / serialize | 0 | not measured | not measured | not measured |

The paste cell is labelled for what it measures. The session keeps one intent slot, and a clipboard gesture whose
gesture-and-generation pair matches the slot it just wrote is suppressed as the same browser gesture arriving twice —
an accepted P.3 contract, directive §8.3. Repeating an identical paste at an unchanged pair is therefore not a second
measurement of the same work, so a keystroke separates the pastes and the cell's window contains the separating
keystroke as well as the paste. The panel's own count says how many transactions the window held.

## 4. What the figures say

1. **The interaction cost tracks the document, not the keystroke.** A single-character insertion costs 4.9 ms at 523
   characters and 132 ms at 100 960. The growth is close to linear in document size, which means the interaction path
   is doing work proportional to the document for a change to one character.
2. **Two stages dominate, and they are the two that touch the whole document.** P-3 (engine transaction execution) and
   P-5 (projection rebuild, reattachment and paint) are 83 % of P-7 on `extended-multi` (48.7 + 61.0 of 132.2). P-1,
   P-2 and P-4 are single-digit milliseconds everywhere except the case in (4).
3. **Block count and paragraph length cost different stages.** At the same 100 000 characters, the 400-block document
   costs 132 ms and the single-paragraph document costs 79 ms; at 20 000 characters, 36.7 ms against 18.6 ms. The
   difference is P-5 — 61.0 ms against 2.4 ms — which is per-block projection, reattachment and paint. The
   single-paragraph document pays it in P-4 instead: 22.7 ms against 3.5 ms, because mapping a selection inside one
   100 000-character block is where that cost moves.
4. **Clear formatting is the outlier among the formatting operations** (29.8 ms against 123.6 ms for bold on the same
   document), because a `clearMarks` transaction produces a `no-change` or a small canonical change and rebuilds
   correspondingly less.
5. **The 100 000-character multi-block document is the practical limit observed.** Median 132 ms and maximum 195 ms
   for one keystroke, on a quiet machine, in the interval this layer spends before the browser is asked to paint. A
   person typing continuously on a document that shape would be waiting on the editor between keystrokes. This is
   recorded as the milestone's principal remaining risk for WE-M1.5, not as a failure: no threshold was asserted and
   no timing failure occurred, and per the plan the absence of a timing failure establishes nothing about acceptability.

## 5. The one change this milestone made to the measurement, with before and after

**Bottleneck identified by measurement:** on `extended-multi`, P-7 exceeded the sum of P-1…P-6 by **51.8 ms** — an
interval inside the interaction that no stage of the contract accounted for. Reading the code, that interval is the
work between the renderer returning and the restoration starting: the editing-host and observer reattachment of the
new root and the host's paint of it.

**Decision:** the P-5 span was extended to cover that work. The Playground Verification Plan's own §4 row names the
stage "rendering (projection rebuild and index rebuild)", so the boundary the implementation had chosen was narrower
than the contract's wording; the directive's wording ("Projection and index rebuilding") is compatible with the wider
span. This is a measurement attribution, not an optimization: no behaviour, contract or architecture changed, and the
engine artifact is byte-identical before and after.

| Shape | P-5 median before | P-5 median after | P-7 median before | P-7 median after | P-7 minus stages before | after |
|---|---|---|---|---|---|---|
| `small-multi` | 0.8 | 1.5 | 5.9 | 4.9 | +1.6 | 0.0 |
| `large-multi` | 3.8 | 16.1 | 37.9 | 36.7 | +14.0 | −0.2 |
| `extended-multi` | 11.5 | 61.0 | 135.9 | 132.2 | **+51.8** | 0.6 |
| `extended-long` | 0.7 | 2.4 | 76.1 | 79.5 | +1.1 | 0.2 |

P-7 is unchanged within run-to-run variation, P-5 absorbed the interval, and the unattributed gap closed. Regression
coverage: `browser/tests/performance.test.ts` "the projection stage covers the host paint as well as the renderer
rebuild" installs a host painter that performs observable work and asserts the P-5 row reports it — an attribution
assertion, not a duration threshold.

**No other change was made, and the reason is the milestone's own policy.** The dominant costs are the engine's
`applyTransaction` (P-3) and the whole-document projection rebuild and paint (P-5). Reducing P-5 for large documents
means incremental or partial projection; reducing P-3 means changing transaction or snapshot mechanics. Both are
accepted contracts this milestone may not touch, and the directive forbids introducing incremental rendering or
document virtualization without separate authorization. **The finding is therefore submitted for architectural review
rather than optimized here**, and no retained technical debt was touched because a measurement was available.

## 6. Retention and lifecycle

The instrument is itself subject to the milestone's bounded-retention requirement, and it is bounded by a reviewed
allowance rather than by a memory threshold.

| Retained item | Bound | How it is enforced |
|---|---|---|
| Performance samples | `maxPerformanceSamples`, default **200**, ceiling **1 000**, in the reviewed presentation-allowance inventory (18 keys) | a fixed-size ring in `PerformanceCollector`; the published panel reports `total`, `retained`, `dropped` and the `basis` of the aggregates |
| Per-sample shape | fixed | one sample is the 16-field stage vocabulary plus a gesture and a status; nothing about the document, the selection or the DOM is retained |
| Aggregate basis | stated | when anything was dropped the aggregates describe the retained window and say so; a stage a path never reached is excluded, not zeroed |
| Clearing | explicit | the `performance-clear` control empties the window; `dispose()` clears it; nothing else does |
| Document history | none | the collector holds samples only; it is not a history, keeps no snapshot reference and exposes no replay |

Verified by deterministic assertions, not by memory measurement: 260 keystrokes in a real browser produce
`total ≥ 260`, `retained ≤ 200`, `dropped ≥ 60`, `retained + dropped = total`, and no stage's `measured` count exceeds
the retained window; three open/edit cycles hold exactly the six edits that followed them and nothing from the loads;
a projection this layer refused to trust adds no samples to the window at all.
