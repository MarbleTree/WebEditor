# WE-M1.5-D — browser presentation and retention measurement

A live Chromium session against the served Playground. Every figure is an end-to-end presentation cost: the Blazor
round trip, the canonical engine, the browser layer's projection and the DOM update together. No row here is an
engine cost, and the engine tool's rows are not presentation costs; where the instrumentation cannot split the
layers, the row says so beside the figure rather than pretending the split exists.

No row is compared against a duration and nothing in this run fails because a measurement was slow. No machine-
dependent performance threshold is introduced here or in CI. Performance acceptability remains a separate
architectural and product-owner judgement.

Percentiles use the accepted nearest-rank convention, `ceil(p / 100 * n)`. The sample count is printed beside
every distribution. A distribution is built only from samples whose operation was confirmed by its own outcome
proof (R1 F-D01): attempted, confirmed, other-outcome and guard-expiry counts are reported separately, a stage
that was never attempted is `not measured`, never zero, and a stage whose proof never held within the guard is
reported as such with its durations excluded from the distribution.

Reproduction:

```
npm run build
node tools/measure-m1-5-d-browser.mjs
```

The host lifecycle rules are the accepted TD-71 ones: this run publishes the artifacts it built, binds a port it
owns, refuses an occupied port rather than borrowing or terminating another host, proves each served asset against
the artifact on disk, and stops only the process tree it started.

## environment and served assets

