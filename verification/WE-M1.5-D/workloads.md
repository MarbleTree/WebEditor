# WE-M1.5-D — engine workload, retention and memory evidence

Produced by `node tools/measure-m1-5-d-workloads.mjs` against the built engine bundle. These rows measure the canonical engine and the history layer only; end-to-end projection presentation belongs to `tools/measure-m1-5-d-browser.mjs`, and no row below may be read as a projection cost.

## Run

| Field | Value |
| --- | --- |
| Run (UTC) | 2026-12-31T10:27:54.551Z |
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
| load + snapshot | 25 samples | median 4.11 ms | p95 4.93 ms | min 3.57 ms | max 4.99 ms (evidence only, no threshold) |
| canonical bytes | 41926 |
| structural nodes | 336 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### sparse prose ~30 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 7.27 ms | p95 8.76 ms | min 6.36 ms | max 12.16 ms (evidence only, no threshold) |
| transaction only | 25 samples | median 5.17 ms | p95 6.01 ms | min 4.47 ms | max 6.03 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 1.14 ms | p95 1.28 ms | min 1.07 ms | max 1.41 ms (evidence only, no threshold) |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### sparse prose ~30 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 9.56 ms | p95 10.78 ms | min 8.46 ms | max 14.98 ms (evidence only, no threshold) |
| closeGroup status | closed x28 |
| undo groups | 29 |
| pending group | false |
| within allowances | true |

### sparse prose ~30 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 10.17 ms | p95 11.26 ms | min 9.04 ms | max 11.31 ms (evidence only, no threshold) |
| within allowances | true |

### sparse prose ~30 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 10.94 ms | p95 21.86 ms | min 9.07 ms | max 26.00 ms (evidence only, no threshold) |
| mergeBlocks + record | 25 samples | median 10.92 ms | p95 11.35 ms | min 9.91 ms | max 11.68 ms (evidence only, no threshold) |
| paragraphs after | 167 |
| within allowances | true |

### sparse prose ~30 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 6.97 ms | p95 7.70 ms | min 5.78 ms | max 7.87 ms (evidence only, no threshold) | restored x25 |
| redo | 25 samples | median 6.94 ms | p95 7.69 ms | min 5.86 ms | max 7.73 ms (evidence only, no threshold) | restored x25 |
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
| load + snapshot | 25 samples | median 7.83 ms | p95 8.71 ms | min 6.87 ms | max 8.87 ms (evidence only, no threshold) |
| canonical bytes | 83843 |
| structural nodes | 670 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### sparse prose ~60 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 13.80 ms | p95 15.60 ms | min 12.96 ms | max 15.94 ms (evidence only, no threshold) |
| transaction only | 25 samples | median 10.67 ms | p95 11.58 ms | min 9.08 ms | max 12.13 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 2.32 ms | p95 2.68 ms | min 2.10 ms | max 7.24 ms (evidence only, no threshold) |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### sparse prose ~60 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 18.55 ms | p95 19.76 ms | min 16.87 ms | max 20.19 ms (evidence only, no threshold) |
| closeGroup status | closed x28 |
| undo groups | 29 |
| pending group | false |
| within allowances | true |

### sparse prose ~60 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 18.14 ms | p95 19.62 ms | min 17.26 ms | max 35.34 ms (evidence only, no threshold) |
| within allowances | true |

### sparse prose ~60 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 20.38 ms | p95 21.58 ms | min 18.10 ms | max 21.71 ms (evidence only, no threshold) |
| mergeBlocks + record | 25 samples | median 21.18 ms | p95 22.52 ms | min 19.88 ms | max 22.71 ms (evidence only, no threshold) |
| paragraphs after | 334 |
| within allowances | true |

