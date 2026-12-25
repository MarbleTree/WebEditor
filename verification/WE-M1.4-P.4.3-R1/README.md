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
| `p43-stages-r1.json` | The machine-readable report the corrected tool published: environment, reproduction command and configuration, served-artifact identities, methodology, and one cell per (shape × operation) with per-stage `min/median/p95/max/sum` and sample counts, the transaction-outcome breakdown, and the per-sample containment residual. | 283 835 | `77b7885d80fefac6ff7a4d34ae3ac9f871c5629f4cf0324c68d0952958d9fb89` |
| `p43-stages-r1.md` | The same figures rendered for a human reader, generated from the same in-memory report, so the prose cannot drift from the data it describes. | 31 223 | `9ca35ab8e6734753252f2406de9902d135faf99f53df200528a8d0e5a34d2790` |

Both were produced by `WebEditor/EditorEngine/tools/measure-m1-4-p43-stages.mjs` at the reviewed head
`d9944b2027b5ab740b7a179cce5c2027c2e9a34c` plus this corrective's changes, on `win32 10.0.26300 x64` with Chromium
159.0.8154.6 (headless, Playwright 1.65.1) and node v26.14.0, at **3 warm-up and 15 measured iterations per cell**.
The report's own `environment`, `reproduction` and `artifactDigests` sections carry those facts inside the artifact.

## Reproducing the evidence

From `WebEditor/EditorEngine`:

```
node tools/measure-m1-4-p43-stages.mjs
```

That writes to `bench/p43-stages.json` by default, which is ignored. To write here, run it with the output path set:

```
PLAYGROUND_BENCH_OUT=../../verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json node tools/measure-m1-4-p43-stages.mjs
```

The tool publishes the browser and Playground artifacts, starts a Blazor host **it owns** on port 5198
(`PLAYGROUND_BENCH_PORT`), refuses an occupied port, proves the SHA-256 of each served asset against the bytes on disk
before measuring anything, drives a real Chromium through the page's real controls, reads the figures from the page's
own performance panel, and stops only the process tree it started.

**A re-run does not reproduce these bytes.** The report describes the machine that produced it — timings, clock
resolution, wall figures and the absolute output path are all machine-dependent. What is reproducible is the *shape*
of the evidence and the claims that hold across machines:

* every cell reports `verified == iterations`, i.e. every measured iteration ended in the transaction outcome the cell
  names;
* no cell reports a `pathMismatch`; a cell that did not exercise its intended path publishes **no figures at all**, so a
  figure from the wrong path can never be mistaken for a measurement;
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