- **platform**: win32 x64 | node v26.14.0 | chromium 159.0.8154.6
- **host**: port 5199 | the served assets below are each proved against the artifact on disk
- **js/engine/index.mjs**: 424678 bytes | sha256 fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e
- **js/browser/index.mjs**: 260723 bytes | sha256 3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1
- **js/playground/index.mjs**: 58921 bytes | sha256 1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60
- **allowances**: {"defaults":{"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608},"ceilings":{"maxHistoryUndoGroups":200,"maxHistoryRetainedNodes":131072,"maxHistoryRetainedPayloadBytes":33554432}}
- **samples**: warmup 3 | measured 25 | group walk cap 70 (allowance 50 + 20 past the first binding) | stage guard 30000 ms | probe guard 10000 ms
- **workloads covered**: sparse prose ~30 000 characters | sparse prose ~60 000 characters | run/mark-heavy prose ~30 000 characters | run/mark-heavy prose ~60 000 characters | formatted stress shape, 4 000 runs

## workload sparse prose ~30 000 characters — loading and first projection

- **fixture**: 30060 characters | 167 paragraphs | 167 runs | 0 marked runs | 39588 source bytes
- **fixture sha256**: 36d3929ce74cba6a52ece055be1da69f7d1a4323da86cecfc073eb27e0aacdfa
- **open through the page control**: 25 samples | median 58.54 ms | p95 70.63 ms | min 47.66 ms | max 73.57 ms (evidence only, no threshold)
- **projection after the open**: 167 paragraph element(s) | 169 model node(s) | 336 projected element(s) | 30060 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}

## workload sparse prose ~30 000 characters — editing and presentation

- **probe: typing a character**: accepted | gesture insertText | command insertText | owner editing | support supported | code null | status applied | detail  | events 1 | dispatched 1 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph split (Enter)**: accepted | gesture enter | command splitBlock | owner editing | support supported | code null | status applied | detail  | events 2 | dispatched 2 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph merge (Backspace)**: accepted | gesture backspace | command mergeBlocks | owner editing | support supported | code null | status applied | detail  | events 3 | dispatched 3 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **typing with history enabled**: 25 samples | median 68.72 ms | p95 79.97 ms | min 58.01 ms | max 81.34 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 119.93 ms | p95 137.28 ms | min 107.11 ms | max 148.96 ms (evidence only, no threshold) | warm-up 1 gesture(s) not confirmed
- **formatting through the control**: 1 samples | median 126.26 ms | p95 126.26 ms | min 126.26 ms | max 126.26 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged, so the projected italic element count is the proof: 0 -> 1
- **paragraph split (Enter)**: 1 samples | median 69.17 ms | p95 69.17 ms | min 69.17 ms | max 69.17 ms (evidence only, no threshold) | single successful sample, not a distribution | 167 -> 168 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 84.37 ms | p95 84.37 ms | min 84.37 ms | max 84.37 ms (evidence only, no threshold) | single successful sample, not a distribution | 168 -> 167 paragraph element(s)
- **undo through the toolbar control**: 25 samples | median 140.81 ms | p95 167.31 ms | min 123.50 ms | max 177.63 ms (evidence only, no threshold) | generations advanced for every confirmed restoration: snapshot 92 -> 119 | projection 92 -> 119
- **redo through the toolbar control**: 25 samples | median 142.96 ms | p95 153.98 ms | min 112.31 ms | max 182.81 ms (evidence only, no threshold) | generations advanced for every confirmed restoration: snapshot 120 -> 147 | projection 120 -> 147

## workload sparse prose ~30 000 characters — retention to the first binding allowance and beyond

- **fresh baseline**: the same fixture re-opened (snapshot generation 148) | undoGroups 0 | redoGroups 0 | entries 0 | retainedNodes 0 | retiredGroups 0 (lifetime) | truncated false (lifetime) | documentTruncated false (this document)
- **baseline is an original empty history**: yes | the replacement reports a history that has never been evicted, even though this session's lifetime chain has retired 0 group(s)
- **groups walked**: 70 group(s) | cap 70 (the 50-group allowance plus 20 beyond the first binding) | the first allowance bound at group 51
- **boundaries the page confirmed**: 70 of 70 step(s) closed a typing group (pendingGroup false)
- **first binding**: group 51: undoGroups 50 of the 50 allowance | retainedNodes 17136 of 32768 | retainedPayloadBytes 2139552 of 8388608 | retiredGroups 1 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document)
- **retention at the binding**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17136,"retainedPayloadBytes":2139552,"retiredGroups":1,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":659}
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17136,"retainedPayloadBytes":2140521,"retiredGroups":20,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **groups accepted beyond the binding**: 19 further group(s) accepted after the binding
- **allowances after every group**: 70 group(s) checked | 70 within the reviewed allowances | 0 outside | published limits 50 groups / 32768 nodes / 8388608 payload bytes
- **forward edits accepted past the allowance**: yes | all 70 typed character(s) landed; no allowance refused a valid forward edit
- **allowance reached vs record declined vs transaction refused**: reached | group 51: undoGroups 50 of the 50 allowance | retainedNodes 17136 of 32768 | retainedPayloadBytes 2139552 of 8388608 | retiredGroups 1 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document) | history records declined | none: every confirmed group grew the branch or was retired by an allowance | forward transactions refused | none: every typed character reached the projection
- **undo and redo after the boundary**: undo restored (canonical advanced true, projection failed false) | redo restored (canonical advanced true, projection failed false) | undoGroups 50 | redoGroups 0

## workload sparse prose ~30 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 confirmed cycle(s) of 5 attempted | 5 cycle(s) returned the projection to the shape it started from (text, paragraph count and marked runs)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17136,"retainedPayloadBytes":2140521,"retiredGroups":20,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17136,"retainedPayloadBytes":2140521,"retiredGroups":20,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **restoration accumulated nothing**: yes | 5 confirmed cycle(s) left entries, retained nodes and retained payload bytes exactly where they started
- **replacing the document of a session that accepted edits**: 1 samples | median 97.28 ms | p95 97.28 ms | min 97.28 ms | max 97.28 ms (evidence only, no threshold) | single successful sample, not a distribution
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":20,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **replacement reports an original empty history**: yes | this document has never been evicted, even though the session's lifetime chain reports truncated true and retiredGroups 20
- **disposal through the page detach control**: 1 samples | median 38.09 ms | p95 38.09 ms | min 38.09 ms | max 38.09 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":231,"projectionGeneration":231,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":76600000,"totalJSHeapSize":131000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"} | an observation of the browser process, distinct from the history layer's retained payload and node accounting above

## workload sparse prose ~60 000 characters — loading and first projection

