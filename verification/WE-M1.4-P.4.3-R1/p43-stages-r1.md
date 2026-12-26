# WE-M1.4-P.4.3-R1 stage baseline - measured evidence

Generated `2026-12-26T08:35:45.997Z` by `node tools/measure-m1-4-p43-stages.mjs` from `D:\workspace\repos\WebEditor\WebEditor\EditorEngine`.

Supersedes: **WE-M1.4-P.4.3** (Docs/v2/milestones/WE-M1.4-P.4.3-Performance-Baseline.md, reviewed head `d9944b2027b5ab740b7a179cce5c2027c2e9a34c`). That document is retained unchanged as the historical record of what the P.4.3 run measured; this is the corrected baseline.

## Environment

| Item | Value |
|---|---|
| Platform | `win32 10.0.26300 x64` |
| Browser | `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.8154.6 Safari/537.36` (Chromium `159.0.8154.6`) |
| Node | `v26.14.0`, Playwright `1.65.1` |
| Clock resolution | `0.10000002384185791` ms |
| Iterations per cell | warm-up 3, measured 15 |
| Shapes measured | 7 (small-multi, medium-multi, medium-long, large-multi, large-long, extended-multi, extended-long) |

## Reproduction

```
node tools/measure-m1-4-p43-stages.mjs
```

| Knob | Effective value |
|---|---|
| `PLAYGROUND_BENCH_PORT` | `5198` |
| `PLAYGROUND_BENCH_WARMUP` | `3` |
| `PLAYGROUND_BENCH_MEASURED` | `15` |
| `PLAYGROUND_BENCH_OUT` | `D:/workspace/repos/WebEditor/verification/WE-M1.4-P.4.3-R1/p43-stages-r1.json` |
| `PLAYGROUND_BENCH_SHAPES` | `(unset: every shape)` |
| `PLAYGROUND_BENCH_OPERATIONS` | `mergeParagraph,navigateHorizontal,navigateVertical,selectMultiBlock,loadDocument,serializeDocument` |
| `PLAYGROUND_BENCH_PREVIOUS` | `C:/Users/sylee/AppData/Local/Microsoft/VisualStudio/CopilotCli/session-state/files/p43-stages-r1.prior.json` |

## Artifact identities

| Asset | Bytes | SHA-256 |
|---|---|---|
| `js/engine/index.mjs` | 389325 | `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` |
| `js/browser/index.mjs` | 238148 | `9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc` |
| `js/playground/index.mjs` | 55406 | `02bdd8072fef22f1df82c662c4079acaa38ca85c9b7f5f1c4e8cd1f530ffabd3` |

## Methodology

* Each measured iteration isolates its own window and its own precondition: the fixture is re-opened through the page's own control, the open is proven by reading the projection back (the generation that signals a load moves before the DOM rebuilt from it is attached, and can move for an open that produced no document at all once the page's session has been reset, so the control is re-armed and the open retried rather than a cell measured against an empty page), the window is emptied, the precondition is established, the one operation is performed, and the window is read back. The figures are aggregated over one retained sample per iteration, so no cell can contain the sample of any other operation and no iteration can measure the state the previous one left behind, a document the page had not finished building, or no document.
* A cell states the outcome its sample must end in (`applied`, `no-change` or a refusal status) and is checked against the outcome breakdown the collector publishes. Applied work, no-change and refusal are never mixed in one figure and never published unchecked.
* Formatting preconditions are established from the fixture geometry: bold is measured over the fixture's unmarked run and clear formatting over the fixture's marked run, so every iteration measures the operation rather than a no-op.
* Paragraph split and paragraph merge are separate cells; the split that makes a merge reachable belongs to the merge cell's precondition and is not in its window. The paste cell's separating keystroke, which the session's single intent slot requires so the clipboard dispatch is not suppressed as the same gesture arriving twice, likewise belongs to the precondition.
* Command completion is established from a fresh publication of the page's report cell, observed with a MutationObserver, and from the page's own projection generation for a control that can republish an identical payload. An envelope already sitting in the cell is never accepted.
* Interactions that dispatch no transaction publish wall time only, with the automation round trip and the host round trip named; their cells prove the absence of a transaction by reading an empty window after every iteration.
* The containment row is the per-sample residual inside P-7, computed from the seven figures of one interaction and then aggregated. It is never one stage median subtracted from another stage median.
* Where the operation has an observable product, the cell reads that product back through the page's own inspection interfaces - its projection for a block count and a character count, its selection inspector for the retained logical selection, its export envelope for a serialization - after the measurement and outside the timed span. A sample that ended in the expected status without doing the work the cell names is a mismatch, not a figure: the collector can report that a transaction applied without reporting which boundary it removed, which character it deleted or whether the caret moved at all. The read-back is published beside the figures as `outcomeCheck`.
* A shape that cannot exercise an operation at all - a single-block fixture has no block boundary for a multi-block selection to cross - is published as not applicable, with the part of the shape that decides it named beside it. It is not measured as zero, not skipped as a failure, and not carried as a figure.
* No duration is asserted as a pass or fail condition. The checks are structural, so a slow machine produces a slow report rather than a failure, and no machine-dependent threshold enters CI.
* When PLAYGROUND_BENCH_PREVIOUS is set, cells this run did not measure are carried from the named earlier report rather than re-measured, and the run first refuses unless the earlier report's served artifact digests are byte-identical to the ones it served itself. Every cell then carries a `provenance` of `measured` or `carried`, and the report's coverage block counts both, so the two kinds of figure are never read as one sample set.

