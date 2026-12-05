# WE-M1.4.2 completion — Text mutation primitives

**Date:** 2026-12-05
**Directive:** `milestones/WE-M1.4.2-Directive.md`, revision 1.0 (authorized)
**Status:** **submitted for architectural review.** WE-M1.4.3 has **not** been started.
**Implementation commit:** `9a62bdb5216d4c87d4f50d48186ce8e1c1923577` (pushed `8d3f2f9..9a62bdb`, 17 files,
+3,320 / −82)
**Documentation commit:** follows immediately in the same push sequence; recorded in `migration-log-v2.md`.
**Baseline:** `8d3f2f96cac7be6bff5bfb8a5036459e4ad3a1a7` (branch `master`)
**Pinned upstream contract:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **unchanged**, and no upstream contract,
fixture or expectation was modified.
**Canonical profile:** `urn:djson:schema:v2:r0.4:profile:m1-flow`

---

## 1. Baseline re-verification

Re-verified against the repository before implementation:

| Item | Directive states | Observed | Result |
|---|---|---|---|
| Repository baseline | `8d3f2f96cac7be6bff5bfb8a5036459e4ad3a1a7` | `git rev-parse origin/master` = `8d3f2f96cac7be6bff5bfb8a5036459e4ad3a1a7` | match |
| Corrective implementation | `15f64bddc301d1bb5f44615954aeaafd81a9b40a` | parent chain `8d3f2f9` → `1dffd79` → `15f64bd` | match |
| Migration log revision | 1.12 | `migration-log-v2.md` header `Revision: 1.12` | match |
| Engine tests | 1,001 across 48 files | `vitest run` → **Test Files 48 / Tests 1001**, exit 0 | match |
| .NET tests | 122 | `dotnet test WebEditor.slnx` → Passed 122 | match |
| Engine bundle | 311,711 bytes | `dist/webeditor-engine.esm.js` at the baseline = 311,711 bytes | match |
| Upstream fixtures | 53 (19 accept / 34 refuse) | provenance tool → 53 fixtures, 19 accept / 34 refuse | match |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` | provenance verified against it | match, **no drift** |
| Documentation-head CI run | 47420651557 | recorded in the WE-M1.4.1-R1 migration entry | match |

### 1.1 Baseline discrepancies reported to the architect

1. **`maxAffectedOccurrences` default disagreed with the approved contract.** `src/transactions/limits.ts`
   `defaultTransactionLimits()` carried `65536`, while `milestones/WE-M1.4-TransactionContract.md` §6 documents the
   default as `1024` (with `65536` as the *ceiling*). The approved contract takes precedence, so the code default was
   changed to `1024`; the ceiling is unchanged. This is the only baseline/contract conflict found, and it is reported
   rather than silently reconciled in favour of the code.
2. **`WE-M1.4-PositionMappingContract.md` §5 does not define two replacement-boundary cases.** The replacement table
   gives rows for `offset < A`, `offset = A`, `A < offset < B`, `offset = B`, `offset > B`, but leaves
   **`offset = A` with downstream affinity** and **`offset = B` with upstream affinity** unspecified. Behaviour was
   chosen (see §6) and flagged for review; it is not presented as settled contract.
3. **`WE-M1.4-CommandCoverage.md` §5 has no refusal code for an interior-grapheme endpoint.** The accepted contracts
   require the refusal but do not name a code. The accepted code `selection.cursorNotCaret` is reused (it is already the
   code the accepted movement layer uses for a non-caret endpoint); no new `transaction.*` code was invented.
4. **`WE-M1.4-TransactionContract.md` §6 marks `maxResultNodes`, `maxAffectedOccurrences` and `maxStructuralChanges`
   as "deferred", and §2 step 10, §4, §9 and the closing paragraph state that no `applied` result exists at WE-M1.4.1.**
   Those statements are the previous checkpoint's boundary; they are updated in this checkpoint (see §11) rather than
   left contradicting the delivered behaviour.

---

## 2. Delivered commands and supported scope

| Command | Delivered scope | Explicitly not delivered |
|---|---|---|
| `insertText` | single command; container-relative Unicode code-point offset; text-bearing containers `paragraph`, `heading`, `code`; empty containers; container start, end and interior; inside a text run; at adjacent-run boundaries; affinity-selected formatting inheritance; nested paragraph containers reached by an origin address | multi-command transactions; pending typing marks; Unicode normalization |
| `deleteSelection` | single command; forward and backward selections; collapsed selection → no-change; half-open `[start, end)`; partial and multi-run deletion; whole-container text deletion; fully selected removable atomic occurrences; reference and metadata preservation | cross-container selections; implicit block merge/split/removal; mutation of opaque content |
| `replaceSelection` | one atomic mutation (delete + insert in a single planning pass, one step, one published snapshot); empty replacement → deletion semantics; collapsed range → insertion semantics; shorter/equal/longer replacement; formatting inheritance; canonical-invalid replacement refuses the whole operation | two published transactions; any intermediate deletion state |

Container coverage follows the authorized coverage matrix: `paragraph`, `heading` and `code` are text-bearing;
`list`, `blockquote`, `group`, `table` refuse with `selection.containerNotTextBearing`; an unresolved container refuses
with `selection.containerUnresolved`; a foreign snapshot refuses with `snapshot-mismatch`.

Inline removability policy (pinned inline coverage rules — not every non-text kind is removable):
`text`, `lineBreak`, `image`, `field`, `bookmark`, `tab` and `ext:*` are removable **only when fully selected**;
`noteRef`, `symbol`, `math`, `contentControl`, `opaque`, `av:*` and unknown kinds refuse with
`selection.selectionInvalid` (opaque content mutation is refused, per directive WP3).

`splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks` remain `transaction.primitiveUnavailable` (WE-M1.4.3/WE-M1.4.4),
and **any command list holding more than one command refuses as a whole** with `transaction.primitiveUnavailable`
(WE-M1.4.5) — a supported prefix is never executed.

---

## 3. Changed files

### Created

| File | Lines | Purpose |
|---|---|---|
| `WebEditor/EditorEngine/src/transactions/textMutation.ts` | 684 | WP1–WP5. Budget-unit documentation header; `removableInlineType`; `plainValueEqual`; `runMetadataEqual`; `blankTextRun`; `sliceText`; `TextMutationPlan` / `TextMutationOutcome`; `planTextMutation` (planning + accounting, refuses before allocation); `executeTextMutation` (allocation + local normalization); exported `applyTextMutationCommand(workingModel, origin, command, limits)` |
| `WebEditor/EditorEngine/tests/m14-2-text-insertion.test.ts` | — | 30 insertion regressions |
| `WebEditor/EditorEngine/tests/m14-2-text-deletion.test.ts` | — | 24 deletion regressions |
| `WebEditor/EditorEngine/tests/m14-2-text-replacement.test.ts` | — | 19 replacement regressions |
| `WebEditor/EditorEngine/tests/m14-2-unicode-text-mutation.test.ts` | — | 16 Unicode/grapheme regressions |
| `WebEditor/EditorEngine/tests/m14-2-position-mapping.test.ts` | — | 30 position/selection mapping regressions |
| `WebEditor/EditorEngine/tests/m14-2-atomicity.test.ts` | — | 19 atomicity/canonical-preservation regressions |
| `WebEditor/EditorEngine/tests/m14-2-resource-budgets.test.ts` | — | 23 budget regressions |
| `WebEditor/EditorEngine/tools/measure-m1-4-2-text-mutations.mjs` | 312 | WE-M1.4.2 performance measurement tool (deviation, see §14) |
| `WebEditor/Docs/v2/milestones/WE-M1.4.2-Directive.md` | — | directive revision 1.0 |
| `WebEditor/Docs/v2/WE-M1.4.2-Completion.md` | — | this report |

### Modified

| File | Change |
|---|---|
| `src/transactions/execution.ts` | +115 — budget-unit header; `refuse()` helper; `validateCommand`; `workingCopyNodeBound`; `acquireWorkingCopy` now returns the canonical model; **step 10** (10a multi-command/kind gate, 10b plan/execute, 10c no-change, 10d mapping-step allowance, 10e `createSnapshot` with `{ maxNodes: limits.maxResultNodes }` + revision semantics + `SHAPE_LIMIT_CODE` → budget refusal, 10f `publishMapping` + `applied`) |
| `src/transactions/mapping.ts` | +83 — `applySteps` replays `insert` / `delete` / `replace` steps and rebinds mapped addresses to the result snapshot through `frozenSnapshotAddress`; `mapPosition` re-validates the caret against the result snapshot |
| `src/transactions/limits.ts` | 1 line — `maxAffectedOccurrences` default `65536` → `1024` (contract precedence) |
| `tests/m14-1-transaction-lifecycle.test.ts` | 45 lines — 12 assertions and 1 test name updated at the former primitive boundary (see §9.1) |
| `tests/m14-1-r1-caller-capture.test.ts` | 44 lines — 11 assertions updated at the same boundary |
| `tests/m14-1-r1-resource-budget.test.ts` | 18 lines — 5 assertions + 1 test name updated |
| `tests/m14-1-r1-null-validation.test.ts` | 8 lines — 2 assertions updated |
| `tests/m14-1-mapping-contract.test.ts` | 24 lines — the unmappable-for-unknown-step test re-expressed, plus a new `'split'`-kind step test (see §9.1) |
| `src/transactions/index.ts`, `src/index.ts` | **unchanged** — the public surface stays `applyTransaction`, `mapPosition`, `mapSelection`, `isOwnedMapping` |

No selection, snapshot, traversal, canonical-model, validation, writer or `DocumentPlatform` file was modified.
`textMutation.ts` is internal to the transaction layer and is not re-exported.

---

## 4. Mutation algorithm

All three commands reduce to one unified edit — *remove the half-open interval `[start, end)` then insert `text` at
`start`* — so replacement is genuinely atomic and shares the insertion/deletion code path.

1. **Planning** (`planTextMutation`) resolves the container, the ordered range, the grapheme-boundary proofs and the
   affected window before any allocation. `headCount` = first index whose prefix code-point count exceeds `start`;
   `tailStart` = first index whose prefix count reaches `end`, clamped to `max(tailStart, headCount)`.
2. Non-text items inside the window must satisfy `spanStart >= start && spanEnd <= end`; otherwise the command refuses
   (a partially selected atomic is refused, never split).
3. **Accounting** charges `maxAffectedOccurrences` and `maxStructuralChanges` inside the plan, so a predictable
   over-budget mutation refuses before `executeTextMutation` allocates anything.
4. **Execution** (`executeTextMutation`) allocates the new `content` array, slices text runs, inserts the new run, and
   applies local merging. The origin container's `content` array and its run objects are never mutated in place; a merged
   run is a fresh `blankTextRun(left.text + right.text, left.marks)` written into the new array.
5. **No-change detection** compares the result `content` with the origin's using `plainValueEqual`; equality returns the
   origin snapshot itself, an identity mapping and `commandsApplied: 0`, so no operation manufactures a changed result.
6. The changed model is handed to the **accepted** `createSnapshot` path, which runs full canonical validation. A
   canonical refusal aborts the transaction; no partially validated result escapes.

---

## 5. Formatting inheritance and metadata preservation

- Inserted text inherits **only** the canonical `marks` array of the adjacent origin **text run** selected by affinity:
  upstream affinity → `content[headCount - 1]`; downstream affinity → `content[headCount]`; a caret strictly inside a
  run → that run. If the chosen side is absent or is not a text run, the inserted run carries the canonical empty array
  `[]`.
- Replacement affinity is taken from `getSelectionRange(...).start.affinity` (see §12 architectural question D).
- Merging of adjacent text runs happens **only** when every non-`text` field of the two runs deep-equals (marks array,
  style references, extension data, mark attributes) **and** at least one side was created by this command. Unknown and
  opaque payloads are carried by value; nothing is discarded.
- Unrelated inline and block metadata, authored identities, references and opaque content outside the window are copied
  by value and remain byte-identical in the canonical output.
- No pending typing marks, no new inline kinds and no new authored identities are introduced.
- Unicode is never normalized: inserted and retained text is copied code-point-for-code-point.

---

## 6. Mapping behavior

- Mapping is derived from the **executed** steps, never by comparing two snapshots. Each executed text command
  publishes exactly one `MappingStepRecord` carrying `container`, `startOffset`, `endOffset`, `removedLength`,
  `insertedLength`, `targetContainer` and `affinity`, with lengths taken from the actual executed logical lengths.
- `applySteps` replays `insert`, `delete` and `replace`:
  - **insert** — `offset > P`, or `offset = P` with downstream affinity → `offset += insertedLength`; upstream affinity at
	`P` is preserved.
  - **delete** — `offset > end` → `offset -= removedLength`; `start <= offset <= end` → `offset = start` (both
	affinities collapse onto the deletion start).
  - **replace** — `offset > end` → `offset += insertedLength - removedLength`; `start <= offset <= end` →
	downstream affinity → `start + insertedLength`, upstream affinity → `start`.
- Mapped addresses are rebound to the **result** snapshot through `frozenSnapshotAddress`; every published address, path
  step, step record and correction record is an engine-owned frozen copy.
- Unaffected containers keep their logical positions; affinity is preserved unless a rule explicitly overrides it.
- Collapsed selections map as one caret at focus affinity; non-collapsed selections keep anchor/focus roles and are
  re-derived through the accepted selection contract against the result snapshot.
- `mapPosition` recomputes caret validity against the result snapshot and answers `unmappable`
  (`selection.offsetInvalid`) when a position has no valid destination; it never snaps elsewhere.
- `normalize` (caret normalization) is applied only when explicitly requested.
- `changed`, `anchorChanged` and `focusChanged` remain full-position comparisons (container path, offset and affinity)
  taken after explicit normalization.
- A step kind this layer cannot replay still answers `unmappable` with `transaction.mappingForeign`; a mapping whose
  origin snapshot is not the supplied one refuses `transaction.mappingForeign`.

---

## 7. Resource-budget accounting (units and charging rules)

| Allowance | Unit | Charging rule for text mutation | Enforced |
|---|---|---|---|
| `maxCommands` | command records | unchanged (WE-M1.4.1) | yes |
| `maxInsertedCodePoints` | Unicode code points in inserted text | unchanged; charged during command-list normalization before any copy | yes |
| `maxAffectedOccurrences` | **inline occurrences** | 1 per origin occurrence whose span intersects the window `[headCount, tailStart)` + 1 for the affinity-selected inheritance-source occurrence when it lies outside that window + 1 per result occurrence created (each text slice and the inserted run, counted **before** merging; merging does not refund). Deleting a whole run charges exactly 1; container-start insertion charges 2; mid-run insertion charges 4 | yes (default 1024, ceiling 65536) |
| `maxStructuralChanges` | **text-bearing containers whose `content` collection is rewritten** | exactly 1 per such container per command. Text runs are inline occurrences, never structural changes, so splitting or merging runs does not charge this allowance | yes (default 1024, ceiling 65536) |
| `maxMappingSteps` | published `MappingStepRecord`s | 1 step per executed text command, enforced before publication | yes (default 1024, ceiling 65536 — already enforced by `publishMapping` at WE-M1.4.1; WE-M1.4.2 makes the allowance meaningful because steps are now non-empty) |
| `maxAddressCorrections` | published `AddressCorrection` records | **0 for all three text commands** — text mutation never moves a container, so no correction is produced or charged | yes (default 1024, ceiling 65536; unchanged) |
| `maxWorkingCopyNodes` | canonical nodes of the private working copy | unchanged; conservative `structuralNodeCount() + 1` preflight (TD-44) | yes |
| `maxResultNodes` | canonical nodes of the **result** snapshot | handed to the accepted `createSnapshot` as `{ maxNodes: limits.maxResultNodes }`; the reader answers `validation.limit-exceeded`, which the transaction layer maps to a `refused` outcome | yes (default = the origin snapshot's own node allowance, clamped down; ceiling `MODEL_NODE_CEILING` 100 000 000) |

Ceilings: `MAX_COMMANDS = 4096`, `MAX_INSERTED_CODE_POINTS = 1048576`, `MAX_MARK_REQUESTS_CEILING = 1024`, and
`65536` for the affected-occurrence, structural-change, mapping-step and address-correction allowances. Allowances must
be integers in `1..ceiling`; `0` refuses with `validation.settingsInvalid`.

Predictable over-budget mutations are refused **before** allocation (planning/accounting precede execution), and a budget
refusal publishes neither a snapshot nor a mapping. The result-node allowance is the one bound that can only be applied
by the accepted reader, so it is enforced inside `createSnapshot` rather than pre-computed — the refusal is still typed
and still publishes nothing.

---

## 8. Refusal codes

No new `transaction.*` code was invented. Reused accepted codes:
`selection.cursorNotCaret` (interior-grapheme endpoint), `selection.offsetInvalid`, `selection.affinityInvalid`,
`selection.containerUnresolved`, `selection.containerNotTextBearing`, `selection.selectionInvalid` (non-removable or
partially selected atomic, opaque mutation), `validation.limit-exceeded` (result-node allowance),
`snapshot-mismatch` (foreign snapshot), plus the existing `transaction.*` family
(`transaction.primitiveUnavailable`, `transaction.budgetExceeded`, `transaction.workingCopyUnavailable`,
`transaction.commandInvalid`, `transaction.commandListInvalid`, `transaction.addressForeign`,
`transaction.mappingForeign`, `transaction.mappingInvalid`).

---

## 9. Regression coverage

### 9.1 Inherited-test updates (all justified)

1,001 inherited tests were preserved. **26 assertions across 5 files** encoded the former
`transaction.primitiveUnavailable` implementation boundary for *supported single* text commands and were updated;
**1 test was added**. Nothing else was changed, removed or weakened.

| File | Updates | Justification |
|---|---|---|
| `m14-1-transaction-lifecycle.test.ts` | 12 assertions; 1 test renamed (`a single insertion is validated then refused without publishing a result` → `a single insertion executes and publishes a result`); the suite header comment rewritten; one `insertText` in a paired-command test replaced by a `setMarks` command | every one of these assertions asserted the status/first-code/`commandsApplied` outcome for a **supported single** text command, which WE-M1.4.2 legitimately changes from refusal to execution. The `setMarks` replacement keeps the "supported command paired with an unsupported command refuses as a whole" case pinned after the first element became executable |
| `m14-1-r1-caller-capture.test.ts` | 11 assertions (`refused` + `primitiveUnavailable` → `applied` + `commandsApplied: 1`) | these pinned that a single-capture Proxy/getter-defective command record still reached the primitive boundary; the capture proof is unchanged, only the boundary outcome moved |
| `m14-1-r1-resource-budget.test.ts` | 5 assertions; 1 test renamed (`an allowance at the bound reaches the primitive refusal` → `an allowance at the bound reaches execution`) | the allowance-at-the-bound cases previously ended at the primitive refusal; the bound itself is unchanged |
| `m14-1-r1-null-validation.test.ts` | 2 assertions | null-record cases that reached the primitive boundary now reach execution; the no-throw guarantee is still asserted |
| `m14-1-mapping-contract.test.ts` | the "unknown step ⇒ unmappable" test re-expressed as "a replayed step that outruns the result container caret bounds answers unmappable" (`selection.offsetInvalid`), **plus** a new test that a `'split'`-kind step still answers `unmappable` with `transaction.mappingForeign` | the original test built a step this layer could not replay; with insertion replay now implemented, that step *is* replayable, so the unmappable guarantee is re-pinned through a genuinely out-of-bounds replay. The added `'split'`-kind test keeps the original unknown-kind coverage intact, so no coverage was lost |

Assertions that intentionally represent boundaries **outside** WE-M1.4.2 were left untouched: multi-command lists,
`splitBlock`/`mergeBlocks`/`setMarks`/`clearMarks`, foreign-snapshot mismatch, malformed records, unknown keys,
selection-budget refusals and the settings-normalization ordering tests.

### 9.2 New suites (161 tests)

| Suite | Tests | Coverage |
|---|---|---|
| `m14-2-text-insertion.test.ts` | 30 | empty paragraph; container start/end; interior run; adjacent runs with equivalent metadata (merge) and with different formatting (no merge); upstream and downstream affinity; heading and code containers; nested paragraph containers; empty inserted text → no-change with the origin identity; invalid and foreign addresses; unsupported container; atomic and opaque inline boundaries; origin snapshot byte-identical |
| `m14-2-text-deletion.test.ts` | 24 | forward and backward selection; collapsed selection → no-change; single code point; partial run; multi-run; whole-container text (empty container stays canonical); full supported atomic occurrence removal; opaque mutation refusal; cross-container refusal; reference integrity and metadata preservation; origin identity preserved on refusal |
| `m14-2-text-replacement.test.ts` | 19 | shorter, equal-length and longer replacement; empty replacement → deletion semantics; collapsed range → insertion semantics; replacement across formatting boundaries; one atomic step in the mapping; canonically invalid replacement refuses the whole operation; canonically unchanged replacement returns the origin identity |
| `m14-2-unicode-text-mutation.test.ts` | 16 | ASCII; Korean and other BMP characters; supplementary-plane characters; combining marks; emoji modifiers; regional-indicator sequences; ZWJ sequences; interior-grapheme endpoint refusal at every one of those shapes; boundaries changed by insertion/deletion; unpaired-surrogate refusal; explicit proof that no Unicode normalization occurs |
| `m14-2-position-mapping.test.ts` | 30 | positions before, inside and after each mutation; both affinities at insertion and replacement boundaries; deletion boundaries; unaffected containers; forward, backward and collapsed selections; explicit caret normalization; result-snapshot ownership; foreign-snapshot refusal; frozen mapping records; full-position change metadata |
| `m14-2-atomicity.test.ts` | 19 | origin snapshot byte-identical after every outcome (applied, no-change, refusal, budget refusal); failed commands publish no snapshot or mapping; unsupported multi-command lists cannot partially execute; no-change preserves the original identity; changed results canonically valid; unrelated content/metadata unchanged; repeated identical inputs produce byte-identical canonical output; no caller-owned object modified or frozen |
| `m14-2-resource-budgets.test.ts` | 23 | inserted-text boundary and over-budget; affected-occurrence allowance (2/3/4 charges); structural-change allowance; result-node allowance (`validation.limit-exceeded` → `refused`); mapping-step allowance; address-correction allowance; diagnostic truncation with `maxDiagnostics: 1`; failure atomicity under budget refusal (no snapshot, no mapping, origin preserved) |

---

## 10. Performance measurements

**Methodology.** `tools/measure-m1-4-2-text-mutations.mjs` imports the **published bundle**
(`dist/webeditor-engine.esm.js`), not the TypeScript sources, so the numbers describe the shipped artifact. Each shape
is measured once cold (first transaction in the process) and then warm over a run-count factor of 1 for shapes ≤ 1,000
structural nodes and 0.05 above (so the many-runs shape runs 10 iterations rather than 200). Reported values are
milliseconds per operation. Heap figures are `process.memoryUsage().heapUsed` deltas and remain **unusable** as
allocations-per-op evidence (same caveat recorded at WE-M1.4.1 — the V8 heap is not collected between samples).

**Runtime:** Windows 11, Node `v26.14.0`, bundle **322,910 bytes**. Linux CI runs Node `v26.13.1` (§11).
**Shapes:** the WE-M1.4.1 baseline shapes plus one new `heading` shape (the baseline had no heading document).

| Shape | Bytes | Structural nodes | cold insert | cold delete | cold replace | total insert | total delete | total replace | position mapping | selection mapping |
|---|---|---|---|---|---|---|---|---|---|---|
| small ordinary | 589 | 6 | 17.42 | 3.77 | 2.23 | 0.375 | 0.3835 | 0.4392 | 0.4987 | 0.4847 |
| heading | 637 | 6 | 0.7134 | 0.5968 | 0.8547 | 0.3807 | 0.315 | 0.3148 | 0.4771 | 0.5751 |
| deep | 3,606 | 64 | 3.59 | 7.02 | 3.82 | 3.7391 | 3.7304 | 3.6068 | 5.8375 | 6.7354 |
| long paragraph | 20,174 | 4 | 3.38 | 3.17 | 3.20 | 2.7188 | 2.6345 | 2.4759 | 6.7783 | 6.8875 |
| grapheme heavy | 31,962 | 1,803 | 20.46 | 43.44 | 33.10 | 12.3049 | 27.9718 | 33.6538 | 12.7816 | 35.7961 |
| wide | 48,409 | 802 | 27.20 | 29.14 | 27.13 | 28.7847 | 28.5179 | 28.5284 | 32.4752 | 32.5379 |
| many runs | 111,942 | 6,003 | 128.46 | 107.48 | 100.72 | 109.6034 | 101.9661 | 102.5676 | 125.2527 | 127.4296 |

Phase proxies (ms/op, warm), reported separately as the directive requires:

| Shape | command normalization/validation | working-copy construction (proxy) | mutation planning + accounting | mutation execution to no-change | canonical validation + snapshot construction | mapping construction |
|---|---|---|---|---|---|---|
| small ordinary | 0.0036 | 0.0008 | 0.3466 | 0.2787 | 0.2764 | 0.0037 |
| heading | 0.0024 | 0.0003 | 0.2123 | 0.2225 | 0.1897 | 0.0026 |
| deep | 0.0019 | 0.0724 | 1.8044 | 1.8137 | 2.1886 | 0.0009 |
| long paragraph | 0.0011 | 0.0004 | 1.9313 | 2.3053 | 1.4476 | 0.0033 |
| grapheme heavy | 0.0029 | 0.0065 | 15.6889 | 12.8297 | 18.0685 | 0.0025 |
| wide | 0.0030 | 0.0015 | 14.2888 | 13.6833 | 17.0890 | 0.0010 |
| many runs | 0.0023 | 0.0032 | 50.8227 | 46.2199 | 69.4369 | 0.0029 |

Budget-refusal costs (ms/op): inserted-text 0.0025–0.019 (charged during normalization, so it stays flat and tiny at
every shape); affected-occurrence 0.1451 (small ordinary) → 45.06 (many runs); result-node 0.1755 → 46.17. The
inserted-text allowance refuses before any document work; the affected-occurrence and result-node allowances require the
plan, which is why they scale with document size.

**Interpretation and limitation (not a change of architecture).** Full-copy transaction latency remains linear in
document size with the working-copy and validation constants TD-42 records. At the many-runs shape (111,942 bytes /
6,003 structural nodes) a single text transaction costs ~102–110 ms, and repeated position mapping costs ~125 ms per
call, which is **not** suitable for interactive editing at that size. The measured cost is dominated by
canonical validation + snapshot construction (69.44 ms) and planning (50.82 ms). No incremental validation, structural
sharing or alternative snapshot architecture was introduced; the limitation is documented for review.

---

## 11. Verification evidence (all steps executed; exit codes reported)

| Step | Command | Exit | Result |
|---|---|---|---|
| TypeScript strict type check | `tsc --p tsconfig.json` | 0 | no diagnostics |
| Complete engine test suite | `vitest run` | 0 | **Test Files 55 passed (55) / Tests 1163 passed (1163)**, 10.78 s |
| Fixture provenance | `tools/verify-fixture-provenance.mjs` | 0 | 54 fixture files recorded/present, **19 accept / 34 refuse**, every fixture matches its recorded upstream SHA-256 against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| 53 fixtures + byte-stable round trips | `tests/fixtures-conformance.test.ts` (inside the suite above) | 0 | all 53 fixtures retain their expected outcomes; all 19 accepted fixtures round-trip byte-stably |
| Production engine build | `vite build` | 0 | `dist/webeditor-engine.esm.js` **322,910 bytes** (gzip 70.07 kB), 50 modules |
| Published engine asset | `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` **322,910 bytes**, SHA-256 `a095eb9e6c59e16154bbc557acef87fda36a00cdc662ab886f1a915121a7cb5e` |
| Playwright engine tests | `@playwright/test cli.js test` | 0 | **2 passed** |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | 0 | host live at `http://localhost:5190`, served asset **322,910 chars** with the same preflight SHA-256 as the bundle, **2 passed** |
| .NET restore | `dotnet restore WebEditor.slnx` | 0 | — |
| .NET solution build | `dotnet build WebEditor.slnx` | 0 | `0 Warning(s) 0 Error(s)` |
| .NET publish | `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `WebEditor.exe`; `wwwroot/js/engine/index.mjs` 322,910 bytes (`.br` 57,185 / `.gz` 70,071) |
| Complete .NET test suite | `dotnet test WebEditor.slnx` | 0 | Failed 0 / **Passed 122** / Skipped 0 / Total 122 (28 s, net10.0) |
| Linux CI | `.github/workflows/we-m1-toolchain.yml` | **not observed** | see §11.1 — not executed in this session |

### 11.1 Linux CI evidence — NOT OBSERVED

No Linux CI run was observed for either head in this session, so this step is **not** reported as passed.

* The GitHub MCP tools that read Actions runs (`actions_list`, `actions_get`, `list_commits`, `get_job_logs`) fail
  consistently with `MCP error -32020: header mismatch: missing Mcp-Param-owner header for parameter "owner"`; every
  owner-parameterized call was attempted and none returned data.
* `web_fetch` on the repository, commit and Actions URLs returns HTTP 404 — the repository is private and unauthenticated
  fetch cannot see it.
* The `gh` CLI is not installed on this machine (`Get-Command gh` → not found).

Consequence for review: the workflow `WE-M1 toolchain verification` (`.github/workflows/we-m1-toolchain.yml`, `engine`
job on ubuntu-24.04 with Node v26.13.1 and `host` job) is expected to run on push to `master`, but its run IDs, status
and conclusions for the implementation head `9a62bdb5216d4c87d4f50d48186ce8e1c1923577` and for the documentation head
were not retrieved and are recorded as **not observed** in `migration-log-v2.md`. The architect should confirm the two
runs before acceptance; exit-gate item 11 is therefore **partially** satisfied (local Windows verification green, Linux
CI unverified).

---

## 12. Architectural questions requiring review

These are reported rather than resolved; each was implemented with a stated choice so review can accept or amend it.

**A. Replacement endpoint affinity is underspecified (blocking-level).** `WE-M1.4-PositionMappingContract.md` §5 does
not define `offset = A` with **downstream** affinity, nor `offset = B` with **upstream** affinity. Chosen behaviour:
every offset in `[A, B]` maps upstream → `A` and downstream → `A + insertedLength`, i.e. the two missing rows follow the
same rule as the interior rows. This is a uniform reading of the replacement table, but it is a choice, not a contract
statement.

**B. Interior-grapheme endpoint refusal code is not in the coverage matrix.** `WE-M1.4-CommandCoverage.md` §5 names no
code for an interior-grapheme endpoint. Chosen: reuse the accepted `selection.cursorNotCaret` (already used by the
accepted movement layer for a non-caret endpoint) with status `refused`.

**C. Formatting inheritance for an empty container, and at a boundary adjacent to an atomic occurrence, is not fully
specified.** Directive WP2 explicitly asks for this to be reported. Chosen: the canonical empty marks array `[]` when
the affinity-selected side is absent or is not a text run. No pending typing marks were introduced.

**D. Replacement formatting-inheritance affinity is not stated.** Chosen: `getSelectionRange(...).start.affinity` — the
affinity of the range start, which is the same value the insertion rule consumes.

**E. `maxAffectedOccurrences` default conflict.** Code said 65536, contract says 1024. Code changed to 1024 (§1.1).
Please confirm the contract value is authoritative.

**F. Atomic logical length and the deletion boundary rule.** The accepted story layer gives every non-text occurrence a
logical length of exactly 1, so an atomic occurrence beginning at the deletion start **is** fully selected and removed,
even for a nominally zero-width `lineBreak`. This follows the accepted length rule but is worth confirming, because a
"zero-width" occurrence being removed by a `[start, start+1)` deletion is surprising.

**G. An empty `code` container is non-canonical.** `validation.blockPayloadInvalid` is an ERROR for empty `code`
content, so "delete all text" is only reachable for `paragraph` and `heading`. Deleting the last text from a `code`
container therefore refuses at canonical validation rather than producing an empty code block. Confirm that is the
intended canonical rule.

**H. Residual Proxy and structural path-length limitations from the WE-M1.4.1-R1 review** are recorded as debt
(TD-47, TD-48 in `WE-TECHNICAL-DEBT.md` §13) and were **not** expanded into JavaScript sandboxing or a runtime-validation
redesign, per directive WP8.

---

## 13. Remaining limitations

1. **Single-command transactions only.** Any list with more than one command refuses as a whole
   (`transaction.primitiveUnavailable`); no atomic multi-command execution (WE-M1.4.5).
2. **Structural and mark commands remain unavailable** (`splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`) —
   WE-M1.4.3 and WE-M1.4.4.
3. **Cross-container deletion and replacement are out of scope** and refuse with `transaction.crossContainerUnsupported`.
4. **Full-copy cost.** TD-42 and TD-44 remain open; transaction latency is linear in document size and unsuitable for
   interactive editing at the many-runs shape (§10).
5. **Heap/allocation measurement remains unavailable** through the published bundle (TD-30 family caveat).
6. **Unicode conformance scope is unchanged** — targeted UAX #29, astral and UTF-16 cases only; the official Unicode
   `GraphemeBreakTest` corpus is still not vendored, fetched or executed.
7. **No incremental validation, structural sharing or alternative snapshot architecture** was introduced (directive §10).

---

## 14. Deviations from the directive

1. **A new measurement tool was added** (`tools/measure-m1-4-2-text-mutations.mjs`) because the existing
   `tools/measure-m1-4-transactions.mjs` measures only the WE-M1.4.1 outcomes (no executed mutation exists there). It
   adds a `heading` shape to the baseline shape set, which the existing performance baseline did not contain.
2. **`src/transactions/index.ts` was not modified**, so `textMutation.ts` is internal and unexported; the directive's
   suggested file layout is satisfied without changing the public surface.
3. **The `maxAffectedOccurrences` default was changed in code** to match the approved contract (§1.1) rather than the
   contract being amended to match the code.
4. **No new refusal codes were invented**; accepted codes were reused (§8).
5. **One inherited unmappable-mapping test was re-expressed** and a replacement test added to preserve its coverage (§9.1),
   as the directive permits for assertions that encoded the former boundary.

---

## 15. Exit-gate status

| # | Gate | Status |
|---|---|---|
| 1 | All three text commands execute within authorized scope | ✅ |
| 2 | Every changed result passes canonical validation | ✅ (results go through `createSnapshot`) |
| 3 | Failed operations publish no partial result | ✅ |
| 4 | No-change operations preserve original snapshot identity | ✅ |
| 5 | Text formatting and semantic metadata preserved | ✅ |
| 6 | Unicode and grapheme-boundary behaviour conforms to the accepted contract | ✅ (with §12 B/C flagged) |
| 7 | Forward mappings satisfy insertion/deletion/replacement rules | ✅ (with §12 A flagged) |
| 8 | Applicable resource budgets enforced | ✅ |
| 9 | Existing and new regression suites pass | ✅ 55 files / 1,163 tests, exit 0 |
| 10 | Upstream fixtures and provenance unchanged | ✅ 53 fixtures, 19 accept / 34 refuse |
| 11 | Build, publish, interoperability and CI verification | ⚠ build, publish and interoperability verified locally; **Linux CI not observed** (§11.1) |
| 12 | Performance and remaining limitations documented | ✅ §10, §13 |
| 13 | No future checkpoint functionality introduced | ✅ |

Gate 11 is the only gate not fully satisfied by executed evidence: every local step ran with exit 0, but no Linux CI run
ID could be retrieved in this session (§11.1). The gate is submitted for review with that gap stated rather than assumed
closed.