### sparse prose ~60 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 13.17 ms | p95 14.70 ms | min 12.07 ms | max 14.94 ms (evidence only, no threshold) | restored x25 |
| redo | 25 samples | median 12.94 ms | p95 13.76 ms | min 11.69 ms | max 14.13 ms (evidence only, no threshold) | restored x25 |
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
| load + snapshot | 25 samples | median 8.84 ms | p95 9.39 ms | min 7.87 ms | max 9.54 ms (evidence only, no threshold) |
| canonical bytes | 69155 |
| structural nodes | 1388 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### run/mark-heavy prose ~30 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 16.01 ms | p95 18.20 ms | min 15.14 ms | max 18.83 ms (evidence only, no threshold) |
| transaction only | 25 samples | median 12.76 ms | p95 20.76 ms | min 11.49 ms | max 24.40 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 2.43 ms | p95 3.80 ms | min 2.01 ms | max 3.87 ms (evidence only, no threshold) |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 20.61 ms | p95 21.85 ms | min 18.31 ms | max 32.14 ms (evidence only, no threshold) |
| closeGroup status | closed x28 |
| undo groups | 22 |
| pending group | false |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 21.45 ms | p95 22.48 ms | min 19.30 ms | max 25.06 ms (evidence only, no threshold) |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 21.93 ms | p95 22.96 ms | min 20.02 ms | max 23.27 ms (evidence only, no threshold) |
| mergeBlocks + record | 25 samples | median 23.54 ms | p95 27.29 ms | min 22.21 ms | max 35.96 ms (evidence only, no threshold) |
| paragraphs after | 154 |
| within allowances | true |

### run/mark-heavy prose ~30 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 13.57 ms | p95 15.57 ms | min 0.00 ms | max 15.65 ms (evidence only, no threshold) | restored x19, no-entry x6 |
| redo | 25 samples | median 13.33 ms | p95 15.15 ms | min 0.00 ms | max 15.20 ms (evidence only, no threshold) | restored x19, no-entry x6 |
| undo groups | 22 |
| redo groups | 0 |
| retained payload | 1603281 bytes |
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
| load + snapshot | 25 samples | median 18.11 ms | p95 19.39 ms | min 16.07 ms | max 20.10 ms (evidence only, no threshold) |
| canonical bytes | 137852 |
| structural nodes | 2765 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### run/mark-heavy prose ~60 000 characters — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 32.58 ms | p95 33.93 ms | min 31.06 ms | max 34.11 ms (evidence only, no threshold) |
| transaction only | 25 samples | median 24.80 ms | p95 26.32 ms | min 23.03 ms | max 34.73 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 4.89 ms | p95 10.07 ms | min 3.83 ms | max 12.33 ms (evidence only, no threshold) |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 41.45 ms | p95 43.43 ms | min 38.70 ms | max 57.17 ms (evidence only, no threshold) |
| closeGroup status | closed x28 |
| undo groups | 10 |
| pending group | false |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 43.18 ms | p95 45.92 ms | min 40.58 ms | max 55.22 ms (evidence only, no threshold) |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 44.06 ms | p95 45.64 ms | min 40.65 ms | max 45.65 ms (evidence only, no threshold) |
| mergeBlocks + record | 25 samples | median 46.75 ms | p95 48.44 ms | min 43.73 ms | max 48.68 ms (evidence only, no threshold) |
| paragraphs after | 307 |
| within allowances | true |

### run/mark-heavy prose ~60 000 characters — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 0.00 ms | p95 28.97 ms | min 0.00 ms | max 30.68 ms (evidence only, no threshold) | restored x7, no-entry x18 |
| redo | 25 samples | median 0.00 ms | p95 32.58 ms | min 0.00 ms | max 43.18 ms (evidence only, no threshold) | restored x7, no-entry x18 |
| undo groups | 10 |
| redo groups | 0 |
| retained payload | 1519902 bytes |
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
| load + snapshot | 25 samples | median 27.91 ms | p95 29.40 ms | min 26.37 ms | max 29.74 ms (evidence only, no threshold) |
| canonical bytes | 185942 |
| structural nodes | 6003 |
| browser projection | not measured here (the browser tool measures presentation; no engine row is read as it) |