## Evidence coverage

| Item | Value |
|---|---|
| Cells published | 91 |
| Attempted by this run | 42 |
| Carried from the earlier run | 49 |
| Publishing figures | 86 |
| Carrying seven-stage figures | 56 |
| Not applicable to the shape | 3 |
| Skipped | 0 |
| Path mismatches | 2 |
| Outcome read-backs published | 37 |

**49** cell(s) were not re-measured by this run. They are carried from the run generated `2026-12-25T17:41:04.677Z`, whose served artifact digests this run verified are byte-identical to the ones it served itself (`engine, browser and playground digests are identical in both runs`); a cell carried across different bytes would not be evidence about this build. Each carried cell is marked "provenance": "carried" in the JSON, so the two kinds of figure are never read as one sample set.

## small-multi

8 block(s), 523 text character(s), 1164 serialized byte(s), 1 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 0.70 / 1.50 / 1.50 (15) | 0.10 / 0.20 / 0.20 (15) | 0.50 / 1.20 / 1.20 (15) | 0.40 / 0.80 / 0.80 (15) | 1.80 / 3.80 / 3.80 (15) | 0.00 / 0.10 / 0.10 (15) | 3 / 6 / 6 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.10 / 0.10 (15) | 0.60 / 1.00 / 1.00 (15) | 0.10 / 0.20 / 0.20 (15) | 0.60 / 1.10 / 1.10 (15) | 0.40 / 0.90 / 0.90 (15) | 1.70 / 3.20 / 3.20 (15) | 0.00 / 0.10 / 0.10 (15) | 3 / 5 / 5 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.10 / 0.10 (15) | 0.50 / 0.60 / 0.60 (15) | 0.00 / 0.10 / 0.10 (15) | 0.50 / 0.70 / 0.70 (15) | 0.40 / 0.50 / 0.50 (15) | 1.50 / 1.80 / 1.80 (15) | 0.00 / 0.10 / 0.10 (15) | 3 / 4 / 4 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.20 / 0.20 (15) | 0.10 / 0.20 / 0.20 (15) | 0.80 / 1.60 / 1.60 (15) | 0.10 / 0.20 / 0.20 (15) | 0.50 / 0.90 / 0.90 (15) | 0.40 / 0.70 / 0.70 (15) | 1.70 / 3.50 / 3.50 (15) | 0.00 / 0.10 / 0.10 (15) | 3 / 5 / 5 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 9 -> 8, projected text unchanged at 523 character(s) (15/15 iteration(s)) | 0.10 / 0.20 / 0.20 (15) | 0.20 / 0.40 / 0.40 (15) | 1.90 / 2.40 / 2.40 (15) | 0.30 / 0.50 / 0.50 (15) | 1.80 / 3.10 / 3.10 (15) | 1.30 / 1.70 / 1.70 (15) | 5.80 / 7.80 / 7.80 (15) | 0.00 / 0.10 / 0.10 (15) | 9 / 12 / 12 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 0.50 / 0.60 / 0.60 (15) | 0.10 / 0.20 / 0.20 (15) | 0.50 / 0.60 / 0.60 (15) | 0.30 / 0.40 / 0.40 (15) | 1.50 / 1.70 / 1.70 (15) | never measured | 32 / 32 / 32 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 0.60 / 0.80 / 0.80 (15) | 0.10 / 0.20 / 0.20 (15) | 0.50 / 0.60 / 0.60 (15) | 0.30 / 0.40 / 0.40 (15) | 1.40 / 1.70 / 1.70 (15) | never measured | 32 / 33 / 33 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 5 / 9 / 9 |
| Vertical navigation (one visual line) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/1 @0, later in document order; the browser's own caret sits at offset 0 within its own text node (inside the projection: true) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 8 / 12 / 12 |
| Multi-block selection by Shift+navigation | 15/15 | none — read back: selection crosses a block boundary: sections/0, blocks/0 @62 -> sections/0, blocks/1 @0 (forward) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 10 / 17 / 17 |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 0.60 / 1.00 / 1.00 (15) | 0.10 / 0.20 / 0.20 (15) | 0.50 / 0.70 / 0.70 (15) | 0.30 / 0.60 / 0.60 (15) | 1.60 / 2.60 / 2.60 (15) | 0.00 / 0.10 / 0.10 (15) | 2 / 8 / 8 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 8 block(s) and 523 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 45 / 57 / 57 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 1326 character(s), 1326 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 47 / 50 / 50 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## medium-multi

