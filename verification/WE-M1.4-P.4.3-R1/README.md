# WE-M1.4-P.4.3-R1 — corrected interaction-stage measurement evidence

This directory is a **verification-only archive**. Nothing in it is compiled, published, packaged, referenced or
executed by any build or test lane:

* it is **not** referenced by `WebEditor.slnx`, `WebEditor/WebEditor.csproj`, `WebEditor.Tests/WebEditor.Tests.csproj`,
  `WebEditor/EditorEngine/package.json`, the vitest or Playwright configurations, or any GitHub Actions workflow;
* it sits **outside `WebEditor/`** deliberately — `WebEditor/WebEditor.csproj` is an SDK-style project that keeps
  default compile items enabled, so anything beneath `WebEditor/` is absorbed by that project's globs. The
  `WebEditor/EditorEngine/bench/` rule in `.gitignore` still excludes the *scratch* location the tool writes to by
  default; this published baseline is a separate, deliberate location outside the compiled tree;
* both files are pinned to LF by `.gitattributes` (`verification/** text eol=lf`), so their recorded SHA-256 digests
  stay true on every checkout.

The evidence is preserved here so the corrected baseline's claims can be re-derived from the repository itself rather
than from a session working area.

## What is preserved, and why

WE-M1.4-P.4.3 published a performance baseline whose figures were later found to be produced by a tool that did not
always measure the path it named. The P.4.3 record and its tool are **retained unchanged** as the historical record of
what that run measured. The two files below are the **corrected baseline**: the same seven document shapes and the same
seven-stage contract, re-measured by a tool that establishes a fresh precondition per iteration, separates applied,
no-change and refusal outcomes, and verifies that every cell exercised its intended path.

| Path | Role | Bytes | SHA-256 |
|---|---|---|---|
| `p43-stages-r1.json` | The machine-readable report the corrected tool published (schema revision **1.1**): environment, reproduction command and configuration, served-artifact identities, methodology, an evidence-coverage block, per-cell `provenance`, and one cell per (shape × operation) with per-stage `min/median/p95/max/sum` and sample counts, the transaction-outcome breakdown, the per-sample containment residual and the operation's **outcome read-back**. | 295 801 | `261df69bef7575efaf5b4a0d12987dd6d0b1edac9d6dde8055820ac7d4aea527` |
| `p43-stages-r1.md` | The same figures rendered for a human reader, generated from the same in-memory report, so the prose cannot drift from the data it describes. | 39 800 | `31be03f45d279c05ddc7a235d80c67dad53c3d8e83c331efea6fe76f84c9c78c` |

### What the published run covers

| Item | Value |
|---|---|
| Cells published | 91 (13 operations × 7 shapes) |
| Measured by this run | 42 |
| Carried from the earlier run | 49 |
| Publishing figures | 86 |
| Carrying seven-stage figures | 56 |
| Not applicable to the shape | 3 |
| Path mismatches | 2 |
| Skipped | 0 |
| Outcome read-backs published | 37 |

**49 cells were not re-measured by the run that produced this artifact.** They are carried from the run recorded in the
previous commit's artifact (generated `2026-12-25T17:41:04.677Z`), and the tool refuses to carry anything unless the
served artifact digests of the two runs are byte-identical — which they are here, because no engine, browser-layer or
Playground source was touched between them. Every cell carries `"provenance": "measured"` or `"carried"` so the two kinds
of figure are never read as one sample set. The 42 cells this run measured are the six operations whose evidence the
closure asked to re-verify: paragraph merge, horizontal and vertical navigation, multi-block selection, document loading
and canonical serialization.

**Three cells publish no figure because the shape cannot exercise the operation.** `medium-long`, `large-long` and
`extended-long` project a single block, so a multi-block selection has no boundary to cross. They are published as
*not applicable*, naming the part of the shape that decides it — not as a zero, not as a skip, and not as a failure.

**Two cells publish no figure because the operation did not do what the cell names.** On `large-long` (20 006 characters
in one paragraph) and `extended-long` (100 002 characters in one paragraph), `ArrowDown` moves neither the layer's
retained logical selection nor Chromium's own caret: both stay at offset 0. The read-back is what caught it, and it names
the browser's caret beside the layer's so a reader can see this is not an artefact of reading only the layer. On the
shorter single-paragraph shape (`medium-long`, 5 000 characters) the same keystroke moves the caret 0 → 144, and on every
multi-block shape it moves to the next block. **The figures for those two cells are withheld**, which is the rule this
archive exists to enforce: a duration around an interaction that did not happen is worse than no duration.

