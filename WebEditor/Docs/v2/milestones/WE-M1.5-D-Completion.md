# WE-M1.5-D — Final performance, history retention and verification: completion record

**Status:** implemented and CI verified. **Not accepted** — this record submits WE-M1.5-D for architectural review and
claims nothing about WE-M1.5 as a milestone.

**Directive:** WE-M1.5-D, revision 1.0, *approved for implementation*, received against reviewed head
`ef73c29fbfe32fd1efd3c0ca3676f8f968932063` (Linux CI run 201, `52646755514`, independently verified green).
**Accepted WE-M1.5-C-R1 implementation revision:** `0e3c1397339f788c670090d508675ff55f543c89`.

## 1. What this checkpoint is, and what it deliberately is not

WE-M1.5-D is the **final verification and measurement checkpoint** of the WE-M1.5 programme. It closes the amended
verification plan, publishes reproducible performance and retention evidence, and records the milestone's posture. It
implements no feature and optimises nothing.

The CP0 plan proposed a Playground affordance and a single retention tool. The amended architecture — the approved
WE-M1.5-A-R1 sequence — had already been executed by B, B-R1, C and C-R1, so D **reconciles against the delivered
implementation rather than duplicating it**: the toolbar and keyboard affordances, the availability read, the history
authority and the browser session integration are inherited accepted evidence. D's own new surface is the bounded
`history-state` diagnostic, the retention and lifecycle suites, the workload measurement tools and the evidence they
publish.

**Not implemented, by instruction:** hybrid or inverse-transaction history, certification, replay chains, checkpoint
escalation, persistent or collaborative history, word-level undo grouping, DJSON schema changes, incremental projection,
document virtualization, IME corrections, long-paragraph navigation corrections, production editor integration, WE-M1.6
or M2 functionality. **TD-72, TD-73 and TD-74 remain open deferred items and the technical-debt register was not edited.**

## 2. WP0 — formal acceptance of the preceding checkpoints

Recorded first, in a documentation-only commit, through the existing governance process: **commit `bcff19cd1b664cf96fbac5687a678f3353756ee9`**
(the `WE-M1.5-B/R1 and WE-M1.5-C/R1 formal architectural acceptance (appended)` entry in `migration-log-v2.md`, with the
matching `ROADMAP.md` clause). WE-M1.5-B and WE-M1.5-B-R1 including its final consistency closure, and WE-M1.5-C and
WE-M1.5-C-R1 including the final recovery and event-ownership corrections, are **formally accepted**; the eight product-owner
manual acceptance tests are confirmed complete on 2026-12-30, and the **current continuous-typing grouping behaviour is
accepted as-is** — word-level undo is a possible future enhancement, not an outstanding finding, and is neither implemented
nor recorded as debt.

## 3. What D added, and where

| Area | Change | Layer |
|---|---|---|
| Bounded history diagnostic | `historyState()` on the Playground host — one fixed set of scalars, no arrays, no per-entry records | `playground/src/host.ts`, `playground/src/index.ts` (new `history-state` command kind) |
| Page control | a `history-state` command button beside the existing history controls | `WebEditor/Components/PlaygroundPanel.razor` |
| Retention and lifecycle suites | 14 cases over the browser session's own history authority | `browser/tests/m15-d-retention.test.ts`, `browser/tests/m15-d-lifecycle.test.ts` |
| Diagnostics suites | 12 cases over the published envelope | `playground/tests/history-state.test.ts` |
| Chromium diagnostics | 5 cases driven through the served Playground | `e2e/playground/history-diagnostics.spec.ts` |
| Measurement | shared fixture module plus the engine and browser tools | `tools/m1-5-d-fixtures.mjs`, `tools/measure-m1-5-d-workloads.mjs`, `tools/measure-m1-5-d-browser.mjs` |
| Evidence | six committed files | `verification/WE-M1.5-D/` |

No file under `WebEditor/EditorEngine/src/` was modified, and the shared browser layer was not touched either — which is
why its artifact digest is unchanged from the accepted C-R1 figure.

## 4. WP2 — history retention verification

The three reviewed allowances are **verified unchanged, not re-tuned**: `maxHistoryUndoGroups` 50 / ceiling 200,
`maxHistoryRetainedNodes` 32 768 / ceiling 131 072, `maxHistoryRetainedPayloadBytes` 8 MiB / ceiling 32 MiB. No value
was edited in this checkpoint, and no artificial document-size limit was introduced.

Retention is verified through the **complete session lifecycle** at two levels: the deterministic session-level suites
(`V-D-R-01…V-D-R-12`) and the live Chromium retention walk inside the measurement tool.