40 block(s), 5090 text character(s), 7810 serialized byte(s), 5 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 1.90 / 3.10 / 3.10 (15) | 0.20 / 0.50 / 0.50 (15) | 2.00 / 3.00 / 3.00 (15) | 0.80 / 1.20 / 1.20 (15) | 5.10 / 7.70 / 7.70 (15) | 0.00 / 0.10 / 0.10 (15) | 7 / 9 / 9 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.00 / 0.20 / 0.20 (15) | 2.20 / 2.80 / 2.80 (15) | 0.20 / 0.40 / 0.40 (15) | 1.90 / 2.70 / 2.70 (15) | 0.80 / 1.20 / 1.20 (15) | 5.20 / 6.70 / 6.70 (15) | 0.00 / 0.10 / 0.10 (15) | 7 / 11 / 11 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.10 / 0.10 (15) | 1.90 / 2.60 / 2.60 (15) | 0.20 / 0.30 / 0.30 (15) | 1.70 / 2.40 / 2.40 (15) | 0.80 / 1.00 / 1.00 (15) | 4.60 / 6.20 / 6.20 (15) | 0.00 / 0.00 / 0.00 (15) | 6 / 9 / 9 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.00 / 0.00 (15) | 0.10 / 0.30 / 0.30 (15) | 2.50 / 3.20 / 3.20 (15) | 0.20 / 0.30 / 0.30 (15) | 2.00 / 2.60 / 2.60 (15) | 0.80 / 1.00 / 1.00 (15) | 5.90 / 6.80 / 6.80 (15) | 0.00 / 0.10 / 0.10 (15) | 8 / 10 / 10 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 41 -> 40, projected text unchanged at 5090 character(s) (15/15 iteration(s)) | 0.10 / 0.10 / 0.10 (15) | 0.20 / 0.30 / 0.30 (15) | 5.20 / 6.10 / 6.10 (15) | 0.50 / 0.60 / 0.60 (15) | 5.70 / 7.00 / 7.00 (15) | 2.40 / 3.00 / 3.00 (15) | 14.10 / 15.60 / 15.60 (15) | 0.00 / 0.20 / 0.20 (15) | 22 / 23 / 23 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 1.80 / 2.50 / 2.50 (15) | 0.20 / 0.30 / 0.30 (15) | 1.50 / 2.00 / 2.00 (15) | 0.60 / 0.70 / 0.70 (15) | 4.20 / 5.20 / 5.20 (15) | never measured | 31 / 50 / 50 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.20 / 0.20 (15) | 1.70 / 2.10 / 2.10 (15) | 0.20 / 0.20 / 0.20 (15) | 1.50 / 1.90 / 1.90 (15) | 0.60 / 0.70 / 0.70 (15) | 4.00 / 4.80 / 4.80 (15) | never measured | 32 / 49 / 49 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 4 / 7 / 7 |
| Vertical navigation (one visual line) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/1 @0, later in document order; the browser's own caret sits at offset 0 within its own text node (inside the projection: true) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 4 / 9 / 9 |
| Multi-block selection by Shift+navigation | 15/15 | none — read back: selection crosses a block boundary: sections/0, blocks/0 @123 -> sections/0, blocks/1 @0 (forward) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 10 / 16 / 16 |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 1.80 / 2.40 / 2.40 (15) | 0.20 / 0.30 / 0.30 (15) | 1.70 / 2.30 / 2.30 (15) | 0.60 / 0.70 / 0.70 (15) | 4.40 / 5.50 / 5.50 (15) | 0.00 / 0.10 / 0.10 (15) | 5 / 6 / 6 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 40 block(s) and 5090 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 45 / 60 / 60 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 8660 character(s), 8660 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 46 / 53 / 53 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## medium-long

