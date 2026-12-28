# WE-M1.5-A-R1 — bounded snapshot retention evidence

This directory is a **verification-only archive**. Nothing in it is compiled, published, packaged, referenced or
executed by any build or test lane:

* it is **not** referenced by `WebEditor.slnx`, `WebEditor/WebEditor.csproj`, `WebEditor.Tests/WebEditor.Tests.csproj`,
  `WebEditor/EditorEngine/package.json`, the vitest or Playwright configurations, or any GitHub Actions workflow;
* it sits **outside `WebEditor/`** deliberately — `WebEditor/WebEditor.csproj` is an SDK-style project that keeps
  default compile items enabled, so anything beneath `WebEditor/` is absorbed by that project's globs;
* both files are pinned to LF by `.gitattributes` (`verification/** text eol=lf`), so their recorded SHA-256 digests
  stay true on every checkout.

The evidence is preserved here so the retention claims made in `Docs/v2/milestones/WE-M1.5-A-R1-Completion.md` can be
re-derived from the repository itself rather than from a session working area.

## What is preserved, and why

WE-M1.5-A-R1 (WP5) requires reproducible memory measurements for representative 30 000- and 60 000-character
documents, in both the sparse-prose and heavily-formatted shapes, under the allowances the checkpoint adopted. The
two files below are one run of `WebEditor/EditorEngine/tools/measure-m1-5-snapshot-retention.mjs` against the built
engine bundle, published in both machine-readable and human-readable form from the same in-memory report so the
prose cannot drift from the data it describes.

| Path | Role | Bytes | SHA-256 |
|---|---|---|---|
| `snapshot-retention-r1.json` | The machine-readable report: environment, the allowances and charging rule the run was taken under, the hashed identity of the bundle it imported, the four document shapes, every scenario's rows, and the limitations the rows do not remove. | 18 222 | `c8e3c0aa71e5b916d5a39040c9e0e7ab7a00c595d1a94c532b6ab1fb86fe21e8` |
| `snapshot-retention-r1.md` | The same figures rendered for a human reader, generated from the same report object. | 9 035 | `f2d3e1076d13bfcfd2d3b029b3ac6f58e8f1b483f5746683c7cc93f13427f1c3` |

The preserved run is the one taken after the **WE-M1.5-A-R1 final targeted closure (C01–C04)**, against the 424 678-byte
engine bundle the closure builds. The earlier R1 run hashed the 421 282-byte bundle; every deterministic row — retained
snapshot counts and canonical byte charges across the four document shapes, and the unchanged charge across 20 restorations —
is **identical** in both, which is the evidence that the closure changed no retention accounting. Only the timestamp, the
elapsed-time rows and the heap-delta rows differ. The digests above therefore supersede the ones recorded in
`Docs/v2/milestones/WE-M1.5-A-R1-Completion.md` §4 for the first R1 run.

## How to reproduce

```
cd WebEditor/EditorEngine
npm run build
node --expose-gc tools/measure-m1-5-snapshot-retention.mjs
```

`--expose-gc` is what gives the heap corroboration rows a synchronous collection point; without them the tool
publishes "not measured" rather than a delta it cannot trust. `SNAPSHOT_RETENTION_OUT` redirects the JSON if a
scratch location is wanted instead of this one.

## What the run covers

| Item | Value |
|---|---|
| Document shapes | 30 000 sparse prose, 30 000 formatted prose, 60 000 sparse prose, 60 000 formatted prose |
| Scenario groups | default allowances per-transaction · one coalesced typing group · restoration charge · tight-allowance eviction · heap corroboration |
| Transactions per scenario | 50 (20 in the restoration scenario) |
| Allowances applied | 50 groups / 32 768 nodes / 8 MiB payload by default; 200 / 131 072 / 32 MiB at the ceiling |
| Machine-dependent thresholds in CI | none — no row is compared against a timing or heap target anywhere |

## Reading the rows honestly

* Every figure except the heap rows is the history layer's **own published accounting** (`history.retention()`), not a
  measurement of the JavaScript heap. The allowances are deterministic limits on that accounting; they do not guarantee
  a heap size.
* A snapshot is charged **once** when a retained group or an open group refers to it, including the snapshot the session
  currently holds when the newest group names it. A document with no retained history reference is not charged at all,
  which is what keeps the allowances from becoming an artificial document size limit.
* Undo and redo publish a **fresh active snapshot** and charge nothing for it: the states a history keeps are the states
  its groups name. The restoration scenario shows the charge unchanged across 20 restorations.
* A retained snapshot whose canonical write is refused is reported in `unmeasurableSnapshots` and leaves the history
  over budget — a failed measurement is never charged as zero cost.
* The eviction scenario shows a tight allowance retiring 45 of 50 groups while **all 50 forward edits still applied**
  and undo remained available, which is the contract the checkpoint requires: retention pressure never vetoes an edit.
* TD-73 — the cost of publishing a whole snapshot per transaction — is **not** resolved by this run. The payload-to-
  document ratios above (roughly 23x–51x at 50 groups) are exactly the shape a future delta-based design would improve.