- **fixture**: 60120 characters | 334 paragraphs | 334 runs | 0 marked runs | 79167 source bytes
- **fixture sha256**: 70dbe887c9cb9120725e3b0f0ae0e83006382b399960529c684f8e52f671ab04
- **open through the page control**: 25 samples | median 100.25 ms | p95 119.64 ms | min 79.23 ms | max 210.49 ms (evidence only, no threshold)
- **projection after the open**: 334 paragraph element(s) | 336 model node(s) | 670 projected element(s) | 60120 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}

## workload sparse prose ~60 000 characters — editing and presentation

- **probe: typing a character**: accepted | gesture insertText | command insertText | owner editing | support supported | code null | status applied | detail  | events 1 | dispatched 1 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph split (Enter)**: accepted | gesture enter | command splitBlock | owner editing | support supported | code null | status applied | detail  | events 2 | dispatched 2 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph merge (Backspace)**: accepted | gesture backspace | command mergeBlocks | owner editing | support supported | code null | status applied | detail  | events 3 | dispatched 3 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **typing with history enabled**: 25 samples | median 116.15 ms | p95 132.53 ms | min 110.86 ms | max 151.18 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 174.76 ms | p95 216.53 ms | min 136.64 ms | max 238.19 ms (evidence only, no threshold) | warm-up 1 gesture(s) not confirmed
- **formatting through the control**: 1 samples | median 166.04 ms | p95 166.04 ms | min 166.04 ms | max 166.04 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged, so the projected italic element count is the proof: 0 -> 1
- **paragraph split (Enter)**: 1 samples | median 147.02 ms | p95 147.02 ms | min 147.02 ms | max 147.02 ms (evidence only, no threshold) | single successful sample, not a distribution | 334 -> 335 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 182.49 ms | p95 182.49 ms | min 182.49 ms | max 182.49 ms (evidence only, no threshold) | single successful sample, not a distribution | 335 -> 334 paragraph element(s)
- **undo through the toolbar control**: 25 samples | median 179.33 ms | p95 233.17 ms | min 158.62 ms | max 243.16 ms (evidence only, no threshold) | generations advanced for every confirmed restoration: snapshot 92 -> 119 | projection 92 -> 119
- **redo through the toolbar control**: 25 samples | median 172.07 ms | p95 198.83 ms | min 156.26 ms | max 227.38 ms (evidence only, no threshold) | generations advanced for every confirmed restoration: snapshot 120 -> 147 | projection 120 -> 147

## workload sparse prose ~60 000 characters — retention to the first binding allowance and beyond

- **fresh baseline**: the same fixture re-opened (snapshot generation 148) | undoGroups 0 | redoGroups 0 | entries 0 | retainedNodes 0 | retiredGroups 0 (lifetime) | truncated false (lifetime) | documentTruncated false (this document)
- **baseline is an original empty history**: yes | the replacement reports a history that has never been evicted, even though this session's lifetime chain has retired 0 group(s)
- **groups walked**: 68 group(s) | cap 70 (the 50-group allowance plus 20 beyond the first binding) | the first allowance bound at group 48
- **boundaries the page confirmed**: 68 of 68 step(s) closed a typing group (pendingGroup false)
- **first binding**: group 48: undoGroups 47 of the 50 allowance | retainedNodes 32160 of 32768 | retainedPayloadBytes 4025640 of 8388608 | retiredGroups 1 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document)
- **retention at the binding**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":47,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":47,"uniqueSnapshots":48,"unmeasurableSnapshots":0,"retainedNodes":32160,"retainedPayloadBytes":4025640,"retiredGroups":1,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":659}
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":47,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":47,"uniqueSnapshots":48,"unmeasurableSnapshots":0,"retainedNodes":32160,"retainedPayloadBytes":4026600,"retiredGroups":21,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **groups accepted beyond the binding**: 20 further group(s) accepted after the binding
- **allowances after every group**: 68 group(s) checked | 68 within the reviewed allowances | 0 outside | published limits 50 groups / 32768 nodes / 8388608 payload bytes
- **forward edits accepted past the allowance**: yes | all 68 typed character(s) landed; no allowance refused a valid forward edit
- **allowance reached vs record declined vs transaction refused**: reached | group 48: undoGroups 47 of the 50 allowance | retainedNodes 32160 of 32768 | retainedPayloadBytes 4025640 of 8388608 | retiredGroups 1 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document) | history records declined | none: every confirmed group grew the branch or was retired by an allowance | forward transactions refused | none: every typed character reached the projection
- **undo and redo after the boundary**: undo restored (canonical advanced true, projection failed false) | redo restored (canonical advanced true, projection failed false) | undoGroups 47 | redoGroups 0