1 block(s), 5000 text character(s), 5256 serialized byte(s), 1 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.00 / 0.00 (15) | 0.10 / 0.20 / 0.20 (15) | 1.10 / 2.00 / 2.00 (15) | 0.50 / 0.90 / 0.90 (15) | 0.30 / 0.60 / 0.60 (15) | 0.60 / 1.00 / 1.00 (15) | 2.70 / 4.60 / 4.60 (15) | 0.00 / 0.10 / 0.10 (15) | 4 / 6 / 6 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 1.10 / 1.90 / 1.90 (15) | 0.50 / 0.80 / 0.80 (15) | 0.30 / 0.40 / 0.40 (15) | 0.60 / 0.80 / 0.80 (15) | 2.40 / 4.10 / 4.10 (15) | 0.00 / 0.10 / 0.10 (15) | 4 / 6 / 6 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.20 / 0.20 (15) | 0.00 / 0.10 / 0.10 (15) | 1.20 / 1.60 / 1.60 (15) | 0.50 / 0.70 / 0.70 (15) | 0.30 / 0.50 / 0.50 (15) | 0.60 / 0.90 / 0.90 (15) | 2.80 / 3.60 / 3.60 (15) | 0.00 / 0.20 / 0.20 (15) | 5 / 6 / 6 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 1.30 / 1.80 / 1.80 (15) | 0.30 / 0.40 / 0.40 (15) | 0.70 / 0.90 / 0.90 (15) | 0.70 / 0.90 / 0.90 (15) | 3.20 / 4.20 / 4.20 (15) | 0.00 / 0.10 / 0.10 (15) | 4 / 7 / 7 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 2 -> 1, projected text unchanged at 5000 character(s) (15/15 iteration(s)) | 0.10 / 0.10 / 0.10 (15) | 0.20 / 0.30 / 0.30 (15) | 1.70 / 2.30 / 2.30 (15) | 1.50 / 2.20 / 2.20 (15) | 0.90 / 1.00 / 1.00 (15) | 1.80 / 2.30 / 2.30 (15) | 6.30 / 7.00 / 7.00 (15) | 0.00 / 0.10 / 0.10 (15) | 12 / 16 / 16 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 1.10 / 1.50 / 1.50 (15) | 0.50 / 0.60 / 0.60 (15) | 0.30 / 0.40 / 0.40 (15) | 0.50 / 0.60 / 0.60 (15) | 2.40 / 3.00 / 3.00 (15) | never measured | 31 / 50 / 50 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 0.90 / 1.30 / 1.30 (15) | 0.40 / 0.50 / 0.50 (15) | 0.30 / 0.40 / 0.40 (15) | 0.40 / 0.50 / 0.50 (15) | 2.10 / 2.60 / 2.60 (15) | never measured | 32 / 48 / 48 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 4 / 7 / 7 |
| Vertical navigation (one visual line) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @144, later in document order; the browser's own caret sits at offset 103 within its own text node (inside the projection: true) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 5 / 8 / 8 |
| selectMultiBlock | NOT APPLICABLE | Multi-block selection by Shift+navigation needs more than one block; this fixture projects 1 block(s) carrying 5000 character(s) | | | | | | | | | | | |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.00 / 0.20 / 0.20 (15) | 0.90 / 1.40 / 1.40 (15) | 0.40 / 0.60 / 0.60 (15) | 0.20 / 0.40 / 0.40 (15) | 0.50 / 0.60 / 0.60 (15) | 2.00 / 3.10 / 3.10 (15) | 0.00 / 0.10 / 0.10 (15) | 3 / 4 / 4 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 1 block(s) and 5000 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 44 / 45 / 45 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 5320 character(s), 5320 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 47 / 53 / 53 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## large-multi

