# WE-M1.5-D — browser presentation and retention measurement

A live Chromium session against the served Playground. Every figure is an end-to-end presentation cost: the Blazor
round trip, the canonical engine, the browser layer's projection and the DOM update together. No row here is an
engine cost, and the engine tool's rows are not presentation costs; where the instrumentation cannot split the
layers, the row says so beside the figure rather than pretending the split exists.

No row is compared against a duration and nothing in this run fails because a measurement was slow. No machine-
dependent performance threshold is introduced here or in CI. Performance acceptability remains a separate
architectural and product-owner judgement.

Percentiles use the accepted nearest-rank convention, `ceil(p / 100 * n)`. The sample count is printed beside
every distribution. A stage that was never attempted is `not measured`, never zero; a stage whose predicate never
reached its observable end within the guard is reported as such and its duration is still recorded.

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
- **js/browser/index.mjs**: 260213 bytes | sha256 6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d
- **js/playground/index.mjs**: 58870 bytes | sha256 11d3d43dd7dbef445a7d51bd53056e8024d9462dc51ff00075564acbba42d28c
- **allowances**: {"defaults":{"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608},"ceilings":{"maxHistoryUndoGroups":200,"maxHistoryRetainedNodes":131072,"maxHistoryRetainedPayloadBytes":33554432}}
- **samples**: warmup 3 | measured 25 | group walk 55 | guard 30000 ms
- **workloads covered**: sparse prose ~30 000 characters | sparse prose ~60 000 characters | run/mark-heavy prose ~30 000 characters | run/mark-heavy prose ~60 000 characters | formatted stress shape, 4 000 runs

## workload sparse prose ~30 000 characters — loading and first projection

- **fixture**: 30060 characters | 167 paragraphs | 167 runs | 0 marked runs | 39588 source bytes
- **fixture sha256**: 36d3929ce74cba6a52ece055be1da69f7d1a4323da86cecfc073eb27e0aacdfa
- **open through the page control**: 25 samples | median 15.79 ms | p95 21.44 ms | min 4.77 ms | max 22.87 ms (evidence only, no threshold)
- **projection after the open**: 167 paragraph element(s) | 169 model node(s) | 336 projected element(s) | 30060 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}

## workload sparse prose ~30 000 characters — editing and presentation

- **page editing report after the probe keystroke**: {"attached":true,"enabled":true,"suspended":false,"events":1,"dispatched":1,"refused":0,"cancelled":0,"duplicatesSuppressed":0,"ownershipRefusals":0,"compositionRefusals":0,"historyRefusals":0,"historyIntents":0,"mutationsRecovered":0,"idsAuthored":0,"compositionActive":false,"compositionStarts":0,"compositionUpdates":0,"compositionCommits":0,"compositionCancellations":0,"compositionKeysSuppressed":0,"compositionEven | the probe keystroke reached the layer
- **typing with history enabled**: 25 samples | median 18.52 ms | p95 27.74 ms | min 15.08 ms | max 27.75 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 47.29 ms | p95 62.74 ms | min 44.89 ms | max 63.14 ms (evidence only, no threshold)
- **formatting through the control**: 1 samples | median 67.54 ms | p95 67.54 ms | min 67.54 ms | max 67.54 ms (evidence only, no threshold) | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged
- **paragraph split (Enter)**: 1 samples | median 19.25 ms | p95 19.25 ms | min 19.25 ms | max 19.25 ms (evidence only, no threshold) | 167 -> 167 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 19.60 ms | p95 19.60 ms | min 19.60 ms | max 19.60 ms (evidence only, no threshold) | 167 paragraph element(s)
- **undo through the toolbar control**: 1 samples | median 48.90 ms | p95 48.90 ms | min 48.90 ms | max 48.90 ms (evidence only, no threshold)
- **redo through the toolbar control**: 1 samples | median 34.53 ms | p95 34.53 ms | min 34.53 ms | max 34.53 ms (evidence only, no threshold)

## workload sparse prose ~30 000 characters — retention as the branch approaches its limits

- **groups walked**: 55 group(s) (the configured cap; the node allowance was not approached)
- **boundaries the page confirmed**: 55 of 55 step(s) closed a typing group (pendingGroup false)
- **first binding**: group 47: undoGroups 50 of the 50 allowance | retiredGroups 1 | truncated true | retainedNodes 17575 of 32768 | retainedPayloadBytes 2186786 of 8388608
- **retention at the binding**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":52,"unmeasurableSnapshots":0,"retainedNodes":17575,"retainedPayloadBytes":2186786,"retiredGroups":1,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17238,"retainedPayloadBytes":2145162,"retiredGroups":9,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **editing beyond the boundary**: 9 further group(s) accepted after the binding
- **forward edits accepted past the allowance**: yes | all 55 typed character(s) landed; no allowance refused a valid forward edit
- **within the reviewed allowances**: yes

## workload sparse prose ~30 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 cycle(s)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17238,"retainedPayloadBytes":2145162,"retiredGroups":9,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":50,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":50,"uniqueSnapshots":51,"unmeasurableSnapshots":0,"retainedNodes":17238,"retainedPayloadBytes":2145162,"retiredGroups":9,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **restoration accumulated nothing**: yes
- **replacing the document of a session that accepted edits**: 1 samples | median 47.09 ms | p95 47.09 ms | min 47.09 ms | max 47.09 ms (evidence only, no threshold)
- **retention after the replacement**: {"disposed":false,"state":"trimmed","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":9,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":true,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":620}
- **disposal through the page detach control**: 1 samples | median 30.83 ms | p95 30.83 ms | min 30.83 ms | max 30.83 ms (evidence only, no threshold) | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":151,"projectionGeneration":151,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":86400000,"totalJSHeapSize":131000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"}

## workload sparse prose ~60 000 characters — loading and first projection

- **fixture**: 60120 characters | 334 paragraphs | 334 runs | 0 marked runs | 79167 source bytes
- **fixture sha256**: 70dbe887c9cb9120725e3b0f0ae0e83006382b399960529c684f8e52f671ab04
- **open through the page control**: 25 samples | median 28.75 ms | p95 34.93 ms | min 24.43 ms | max 35.92 ms (evidence only, no threshold)
- **projection after the open**: 334 paragraph element(s) | 336 model node(s) | 670 projected element(s) | 60120 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}

## workload sparse prose ~60 000 characters — editing and presentation

- **page editing report after the probe keystroke**: {"attached":true,"enabled":true,"suspended":false,"events":1,"dispatched":1,"refused":0,"cancelled":0,"duplicatesSuppressed":0,"ownershipRefusals":0,"compositionRefusals":0,"historyRefusals":0,"historyIntents":0,"mutationsRecovered":0,"idsAuthored":0,"compositionActive":false,"compositionStarts":0,"compositionUpdates":0,"compositionCommits":0,"compositionCancellations":0,"compositionKeysSuppressed":0,"compositionEven | the probe keystroke reached the layer
- **typing with history enabled**: 25 samples | median 31.92 ms | p95 40.39 ms | min 30.16 ms | max 42.87 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 62.71 ms | p95 63.35 ms | min 60.81 ms | max 64.62 ms (evidence only, no threshold)
- **formatting through the control**: 1 samples | median 70.96 ms | p95 70.96 ms | min 70.96 ms | max 70.96 ms (evidence only, no threshold) | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged
- **paragraph split (Enter)**: 1 samples | median 35.80 ms | p95 35.80 ms | min 35.80 ms | max 35.80 ms (evidence only, no threshold) | 334 -> 334 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 39.28 ms | p95 39.28 ms | min 39.28 ms | max 39.28 ms (evidence only, no threshold) | 334 paragraph element(s)
- **undo through the toolbar control**: 1 samples | median 80.27 ms | p95 80.27 ms | min 80.27 ms | max 80.27 ms (evidence only, no threshold)
- **redo through the toolbar control**: 1 samples | median 31.68 ms | p95 31.68 ms | min 31.68 ms | max 31.68 ms (evidence only, no threshold)

## workload sparse prose ~60 000 characters — retention as the branch approaches its limits

- **groups walked**: 38 group(s) | the retained branch reached 29565 of the 32768 node allowance
- **boundaries the page confirmed**: 38 of 38 step(s) closed a typing group (pendingGroup false)
- **first binding**: not reached
- **retention at the binding**: not reached
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":42,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":93,"uniqueSnapshots":44,"unmeasurableSnapshots":0,"retainedNodes":29565,"retainedPayloadBytes":3694385,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **editing beyond the boundary**: not applicable (no allowance bound during this walk)
- **forward edits accepted past the allowance**: yes | all 38 typed character(s) landed; no allowance refused a valid forward edit
- **within the reviewed allowances**: yes

## workload sparse prose ~60 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 cycle(s)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":42,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":93,"uniqueSnapshots":44,"unmeasurableSnapshots":0,"retainedNodes":29565,"retainedPayloadBytes":3694385,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":42,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":93,"uniqueSnapshots":44,"unmeasurableSnapshots":0,"retainedNodes":29565,"retainedPayloadBytes":3694385,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **restoration accumulated nothing**: yes
- **replacing the document of a session that accepted edits**: 1 samples | median 47.14 ms | p95 47.14 ms | min 47.14 ms | max 47.14 ms (evidence only, no threshold)
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **disposal through the page detach control**: 1 samples | median 31.93 ms | p95 31.93 ms | min 31.93 ms | max 31.93 ms (evidence only, no threshold) | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":134,"projectionGeneration":134,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":103000000,"totalJSHeapSize":157000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"}

## workload run/mark-heavy prose ~30 000 characters — loading and first projection

- **fixture**: 30184 characters | 154 paragraphs | 616 runs | 616 marked runs | 54987 source bytes
- **fixture sha256**: da98d9f57767bacada4eecd249e3aa719de260d17e5f3f4e409c9b3d9faee2d2
- **open through the page control**: 25 samples | median 24.46 ms | p95 30.13 ms | min 15.57 ms | max 34.05 ms (evidence only, no threshold)
- **projection after the open**: 154 paragraph element(s) | 156 model node(s) | 772 projected element(s) | 30184 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}

## workload run/mark-heavy prose ~30 000 characters — editing and presentation

- **page editing report after the probe keystroke**: {"attached":true,"enabled":true,"suspended":false,"events":1,"dispatched":1,"refused":0,"cancelled":0,"duplicatesSuppressed":0,"ownershipRefusals":0,"compositionRefusals":0,"historyRefusals":0,"historyIntents":0,"mutationsRecovered":0,"idsAuthored":0,"compositionActive":false,"compositionStarts":0,"compositionUpdates":0,"compositionCommits":0,"compositionCancellations":0,"compositionKeysSuppressed":0,"compositionEven | the probe keystroke reached the layer
- **typing with history enabled**: 25 samples | median 30.30 ms | p95 32.65 ms | min 29.42 ms | max 50.67 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 62.96 ms | p95 78.45 ms | min 59.83 ms | max 78.60 ms (evidence only, no threshold)
- **formatting through the control**: 1 samples | median 68.38 ms | p95 68.38 ms | min 68.38 ms | max 68.38 ms (evidence only, no threshold) | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged
- **paragraph split (Enter)**: 1 samples | median 31.18 ms | p95 31.18 ms | min 31.18 ms | max 31.18 ms (evidence only, no threshold) | 154 -> 154 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 35.61 ms | p95 35.61 ms | min 35.61 ms | max 35.61 ms (evidence only, no threshold) | 154 paragraph element(s)
- **undo through the toolbar control**: 1 samples | median 73.53 ms | p95 73.53 ms | min 73.53 ms | max 73.53 ms (evidence only, no threshold)
- **redo through the toolbar control**: 1 samples | median 38.01 ms | p95 38.01 ms | min 38.01 ms | max 38.01 ms (evidence only, no threshold)

## workload run/mark-heavy prose ~30 000 characters — retention as the branch approaches its limits

- **groups walked**: 16 group(s) | the retained branch reached 30471 of the 32768 node allowance
- **boundaries the page confirmed**: 16 of 16 step(s) closed a typing group (pendingGroup false)
- **first binding**: not reached
- **retention at the binding**: not reached
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":20,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":71,"uniqueSnapshots":22,"unmeasurableSnapshots":0,"retainedNodes":30471,"retainedPayloadBytes":1520810,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **editing beyond the boundary**: not applicable (no allowance bound during this walk)
- **forward edits accepted past the allowance**: yes | all 16 typed character(s) landed; no allowance refused a valid forward edit
- **within the reviewed allowances**: yes

## workload run/mark-heavy prose ~30 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 cycle(s)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":20,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":71,"uniqueSnapshots":22,"unmeasurableSnapshots":0,"retainedNodes":30471,"retainedPayloadBytes":1520810,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":20,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":71,"uniqueSnapshots":22,"unmeasurableSnapshots":0,"retainedNodes":30471,"retainedPayloadBytes":1520810,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":635}
- **restoration accumulated nothing**: yes
- **replacing the document of a session that accepted edits**: 1 samples | median 53.27 ms | p95 53.27 ms | min 53.27 ms | max 53.27 ms (evidence only, no threshold)
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **disposal through the page detach control**: 1 samples | median 29.70 ms | p95 29.70 ms | min 29.70 ms | max 29.70 ms (evidence only, no threshold) | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":112,"projectionGeneration":112,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":10000000,"totalJSHeapSize":109000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"}

## workload run/mark-heavy prose ~60 000 characters — loading and first projection

- **fixture**: 60172 characters | 307 paragraphs | 1228 runs | 1228 marked runs | 109608 source bytes
- **fixture sha256**: 069dc1ce1b91310a22182576ca3e3d788f5a72409a48d8889c22ec6f6f268680
- **open through the page control**: 25 samples | median 44.66 ms | p95 54.60 ms | min 40.18 ms | max 56.92 ms (evidence only, no threshold)
- **projection after the open**: 307 paragraph element(s) | 309 model node(s) | 1537 projected element(s) | 60172 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}

## workload run/mark-heavy prose ~60 000 characters — editing and presentation

- **page editing report after the probe keystroke**: {"attached":true,"enabled":true,"suspended":false,"events":1,"dispatched":1,"refused":0,"cancelled":0,"duplicatesSuppressed":0,"ownershipRefusals":0,"compositionRefusals":0,"historyRefusals":0,"historyIntents":0,"mutationsRecovered":0,"idsAuthored":0,"compositionActive":false,"compositionStarts":0,"compositionUpdates":0,"compositionCommits":0,"compositionCancellations":0,"compositionKeysSuppressed":0,"compositionEven | the probe keystroke reached the layer
- **typing with history enabled**: 25 samples | median 56.50 ms | p95 89.51 ms | min 53.27 ms | max 90.51 ms (evidence only, no threshold) | focus DIV.we-flow
- **group boundary (type + close + publish)**: 25 samples | median 93.48 ms | p95 109.69 ms | min 78.05 ms | max 109.70 ms (evidence only, no threshold)
- **formatting through the control**: 1 samples | median 99.44 ms | p95 99.44 ms | min 99.44 ms | max 99.44 ms (evidence only, no threshold) | the page reports {"ok":true,"mark":"italic","action":"setMarks","state":"not-applied","code":null,"detail":"","detailTruncated":false,"status":"applied","canonicalAdvanced":true,"engineCode":"","commandsApplied":1,"mappingSteps":1,"selec | a mark leaves the projection text unchanged
- **paragraph split (Enter)**: 1 samples | median 79.56 ms | p95 79.56 ms | min 79.56 ms | max 79.56 ms (evidence only, no threshold) | 307 -> 307 paragraph element(s) | focus DIV.we-flow
- **paragraph merge (Backspace)**: 1 samples | median 81.53 ms | p95 81.53 ms | min 81.53 ms | max 81.53 ms (evidence only, no threshold) | 307 paragraph element(s)
- **undo through the toolbar control**: 1 samples | median 98.74 ms | p95 98.74 ms | min 98.74 ms | max 98.74 ms (evidence only, no threshold)
- **redo through the toolbar control**: 1 samples | median 39.36 ms | p95 39.36 ms | min 39.36 ms | max 39.36 ms (evidence only, no threshold)

## workload run/mark-heavy prose ~60 000 characters — retention as the branch approaches its limits

- **groups walked**: 5 group(s) | the retained branch reached 30383 of the 32768 node allowance
- **boundaries the page confirmed**: 5 of 5 step(s) closed a typing group (pendingGroup false)
- **first binding**: not reached
- **retention at the binding**: not reached
- **retention after the walk**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":9,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":60,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30383,"retainedPayloadBytes":1516025,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **editing beyond the boundary**: not applicable (no allowance bound during this walk)
- **forward edits accepted past the allowance**: yes | all 5 typed character(s) landed; no allowance refused a valid forward edit
- **within the reviewed allowances**: yes

## workload run/mark-heavy prose ~60 000 characters — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 5 cycle(s)
- **retention before the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":9,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":60,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30383,"retainedPayloadBytes":1516025,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **retention after the cycles**: {"disposed":false,"state":"available","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":9,"redoGroups":0,"undoAvailable":true,"redoAvailable":false,"pendingGroup":false,"entries":60,"uniqueSnapshots":11,"unmeasurableSnapshots":0,"retainedNodes":30383,"retainedPayloadBytes":1516025,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":634}
- **restoration accumulated nothing**: yes
- **replacing the document of a session that accepted edits**: 1 samples | median 44.72 ms | p95 44.72 ms | min 44.72 ms | max 44.72 ms (evidence only, no threshold)
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **disposal through the page detach control**: 1 samples | median 30.92 ms | p95 30.92 ms | min 30.92 ms | max 30.92 ms (evidence only, no threshold) | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":101,"projectionGeneration":101,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":10600000,"totalJSHeapSize":123000000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"}

## workload formatted stress shape, 4 000 runs — loading and first projection

- **fixture**: 29780 characters | 1 paragraphs | 4000 runs | 2000 marked runs | 111942 source bytes
- **fixture sha256**: 5176da06e8726712faef83714e04b5a7b655a4df989702cb7dd3acae9dc30779
- **open through the page control**: 25 samples | median 66.00 ms | p95 94.58 ms | min 48.44 ms | max 95.16 ms (evidence only, no threshold)
- **projection after the open**: 1 paragraph element(s) | 3 model node(s) | 4003 projected element(s) | 29780 characters of presented text
- **first history state**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}

## workload formatted stress shape, 4 000 runs — editing and presentation

- **page editing report after the probe keystroke**: {"attached":true,"enabled":true,"suspended":false,"events":1,"dispatched":0,"refused":1,"cancelled":0,"duplicatesSuppressed":0,"ownershipRefusals":1,"compositionRefusals":0,"historyRefusals":0,"historyIntents":0,"mutationsRecovered":0,"idsAuthored":0,"compositionActive":false,"compositionStarts":0,"compositionUpdates":0,"compositionCommits":0,"compositionCancellations":0,"compositionKeysSuppressed":0,"compositionEven | the probe keystroke was refused by the layer
- **typing with history enabled**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **group boundary (type + close + publish)**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **formatting through the control**: not measured (the page refused keyboard editing in this shape, so no owned selection could be made for the mark)
- **paragraph split (Enter)**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **paragraph merge (Backspace)**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **undo through the toolbar control**: not measured (the page disabled its own Undo control at this point)
- **redo through the toolbar control**: not measured (the page disabled its own Redo control at this point)

## workload formatted stress shape, 4 000 runs — retention as the branch approaches its limits

- **groups walked**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **boundaries the page confirmed**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **first binding**: not reached (no undo group could be created in this shape)
- **retention at the binding**: not reached
- **retention after the walk**: not measured
- **editing beyond the boundary**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **forward edits accepted past the allowance**: not measured (the page refused keyboard editing in this shape; see the editing report row)
- **within the reviewed allowances**: not measured (the page refused keyboard editing in this shape; see the editing report row)

## workload formatted stress shape, 4 000 runs — restoration cycles, replacement and disposal

- **undo/redo cycles through the controls**: 0 cycle(s)
- **retention before the cycles**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **retention after the cycles**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **restoration accumulated nothing**: not measured (no restoration was available in this shape)
- **replacing the document of a session that refused every edit**: 1 samples | median 60.56 ms | p95 60.56 ms | min 60.56 ms | max 60.56 ms (evidence only, no threshold)
- **retention after the replacement**: {"disposed":false,"state":"at-beginning","historyAvailable":true,"authorized":true,"fault":"","faultTruncated":false,"reason":"","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":626}
- **disposal through the page detach control**: 1 samples | median 32.33 ms | p95 32.33 ms | min 32.33 ms | max 32.33 ms (evidence only, no threshold) | the page reports {"attached":false,"disposed":true,"hasDocument":false,"snapshotGeneration":29,"projectionGeneration":29,"snapshotIdentity":null,"revision":null,"structuralNodes":null,"projectedElements":null,"projectedTextUnits":null,"p
- **history control after the disposal**: still enabled | the page answers the history control with {"kind":"refusal","code":"playground.notAttached","detail":"the Playground is not attached","detailTruncated":false} | no retention record is published for a disposed session
- **heap observation**: {"usedJSHeapSize":10000000,"totalJSHeapSize":23100000,"note":"Chromium exposes this coarsely and quantizes it; it is an observation, not a measurement"}

## a fresh session against the same served assets

- **history state**: {"disposed":false,"state":"unavailable","historyAvailable":false,"authorized":false,"fault":"","faultTruncated":false,"reason":"this session has no activation for a state to restore","reasonTruncated":false,"undoGroups":0,"redoGroups":0,"undoAvailable":false,"redoAvailable":false,"pendingGroup":false,"entries":0,"uniqueSnapshots":0,"unmeasurableSnapshots":0,"retainedNodes":0,"retainedPayloadBytes":0,"retiredGroups":0,"oversizedEntries":0,"zeroNetGroupsRemoved":0,"truncated":false,"maxHistoryUndoGroups":50,"maxHistoryRetainedNodes":32768,"maxHistoryRetainedPayloadBytes":8388608,"responseBytes":680}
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

