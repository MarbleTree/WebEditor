# WE-M1.5-D — engine workload, retention and memory evidence

Produced by `node tools/measure-m1-5-d-workloads.mjs` against the built engine bundle. These rows measure the canonical engine and the history layer only; end-to-end projection presentation belongs to `tools/measure-m1-5-d-browser.mjs`, and no row below may be read as a projection cost.

## Run

| Field | Value |
| --- | --- |
| Run (UTC) | 2026-12-31T19:27:59.628Z |
| Node | v26.14.0 |
| Platform | win32 x64 |
| Samples (warmup / measured) | 3 / 25 |
| Editing groups | 60 |
| Bundle bytes | 424678 |
| Bundle SHA-256 | `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |
| Heap measured | yes, with --expose-gc |

Reproduction: npm run build · node tools/measure-m1-5-d-workloads.mjs · node --expose-gc tools/measure-m1-5-d-workloads.mjs   # adds the heap corroboration rows · M15D_WARMUP / M15D_MEASURED / M15D_GROUPS change the sample counts and the editing length · M15D_D_OUT redirects the JSON

Allowances under which the run was taken: 50 groups / 32768 nodes / 8388608 payload bytes by default, 200 groups / 131072 nodes / 33554432 payload bytes at the ceiling. This run changes none of them.

## Methodology

- timings are wall-clock performance.now() deltas in the Node process running this tool
- percentiles use the accepted nearest-rank convention ceil(p / 100 * n); the sample count is printed beside every distribution
- a stage that was never reached is reported as not measured, never as zero
- every stage counts attempted operations beside the operations that actually performed what the stage names, and a distribution is computed only from those; a refusal, a declined record, an empty-history answer, a no-change or a guard expiry is counted beside the figures and never inside them (R1 F-D01)
- where a restoration stage needs a branch to restore from, that branch is created or moved outside the timed region and the preparation is reported beside the figures
- load rows are independent repetitions; editing rows are consecutive operations inside one live session, which is the condition being measured
- the transaction row is the engine's own work, the recording row is the history layer's work on that transaction, and the restoration rows are the history layer returning a state the engine then publishes
- retention figures are the history layer's own published accounting (history.retention()), not a measurement of the JavaScript heap
- no row is compared against a duration and nothing here fails because a measurement was slow (PF-4, F08)

## Fixtures

| Workload | Characters | Paragraphs | Runs | Marked runs | Source bytes | Canonical bytes | Structural nodes | SHA-256 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| sparse prose ~30 000 characters | 30060 | 167 | 167 | 0 | 39588 | 41926 | 336 | `36d3929ce74cba6a52ece055be1da69f7d1a4323da86cecfc073eb27e0aacdfa` |
| sparse prose ~60 000 characters | 60120 | 334 | 334 | 0 | 79167 | 83843 | 670 | `70dbe887c9cb9120725e3b0f0ae0e83006382b399960529c684f8e52f671ab04` |
| run/mark-heavy prose ~30 000 characters | 30184 | 154 | 616 | 616 | 54987 | 69155 | 1388 | `da98d9f57767bacada4eecd249e3aa719de260d17e5f3f4e409c9b3d9faee2d2` |
| run/mark-heavy prose ~60 000 characters | 60172 | 307 | 1228 | 1228 | 109608 | 137852 | 2765 | `069dc1ce1b91310a22182576ca3e3d788f5a72409a48d8889c22ec6f6f268680` |
| formatted stress shape, 4 000 runs | 29780 | 1 | 4000 | 2000 | 111942 | 185942 | 6003 | `5176da06e8726712faef83714e04b5a7b655a4df989702cb7dd3acae9dc30779` |

The product-owner practical target is ten to twenty letter-size pages. These are the counts actually produced; none of the rows above is an exact physical page count.

## Scenarios

### sparse prose ~30 000 characters — document loading and initial snapshot publication

| Measure | Value |
| --- | ---: |
| load + snapshot | 25 samples | median 16.06 ms | p95 20.10 ms | min 13.04 ms | max 22.56 ms (evidence only, no threshold) |
| canonical bytes | 41926 |
| structural nodes | 336 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### sparse prose ~30 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 27.78 ms | p95 37.93 ms | min 18.33 ms | max 38.76 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| transaction only | 25 samples | median 22.32 ms | p95 30.22 ms | min 17.23 ms | max 35.30 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 4.59 ms | p95 5.66 ms | min 3.21 ms | max 5.78 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### sparse prose ~30 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 36.03 ms | p95 50.24 ms | min 31.45 ms | max 73.80 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| closeGroup status | closed x28 |
| undo groups | 29 |
| pending group | false |
| within allowances | true |

### sparse prose ~30 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 39.37 ms | p95 59.43 ms | min 33.89 ms | max 60.03 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| within allowances | true |

### sparse prose ~30 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 49.72 ms | p95 66.06 ms | min 38.69 ms | max 103.75 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| mergeBlocks + record | 25 samples | median 43.01 ms | p95 50.46 ms | min 36.44 ms | max 70.97 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| paragraphs after | 167 |
| within allowances | true |

### sparse prose ~30 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 26.15 ms | p95 31.24 ms | min 22.72 ms | max 31.72 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | median 25.01 ms | p95 31.47 ms | min 20.65 ms | max 34.33 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| restoration preparation | 0 group(s) created and 0 group(s) moved across the boundary outside the timed regions |
| undo groups | 50 |
| redo groups | 0 |
| retained payload | 2179490 bytes |
| within allowances | true |

### sparse prose ~30 000 characters — retention as the branch approaches its limits (60 separate groups)

| Measure | Value |
| --- | ---: |
| undo groups | 50 |
| redo groups | 0 |
| pending group | false |
| entries | 50 |
| unique snapshots | 51 |
| retained nodes | 17136 |
| retained payload | 2140011 bytes |
| retired groups | 10 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| allowance | 50 groups / 32768 nodes / 8388608 payload bytes |
| first retirement at | edit 51 |
| first entry not retained at | every entry retained |
| group headroom | 0 groups |
| node headroom | 15632 nodes |
| payload headroom | 6248597 bytes |
| payload / document | 51.04 x |
| nodes / document | 51.00 x |
| within allowances | true |

### sparse prose ~60 000 characters — document loading and initial snapshot publication

| Measure | Value |
| --- | ---: |
| load + snapshot | 25 samples | median 30.93 ms | p95 34.08 ms | min 17.12 ms | max 41.63 ms (evidence only, no threshold) |
| canonical bytes | 83843 |
| structural nodes | 670 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### sparse prose ~60 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 60.52 ms | p95 139.74 ms | min 49.45 ms | max 144.46 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| transaction only | 25 samples | median 91.15 ms | p95 117.83 ms | min 78.19 ms | max 119.22 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 24.49 ms | p95 33.09 ms | min 15.66 ms | max 35.74 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### sparse prose ~60 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 174.40 ms | p95 206.14 ms | min 134.07 ms | max 220.64 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| closeGroup status | closed x28 |
| undo groups | 29 |
| pending group | false |
| within allowances | true |

### sparse prose ~60 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 171.70 ms | p95 210.15 ms | min 143.94 ms | max 211.68 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| within allowances | true |

### sparse prose ~60 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 188.78 ms | p95 274.82 ms | min 142.71 ms | max 296.44 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| mergeBlocks + record | 25 samples | median 168.98 ms | p95 191.15 ms | min 142.11 ms | max 202.44 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| paragraphs after | 334 |
| within allowances | true |

### sparse prose ~60 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 98.28 ms | p95 148.79 ms | min 88.36 ms | max 148.79 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | median 91.38 ms | p95 118.80 ms | min 53.78 ms | max 125.68 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| restoration preparation | 0 group(s) created and 0 group(s) moved across the boundary outside the timed regions |
| undo groups | 46 |
| redo groups | 0 |
| retained payload | 3979825 bytes |
| within allowances | true |

### sparse prose ~60 000 characters — retention as the branch approaches its limits (60 separate groups)

| Measure | Value |
| --- | ---: |
| undo groups | 47 |
| redo groups | 0 |
| pending group | false |
| entries | 47 |
| unique snapshots | 48 |
| retained nodes | 32160 |
| retained payload | 4026216 bytes |
| retired groups | 13 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| allowance | 50 groups / 32768 nodes / 8388608 payload bytes |
| first retirement at | edit 48 |
| first entry not retained at | every entry retained |
| group headroom | 3 groups |
| node headroom | 608 nodes |
| payload headroom | 4362392 bytes |
| payload / document | 48.02 x |
| nodes / document | 48.00 x |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — document loading and initial snapshot publication

| Measure | Value |
| --- | ---: |
| load + snapshot | 25 samples | median 28.38 ms | p95 32.05 ms | min 25.25 ms | max 32.99 ms (evidence only, no threshold) |
| canonical bytes | 69155 |
| structural nodes | 1388 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### run/mark-heavy prose ~30 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 59.84 ms | p95 106.73 ms | min 48.20 ms | max 111.03 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| transaction only | 25 samples | median 40.81 ms | p95 50.25 ms | min 31.14 ms | max 50.58 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 9.85 ms | p95 13.83 ms | min 6.72 ms | max 31.92 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 87.71 ms | p95 123.25 ms | min 72.50 ms | max 130.42 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| closeGroup status | closed x28 |
| undo groups | 22 |
| pending group | false |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 78.74 ms | p95 89.76 ms | min 69.17 ms | max 94.91 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 84.94 ms | p95 94.72 ms | min 75.73 ms | max 95.21 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| mergeBlocks + record | 25 samples | median 87.95 ms | p95 94.99 ms | min 76.46 ms | max 97.35 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| paragraphs after | 154 |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 52.26 ms | p95 58.25 ms | min 41.06 ms | max 62.00 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | median 52.90 ms | p95 92.32 ms | min 32.72 ms | max 98.11 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| restoration preparation | 6 group(s) created and 27 group(s) moved across the boundary outside the timed regions |
| undo groups | 1 |
| redo groups | 0 |
| retained payload | 140271 bytes |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — retention as the branch approaches its limits (60 separate groups)

| Measure | Value |
| --- | ---: |
| undo groups | 22 |
| redo groups | 0 |
| pending group | false |
| entries | 22 |
| unique snapshots | 23 |
| retained nodes | 31786 |
| retained payload | 1588104 bytes |
| retired groups | 38 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| allowance | 50 groups / 32768 nodes / 8388608 payload bytes |
| first retirement at | edit 23 |
| first entry not retained at | every entry retained |
| group headroom | 28 groups |
| node headroom | 982 nodes |
| payload headroom | 6800504 bytes |
| payload / document | 22.96 x |
| nodes / document | 22.90 x |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — document loading and initial snapshot publication

| Measure | Value |
| --- | ---: |
| load + snapshot | 25 samples | median 68.44 ms | p95 79.80 ms | min 61.61 ms | max 81.00 ms (evidence only, no threshold) |
| canonical bytes | 137852 |
| structural nodes | 2765 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### run/mark-heavy prose ~60 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 127.88 ms | p95 157.57 ms | min 111.21 ms | max 179.83 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| transaction only | 25 samples | median 93.86 ms | p95 109.13 ms | min 79.89 ms | max 133.74 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 18.83 ms | p95 30.66 ms | min 10.43 ms | max 34.35 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 154.27 ms | p95 196.53 ms | min 133.61 ms | max 202.18 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| closeGroup status | closed x28 |
| undo groups | 10 |
| pending group | false |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 166.19 ms | p95 176.75 ms | min 150.45 ms | max 186.70 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 173.89 ms | p95 196.38 ms | min 154.59 ms | max 268.58 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| mergeBlocks + record | 25 samples | median 179.13 ms | p95 271.76 ms | min 157.48 ms | max 297.32 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| paragraphs after | 307 |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 103.93 ms | p95 122.92 ms | min 73.38 ms | max 124.42 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | median 112.85 ms | p95 124.22 ms | min 98.64 ms | max 137.96 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| restoration preparation | 18 group(s) created and 27 group(s) moved across the boundary outside the timed regions |
| undo groups | 1 |
| redo groups | 0 |
| retained payload | 276729 bytes |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — retention as the branch approaches its limits (60 separate groups)

| Measure | Value |
| --- | ---: |
| undo groups | 10 |
| redo groups | 0 |
| pending group | false |
| entries | 10 |
| unique snapshots | 11 |
| retained nodes | 30349 |
| retained payload | 1515261 bytes |
| retired groups | 50 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| allowance | 50 groups / 32768 nodes / 8388608 payload bytes |
| first retirement at | edit 11 |
| first entry not retained at | every entry retained |
| group headroom | 40 groups |
| node headroom | 2419 nodes |
| payload headroom | 6873347 bytes |
| payload / document | 10.99 x |
| nodes / document | 10.98 x |
| within allowances | true |

### formatted stress shape, 4 000 runs — document loading and initial snapshot publication

| Measure | Value |
| --- | ---: |
| load + snapshot | 25 samples | median 108.87 ms | p95 136.59 ms | min 99.46 ms | max 143.97 ms (evidence only, no threshold) |
| canonical bytes | 185942 |
| structural nodes | 6003 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### formatted stress shape, 4 000 runs — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 227.93 ms | p95 253.32 ms | min 201.84 ms | max 261.85 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| transaction only | 25 samples | median 159.79 ms | p95 194.19 ms | min 137.48 ms | max 202.86 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 31.39 ms | p95 40.21 ms | min 26.53 ms | max 47.99 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### formatted stress shape, 4 000 runs — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 278.12 ms | p95 328.45 ms | min 263.33 ms | max 368.06 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| closeGroup status | closed x28 |
| undo groups | 4 |
| pending group | false |
| within allowances | true |

### formatted stress shape, 4 000 runs — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 277.56 ms | p95 392.33 ms | min 254.95 ms | max 448.16 ms (evidence only, no threshold) | attempted 25 | applied 25 |
| within allowances | true |

### formatted stress shape, 4 000 runs — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | not measured | attempted 25 | applied 0 | forward edit refused by the engine transaction.budgetExceeded x25 |
| mergeBlocks + record | not measured (no adjacent pair to merge after the split stage above) |
| paragraphs after | 1 |
| within allowances | true |

### formatted stress shape, 4 000 runs — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 164.19 ms | p95 196.96 ms | min 153.45 ms | max 212.13 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| redo | 25 samples | median 169.08 ms | p95 193.68 ms | min 157.25 ms | max 214.56 ms (evidence only, no threshold) | attempted 25 | restored 25 | other outcomes none |
| restoration preparation | 24 group(s) created and 27 group(s) moved across the boundary outside the timed regions |
| undo groups | 1 |
| redo groups | 0 |
| retained payload | 372297 bytes |
| within allowances | true |

### formatted stress shape, 4 000 runs — retention as the branch approaches its limits (60 separate groups)

| Measure | Value |
| --- | ---: |
| undo groups | 4 |
| redo groups | 0 |
| pending group | false |
| entries | 4 |
| unique snapshots | 5 |
| retained nodes | 30015 |
| retained payload | 930000 bytes |
| retired groups | 56 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| allowance | 50 groups / 32768 nodes / 8388608 payload bytes |
| first retirement at | edit 5 |
| first entry not retained at | every entry retained |
| group headroom | 46 groups |
| node headroom | 2753 nodes |
| payload headroom | 7458608 bytes |
| payload / document | 5.00 x |
| nodes / document | 5.00 x |
| within allowances | true |

### sparse prose ~30 000 characters — 60 separate editing groups, invariants after every edit

| Measure | Value |
| --- | ---: |
| forward edits refused | 0 of 60 |
| allowance violations | 0 of 60 |
| first binding allowance at | edit 51 (50-group allowance, 0.0% headroom) |
| undo groups | 50 |
| redo groups | 0 |
| pending group | true |
| entries | 50 |
| unique snapshots | 51 |
| retained nodes | 17136 |
| retained payload | 2140011 bytes |
| retired groups | 10 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| within allowances | true |

### sparse prose ~30 000 characters — repeated undo and redo cycles over the retained branch

| Measure | Value |
| --- | ---: |
| restorations | 500 |
| charge before | 51 snapshots, 2140011 bytes |
| charge after | 51 snapshots, 2140011 bytes |
| charge unchanged | true |
| within allowances | true |

### sparse prose ~30 000 characters — replacement of an edited document

| Measure | Value |
| --- | ---: |
| undo groups after | 0 |
| redo groups after | 0 |
| entries after | 0 |
| unique snapshots after | 0 |
| retained payload after | 0 bytes |
| undo on the replacement | no-entry |

### sparse prose ~30 000 characters — disposal of an edited session

| Measure | Value |
| --- | ---: |
| charge before dispose | 13 snapshots, 545116 bytes |
| charge after dispose | 0 snapshots, 0 bytes |
| undo after dispose | disposed |
| retention zeroed | true |

### sparse prose ~30 000 characters — three independent sessions, one released

| Measure | Value |
| --- | ---: |
| session 1 charge | 25 snapshots, 1048450 bytes |
| session 2 charge | 25 snapshots, 1048450 bytes |
| session 3 charge | 25 snapshots, 1048450 bytes |
| released session | 0 snapshots after dispose |
| survivors unchanged | true |
| all within allowances | true |

### sparse prose ~30 000 characters — heap corroboration over 60 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 47841352 bytes over 60 published snapshots and their history records |
| accounting for the same session | 2140011 retained payload bytes, 17136 retained nodes (accounting, not heap) |

### sparse prose ~60 000 characters — 60 separate editing groups, invariants after every edit

| Measure | Value |
| --- | ---: |
| forward edits refused | 0 of 60 |
| allowance violations | 0 of 60 |
| first binding allowance at | edit 48 (32 768-node allowance, 1.9% headroom) |
| undo groups | 47 |
| redo groups | 0 |
| pending group | true |
| entries | 47 |
| unique snapshots | 48 |
| retained nodes | 32160 |
| retained payload | 4026216 bytes |
| retired groups | 13 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| within allowances | true |

### sparse prose ~60 000 characters — repeated undo and redo cycles over the retained branch

| Measure | Value |
| --- | ---: |
| restorations | 470 |
| charge before | 48 snapshots, 4026216 bytes |
| charge after | 48 snapshots, 4026216 bytes |
| charge unchanged | true |
| within allowances | true |

### sparse prose ~60 000 characters — replacement of an edited document

| Measure | Value |
| --- | ---: |
| undo groups after | 0 |
| redo groups after | 0 |
| entries after | 0 |
| unique snapshots after | 0 |
| retained payload after | 0 bytes |
| undo on the replacement | no-entry |

### sparse prose ~60 000 characters — disposal of an edited session

| Measure | Value |
| --- | ---: |
| charge before dispose | 13 snapshots, 1090037 bytes |
| charge after dispose | 0 snapshots, 0 bytes |
| undo after dispose | disposed |
| retention zeroed | true |

### sparse prose ~60 000 characters — three independent sessions, one released

| Measure | Value |
| --- | ---: |
| session 1 charge | 25 snapshots, 2096375 bytes |
| session 2 charge | 25 snapshots, 2096375 bytes |
| session 3 charge | 25 snapshots, 2096375 bytes |
| released session | 0 snapshots after dispose |
| survivors unchanged | true |
| all within allowances | true |

### sparse prose ~60 000 characters — heap corroboration over 60 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 89864424 bytes over 60 published snapshots and their history records |
| accounting for the same session | 4026216 retained payload bytes, 32160 retained nodes (accounting, not heap) |

### run/mark-heavy prose ~30 000 characters — 60 separate editing groups, invariants after every edit

| Measure | Value |
| --- | ---: |
| forward edits refused | 0 of 60 |
| allowance violations | 0 of 60 |
| first binding allowance at | edit 23 (32 768-node allowance, 3.0% headroom) |
| undo groups | 22 |
| redo groups | 0 |
| pending group | true |
| entries | 22 |
| unique snapshots | 23 |
| retained nodes | 31786 |
| retained payload | 1588104 bytes |
| retired groups | 38 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — repeated undo and redo cycles over the retained branch

| Measure | Value |
| --- | ---: |
| restorations | 220 |
| charge before | 23 snapshots, 1588104 bytes |
| charge after | 23 snapshots, 1588104 bytes |
| charge unchanged | true |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — replacement of an edited document

| Measure | Value |
| --- | ---: |
| undo groups after | 0 |
| redo groups after | 0 |
| entries after | 0 |
| unique snapshots after | 0 |
| retained payload after | 0 bytes |
| undo on the replacement | no-entry |

### run/mark-heavy prose ~30 000 characters — disposal of an edited session

| Measure | Value |
| --- | ---: |
| charge before dispose | 13 snapshots, 897533 bytes |
| charge after dispose | 0 snapshots, 0 bytes |
| undo after dispose | disposed |
| retention zeroed | true |

### run/mark-heavy prose ~30 000 characters — three independent sessions, one released

| Measure | Value |
| --- | ---: |
| session 1 charge | 23 snapshots, 1587432 bytes |
| session 2 charge | 23 snapshots, 1587432 bytes |
| session 3 charge | 23 snapshots, 1587432 bytes |
| released session | 0 snapshots after dispose |
| survivors unchanged | true |
| all within allowances | true |

### run/mark-heavy prose ~30 000 characters — heap corroboration over 60 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 55078376 bytes over 60 published snapshots and their history records |
| accounting for the same session | 1588104 retained payload bytes, 31786 retained nodes (accounting, not heap) |

### run/mark-heavy prose ~60 000 characters — 60 separate editing groups, invariants after every edit

| Measure | Value |
| --- | ---: |
| forward edits refused | 0 of 60 |
| allowance violations | 0 of 60 |
| first binding allowance at | edit 11 (32 768-node allowance, 7.3% headroom) |
| undo groups | 10 |
| redo groups | 0 |
| pending group | true |
| entries | 10 |
| unique snapshots | 11 |
| retained nodes | 30349 |
| retained payload | 1515261 bytes |
| retired groups | 50 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — repeated undo and redo cycles over the retained branch

| Measure | Value |
| --- | ---: |
| restorations | 100 |
| charge before | 11 snapshots, 1515261 bytes |
| charge after | 11 snapshots, 1515261 bytes |
| charge unchanged | true |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — replacement of an edited document

| Measure | Value |
| --- | ---: |
| undo groups after | 0 |
| redo groups after | 0 |
| entries after | 0 |
| unique snapshots after | 0 |
| retained payload after | 0 bytes |
| undo on the replacement | no-entry |

### run/mark-heavy prose ~60 000 characters — disposal of an edited session

| Measure | Value |
| --- | ---: |
| charge before dispose | 11 snapshots, 1514889 bytes |
| charge after dispose | 0 snapshots, 0 bytes |
| undo after dispose | disposed |
| retention zeroed | true |

### run/mark-heavy prose ~60 000 characters — three independent sessions, one released

| Measure | Value |
| --- | ---: |
| session 1 charge | 11 snapshots, 1514865 bytes |
| session 2 charge | 11 snapshots, 1514865 bytes |
| session 3 charge | 11 snapshots, 1514865 bytes |
| released session | 0 snapshots after dispose |
| survivors unchanged | true |
| all within allowances | true |

### run/mark-heavy prose ~60 000 characters — heap corroboration over 60 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 52373296 bytes over 60 published snapshots and their history records |
| accounting for the same session | 1515261 retained payload bytes, 30349 retained nodes (accounting, not heap) |

### formatted stress shape, 4 000 runs — 60 separate editing groups, invariants after every edit

| Measure | Value |
| --- | ---: |
| forward edits refused | 0 of 60 |
| allowance violations | 0 of 60 |
| first binding allowance at | edit 5 (32 768-node allowance, 8.4% headroom) |
| undo groups | 4 |
| redo groups | 0 |
| pending group | true |
| entries | 4 |
| unique snapshots | 5 |
| retained nodes | 30015 |
| retained payload | 930000 bytes |
| retired groups | 56 |
| oversized entries | 0 |
| unmeasurable snapshots | 0 |
| zero-net groups removed | 0 |
| truncated | true |
| within allowances | true |

### formatted stress shape, 4 000 runs — repeated undo and redo cycles over the retained branch

| Measure | Value |
| --- | ---: |
| restorations | 40 |
| charge before | 5 snapshots, 930000 bytes |
| charge after | 5 snapshots, 930000 bytes |
| charge unchanged | true |
| within allowances | true |

### formatted stress shape, 4 000 runs — replacement of an edited document

| Measure | Value |
| --- | ---: |
| undo groups after | 0 |
| redo groups after | 0 |
| entries after | 0 |
| unique snapshots after | 0 |
| retained payload after | 0 bytes |
| undo on the replacement | no-entry |

### formatted stress shape, 4 000 runs — disposal of an edited session

| Measure | Value |
| --- | ---: |
| charge before dispose | 5 snapshots, 929760 bytes |
| charge after dispose | 0 snapshots, 0 bytes |
| undo after dispose | disposed |
| retention zeroed | true |

### formatted stress shape, 4 000 runs — three independent sessions, one released

| Measure | Value |
| --- | ---: |
| session 1 charge | 5 snapshots, 929820 bytes |
| session 2 charge | 5 snapshots, 929820 bytes |
| session 3 charge | 5 snapshots, 929820 bytes |
| released session | 0 snapshots after dispose |
| survivors unchanged | true |
| all within allowances | true |

### formatted stress shape, 4 000 runs — heap corroboration over 60 published snapshots

| Measure | Value |
| --- | ---: |
| heapUsed delta | 43776480 bytes over 60 published snapshots and their history records |
| accounting for the same session | 930000 retained payload bytes, 30015 retained nodes (accounting, not heap) |

## Limitations these rows do not remove

- these rows measure the canonical engine and the history layer; end-to-end projection presentation is measured by tools/measure-m1-5-d-browser.mjs and no engine row here may be read as a projection cost
- the fixtures are described by measured character, paragraph, run, mark, canonical-byte and structural-node counts; none is an exact physical page count and no row converts a character count into one
- retention figures are the history layer's published accounting, so the allowances bound the accounting rather than guaranteeing a heap size
- the retained payload is the canonical text length of each unique snapshot, not the engine's internal object graph
- heap deltas are corroboration only where --expose-gc is available
- TD-72, TD-73 and TD-74 remain open deferred items; this run measures the shape their resolution would have to improve and resolves none of them
- performance acceptability is a separate architectural and product-owner judgement, not a conclusion of this file