120 block(s), 20148 text character(s), 28089 serialized byte(s), 15 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 4.00 / 5.90 / 5.90 (15) | 0.30 / 0.50 / 0.50 (15) | 4.10 / 5.40 / 5.40 (15) | 1.60 / 2.30 / 2.30 (15) | 10.00 / 14.30 / 14.30 (15) | 0.00 / 0.20 / 0.20 (15) | 12 / 16 / 16 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 3.50 / 7.40 / 7.40 (15) | 0.30 / 0.70 / 0.70 (15) | 4.10 / 5.50 / 5.50 (15) | 1.50 / 1.80 / 1.80 (15) | 9.60 / 15.60 / 15.60 (15) | 0.00 / 0.10 / 0.10 (15) | 12 / 19 / 19 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.20 / 0.20 (15) | 0.00 / 0.20 / 0.20 (15) | 3.70 / 5.50 / 5.50 (15) | 0.30 / 0.40 / 0.40 (15) | 4.20 / 5.80 / 5.80 (15) | 1.50 / 2.00 / 2.00 (15) | 9.90 / 13.40 / 13.40 (15) | 0.00 / 0.10 / 0.10 (15) | 12 / 17 / 17 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 4.50 / 6.30 / 6.30 (15) | 0.30 / 0.50 / 0.50 (15) | 4.20 / 5.50 / 5.50 (15) | 1.60 / 1.80 / 1.80 (15) | 11.20 / 12.30 / 12.30 (15) | 0.00 / 0.20 / 0.20 (15) | 14 / 16 / 16 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 121 -> 120, projected text unchanged at 20148 character(s) (15/15 iteration(s)) | 0.10 / 0.20 / 0.20 (15) | 0.20 / 0.40 / 0.40 (15) | 13.90 / 21.60 / 21.60 (15) | 1.10 / 4.30 / 4.30 (15) | 14.20 / 20.00 / 20.00 (15) | 4.90 / 6.80 / 6.80 (15) | 35.00 / 49.50 / 49.50 (15) | 0.00 / 0.10 / 0.10 (15) | 45 / 62 / 62 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 3.80 / 5.40 / 5.40 (15) | 0.30 / 0.50 / 0.50 (15) | 4.30 / 5.30 / 5.30 (15) | 1.40 / 1.60 / 1.60 (15) | 10.10 / 11.90 / 11.90 (15) | never measured | 31 / 48 / 48 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 3.60 / 4.40 / 4.40 (15) | 0.30 / 0.50 / 0.50 (15) | 4.20 / 4.40 / 4.40 (15) | 1.40 / 1.60 / 1.60 (15) | 9.50 / 10.50 / 10.50 (15) | never measured | 32 / 47 / 47 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 6 / 10 / 10 |
| Vertical navigation (one visual line) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @144, later in document order; the browser's own caret sits at offset 103 within its own text node (inside the projection: true) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 7 / 12 / 12 |
| Multi-block selection by Shift+navigation | 15/15 | none — read back: selection crosses a block boundary: sections/0, blocks/0 @165 -> sections/0, blocks/1 @0 (forward) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 10 / 20 / 20 |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.30 / 0.30 (15) | 4.80 / 7.40 / 7.40 (15) | 0.40 / 0.60 / 0.60 (15) | 4.20 / 5.10 / 5.10 (15) | 1.30 / 1.80 / 1.80 (15) | 10.70 / 14.70 / 14.70 (15) | 0.00 / 0.50 / 0.50 (15) | 12 / 16 / 16 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 120 block(s) and 20148 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 61 / 91 / 91 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 30659 character(s), 30659 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 48 / 65 / 65 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## large-long