| Item | What it pins down | Where |
|---|---|---|
| **V-D-R-01** | 60 separate editing groups at the **default** allowances evict oldest-first, and **no forward edit is refused** | `m15-d-retention.test.ts` |
| **V-D-R-02** | a tightened group allowance still evicts oldest-first and the survivors are the newest groups | `m15-d-retention.test.ts` |
| **V-D-R-03** | an allowance smaller than the document still never refuses a forward edit — the charging rule, not a clamp | `m15-d-retention.test.ts` |
| **V-D-R-04** | continuous typing holds one open group; a caret boundary closes it and the next keystroke opens another | `m15-d-retention.test.ts` |
| **V-D-R-05** | a coalesced group costs one retained snapshot where the same 20 edits as separate groups cost one per entry | `m15-d-retention.test.ts` |
| **V-D-R-06** | an entry that cannot be retained is **reported** through `oversizedEntries`, and the forward edit still stands | `m15-d-retention.test.ts` |
| **V-D-R-07** | a truncated history still restores, and the truncation is visible in the same read | `m15-d-retention.test.ts` |
| **V-D-R-08** | repeated undo/redo cycles leave the retained charges **exactly** where they were | `m15-d-lifecycle.test.ts` |
| **V-D-R-09** | restoring past the retained branch is reported as an empty branch, not as a failure | `m15-d-lifecycle.test.ts` |
| **V-D-R-10** | a new edit after an undo discards the redo branch and the states it held | `m15-d-lifecycle.test.ts` |
| **V-D-R-11** | replacing the document empties both branches and charges nothing for the states it dropped; a replacement after a truncation **clears the fault** rather than carrying it for the session | `m15-d-lifecycle.test.ts` |
| **V-D-R-12** | a disposed session reports its history as disposed and refuses a restoration without touching anything; two sessions in one page keep independent branches, allowances and disposals; a browser session publishes the count and never lets a retained charge read as an absence | `m15-d-lifecycle.test.ts` |

**Determinism, not end-of-scenario counting.** Every case re-reads the retention invariants **after each relevant
operation** — group count, entry count, unique snapshot count, retained node total and retained payload bytes after every
accepted edit, every eviction, every restoration and every disposal — and each read is checked against the allowance it is
approaching. The measurement tools repeat the same discipline: the 60-group engine scenarios report
**`allowance violations | 0 of 60`** and name the **first binding allowance** with its headroom.

**Two rules the evidence exists to prove, not to assume.**

* **A limit never refuses a valid forward edit.** Forward edits and refusals are counted separately in every shape:
  `forward edits refused | 0 of 60` in all five engine workloads, and in the browser walk
  `all 55 typed character(s) landed; no allowance refused a valid forward edit`.
* **An unmeasurable snapshot is not zero cost.** A snapshot whose canonical payload cannot be measured is reported through
  `unmeasurableSnapshots` and is **not** added to `retainedPayloadBytes` as a zero, so a reader cannot mistake an unmeasured
  entry for a free one.

## 5. WP3 — history diagnostics and availability

**AC-D-1, AC-D-2, V-D-01 and V-D-02 are complete under the amended contract**, using the accepted outcome vocabulary and
truncation flags. **No superseded CP0 refusal code was revived.**

The published diagnostic distinguishes all six states the amended contract defines:

| State | Published shape |
|---|---|
| Available history | `state: available`, `historyAvailable: true`, `undoAvailable` / `redoAvailable` per cursor position |
| Empty history at the original beginning | `state: at-beginning`, `historyAvailable: true`, `undoAvailable: false`, `reason: history.noUndo` |
| Empty history after truncation | `state: at-beginning` with `reasonTruncated: true` and `truncated: true`, `retiredGroups` beside it — as of **WE-M1.5-D-R1** this rung is read from `documentTruncated`, so it means *this document* was evicted rather than *this session's chain* was (F-D03) |
| Unavailable or severed history | `state: unavailable`, `historyAvailable: false`, `reason: this session has no activation for a state to restore` |
| Temporarily unauthorized restoration | `authorized: false` while the history remains available — authorization and availability stay distinct fields |
| Disposed session | `disposed: true`, no retention record published at all, and the control answers `playground.notAttached` |