## workload sparse prose ~60 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 confirmed cycle(s) of 5 attempted | 5 cycle(s) returned the projection to the shape it started from (text, paragraph count and marked runs)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":47,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":47,"uniqueSnapshots":48,"unmeasurableSnapshots":0,"retainedNodes":32160,"retainedPayloadBytes":4026600,"retiredGroups":21,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":47,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":47,"uniqueSnapshots":48,"unmeasurableSnapshots":0,"retainedNodes":32160,"retainedPayloadBytes":4026600,"retiredGroups":21,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **restoration accumulated nothing**: yes | 5 confirmed cycle(s) left entries, retained nodes and retained payload bytes exactly where they started
- **replacing the document of a session that accepted edits**: 1 samples | median 75.54 ms | p95 75.54 ms | min 75.54 ms | max 75.54 ms (evidence only, no threshold) | single successful sample, not a distribution
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":21,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **replacement reports an original empty history**: yes | this document has never been evicted, even though the session's lifetime chain reports truncated true and retiredGroups 21
- **disposal through the page detach control**: 1 samples | median 30.45 ms | p95 30.45 ms | min 30.45 ms | max 30.45 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":229,"projectionGeneration":229,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":103000000,"totalJSHeapSize":188000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"} | an observation of the browser process, distinct from the history layer's retained payload and node accounting above

## workload run/mark-heavy prose ~30 000 characters — loading and first projection

- **fixture**: 30184 characters | 154 paragraphs | 616 runs | 616 marked runs | 54987 source bytes
- **fixture sha256**: da98d9f57767bacada4eecd249e3aa719de260d17e5f3f4e409c9b3d9faee2d2
- **open through the page control**: 25 samples | median 88.65 ms | p95 123.88 ms | min 77.36 ms | max 125.62 ms (evidence only, no threshold)
- **projection after the open**: 154 paragraph element(s) | 156 model node(s) | 772 projected element(s) | 30184 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}

## workload run/mark-heavy prose ~30 000 characters — editing and presentation

- **probe: typing a character**: accepted | gesture insertText | command insertText | owner editing | support supported | code null | status applied | detail  | events 1 | dispatched 1 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph split (Enter)**: accepted | gesture enter | command splitBlock | owner editing | support supported | code null | status applied | detail  | events 2 | dispatched 2 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph merge (Backspace)**: accepted | gesture backspace | command mergeBlocks | owner editing | support supported | code null | status applied | detail  | events 3 | dispatched 3 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **typing with history enabled**: 25 samples | median 117.36 ms | p95 128.57 ms | min 103.04 ms | max 178.72 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 176.59 ms | p95 209.71 ms | min 160.24 ms | max 232.60 ms (evidence only, no threshold) | warm-up 1 gesture(s) not confirmed
- **formatting through the control**: 1 samples | median 199.62 ms | p95 199.62 ms | min 199.62 ms | max 199.62 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged, so the projected italic element count is the proof: 0 -> 1
- **paragraph split (Enter)**: 1 samples | median 131.58 ms | p95 131.58 ms | min 131.58 ms | max 131.58 ms (evidence only, no threshold) | single successful sample, not a distribution | 154 -> 155 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 135.98 ms | p95 135.98 ms | min 135.98 ms | max 135.98 ms (evidence only, no threshold) | single successful sample, not a distribution | 155 -> 154 paragraph element(s)
- **undo through the toolbar control**: 25 samples | median 171.66 ms | p95 220.03 ms | min 132.68 ms | max 249.85 ms (evidence only, no threshold) | 6 sample(s) needing preparation outside the timed region | generations advanced for every confirmed restoration: snapshot 92 -> 125 | projection 92 -> 125
- **redo through the toolbar control**: 25 samples | median 172.17 ms | p95 189.88 ms | min 149.58 ms | max 194.43 ms (evidence only, no threshold) | 27 sample(s) needing preparation outside the timed region | generations advanced for every confirmed restoration: snapshot 126 -> 180 | projection 126 -> 180