1 block(s), 20006 text character(s), 20262 serialized byte(s), 1 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 2.40 / 4.60 / 4.60 (15) | 1.20 / 2.30 / 2.30 (15) | 0.40 / 0.50 / 0.50 (15) | 1.00 / 1.40 / 1.40 (15) | 5.10 / 9.00 / 9.00 (15) | 0.00 / 0.00 / 0.00 (15) | 7 / 10 / 10 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 3.60 / 5.90 / 5.90 (15) | 1.30 / 2.00 / 2.00 (15) | 0.40 / 0.50 / 0.50 (15) | 1.00 / 1.20 / 1.20 (15) | 6.40 / 9.50 / 9.50 (15) | 0.00 / 0.10 / 0.10 (15) | 8 / 13 / 13 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.30 / 0.30 (15) | 2.80 / 5.20 / 5.20 (15) | 1.30 / 2.50 / 2.50 (15) | 0.30 / 0.80 / 0.80 (15) | 1.00 / 1.90 / 1.90 (15) | 5.50 / 10.50 / 10.50 (15) | 0.00 / 0.10 / 0.10 (15) | 8 / 12 / 12 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 2.60 / 3.70 / 3.70 (15) | 0.70 / 0.90 / 0.90 (15) | 0.90 / 1.30 / 1.30 (15) | 1.00 / 1.20 / 1.20 (15) | 5.20 / 6.50 / 6.50 (15) | 0.00 / 0.10 / 0.10 (15) | 7 / 9 / 9 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 2 -> 1, projected text unchanged at 20006 character(s) (15/15 iteration(s)) | 0.10 / 0.20 / 0.20 (15) | 0.20 / 0.30 / 0.30 (15) | 4.70 / 5.70 / 5.70 (15) | 5.10 / 5.80 / 5.80 (15) | 1.20 / 1.30 / 1.30 (15) | 3.80 / 4.50 / 4.50 (15) | 14.80 / 17.30 / 17.30 (15) | 0.00 / 0.10 / 0.10 (15) | 20 / 26 / 26 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 2.50 / 5.60 / 5.60 (15) | 1.30 / 3.90 / 3.90 (15) | 0.40 / 0.50 / 0.50 (15) | 0.90 / 1.20 / 1.20 (15) | 5.30 / 9.30 / 9.30 (15) | never measured | 32 / 47 / 47 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 2.30 / 2.50 / 2.50 (15) | 1.20 / 1.50 / 1.50 (15) | 0.40 / 0.40 / 0.40 (15) | 0.90 / 1.20 / 1.20 (15) | 4.80 / 5.20 / 5.20 (15) | never measured | 31 / 48 / 48 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 6 / 9 / 9 |
| navigateVertical | 0/15 | **PATH MISMATCH - iteration 1: the operation did not produce its stated outcome - ArrowDown did not move the caret down: sections/0, blocks/0 @0 -> sections/0, blocks/0 @0 (collapsed) -> sections/0, blocks/0 @0 -> sections/0, blocks/0 @0 (collapsed); the browser's own caret sits at offset 0 within its own text node (inside the projection: true); last gesture backspace, dispatched true, status applied, code none, detail , counters dispatched 37, refused 0, duplicates suppressed 0, ownership refusals 0** (figures withheld) | | | | | | | | | | |
| selectMultiBlock | NOT APPLICABLE | Multi-block selection by Shift+navigation needs more than one block; this fixture projects 1 block(s) carrying 20006 character(s) | | | | | | | | | | | |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 2.70 / 4.80 / 4.80 (15) | 1.30 / 1.80 / 1.80 (15) | 0.30 / 0.50 / 0.50 (15) | 0.90 / 1.10 / 1.10 (15) | 5.30 / 7.70 / 7.70 (15) | 0.00 / 0.10 / 0.10 (15) | 6 / 8 / 8 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 1 block(s) and 20006 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 48 / 63 / 63 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 20326 character(s), 20326 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 47 / 52 / 52 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## extended-multi