### formatted stress shape, 4 000 runs — normal typing with history enabled

| Measure | Value |
| --- | ---: |
| typing, history on | 25 samples | median 56.94 ms | p95 66.91 ms | min 52.72 ms | max 73.27 ms (evidence only, no threshold) |
| transaction only | 25 samples | median 43.37 ms | p95 48.99 ms | min 40.66 ms | max 50.69 ms (evidence only, no threshold) |
| history recording only | 25 samples | median 7.45 ms | p95 8.45 ms | min 6.57 ms | max 8.52 ms (evidence only, no threshold) |
| undo groups | 1 |
| pending group | true |
| within allowances | true |

### formatted stress shape, 4 000 runs — group-boundary creation

| Measure | Value |
| --- | ---: |
| record + closeGroup | 25 samples | median 69.20 ms | p95 83.00 ms | min 66.11 ms | max 87.94 ms (evidence only, no threshold) |
| closeGroup status | closed x28 |
| undo groups | 4 |
| pending group | false |
| within allowances | true |

### formatted stress shape, 4 000 runs — formatting operation (setMarks over a selection)

| Measure | Value |
| --- | ---: |
| setMarks + record | 25 samples | median 73.96 ms | p95 87.71 ms | min 68.28 ms | max 99.41 ms (evidence only, no threshold) |
| within allowances | true |

### formatted stress shape, 4 000 runs — paragraph splitting and merging

| Measure | Value |
| --- | ---: |
| splitBlock + record | 25 samples | median 28.87 ms | p95 29.90 ms | min 27.66 ms | max 42.84 ms (evidence only, no threshold) | forward edit refused by the engine transaction.budgetExceeded x25 |
| mergeBlocks + record | not measured (no adjacent pair to merge after the split stage above) |
| paragraphs after | 1 |
| within allowances | true |

### formatted stress shape, 4 000 runs — undo and redo restoration

| Measure | Value |
| --- | ---: |
| undo | 25 samples | median 0.00 ms | p95 0.11 ms | min 0.00 ms | max 43.91 ms (evidence only, no threshold) | restored x1, no-entry x24 |
| redo | 25 samples | median 0.00 ms | p95 0.01 ms | min 0.00 ms | max 43.76 ms (evidence only, no threshold) | restored x1, no-entry x24 |
| undo groups | 4 |
| redo groups | 0 |
| retained payload | 930740 bytes |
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
| heapUsed delta | 47835392 bytes over 60 published snapshots and their history records |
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
| heapUsed delta | 89844760 bytes over 60 published snapshots and their history records |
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
| heapUsed delta | 55082264 bytes over 60 published snapshots and their history records |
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
| heapUsed delta | 52376496 bytes over 60 published snapshots and their history records |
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
| heapUsed delta | 43773672 bytes over 60 published snapshots and their history records |
| accounting for the same session | 930000 retained payload bytes, 30015 retained nodes (accounting, not heap) |

## Limitations these rows do not remove

- these rows measure the canonical engine and the history layer; end-to-end projection presentation is measured by tools/measure-m1-5-d-browser.mjs and no engine row here may be read as a projection cost
- the fixtures are described by measured character, paragraph, run, mark, canonical-byte and structural-node counts; none is an exact physical page count and no row converts a character count into one
- retention figures are the history layer's published accounting, so the allowances bound the accounting rather than guaranteeing a heap size
- the retained payload is the canonical text length of each unique snapshot, not the engine's internal object graph
- heap deltas are corroboration only where --expose-gc is available
- TD-72, TD-73 and TD-74 remain open deferred items; this run measures the shape their resolution would have to improve and resolves none of them
- performance acceptability is a separate architectural and product-owner judgement, not a conclusion of this file