## workload run/mark-heavy prose ~30 000 characters — retention to the first binding allowance and beyond

- **fresh baseline**: the same fixture re-opened (snapshot generation 181) | undoGroups 0 | redoGroups 0 | entries 0 | retainedNodes 0 | retiredGroups 12 (lifetime) | truncated true (lifetime) | documentTruncated false (this document)
- **baseline is an original empty history**: yes | the replacement reports a history that has never been evicted, even though this session's lifetime chain has retired 12 group(s)
- **groups walked**: 43 group(s) | cap 70 (the 50-group allowance plus 20 beyond the first binding) | the first allowance bound at group 23
- **boundaries the page confirmed**: 43 of 43 step(s) closed a typing group (pendingGroup false)
- **first binding**: group 23: undoGroups 22 of the 50 allowance | retainedNodes 31798 of 32768 | retainedPayloadBytes 1587565 of 8388608 | retiredGroups 13 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document)
- **retention at the binding**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":22,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":22,"uniqueSnapshots":23,"unmeasurableSnapshots":0,"retainedNodes":31798,"retainedPayloadBytes":1587565,"retiredGroups":13,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":22,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":22,"uniqueSnapshots":23,"unmeasurableSnapshots":0,"retainedNodes":31786,"retainedPayloadBytes":1587713,"retiredGroups":33,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **groups accepted beyond the binding**: 20 further group(s) accepted after the binding
- **allowances after every group**: 43 group(s) checked | 43 within the reviewed allowances | 0 outside | published limits 50 groups / 32768 nodes / 8388608 payload bytes
- **forward edits accepted past the allowance**: yes | all 43 typed character(s) landed; no allowance refused a valid forward edit
- **allowance reached vs record declined vs transaction refused**: reached | group 23: undoGroups 22 of the 50 allowance | retainedNodes 31798 of 32768 | retainedPayloadBytes 1587565 of 8388608 | retiredGroups 13 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document) | history records declined | none: every confirmed group grew the branch or was retired by an allowance | forward transactions refused | none: every typed character reached the projection
- **undo and redo after the boundary**: undo restored (canonical advanced true, projection failed false) | redo restored (canonical advanced true, projection failed false) | undoGroups 22 | redoGroups 0

## workload run/mark-heavy prose ~30 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 confirmed cycle(s) of 5 attempted | 5 cycle(s) returned the projection to the shape it started from (text, paragraph count and marked runs)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":22,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":22,"uniqueSnapshots":23,"unmeasurableSnapshots":0,"retainedNodes":31786,"retainedPayloadBytes":1587713,"retiredGroups":33,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":22,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":22,"uniqueSnapshots":23,"unmeasurableSnapshots":0,"retainedNodes":31786,"retainedPayloadBytes":1587713,"retiredGroups":33,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **restoration accumulated nothing**: yes | 5 confirmed cycle(s) left entries, retained nodes and retained payload bytes exactly where they started
- **replacing the document of a session that accepted edits**: 1 samples | median 108.25 ms | p95 108.25 ms | min 108.25 ms | max 108.25 ms (evidence only, no threshold) | single successful sample, not a distribution
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":33,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **replacement reports an original empty history**: yes | this document has never been evicted, even though the session's lifetime chain reports truncated true and retiredGroups 33
- **disposal through the page detach control**: 1 samples | median 33.98 ms | p95 33.98 ms | min 33.98 ms | max 33.98 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":237,"projectionGeneration":237,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":56800000,"totalJSHeapSize":139000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"} | an observation of the browser process, distinct from the history layer's retained payload and node accounting above

## workload run/mark-heavy prose ~60 000 characters — loading and first projection