**The bounded retention summary** is one envelope of scalars: undo and redo group counts, entry count, unique retained
snapshots, retained structural nodes, retained canonical payload bytes, retired groups, oversized entries, unmeasurable
snapshots, zero-net groups removed, truncation state (`truncated` for the session's lifetime and, from **WE-M1.5-D-R1**, `documentTruncated` for the document being read), the three effective allowances, `disposed`, `state`, `historyAvailable`,
`authorized`, `fault`/`reason` with their `…Truncated` flags, `undoAvailable`, `redoAvailable`, `pendingGroup`, and
`responseBytes`.

**The diagnostics cannot become a history.** The envelope is a fixed set of scalars — no arrays, no per-entry records, no
identifiers — and its own size is published (`responseBytes` 626–680 bytes across every state and every history size). The
Chromium case asserts the same key set at an empty history, at a mid-sized history and at a **truncated** history, so the
diagnostic cannot grow with the history it describes. This is the inherited **AD-P07** prohibition applied to D's own surface.

**Reading of "prefer the existing diagnostics envelope":** the Playground's existing single command-and-envelope report slot,
extended with one new `history-state` command. **No separate history panel and no toolbar redesign** was introduced.

## 6. WP4 — performance workload matrix

The product-owner practical target is **ten to twenty letter-size pages**. The five established reproducible workloads were
reused through one shared fixture module, and the counts below are **what the fixtures actually produce** — none is represented
as an exact physical page count.

| Workload | Characters | Paragraphs | Runs | Marked runs | Source bytes | Canonical bytes | Structural nodes | SHA-256 |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| sparse prose ~30 000 | 30 060 | 167 | 167 | 0 | 39 588 | 41 926 | 336 | `36d3929ce74cba6a52ece055be1da69f7d1a4323da86cecfc073eb27e0aacdfa` |
| sparse prose ~60 000 | 60 120 | 334 | 334 | 0 | 79 167 | 83 843 | 670 | `70dbe887c9cb9120725e3b0f0ae0e83006382b399960529c684f8e52f671ab04` |
| run/mark-heavy ~30 000 | 30 184 | 154 | 616 | 616 | 54 987 | 69 155 | 1 388 | `da98d9f57767bacada4eecd249e3aa719de260d17e5f3f4e409c9b3d9faee2d2` |
| run/mark-heavy ~60 000 | 60 172 | 307 | 1 228 | 1 228 | 109 608 | 137 852 | 2 765 | `069dc1ce1b91310a22182576ca3e3d788f5a72409a48d8889c22ec6f6f268680` |
| formatted stress shape, 4 000 runs | 29 780 | 1 | 4 000 | 2 000 | 111 942 | 185 942 | 6 003 | `5176da06e8726712faef83714e04b5a7b655a4df989702cb7dd3acae9dc30779` |

**The two halves are kept apart, and the split is stated beside every figure.**

* `tools/measure-m1-5-d-workloads.mjs` measures the **canonical engine and the history layer only**: the transaction row is
  the engine's own work, the recording row is the history layer's work on that transaction, and the restoration rows are the
  history layer returning a state the engine then publishes. No engine row may be read as a projection cost.
* `tools/measure-m1-5-d-browser.mjs` measures **end-to-end presentation** in a live Chromium session against the served
  Playground: the Blazor round trip, the engine, the browser layer's projection and the DOM update together. No browser row
  is an engine cost, and **unrelated projection cost is not attributed to the history layer**.

Stages measured in each applicable workload: document loading and initial projection; normal typing with history enabled;
group-boundary creation; formatting; paragraph splitting and merging; undo and redo restoration; end-to-end projection
presentation; and retention as the branch approaches its limits. Sampled rows carry **median, p95, min and max** with the
sample count printed beside every distribution (accepted nearest-rank convention `ceil(p / 100 * n)`), warmup 3 / measured
25. A stage the page can only be driven through once — formatting, paragraph split and merge, document replacement, disposal —
is printed as **one successful sample, not a distribution** rather than dressed up as a distribution of one.

**The figures below are the committed evidence's current run**, regenerated under **WE-M1.5-D-R1** so that every distribution
is built only from operations confirmed by their own outcome proof (F-D01). The D run's own rows are in that checkpoint's
delivery; where the two differ it is because the earlier row counted refusals and empty-history answers inside the distribution,
or because the same fixture was measured on a differently loaded machine — which is exactly why no figure here carries a threshold.

Representative figures, evidence only and with no threshold attached:

| Stage | Engine (sparse ~30 000) | Browser (sparse ~30 000) |
|---|---:|---:|
| load + initial snapshot | median 16.06 ms, p95 20.10 ms | open through the page control: median 58.54 ms, p95 70.63 ms |
| typing, history on | median 27.78 ms (transaction 22.32 ms, recording 4.59 ms) | median 68.72 ms, p95 79.97 ms |
| group boundary | median 36.03 ms, p95 50.24 ms | median 119.93 ms, p95 137.28 ms |
| formatting (`setMarks`) | median 39.37 ms, p95 59.43 ms | single successful sample 126.26 ms |
| split / merge | median 49.72 ms / 43.01 ms | single successful samples 69.17 ms / 84.37 ms |
| undo / redo restoration | undo median 26.15 ms, redo median 25.01 ms — **25 attempted, 25 restored, other outcomes none** | toolbar Undo median 140.81 ms, Redo median 142.96 ms, every confirmed restoration advancing the snapshot and projection generations |

**Comparison with the accepted WE-M1.4-P.4.3 evidence is reported apart, not merged.** The methodology matches in convention
— same percentile rule, same no-threshold discipline, same served-asset digest proof before measuring — but not in fixture or
instrumentation, so the two records are cited side by side and no figure from one is presented as a figure from the other.

## 7. WP5 — extended editing and memory behaviour

Each workload is driven through **60 separate editing groups** — past the first binding allowance in every shape — and then
through continued editing beyond that boundary, repeated undo/redo cycles over the retained branch, replacement of the edited
document, and disposal of the edited session. Three independent sessions are held at once and one is released.

| Workload | First binding allowance | Undo groups retained | Unique snapshots | Retained nodes | Retained payload | Retired groups | Truncated |
|---|---|---|---:|---:|---:|---:|---|
| sparse prose ~30 000 | edit 51 (50-group allowance, 0.0 % headroom) | 50 | 51 | 17 136 | 2 140 011 B | 10 | yes |
| sparse prose ~60 000 | edit 48 (32 768-node allowance, 1.9 %) | 47 | 48 | 32 160 | 4 026 216 B | 13 | yes |
| run/mark-heavy ~30 000 | edit 23 (32 768-node allowance, 3.0 %) | 22 | 23 | 31 786 | 1 588 104 B | 38 | yes |
| run/mark-heavy ~60 000 | edit 11 (32 768-node allowance, 7.3 %) | 10 | 11 | 30 349 | 1 515 261 B | 50 | yes |
| formatted stress shape | edit 5 (32 768-node allowance, 8.4 %) | 4 | 5 | 30 015 | 930 000 B | 56 | yes |

**Repeated restoration does not accumulate retained states.** In every workload the charge before and after the restoration
cycles — **500, 470, 220, 100 and 40** operations across the five shapes — is **identical** (`charge unchanged | true`); replacement
leaves `0` groups, `0` entries, `0` snapshots and `0`
bytes with the next undo reported `no-entry`; disposal takes the charge to zero (`retention zeroed | true`) with the post-disposal
undo reported `disposed`; and releasing one of three sessions leaves the survivors' charges unchanged.

**Heap: measured where the environment supports it, and kept separate from the accounting.** The engine tool's heap
corroboration rows were taken with `node --expose-gc` (`heapMeasured: yes`), and the browser tool reports Chromium's
`performance.memory` as a coarse observation. Both are labelled, and neither is presented as the retained accounting:

| Workload | `heapUsed` delta over 60 published snapshots | Published accounting for the same session |
|---|---:|---:|
| sparse prose ~30 000 | 47 841 352 B | 2 140 011 payload bytes, 17 136 nodes |
| sparse prose ~60 000 | 89 864 424 B | 4 026 216 payload bytes, 32 160 nodes |
| run/mark-heavy ~30 000 | 55 078 376 B | 1 588 104 payload bytes, 31 786 nodes |
| run/mark-heavy ~60 000 | 52 373 296 B | 1 515 261 payload bytes, 30 349 nodes |
| formatted stress shape | 43 776 480 B | 930 000 payload bytes, 30 015 nodes |

Chromium's `usedJSHeapSize` was recorded as an observation (`76 600 000` of `131 000 000` total, quantized) and is explicitly
**not** a per-session figure. **No actual heap consumption is inferred from canonical payload size**, and where a figure could
not be obtained it is reported `not measured` rather than zero.

## 8. WP6 — reproducible measurement evidence

**Reproduction (Windows `win32 x64`, Node v26.14.0, Chromium 159.0.8154.6):**

```
npm run build
node tools/measure-m1-5-d-workloads.mjs
node --expose-gc tools/measure-m1-5-d-workloads.mjs   # adds the heap corroboration rows
node tools/measure-m1-5-d-browser.mjs
```

`M15D_WARMUP`, `M15D_MEASURED`, `M15D_GROUPS` and `M15D_D_OUT` change the sample counts, the editing length and the output
path. Both tools follow the accepted **TD-71** host lifecycle rules: publish the artifacts they built, bind a port they own,
refuse an occupied port rather than borrowing or terminating another host, **prove each served asset's SHA-256 against the
artifact on disk before measuring**, and stop only the process tree they started. The browser tool reuses the accepted fixture
and verification infrastructure through `tools/m1-5-d-fixtures.mjs`.

**Run stamps.** Engine run `2026-12-31T19:27:59.628Z`, 3 warmup / 25 measured samples, 60 editing groups, 65 scenarios,
heap corroboration taken with `--expose-gc`. Browser run `2026-12-31T19:15:49.414Z`, 3 warmup / 25 measured samples, a
70-group retention walk (the 50-group allowance plus 20 groups past the first binding), 30 000 ms stage guard, 10 000 ms
probe guard, host on port 5199. Both stamps are the **WE-M1.5-D-R1** regeneration of this evidence; the D run's own stamps
were `2026-12-31T10:27:54.551Z` and `2026-12-31T10:12:33.590Z`.

**Served assets proved in the browser run:** engine 424 678 B `fcf8b97c…`; browser 260 723 B `3b329933…`; Playground 58 921 B
`1b85c096…`. **Effective allowances** are published in both reports, defaults and ceilings, with the note that the run changes
none of them.

**Committed evidence, all outside `WebEditor/`** (the accepted placement rule, because `WebEditor/WebEditor.csproj` keeps
default compile items enabled; `verification/**` is LF-pinned by `.gitattributes`, so the digests below are the committed
bytes):

| File | Bytes | SHA-256 |
|---|---:|---|
| `verification/WE-M1.5-D/workloads.json` | 506 864 | `e5b5974998a40a83939e6d253baf29e435fbfaf5d096cb86adfe716a7a35d13b` |
| `verification/WE-M1.5-D/workloads.md` | 34 343 | `46e081244e21c3a377ca4ca509a3e4509340533feab49c12a2cbf1b19eeb9ec2` |
| `verification/WE-M1.5-D/workloads-manifest.json` | 589 | `1d3ba19a4da99411641d4c89f7e44b026a64fa54845ba9f02c57fe3a94c2b395` |
| `verification/WE-M1.5-D/browser.json` | 72 053 | `327ff3b8c42041bcc4706b62f2f1c9e42d6f6f54c4093ea9ec8fe40f9b8c8bac` |
| `verification/WE-M1.5-D/browser.md` | 57 767 | `b0df185f7ae9d4340f4f6b52a5f4bbce97a03dede603e1523d4faafe0968481a` |
| `verification/WE-M1.5-D/browser-manifest.json` | 526 | `09d40dcee2112d24962a2fbb8aa0a5422a7d3514789585d4c03de5d5648002cb` |

Each report carries its own methodology, fixture identities, limitations and unavailable-measurement notes; the JSON files are
the raw machine-readable results and the manifests record the evidence digests.

## 9. WP7 — verification gates at the delivered head

| Gate | Result |
|---|---|
| Strict typecheck | `tsc -p tsconfig.json` exit **0**, covering `src/`, `browser/`, `playground/` and `e2e/` |
| TypeScript unit suite | **131 files / 3 203 cases pass** — the accepted **128 / 3 177** plus three new files and 26 new cases |
| Playwright smoke tests | exit **0** (engine and live Blazor host) |
| Live Blazor interop | `tools/run-blazor-interop.mjs` exit **0**, engine asset served identical to the bundle built in the same run |
| Chromium Playground suite | **254 passed (3.1 m)** — the accepted **249** plus the 5 new `history-diagnostics.spec.ts` cases; the new file was additionally run at `--repeat-each=5` for **25 passed (1.1 m)** |
| .NET host suite | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` — **`Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130`** (net10.0, 22 s) |
| Default-production isolation | `tools/verify-production-isolation.mjs` exit **0**, every exclusion `ok`, `/playground` not served (**HTTP 404**) |
| Canonical engine bundle | **424 678 bytes** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` — **byte-for-byte unchanged**, **no re-pin**, because no file under `WebEditor/EditorEngine/src/` was modified |
| Shared browser artifact | **260 213 bytes** `6726fc2b7785c71daf4bf87c20437e3400df9b9c933bc04b384f0bd17d54475d` — **unchanged** from the accepted C-R1 figure; the browser layer was not touched |
| Playground artifact | **57 332 → 58 870 bytes** `11d3d43dd7dbef445a7d51bd53056e8024d9462dc51ff00075564acbba42d28c` — the `history-state` command and its handler; development-only |
| Performance thresholds | **none added.** No duration assertion and no machine-dependent figure in CI; **PF-4** and **F08** hold unchanged |
| Linux CI | see §13 — green on the first attempt at the delivered head |

**No inherited assertion, admission policy or resource bound was weakened to obtain a green run.** The inherited WE-M1.4,
WE-M1.4-P, WE-M1.5-A, WE-M1.5-A-R1, WE-M1.5-B, WE-M1.5-B-R1 and WE-M1.5-C suites pass unmodified.

The artifact identities above are the ones at **WE-M1.5-D's** delivered head. **WE-M1.5-D-R1** changes the shared browser
artifact and the Playground artifact (its F-D03 diagnostic correction) and records the new identities in its own gate table.

## 10. Acceptance-criteria traceability matrix

| Criterion | Where it is proved | What the evidence shows |
|---|---|---|
| **AC-D-1** | `playground/tests/history-state.test.ts` (6-state describe, **V-D-01**), `e2e/playground/history-diagnostics.spec.ts` cases 1–4, inherited `e2e/playground/history.spec.ts` toolbar and keyboard cases | The six states are read from the page's **own published state**, not from the DOM; a refusal is published as a refusal and a disabled control is never read as success |
| **AC-D-2** | `playground/tests/history-state.test.ts` (bounded-envelope describe, **V-D-02**), `history-diagnostics.spec.ts` case 5 | The same fixed scalar key set at an empty, a mid-sized and a truncated history; `responseBytes` 626–680 B regardless of history size |
| **AC-D-3** | **Inherited accepted evidence** — WE-M1.5-C's 16 real-Chromium workflows in `history.spec.ts` (type, undo in one press, redo, format, undo the format, split, undo the split), plus the browser tool's undo/redo cycles through the controls | Reused rather than duplicated, per WP7; the scripted sequence is already accepted at C and re-runs green inside the 254 |
| **AC-D-4** | `tools/m1-5-d-workloads…`/`tools/m1-5-d-browser.mjs` and the six files under `verification/WE-M1.5-D/` | Reproduction commands, environment, fixture identities, served-asset digests, allowances, sample counts, distributions and limitations are all in the committed reports; **no timing threshold anywhere** |
| **AC-D-5** | `tools/run-playground.mjs` at the delivered head | **254 passed** — every inherited case passes; the count moves 249 → 254 by **addition** of the new file, with no inherited case changed or reinterpreted |
| **V-D-01** | `history-state.test.ts`, `history-diagnostics.spec.ts` cases 1–4 | Availability states reported distinctly from the published state; `no-change` and refusals never rendered as success |
| **V-D-02** | `history-state.test.ts`, `history-diagnostics.spec.ts` case 5 | Diagnostics bounded by the reviewed allowances and unable to become a history themselves |
| **V-D-03** | Inherited `history.spec.ts` (accepted at WE-M1.5-C) + the browser tool's restoration rows | End-to-end user sequence asserted with canonical bytes and selection at every step — **not re-authored here** |
| **V-D-04** | `verification/WE-M1.5-D/` (six files, byte counts and SHA-256 above) | Committed tool output published **outside** `WebEditor/`, with served-asset digests proved before measuring |
| **V-D-05** | `tools/run-playground.mjs` | Inherited Playground suite not regressed; the inherited failure set is unchanged (empty) |
| **V-D-R-01…V-D-R-12** | `browser/tests/m15-d-retention.test.ts`, `browser/tests/m15-d-lifecycle.test.ts` | The WP2 retention and lifecycle requirements, item by item, as recorded at §4 |

## 11. What the measurements found

Three findings are material and are recorded as evidence with a recommendation, **not** corrected here.

1. **The allowances bound the accounting, not the heap.** Over 60 published snapshots the Node `heapUsed` delta is **22–47×
   the published retained payload figure** (sparse ~30 000: 47 835 392 B of heap against 2 140 011 B of retained payload and
   17 136 retained nodes). The retained-payload and retained-node allowances are therefore an **accounting** bound on the
   history layer's own bookkeeping; they do not, and are not claimed to, bound process or browser heap. Any future claim that
   history memory is bounded in the browser must be made against a heap measurement, not against `retainedPayloadBytes`.
2. **The node allowance binds well below the group allowance in formatting-heavy documents.** At the accepted defaults the
   first binding allowance is edit 51 (the 50-group allowance) for sparse prose at ~30 000 characters, but edit 48, 23, 11 and
   **5** for the other four shapes — so the practically reachable undo depth is **47, 22, 10 and 4 groups** respectively, not
   50. The live Chromium walk reaches the same conclusions and goes further: it now walks **70, 68, 43 and 31** groups in the
   four editable shapes, the first allowance binding at group **51, 48, 23 and 11**, with **0** groups outside the allowances
   after every step and undo and redo both `restored` after the boundary. (The earlier, shorter walk — 5 and 16 groups — was
   cut short by a 90 %-of-allowance stopping condition that **WE-M1.5-D-R1** removed as finding **F-D02**.) This is the shape
   **TD-73**
   describes, and it is the strongest argument in this record for a separately authorized retention correction — a snapshot-per-
   group charge scales with the document's node count, so a formatting-heavy document exhausts the node allowance in a handful
   of edits. **No allowance was changed and no retention policy was altered to compensate.**
3. **The 4 000-run formatted stress shape cannot be edited through the browser layer at all.** The document **does** open and
   project (1 paragraph element, 4 003 projected elements, 29 780 characters of presented text), but the browser layer refuses
   every editing gesture in that shape — typing, Enter and Backspace each answer `playground.oversizeProjection` with the detail
   `coordinate-index-unavailable:aggregateIndexBudgetExceeded` and `support: refused` — so no undo group can be created there and
   every browser editing row for it is reported `not measured` rather than zero. Separately, the engine refuses `splitBlock` in
   that shape with its own code, `transaction.budgetExceeded`. This is the deferred **TD-74** area (long-paragraph navigation and
   the coordinate index / transaction budget in a single very long paragraph) and stays open; **WE-M1.5-D-R1** records the refusal
   reason rather than inferring from one gesture that all editing is impossible. The recommendation is a **separately authorized
   correction**, not a change inside WE-M1.5-D.

## 12. Recorded deviations from the CP0 plan

* **D-2 said "entry count, checkpoint count, retained node total, truncation state".** The amended contract has no checkpoints —
  checkpoint escalation is deferred — so the published summary reports **unique retained snapshots** and **unmeasurable
  snapshots** in their place, alongside the group counts, entries, retained nodes, retained payload bytes, retired groups,
  oversized entries, zero-net groups removed and the truncation flags.
* **V-D-01 named four availability states; the amended contract has six.** The delivered evidence distinguishes all six
  (available, empty at the original beginning, empty after truncation, unavailable or severed, temporarily unauthorized,
  disposed) using the accepted outcome vocabulary. No CP0 refusal code was revived.
* **The Chromium case count moves 249 → 254.** "Preserve the accepted baseline" is read as *do not regress*: no inherited case
  was changed, weakened or reinterpreted, and the five additions are recorded here rather than absorbed silently.
* **The new `history-state` command is the reading of "prefer the existing diagnostics envelope"** — the Playground's existing
  command-and-envelope mechanism, not a new panel and not a toolbar redesign.
* **A flake in the new Chromium suite was diagnosed, not papered over.** The first version of `history-diagnostics.spec.ts`
  asserted `pendingGroup === false` immediately after a caret gesture, and it failed intermittently (1 of 14 in a
  `--repeat-each=3` run; 10 of 25 after a first attempted fix). The cause is real and is in the layer, not the test: `pendingGroup`
  is `#openGroup !== null`, and the open group is finalised **lazily** — either when the next accepted transaction arrives or
  when the browser layer calls `closeGroup()` from `caretBoundary('capture'|'navigation')`, which `selection.ts` does only for a
  **browser-authored** `selectionchange` whose capture really moved the caret, or for a keydown navigation that reported `moved`
  (**H-19**: a refused or no-change navigation closes nothing). Reading the flag right after a gesture therefore races with an event
  this layer did not author, and an arrow key can legitimately resolve to no-change — the pre-fix assertion had been passing
  **vacuously** on a stale envelope. The helper now types, moves the caret with a **real pointer click ahead of the caret** (the
  accepted capture path, the same idiom as the accepted `history.spec.ts` case "a caret movement separates undo groups"), and
  proves the boundary through the **published `undoGroups` count** — a boundary that failed to close would coalesce the next
  keystroke and the count would not grow. Green at `--repeat-each=5` (25/25) and inside the full suite (254/254).
* **The Playground's single report slot is a stale-envelope hazard** and is handled explicitly: consecutive same-kind commands
  are separated by an `inspect` envelope, and the measurement tools key waits to envelope **content** plus a MutationObserver
  write counter rather than to a kind alone.

## 13. Delivery record

| Item | Value |
|---|---|
| Reviewed head | `ef73c29fbfe32fd1efd3c0ca3676f8f968932063` (Linux CI run 201, `52646755514`) |
| WP0 acceptance commit | `bcff19cd1b664cf96fbac5687a678f3353756ee9` |
| Implementation commit | `f76f94e464016755234c28cf94e7087ed96f80df` |
| Delivered head | `ae54f4172801244ad8f50604a3acdb82b88e392b` (the documentation commit that follows the implementation commit; see §13.1) |
| Linux CI at the delivered head | run **203** (`52965384099`), **success** (see §13.1) |

**Delivered:** `playground/src/host.ts`, `playground/src/index.ts`, `WebEditor/Components/PlaygroundPanel.razor`,
`browser/tests/m15-d-retention.test.ts`, `browser/tests/m15-d-lifecycle.test.ts`, `playground/tests/history-state.test.ts`,
`e2e/playground/history-diagnostics.spec.ts`, `tools/m1-5-d-fixtures.mjs`, `tools/measure-m1-5-d-workloads.mjs`,
`tools/measure-m1-5-d-browser.mjs` and the six files under `verification/WE-M1.5-D/`.

**Reconciled:** `milestones/WE-M1.5-D-Completion.md` (**new**), `WE-M1.5-VerificationPlan.md` (**1.9**, new §19 with
**V-D-R-01…V-D-R-12** and the D gate table), `WE-M1.5-ImplementationPlan.md` (**1.9**, new §17 reconciling D-1…D-5 and
**AC-D-1…AC-D-5**), `ROADMAP.md` (**1.75**) and `migration-log-v2.md` (**1.89**).

### 13.1 The delivered head and the Linux CI run at it

| Item | Value |
|---|---|
| Delivered head | `ae54f4172801244ad8f50604a3acdb82b88e392b` |
| Linux CI run | **203** — `52965384099` (`WE-M1 toolchain verification`, `master` push, attempt **1**) |
| Result | **success**, `2026-12-31T12:33:33Z` → `2026-12-31T12:39:42Z` (6 m 9 s) |

Both jobs passed on the **first** attempt at that head:

* **engine** (`ubuntu-24.04`) — strict TypeScript type check, the editor engine build that publishes the Blazor asset,
  upstream fixture provenance, the Vitest unit suite, the Playwright browser smoke tests and the live Blazor host
  browser interop test all succeeded.
* **host** (`ubuntu-24.04`) — the engine bundle published into the Blazor asset root, the development-only browser and
  Playground artifacts published, the .NET host built with development tooling enabled, the publish output verified to
  contain the generated engine asset, the .NET tests (xUnit, bUnit, Blazor JS interop), the **Playground browser
  integration tests** (`12:35:58Z` → `12:39:37Z`) and **Default-production isolation** all succeeded.

The branch had moved while D was being prepared: `2e1ed6bf46d53914fd091b8fdc41f84deb52ee6a` (*"Add project status notice
 to README"*, green at run **202**, `52891470788`) landed on `master` after the reviewed head `ef73c29f`. The three D
 commits were therefore **rebased onto it before pushing**, which is why the SHAs recorded above are the rebased ones;
 the rebases changed no content, and the CI run above is the one that covers the pushed head.

No further CI transcription cycle is initiated by this revision. **WE-M1.5-D** remains **implemented, CI verified and
 submitted for architectural review**; formal acceptance of **WE-M1.5** as a milestone is **not** recorded here.

## 14. What this record does **not** claim

* It does **not** accept **WE-M1.5-D**, and it does **not** accept **WE-M1.5** as a milestone. D is **implemented and submitted
  for architectural review**.
* It does **not** advance to **WE-M1.6**, and it authorizes no WE-M1.6 or M2 work.
* It does **not** claim satisfactory performance. The suites passing establishes correctness, not acceptability (**F08**);
  performance acceptability remains a separate architectural and product-owner judgement, and no machine-dependent threshold
  was introduced into CI (**PF-4**).
* It does **not** claim that the allowances bound browser or process memory. They bound the history layer's published
  accounting; the heap rows in §7 are corroboration, labelled as such.
* It does **not** resolve **TD-72**, **TD-73** or **TD-74**, all of which remain open and unchanged, and it does not edit the
  technical-debt register.
* It does **not** revive hybrid history, inverse transactions, certification, replay chains or checkpoint escalation, all of
  which remain deferred.
* It does **not** re-run, re-interpret or restate any accepted WE-M1.4, WE-M1.4-P or WE-M1.5-A/B/C case; inherited coverage is
  cited and re-executed, never duplicated.

---

## 15. Formal architectural acceptance (2026-12-31)

**This section supersedes the header's reservation sentence.** The header above and §14 record the disposition *at the
delivered head* — implemented, CI verified and submitted for architectural review — and are retained as written because
completion records are historical. As of 2026-12-31 the reservation no longer stands.

**WE-M1.5-D is formally accepted and closed**, together with **WE-M1.5-D-R1** and with **WE-M1.5** as a milestone, by
`milestones/WE-M1.5-Acceptance.md` (revision 1.0) at closure head `3733ee9638e06565f584684743811279240b93ca`, whose Linux
CI run **206** (`53038313026`) is green on the first attempt. The three findings this checkpoint surfaced — **F-D01**
measurement outcome integrity, **F-D02** browser retention boundary evidence and **F-D03** current-document truncation
diagnostics — were resolved by the **R1** corrective at implementation revision `4d82f4718b8cec078c6d3b6d64de838c277b9cde`,
and it is that corrected tree, not this document's original figures, that is accepted.

**What acceptance adopts as the accepted shape:** the amended snapshot-based history contract's retention verification across
all three allowances with deterministic invariants asserted after each relevant operation; the bounded published diagnostics
envelope and the accepted outcome vocabulary, with no revived CP0 refusal code; the five-workload measurement matrix recorded
by actual character, node, paragraph and formatting counts rather than page counts; the outcome-separated distributions and
the fresh-baseline retention walk of the **R1** evidence; and the disclosure of the CI sequence and of the local-machine
Playground timeouts rather than their smoothing over.

**What acceptance does not change here:** the retention allowances stay at **50 / 32 768 / 8 MiB** by default with ceilings
**200 / 131 072 / 32 MiB**; **TD-72**, **TD-73** and **TD-74** remain **open and unchanged**; hybrid history, inverse
transactions, certification, replay chains, checkpoint escalation, persistent history, collaborative history and word-level
undo remain **deferred**; and **no further WE-M1.5 corrective or benchmark cycle is authorized or initiated**. The corrected
evidence is accepted as **measurement evidence**, not as a production performance certification, and no machine-dependent
timing threshold enters CI (**PF-4**, **F08**).

**Governance.** **WE-M1.5 is closed**; **WE-M1.6 is the next planned milestone and is not authorized for implementation by
that closure.** The canonical engine bundle is byte-for-byte unchanged at **424 678 bytes**
`fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`; the acceptance changes no source, test, fixture or
artifact.