400 block(s), 100960 text character(s), 127381 serialized byte(s), 50 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 13.10 / 14.80 / 14.80 (15) | 1.00 / 2.50 / 2.50 (15) | 15.40 / 20.00 / 20.00 (15) | 4.90 / 5.40 / 5.40 (15) | 34.60 / 41.60 / 41.60 (15) | 0.00 / 0.20 / 0.20 (15) | 40 / 48 / 48 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 12.30 / 16.10 / 16.10 (15) | 1.00 / 2.20 / 2.20 (15) | 15.40 / 17.20 / 17.20 (15) | 4.80 / 5.10 / 5.10 (15) | 34.80 / 37.40 / 37.40 (15) | 0.00 / 0.10 / 0.10 (15) | 41 / 43 / 43 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.20 / 0.20 (15) | 0.00 / 0.20 / 0.20 (15) | 12.50 / 14.40 / 14.40 (15) | 1.00 / 2.40 / 2.40 (15) | 16.10 / 17.70 / 17.70 (15) | 5.00 / 5.30 / 5.30 (15) | 35.50 / 36.90 / 36.90 (15) | 0.00 / 0.10 / 0.10 (15) | 41 / 44 / 44 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 14.80 / 16.80 / 16.80 (15) | 1.00 / 1.10 / 1.10 (15) | 16.60 / 21.60 / 21.60 (15) | 4.80 / 5.60 / 5.60 (15) | 37.10 / 40.50 / 40.50 (15) | 0.00 / 0.10 / 0.10 (15) | 43 / 46 / 46 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 401 -> 400, projected text unchanged at 100960 character(s) (15/15 iteration(s)) | 0.30 / 0.50 / 0.50 (15) | 0.20 / 0.30 / 0.30 (15) | 46.40 / 55.90 / 55.90 (15) | 3.60 / 6.80 / 6.80 (15) | 56.20 / 63.40 / 63.40 (15) | 17.00 / 20.90 / 20.90 (15) | 125.70 / 140.30 / 140.30 (15) | 0.00 / 0.20 / 0.20 (15) | 146 / 160 / 160 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 13.20 / 14.10 / 14.10 (15) | 1.00 / 1.20 / 1.20 (15) | 15.40 / 16.90 / 16.90 (15) | 4.50 / 5.00 / 5.00 (15) | 34.10 / 35.30 / 35.30 (15) | never measured | 79 / 82 / 82 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 12.40 / 13.60 / 13.60 (15) | 1.10 / 1.20 / 1.20 (15) | 15.90 / 17.50 / 17.50 (15) | 4.30 / 4.80 / 4.80 (15) | 33.80 / 35.10 / 35.10 (15) | never measured | 80 / 82 / 82 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 14 / 22 / 22 |
| Vertical navigation (one visual line) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @144, later in document order; the browser's own caret sits at offset 103 within its own text node (inside the projection: true) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 16 / 20 / 20 |
| Multi-block selection by Shift+navigation | 15/15 | none — read back: selection crosses a block boundary: sections/0, blocks/0 @255 -> sections/0, blocks/1 @0 (forward) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 27 / 33 / 33 |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 13.00 / 14.50 / 14.50 (15) | 1.00 / 1.20 / 1.20 (15) | 15.60 / 18.20 / 18.20 (15) | 4.50 / 5.10 / 5.10 (15) | 34.30 / 35.70 / 35.70 (15) | 0.00 / 0.10 / 0.10 (15) | 35 / 37 / 37 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 400 block(s) and 100960 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 156 / 184 / 184 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 135971 character(s), 135971 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 61 / 65 / 65 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## extended-long

1 block(s), 100002 text character(s), 100258 serialized byte(s), 1 paragraph(s) carrying bold and italic runs.