- **fixture**: 60172 characters | 307 paragraphs | 1228 runs | 1228 marked runs | 109608 source bytes
- **fixture sha256**: 069dc1ce1b91310a22182576ca3e3d788f5a72409a48d8889c22ec6f6f268680
- **open through the page control**: 25 samples | median 166.95 ms | p95 196.95 ms | min 138.21 ms | max 202.07 ms (evidence only, no threshold)
- **projection after the open**: 307 paragraph element(s) | 309 model node(s) | 1537 projected element(s) | 60172 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}

## workload run/mark-heavy prose ~60 000 characters — editing and presentation

- **probe: typing a character**: accepted | gesture insertText | command insertText | owner editing | support supported | code null | status applied | detail  | events 1 | dispatched 1 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph split (Enter)**: accepted | gesture enter | command splitBlock | owner editing | support supported | code null | status applied | detail  | events 2 | dispatched 2 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **probe: paragraph merge (Backspace)**: accepted | gesture backspace | command mergeBlocks | owner editing | support supported | code null | status applied | detail  | events 3 | dispatched 3 | refused 0 | ownershipRefusals 0 | historyRefusals 0
- **typing with history enabled**: 25 samples | median 206.26 ms | p95 325.91 ms | min 185.15 ms | max 337.47 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 283.50 ms | p95 323.21 ms | min 256.25 ms | max 364.28 ms (evidence only, no threshold) | warm-up 1 gesture(s) not confirmed
- **formatting through the control**: 1 samples | median 241.20 ms | p95 241.20 ms | min 241.20 ms | max 241.20 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged, so the projected italic element count is the proof: 0 -> 1
- **paragraph split (Enter)**: 1 samples | median 212.40 ms | p95 212.40 ms | min 212.40 ms | max 212.40 ms (evidence only, no threshold) | single successful sample, not a distribution | 307 -> 308 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 239.86 ms | p95 239.86 ms | min 239.86 ms | max 239.86 ms (evidence only, no threshold) | single successful sample, not a distribution | 308 -> 307 paragraph element(s)
- **undo through the toolbar control**: 25 samples | median 268.35 ms | p95 313.88 ms | min 206.08 ms | max 337.84 ms (evidence only, no threshold) | 18 sample(s) needing preparation outside the timed region | generations advanced for every confirmed restoration: snapshot 92 -> 137 | projection 92 -> 137
- **redo through the toolbar control**: 25 samples | median 278.13 ms | p95 315.83 ms | min 242.57 ms | max 382.99 ms (evidence only, no threshold) | 27 sample(s) needing preparation outside the timed region | generations advanced for every confirmed restoration: snapshot 138 -> 192 | projection 138 -> 192

## workload run/mark-heavy prose ~60 000 characters — retention to the first binding allowance and beyond

- **fresh baseline**: the same fixture re-opened (snapshot generation 193) | undoGroups 0 | redoGroups 0 | entries 0 | retainedNodes 0 | retiredGroups 24 (lifetime) | truncated true (lifetime) | documentTruncated false (this document)
- **baseline is an original empty history**: yes | the replacement reports a history that has never been evicted, even though this session's lifetime chain has retired 24 group(s)
- **groups walked**: 31 group(s) | cap 70 (the 50-group allowance plus 20 beyond the first binding) | the first allowance bound at group 11
- **boundaries the page confirmed**: 31 of 31 step(s) closed a typing group (pendingGroup false)
- **first binding**: group 11: undoGroups 10 of the 50 allowance | retainedNodes 30361 of 32768 | retainedPayloadBytes 1515034 of 8388608 | retiredGroups 25 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document)
- **retention at the binding**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":10,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":10,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30361,"retainedPayloadBytes":1515034,"retiredGroups":25,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":10,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":10,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30349,"retainedPayloadBytes":1514942,"retiredGroups":45,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **groups accepted beyond the binding**: 20 further group(s) accepted after the binding
- **allowances after every group**: 31 group(s) checked | 31 within the reviewed allowances | 0 outside | published limits 50 groups / 32768 nodes / 8388608 payload bytes
- **forward edits accepted past the allowance**: yes | all 31 typed character(s) landed; no allowance refused a valid forward edit
- **allowance reached vs record declined vs transaction refused**: reached | group 11: undoGroups 10 of the 50 allowance | retainedNodes 30361 of 32768 | retainedPayloadBytes 1515034 of 8388608 | retiredGroups 25 | oversizedEntries 0 | truncated true (lifetime) | documentTruncated true (this document) | history records declined | none: every confirmed group grew the branch or was retired by an allowance | forward transactions refused | none: every typed character reached the projection
- **undo and redo after the boundary**: undo restored (canonical advanced true, projection failed false) | redo restored (canonical advanced true, projection failed false) | undoGroups 10 | redoGroups 0