Both were produced by `WebEditor/EditorEngine/tools/measure-m1-4-p43-stages.mjs` at the reviewed head
`d9944b2027b5ab740b7a179cce5c2027c2e9a34c` plus this corrective's changes, on `win32 10.0.26300 x64` with Chromium
159.0.8154.6 (headless, Playwright 1.65.1) and node v26.14.0, at **3 warm-up and 15 measured iterations per cell**,
generated `2026-12-26T08:35:45.997Z`. The report's own `environment`, `reproduction`, `artifactDigests`, `coverage` and
`provenance` sections carry those facts inside the artifact.

## Reproducing the evidence

From `WebEditor/EditorEngine`:

```
node tools/measure-m1-4-p43-stages.mjs
```

That writes to `bench/p43-stages.json` by default, which is ignored. To write here, run it with the output path set:

```
PLAYGROUND_BENCH_OUT=../../verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json node tools/measure-m1-4-p43-stages.mjs
```

That reproduces the *whole* matrix by measuring every cell. The artifact published here measured 42 cells and carried 49
from the earlier run, which is what `PLAYGROUND_BENCH_OPERATIONS` and `PLAYGROUND_BENCH_PREVIOUS` do:

```
PLAYGROUND_BENCH_OPERATIONS=mergeParagraph,navigateHorizontal,navigateVertical,selectMultiBlock,loadDocument,serializeDocument \
  PLAYGROUND_BENCH_PREVIOUS=<path to the earlier report> \
  PLAYGROUND_BENCH_OUT=../../verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json node tools/measure-m1-4-p43-stages.mjs
```

The carried half is only evidence about this build if both runs measured the same bytes, so the tool compares the earlier
report's `artifactDigests` against the ones it served itself and **throws** rather than mixing figures from different
artifacts.

The tool publishes the browser and Playground artifacts, starts a Blazor host **it owns** on port 5198
(`PLAYGROUND_BENCH_PORT`), refuses an occupied port, proves the SHA-256 of each served asset against the bytes on disk
before measuring anything, drives a real Chromium through the page's real controls, reads the figures from the page's
own performance panel, and stops only the process tree it started.

**A re-run does not reproduce these bytes.** The report describes the machine that produced it — timings, clock
resolution, wall figures and the absolute output path are all machine-dependent. What is reproducible is the *shape*
of the evidence and the claims that hold across machines:

* every cell that publishes figures reports `verified == iterations`, i.e. every measured iteration ended in the
  transaction outcome the cell names **and** produced the product the cell's label claims, read back through the page's
  own projection, selection inspector and export envelope;
* the two cells that did **not** exercise their intended path publish **no figures at all** — no stage figures and no
  wall figure — so a figure from the wrong path can never be mistaken for a measurement, and the mismatch text names
  both the layer's retained selection and the browser's own caret beside it;
* the containment residual is never negative, because it is computed from the seven figures of one interaction rather
  than by subtracting one stage's median from another's;
* navigation, selection, document loading and serialization cells publish **no stage figures** — they dispatch no
  transaction, and their wall figures name the automation and host round trips they include.

**No duration in this archive is a pass/fail assertion, and no automated case asserts one.** A slow machine produces a
slow report, not a failure. That is deliberate: machine-dependent performance thresholds do not enter CI.

## What these figures do and do not say

The disclaimer below is inside the published payload, beside the figures, not a caption added to it here:

> Stage durations exclude browser paint, compositing and network latency, and exclude any host round trip around the
> command that produced them. The projection stage (P-5) ends at the synchronous host DOM attachment, not at any paint.
> Neither the engine transaction stage (P-3) nor the total interaction interval (P-7) is complete user-visible latency,
> and the containment row is computed per interaction, never by subtracting one stage median from another.

Paragraph alignment authoring is **not** measured here: it does not exist in this milestone (deferred to M2), so the
"paragraph formatting" row of the plan is measured as split, merge and clear formatting and labelled as that.

**What the read-back adds.** A collector can report that a transaction applied without reporting which boundary it removed,
which character it deleted, or whether the caret moved at all. So a merge cell counts the projection's blocks and characters
before and after (`blocks 401 -> 400, projected text unchanged at 100960 character(s)`), a navigation cell reads the logical
selection the layer retained on both sides of the keystroke, a multi-block selection cell requires the two endpoints to
sit in different blocks, a load cell requires the reloaded projection to hold the fixture's block and character counts, and
a serialization cell keeps the export envelope its own press published rather than pressing again. Every one of those reads
sits **outside** the timed span and dispatches nothing, so it can neither add a sample to a window nor inflate a figure.