| Operation | Iterations verified | Outcome | P-1 | P-2 | P-3 | P-4 | P-5 | P-6 | P-7 | Residual | Wall |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Text insertion at a caret | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 10.50 / 17.40 / 17.40 (15) | 6.00 / 6.70 / 6.70 (15) | 0.60 / 0.80 / 0.80 (15) | 3.70 / 4.60 / 4.60 (15) | 20.90 / 29.70 / 29.70 (15) | 0.00 / 0.10 / 0.10 (15) | 27 / 31 / 31 |
| Backspace deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 10.40 / 12.70 / 12.70 (15) | 6.90 / 7.60 / 7.60 (15) | 0.60 / 0.70 / 0.70 (15) | 3.60 / 3.90 / 3.90 (15) | 21.60 / 23.60 / 23.60 (15) | 0.00 / 0.10 / 0.10 (15) | 27 / 30 / 30 |
| Forward deletion | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 10.80 / 12.50 / 12.50 (15) | 6.10 / 7.50 / 7.50 (15) | 0.60 / 0.80 / 0.80 (15) | 3.60 / 4.10 / 4.10 (15) | 21.70 / 23.40 / 23.40 (15) | 0.00 / 0.10 / 0.10 (15) | 27 / 31 / 31 |
| Paragraph split at a caret inside a paragraph | 15/15 | applied x15 | 0.10 / 0.10 / 0.10 (15) | 0.30 / 0.30 / 0.30 (15) | 9.90 / 11.20 / 11.20 (15) | 3.20 / 3.90 / 3.90 (15) | 3.40 / 3.70 / 3.70 (15) | 3.70 / 3.90 / 3.90 (15) | 20.70 / 22.50 / 22.50 (15) | 0.00 / 0.10 / 0.10 (15) | 27 / 28 / 28 |
| Paragraph merge at a paragraph start | 15/15 | applied x15 — read back: blocks 2 -> 1, projected text unchanged at 100002 character(s) (15/15 iteration(s)) | 0.10 / 0.20 / 0.20 (15) | 0.20 / 0.40 / 0.40 (15) | 18.40 / 19.40 / 19.40 (15) | 20.40 / 23.40 / 23.40 (15) | 2.10 / 2.90 / 2.90 (15) | 11.70 / 14.30 / 14.30 (15) | 52.80 / 57.70 / 57.70 (15) | 0.00 / 0.10 / 0.10 (15) | 75 / 82 / 82 |
| Inline formatting (bold over an unmarked selection) | 15/15 | applied x15 | never measured | 0.00 / 0.10 / 0.10 (15) | 9.90 / 10.90 / 10.90 (15) | 6.00 / 6.40 / 6.40 (15) | 0.60 / 0.70 / 0.70 (15) | 3.40 / 3.70 / 3.70 (15) | 20.20 / 21.30 / 21.30 (15) | never measured | 62 / 67 / 67 |
| Clear formatting over the fixture marked run | 15/15 | applied x15 | never measured | 0.10 / 0.20 / 0.20 (15) | 9.70 / 11.50 / 11.50 (15) | 6.10 / 7.20 / 7.20 (15) | 0.60 / 0.70 / 0.70 (15) | 3.40 / 3.80 / 3.80 (15) | 20.20 / 22.90 / 22.90 (15) | never measured | 62 / 74 / 74 |
| Horizontal navigation (one grapheme) | 15/15 | none — read back: logical caret sections/0, blocks/0 @0 -> sections/0, blocks/0 @1 (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 19 / 26 / 26 |
| navigateVertical | 0/15 | **PATH MISMATCH - iteration 1: the operation did not produce its stated outcome - ArrowDown did not move the caret down: sections/0, blocks/0 @0 -> sections/0, blocks/0 @0 (collapsed) -> sections/0, blocks/0 @0 -> sections/0, blocks/0 @0 (collapsed); the browser's own caret sits at offset 0 within its own text node (inside the projection: true); last gesture backspace, dispatched true, status applied, code none, detail , counters dispatched 37, refused 0, duplicates suppressed 0, ownership refusals 0** (figures withheld) | | | | | | | | | | |
| selectMultiBlock | NOT APPLICABLE | Multi-block selection by Shift+navigation needs more than one block; this fixture projects 1 block(s) carrying 100002 character(s) | | | | | | | | | | | |
| Plain-text paste (separating keystroke outside the window) | 15/15 | applied x15 | 0.00 / 0.10 / 0.10 (15) | 0.10 / 0.20 / 0.20 (15) | 10.70 / 13.10 / 13.10 (15) | 5.90 / 6.60 / 6.60 (15) | 0.60 / 0.80 / 0.80 (15) | 3.40 / 4.20 / 4.20 (15) | 20.90 / 23.00 / 23.00 (15) | 0.00 / 0.10 / 0.10 (15) | 21 / 24 / 24 |
| Document loading through the page control | 15/15 | none — read back: reloaded projection holds the fixture's 1 block(s) and 100002 character(s) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 75 / 95 / 95 |
| Canonical serialization through the page control | 15/15 | none — read back: canonical export ok: 100322 character(s), 100322 byte(s), preview 512 of them (truncated view, the document itself is not) (15/15 iteration(s)) | never measured | never measured | never measured | never measured | never measured | never measured | never measured | never measured | 48 / 65 / 65 |

Every duration above is `median / p95 / max` in milliseconds, with the number of iterations that reached it in parentheses. The wall column is the automation round trip around the operation, not a stage.

## What the figures do not include

The disclaimer below is part of the published payload, not a caption added here:

> Stage durations exclude browser paint, compositing and network latency, and exclude any host round trip around the command that produced them. The projection stage (P-5) ends at the synchronous host DOM attachment, not at any paint. Neither the engine transaction stage (P-3) nor the total interaction interval (P-7) is complete user-visible latency, and the containment row is computed per interaction, never by subtracting one stage median from another.