## workload run/mark-heavy prose ~60 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 confirmed cycle(s) of 5 attempted | 5 cycle(s) returned the projection to the shape it started from (text, paragraph count and marked runs)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":10,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":10,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30349,"retainedPayloadBytes":1514942,"retiredGroups":45,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":10,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":10,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30349,"retainedPayloadBytes":1514942,"retiredGroups":45,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":660}
- **restoration accumulated nothing**: yes | 5 confirmed cycle(s) left entries, retained nodes and retained payload bytes exactly where they started
- **replacing the document of a session that accepted edits**: 1 samples | median 90.45 ms | p95 90.45 ms | min 90.45 ms | max 90.45 ms (evidence only, no threshold) | single successful sample, not a distribution
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":45,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **replacement reports an original empty history**: yes | this document has never been evicted, even though the session's lifetime chain reports truncated true and retiredGroups 45
- **disposal through the page detach control**: 1 samples | median 34.42 ms | p95 34.42 ms | min 34.42 ms | max 34.42 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":237,"projectionGeneration":237,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":116000000,"totalJSHeapSize":177000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"} | an observation of the browser process, distinct from the history layer's retained payload and node accounting above

## workload formatted stress shape, 4 000 runs — loading and first projection

- **fixture**: 29780 characters | 1 paragraphs | 4000 runs | 2000 marked runs | 111942 source bytes
- **fixture sha256**: 5176da06e8726712faef83714e04b5a7b655a4df989702cb7dd3acae9dc30779
- **open through the page control**: 25 samples | median 230.41 ms | p95 261.84 ms | min 200.86 ms | max 272.80 ms (evidence only, no threshold)
- **projection after the open**: 1 paragraph element(s) | 3 model node(s) | 4003 projected element(s) | 29780 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}

## workload formatted stress shape, 4 000 runs — editing and presentation

- **probe: typing a character**: refused (guard-expired) | gesture insertText | command  | owner editing | support refused | code playground.oversizeProjection | status  | detail coordinate-index-unavailable:aggregateIndexBudgetExceeded | events 1 | dispatched 0 | refused 1 | ownershipRefusals 1 | historyRefusals 0
- **probe: paragraph split (Enter)**: refused (guard-expired) | gesture enter | command  | owner editing | support refused | code playground.oversizeProjection | status  | detail coordinate-index-unavailable:aggregateIndexBudgetExceeded | events 2 | dispatched 0 | refused 2 | ownershipRefusals 2 | historyRefusals 0
- **probe: paragraph merge (Backspace)**: refused (guard-expired) | gesture backspace | command  | owner editing | support refused | code playground.oversizeProjection | status  | detail coordinate-index-unavailable:aggregateIndexBudgetExceeded | events 3 | dispatched 0 | refused 3 | ownershipRefusals 3 | historyRefusals 0
- **why this shape refuses the gestures**: typing playground.oversizeProjection (coordinate-index-unavailable:aggregateIndexBudgetExceeded) | split playground.oversizeProjection (coordinate-index-unavailable:aggregateIndexBudgetExceeded) | merge playground.oversizeProjection (coordinate-index-unavailable:aggregateIndexBudgetExceeded) | support refused | events 3, dispatched 0, refused 3, ownershipRefusals 3 | the document opened and projected 29780 characters of presented text, so the refusal is the browser layer's coordinate index for this shape, not the document and not the history layer | the engine tool measures the same fixture and reports the engine's own refusal codes there | TD-74 remains open and is not resolved here
- **typing with history enabled**: not measured (the page refused the typing gesture in this shape; see the probe row above)
- **group boundary (type + close + publish)**: not measured (the page refused the typing gesture in this shape; see the probe row above)
- **formatting through the control**: not measured (the page refused the typing gesture in this shape, so no owned selection could be made for the mark)
- **paragraph split (Enter)**: not measured (the page refused the Enter gesture in this shape; see the probe rows above)
- **paragraph merge (Backspace)**: not measured (the page refused the Backspace gesture in this shape; see the probe rows above)
- **undo through the toolbar control**: not measured (the page refused the editing gestures in this shape, so the branch holds no entry to restore and the page keeps the control disabled; see the probe rows above)
- **redo through the toolbar control**: not measured (the page refused the editing gestures in this shape, so no group could be created to undo and then redo; see the probe rows above)

## workload formatted stress shape, 4 000 runs — retention to the first binding allowance and beyond

- **groups walked**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **boundaries the page confirmed**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **fresh baseline**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **first binding**: not reached (no undo group could be created in this shape)
- **retention at the binding**: not reached
- **retention after the walk**: not measured
- **groups accepted beyond the binding**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **allowances after every group**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **forward edits accepted past the allowance**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **allowance reached vs record declined vs transaction refused**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)
- **undo and redo after the boundary**: not measured (the page refused the typing gesture in this shape, so no undo group could be created; see the probe rows above)

## workload formatted stress shape, 4 000 runs — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 0 confirmed cycle(s) of 5 attempted | stopped at cycle 1 undo status control-disabled | 0 cycle(s) returned the projection to the shape it started from (text, paragraph count and marked runs)
- **retention before the cycles**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **retention after the cycles**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **restoration accumulated nothing**: not measured (no confirmed restoration was available in this shape)
- **replacing the document of a session that refused every edit**: 1 samples | median 150.08 ms | p95 150.08 ms | min 150.08 ms | max 150.08 ms (evidence only, no threshold) | single successful sample, not a distribution
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":652}
- **replacement reports an original empty history**: yes | nothing has been evicted in this session at all, so there is no lifetime truncation to distinguish the replacement from
- **disposal through the page detach control**: 1 samples | median 47.14 ms | p95 47.14 ms | min 47.14 ms | max 47.14 ms (evidence only, no threshold) | single successful sample, not a distribution | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":30,"projectionGeneration":30,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,"p
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":10000000,"totalJSHeapSize":19300000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"} | an observation of the browser process, distinct from the history layer's retained payload and node accounting above

## a fresh session against the same served assets

- **history state**: {"disposed":false,"state":"unavailable","historyAvailable":false,"authorized":false,"fault":"","faultTruncated":false,"reason":"this session has no activation for a state to restore","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"documentTruncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":706}
- **which shape this is**: this session opened no document, so the state above is the no-activation shape (state unavailable, historyAvailable false) rather than a severed chain, an emptied branch or a disposed session
- **page errors**: none

## Limitations

- Timings are wall-clock durations on one machine on one day. They are evidence, not thresholds, and they
  carry no comparison against the accepted WE-M1.4-P.4.3 figures unless the methodology matches; the P.4.3
  bench measures the engine and browser layers inside one page with its own fixture, so the two are reported
  apart rather than merged.
- The page publishes its report as one string, so a command that republishes an identical envelope writes
  nothing at all. The helpers below never issue two such commands in a row, and a wait is keyed to the kind
  of envelope the control produces rather than to a count of writes.
- A dispatched click on a disabled control does not reach the page's command path, and the keyboard route
  publishes no envelope for a refused restoration: the page expresses that refusal by the disabled control.
  The command-path refusal shape is asserted in the accepted TypeScript history-intent suite, not here.
- Heap figures are reported only where Chromium exposes `performance.memory`, and are labelled as coarse
  observations. The history layer retained payload and node accounting is a separate figure and is never
  presented as process or browser heap.

