# WE-M1.3 completion report — Position and selection foundations

Revision: 1.0 | Date: 2026-12-03 | Status: implementation complete, ready for architectural review
Predecessor: WE-M1.2-R1, including the architectural closure patch | Successor: WE-M1.4 | Classification: Feature milestone

---

## 1. Revisions and authority

| Item | Value |
|---|---|
| Directive | `WebEditor/Docs/v2/milestones/WE-M1.3-Directive.md` revision 2.0 (amends and authorizes revision 1.0) |
| Implementation commit | `198095d024212d27404ee6f2c83933432b2cc7df` (branch `master`, pushed) |
| Repository baseline | `e7a437cda49cb40a09dad8f2144152b0d4a9e279` — re-verified: the implementation commit's parent is exactly this commit, so the accepted baseline was the working state before implementation and no drift reconciliation was required |
| Predecessor closure commit | `d4096c9c1b2697e12f8a4af765032e5a8f851ed6` (WE-M1.2-R1 closure patch, accepted) |
| Pinned upstream contract | `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Upstream re-verification | `git ls-remote https://github.com/MarbleTree/documentplatform.git HEAD refs/heads/main` returned `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` for both refs during WE-M1.3; **no drift** against the pinned contract |
| Profile | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` only |
| Baseline measurements | bundle 239,386 bytes; 406 TypeScript tests (25 files); 122 .NET tests; 53 upstream fixtures (19 accept / 34 refuse); Linux CI run `46953646706` |
| Delivered measurements | bundle **270,667 bytes** (gzip 58.17 kB, +31,281 over baseline); **563 TypeScript tests (32 files)** = 406 inherited + 157 new; 122 .NET tests; 53 fixtures unchanged; Linux CI run `47021002237` conclusion `success` |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |

---

## 2. Work-package resolution matrix

| Package | Objective | Disposition | Implementation | Regression evidence |
|---|---|---|---|---|
| **A** | Story and text-container infrastructure | **Resolved** | `src/selection/story.ts`: classification of the pinned block kinds into text-bearing (`paragraph`, `heading`, `code`), nesting (`list`, `blockquote`, `group`, `table`), atomic (`image`, `horizontalRule`, `pageBreak`), opaque (`opaque`) and extension/unknown; deterministic reading-order enumeration over the accepted traversal (`walk(null)` filtered to block nodes, ordered by `compareBlockPaths`); snapshot-bound story index held in a module-private `WeakMap` keyed by the snapshot object, with lazy per-container caret offsets; container lookup and ordering by story index; structural boundary metadata (entry/exit per container). New read capability `src/snapshot/inline-read.ts` + `Snapshot.inlineContentOf(address)` returns frozen derived inline records with snapshot-qualified addresses. No serialization/reparse per operation, no second document model. | `tests/story-order.test.ts` (15 tests): reading order across sections and nested containers, empty-paragraph and empty-section behaviour, registry entries and mark sequences excluded from story containers, boundary metadata |
| **B** | Position creation and validation | **Resolved** | `src/selection/position.ts`: `createPosition` validates the option record before any allowance is read, requires a snapshot-qualified address of a text-bearing container, and accepts offsets `0 … N` inclusive where `N` is the container's logical length in Unicode code points. Negative, fractional, `NaN`, infinite, non-integer and out-of-range offsets refuse with `selection.offsetInvalid`; non-address values refuse `selection.addressInvalid`; a non-text-bearing container refuses `selection.containerNotTextBearing`; a foreign address refuses with the existing `snapshot-mismatch` status. | `tests/position-ownership.test.ts` (31 tests): root and non-text-bearing refusal, invalid addresses, every malformed offset shape, empty paragraphs, foreign-snapshot positions, independently created identical snapshots kept distinct, caller-owned object independence, frozen returned positions |
| **C** | Unicode and cursor movement | **Resolved** | `src/selection/grapheme.ts`: code-point counting and offset conversion; extended grapheme-cluster segmentation through the native `Intl.Segmenter` (Unicode 17.0 through ICU 78.3 on Node v26.14.0 / V8 14.6.202.34-node.58), with segmentation spanning adjacent text runs so a cluster is never split because formatting changes between runs; grapheme boundary detection; explicit caret snapping upstream/downstream. `src/selection/movement.ts`: forward and backward movement across text-bearing containers, around atomic inline occurrences (before/after boundaries, no interior position), and across line breaks; bounded by `MAX_CURSOR_STEPS = 65536` with `selection.budgetExceeded` on exhaustion. Segmentation unavailability refuses `selection.segmenterUnavailable` rather than silently substituting code-point movement. | `tests/grapheme-unicode.test.ts` (21 tests) and `tests/cursor-movement.test.ts` (21 tests): ASCII, BMP, astral-plane, combining sequences, ZWJ emoji, regional-indicator pairs and runs, variation selectors, clusters spanning formatted runs, line breaks, atomic occurrences, snapping from interior grapheme offsets, boundary behaviour at document start and end |
| **D** | Selection and ordered ranges | **Resolved** | `src/selection/selection.ts`: `createSelection` keeps anchor and focus exactly as supplied after validation; direction is `forward`/`backward`/`collapsed`; a selection is logically collapsed when both endpoints identify the same logical boundary even when affinities differ; `getSelectionRange` derives the ordered `start`/`end` separately from direction; `collapseSelection` supports anchor, focus, ordered start and ordered end with endpoint affinity preserved unless an explicit override is supplied; `selectRange` enumerates ordered story spans/fragments, each carrying its source address and structural context, with `maxFragments` bounding and `truncated` reporting. No flattening into a global offset space. | `tests/selection-ranges.test.ts` (29 tests): forward and backward selections, collapsed selections with differing affinities, all four collapse targets, cross-run/cross-block/cross-section/nested-list/cross-cell ranges, empty-container boundaries, ordered fragment enumeration, opaque content, invalid and foreign endpoints |
| **E** | Position resolution and round-trip | **Resolved** | `resolvePosition` returns the owning block, the inline occurrence and its run-relative offset, adjacent inline content, and the affinity-resolved formatting context (all applicable marks, not a single assumed span). Round-trip is expressed as container address + inline occurrence + run-relative offset; a structural address alone is not claimed to identify a text offset. `comparePositions` separates logical equality from equality including affinity and returns the new `boundary` status for logically-equal-but-affinity-differing pairs. | `tests/position-resolution.test.ts` (20 tests): resolution at ambiguous formatting boundaries, boundary ambiguity, round-trip reconstruction, affinity-aware context, comparison semantics |
| **F** | Mapping requirements and public integration | **Resolved as documented requirements** | The nine public entry points are exported from `src/api.ts` with the runtime vocabularies re-exported; `src/selection/index.ts` publishes `SELECTION_LAYER` as `implemented` for `WE-M1.3`. Future transaction position-mapping requirements and the IME composition requirements are recorded in `milestones/WE-M1.3-PositionAndSelectionContract.md` §8 and §9; no rebasing, transaction, or composition mechanism was implemented. | `tests/selection-canonical-stability.test.ts` (20 tests): position and selection operations leave canonical serialization byte-identical; `tests/module-loading.test.ts` and `e2e/engine/module-loading.spec.ts` exercise the new module in the compiled bundle |
| **G** | Verification and documentation | **Resolved** | Full conformance verification executed on the Windows host and on Linux CI (§5, §5.3); performance and resource evidence in `milestones/WE-M1.3-Performance-Baseline.md` and §7; architecture documentation in `adr/ADR-010-LogicalPositionsAndSelections.md`, `milestones/WE-M1.3-PositionAndSelectionContract.md`, `milestones/WE-M1.3-StoryAndInlineCoverage.md` | all suites above, plus the compatibility suites listed in §5 |

---

## 3. Architectural decisions

All eight authorized decisions are recorded in `adr/ADR-010-LogicalPositionsAndSelections.md` and implemented (not deferred) unless stated otherwise.

| AD | Decision | Implementation |
|---|---|---|
| AD-01 | Container-relative logical offsets with affinity; position identity inherited from its `SnapshotAddress` | `src/selection/types.ts` `DocumentPosition { container, offset, affinity }`; no duplicated identity fields |
| AD-02 | Mark identity is not part of position identity; formatting context resolved from the snapshot at ambiguous boundaries | `resolvePosition` in `src/selection/position.ts`; affinity selects the applicable mark set |
| AD-03 | Code-point logical units; grapheme-cluster caret movement under UAX #29; explicit snapping; no silent normalization | `src/selection/grapheme.ts`; native `Intl.Segmenter` with an explicit refusal policy (§7 and TD-35) |
| AD-04 | Inline logical lengths: text = code points, `lineBreak` = 1, atomic inline = 1, opaque occurrence = 1, mark = 0 | `inlineLogicalLength` in `src/selection/story.ts`; coverage matrix in `milestones/WE-M1.3-StoryAndInlineCoverage.md` |
| AD-05 | Logical upstream/downstream affinity affecting attachment and formatting context only | `POSITION_AFFINITY`; `comparePositions` separates logical from exact equality |
| AD-06 | Anchor/focus preserved; derived ordered range; forward/backward/collapsed; four explicit collapse operations | `src/selection/selection.ts` |
| AD-07 | One main reading-order story across sections; story index is derived snapshot-bound state | `buildStoryIndex` in `src/selection/story.ts`, private `WeakMap` |
| AD-08 | IME composition requirements documented only | documented in `milestones/WE-M1.3-PositionAndSelectionContract.md` §8; no composition session implemented |

---

## 4. Intentional public API changes

| Change | Detail |
|---|---|
| New entry points | `createPosition`, `resolvePosition`, `comparePositions`, `normalizePosition`, `moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`, `selectRange` — all ownership-checked (`isOwnedSnapshot` first), all results `Object.freeze`d |
| New option records | `PositionOptions`, `NormalizeOptions`, `MoveOptions`, `CollapseOptions`, `SelectRangeOptions` — validated before use, omitted means documented default, any other value refused |
| New status value | `SELECTION_STATUS.boundary = 'boundary'`, returned only by `comparePositions` for logically-equal positions whose affinities differ |
| Reused statuses | `ok`, `invalid`, `not-found`, `snapshot-mismatch`, `refused`; foreign-snapshot work refuses with the existing `snapshot-mismatch` status, no new ownership status invented |
| New diagnostic codes | `selection.optionsInvalid`, `selection.offsetInvalid`, `selection.affinityInvalid`, `selection.addressInvalid`, `selection.selectionInvalid`, `selection.containerUnresolved`, `selection.containerNotTextBearing`, `selection.cursorNotCaret`, `selection.cursorBoundary`, `selection.segmenterUnavailable`, `selection.budgetExceeded`, `selection.endpointMismatch`, plus the existing `validation.snapshotUnowned` and `settings.invalid` |
| New runtime vocabularies exported | `SELECTION_STATUS`, `SELECTION_DIRECTION`, `COLLAPSE_TARGET`, `MOVE_DIRECTION`, `POSITION_AFFINITY` |
| New snapshot capability | `Snapshot.inlineContentOf(address)` backed by `src/snapshot/inline-read.ts`: ownership-checked, returns frozen derived records with snapshot-qualified addresses, exposes no mutable canonical object |
| Derived state not serialized | story index, caret offsets, fragments and contexts are derived values; canonical serialization is unchanged (`tests/selection-canonical-stability.test.ts`) |
| Build identity | `ENGINE_BUILD` retargeted `WE-M1.2` → `WE-M1.3`; `ENGINE_VERSION` unchanged at `2.0.0`; host expectations updated in `WebEditor.Tests/EngineInteropTests.cs`, `e2e/blazor/interop.spec.ts`, `e2e/engine/module-loading.spec.ts` |
| Dependency direction | `selection` → snapshot/query infrastructure → canonical model. The canonical model and validation layers gained no selection dependency |

---

## 5. Verification evidence (Windows host, 2026-12-03, reported as measured)

| Command | Result |
|---|---|
| `tsc --p tsconfig.json` (strict) | exit 0, no diagnostics |
| `vitest run` | exit 0, **32 files / 563 tests / 0 failures** (9.38 s); baseline was 25 files / 406 tests |
| `vitest run` (the seven new suites only) | exit 0, 7 files / **157 tests** |
| `vite build` | exit 0, 43 modules transformed, `dist/webeditor-engine.esm.js` 270.66 kB │ gzip 58.17 kB, built in 139 ms |
| `tools/publish-to-blazor.mjs` | `WebEditor/wwwroot/js/engine/index.mjs` **270,667 bytes** (baseline 239,386; **+31,281**) |
| `tools/verify-fixture-provenance.mjs` | exit 0, every committed fixture matches its recorded upstream SHA-256; 19 accept / 34 refuse across 53 fixtures |
| `playwright test` | exit 0, 1/1 (`e2e/engine/module-loading.spec.ts`) |
| `tools/run-blazor-interop.mjs` | exit 0, 2/2 against the live Blazor host; served asset `/js/engine/index.mjs` 270,667 chars, SHA-256 `319530620f942734e9c7dad926349171c97f8fd31479ea452e646548666a5cab`, identical to the bundle built in the same run |
| `dotnet build WebEditor.slnx` | exit 0, 0 warnings / 0 errors |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | exit 0, `dist-verification/wwwroot/js/engine/index.mjs` 270,667 bytes |
| `dotnet test WebEditor.slnx` | exit 0, Failed 0 / Passed 122 / Skipped 0 / Total 122 (net10.0) |
| `tools/measure-m1-3-selection.mjs` | exit 0, seven shapes measured cold and warm (§7) |

### 5.1 Per-suite unit counts

The 25 pre-existing suites keep their WE-M1.2-R1 totals (406 tests). New suites:

| Suite | Tests |
|---|---|
| `tests/position-ownership.test.ts` | 31 |
| `tests/position-resolution.test.ts` | 20 |
| `tests/grapheme-unicode.test.ts` | 21 |
| `tests/cursor-movement.test.ts` | 21 |
| `tests/selection-ranges.test.ts` | 29 |
| `tests/story-order.test.ts` | 15 |
| `tests/selection-canonical-stability.test.ts` | 20 |
| **new total** | **157** |

Total 32 files / 563 tests. No existing test was removed or weakened; `tests/module-loading.test.ts` was migrated only to the new build identity (`@marbletree/webeditor-engine@2.0.0+WE-M1.3`).

### 5.2 Fixture conformance

All 53 pinned upstream fixtures keep their expected runtime outcomes: 19 accepted with exact classification and exact code set, 34 refused with the expected classification and every expected code. The 19 accepted fixtures still produce a valid snapshot, deterministic traversal, authored-ID and registry lookup, reference resolution, source-content preservation, unchanged canonical serialization and byte-identical repeated serialization. `tests/selection-canonical-stability.test.ts` additionally proves that position, cursor and selection operations do not alter canonical serialization of any accepted fixture.

### 5.3 Linux CI evidence

Linux workflow `WE-M1 toolchain verification`, run **`47021002237`** —
https://github.com/MarbleTree/WebEditor/actions/runs/47021002237 — branch `master`, head
`198095d024212d27404ee6f2c83933432b2cc7df` (this WE-M1.3 implementation commit), status `completed`, conclusion **`success`**.

- Job `engine` `143962374194` success: TypeScript strict type check clean; `vite build` published to
  `WebEditor/wwwroot/js/engine/index.mjs` at 270.66 kB (gzip 58.17 kB); `fixtures:verify` 19 accept / 34 refuse across
  the 53-fixture table; `vitest run` **32 files / 563 tests passed** (8.28 s); `playwright test` 1 passed (1.3 s);
  `tools/run-blazor-interop.mjs` served asset 270,667 chars with preflight SHA-256
  `319530620f942734e9c7dad926349171c97f8fd31479ea452e646548666a5cab` identical to the bundle built in the same run and
  2 passed (1.7 s). The only skipped step was "Upload browser failure diagnostics", which is conditional on a failure.
- Job `host` `143962774394` success: `dotnet build WebEditor.slnx` 0 warnings / 0 errors; `dotnet publish` with
  `dist-verification/wwwroot/js/engine/index.mjs` at 270,667 bytes; `dotnet test WebEditor.slnx` Failed 0 / Passed 122 /
  Skipped 0 / Total 122 (13 s, net10.0).

Earlier runs (`46953646706`, `46948552950`, `46851221989`, `46842164623`, `46800101138`, `46800812740`,
`46728648994`, `46727808667`, `46685497358`) are evidence for earlier revisions only and are not reused here.

Follow-up Linux run **`47025910012`** — https://github.com/MarbleTree/WebEditor/actions/runs/47025910012 — head
`3bc956ebdfb4e8f49b7293ad104ef916c105eb72` (the documentation-only commit recording this evidence), status `completed`,
conclusion **`success`** (jobs `engine` `143978643830`, `host` `143979134631`), reproducing the same measurements:
typecheck clean, `vitest run` **32 files / 563 tests passed**, `playwright test` 1 passed, live Blazor interop 2 passed
with the served asset at 270,667 chars and preflight SHA-256
`319530620f942734e9c7dad926349171c97f8fd31479ea452e646548666a5cab` identical to the bundle built in the same run,
`dotnet build WebEditor.slnx` 0 warnings / 0 errors, `dotnet test WebEditor.slnx` Failed 0 / Passed 122 / Total 122.

---

## 6. Acceptance criteria against the milestone exit gate

| Gate | Status |
|---|---|
| 1. All eight architecture decisions implemented or documented as deferred requirements | met (§3; AD-08 documented as a requirement, everything else implemented) |
| 2. Positions and selections snapshot-scoped and independent of the DOM | met — every entry point is ownership-checked; no DOM, browser selection, or Blazor dependency exists in the selection layer |
| 3. Logical offsets and grapheme movement have deterministic, tested semantics | met — 157 new tests, `Intl.Segmenter` policy recorded, refusal instead of silent substitution |
| 4. Story order and nested structural boundaries preserved | met — `tests/story-order.test.ts`, boundary metadata, cross-section and nested-container ranges exercised |
| 5. Selection direction and normalized ranges independently represented | met — `direction` and `collapsed` are separate from the derived `start`/`end` |
| 6. All existing and new verification suites pass | met (§5, §5.3) |
| 7. Canonical serialization unchanged | met — `tests/selection-canonical-stability.test.ts`, fixture provenance unchanged |
| 8. Resource behaviour and performance documented | met — §7 and `milestones/WE-M1.3-Performance-Baseline.md` |
| 9. Completion report reflects the actual implementation | met — this document, written from measured output |
| 10. No WE-M1.4 mutation functionality introduced | met — no mutation, transaction, rebasing, undo/redo, clipboard, DOM Range, IME session, or editing-event code exists |

---

## 7. Performance observations

Runtime: Node v26.14.0, V8 14.6.202.34-node.58, ICU 78.3, `process.versions.unicode` 17.0, `Intl.Segmenter` available.
Windows 11 x64. Bundle 270,667 bytes. GC is not forced, so heap deltas are an upper bound. Full tables are in
`milestones/WE-M1.3-Performance-Baseline.md`; `tools/measure-m1-3-selection.mjs` produced them.

| Shape | Cold (index build) | Warm (repeated query) | Cold/warm ratio |
|---|---|---|---|
| Long text runs | measured | measured | 599.0 |
| Many adjacent formatted runs | measured | measured | 5,852.6 |
| Grapheme-heavy Unicode text | measured | measured | 4,467.3 |
| Wide documents (4,000 containers) | measured | measured | 4,106.5 |
| Deeply nested containers (16 levels) | measured | measured | 42.4 |

Warm per-operation cost: `createPosition` 554–2,310 ns, `resolvePosition` 1,962–14,883 ns, `moveCursor` ≈ 1,000 ns per
grapheme step, `collapseSelection` 44–261 ns, `selectRange` 537–22,345 ns per fragment. Complexity: position creation and
lookup are O(1) against a cached story index; story index construction is O(containers + inline occurrences);
`selectRange` is O(fragments spanned); cursor movement is O(steps) bounded by `MAX_CURSOR_STEPS = 65536`. The index is
rebuilt per snapshot (TD-36); no incremental indexing or structural sharing was introduced.

---

## 8. Remaining technical debt

| ID | Item | Status |
|---|---|---|
| TD-29 … TD-33 | Carried from WE-M1.2 / WE-M1.2-R1 | unchanged (see `WE-TECHNICAL-DEBT.md`) |
| TD-34 | Nested option-record validation: outer option records are proved before any allowance is read, but nested limit records (`settings.wire`, `settings.model`) are read through `wireLimitsOf` / `modelLimitsOf` before `rejectInvalidAllowanceRecord` proves those nested records | **Registered**, carried forward from CP-04; the new selection option records avoid the defect pattern (outer record proved first) |
| TD-35 | Grapheme segmentation depends on the runtime's `Intl.Segmenter` Unicode version (17.0 via ICU 78.3 on Node v26.14.0); conformance evidence is the measured suite, not a pinned UCA table | **Registered** with an explicit refusal policy (`selection.segmenterUnavailable`) and no silent code-point substitution |
| TD-36 | Story and caret indexes are rebuilt per snapshot; no incremental snapshot indexing or structural sharing in this milestone | **Registered**, measured in §7 |
| TD-37 | Intermittent Blazor host startup failure in Linux CI (run `46948552950`) | **Registered**, reproduced as timing not code regression; see §9 |

---

## 9. Known limitations

1. **Grapheme segmentation is runtime-version dependent (TD-35).** The implementation uses the native
   `Intl.Segmenter`, which on this runtime implements Unicode 17.0 segmentation. A different Node/V8/ICU version can
   segment differently for newly assigned or reclassified code points. The policy is explicit: when segmentation is
   unavailable the engine refuses with `selection.segmenterUnavailable`; it never substitutes code-point movement.
   Conformance evidence is the measured suite in `tests/grapheme-unicode.test.ts`, not a pinned upstream table — the
   pinned DocumentPlatform contract defines no segmentation semantics, so grapheme segmentation is a WebEditor-side
   decision.
2. **Nested option-record validation (TD-34)** remains in `src/api.ts` for the pre-existing snapshot/wire settings
   records. The five new selection option records are proved before use; the limitation is not reproduced in the new
   APIs, and it is not fixed here either.
3. **Blazor CI host startup (TD-37)**: run `46948552950` (head `a50458529a77f2b699256a4c26ec08c4d2c4e85b`) concluded
   `failure` on the live-interop step only, while the host build, typecheck, build, fixture provenance, `vitest run` and
   `playwright test` all passed; the same step passed in the adjacent run. Reported as a known intermittent
   environment issue, not a code regression.
4. **Story index cost is per snapshot (TD-36).** Repeated queries against one snapshot are cheap; constructing a
   snapshot-sized index for every snapshot pays O(containers + inline occurrences).
5. **Absolute performance figures are environment-specific.** Only same-run ratios are interpreted.
6. **No caret normalization is applied implicitly.** A logical position at an interior grapheme offset is valid and is
   returned unchanged by `createPosition`; only `normalizePosition` snaps it, in an explicit direction. This is the
   documented distinction between logical validity and interactive caret validity.
7. **Forward and backward movement is reversible on canonical caret positions only.** Normalization of arbitrary
   non-caret positions is not claimed to be reversible.

---

## 10. Deliverables

Created: `WebEditor/Docs/v2/WE-M1.3-Completion.md`,
`WebEditor/Docs/v2/milestones/WE-M1.3-PositionAndSelectionContract.md`,
`WebEditor/Docs/v2/milestones/WE-M1.3-StoryAndInlineCoverage.md`,
`WebEditor/Docs/v2/milestones/WE-M1.3-Performance-Baseline.md`,
`WebEditor/Docs/v2/adr/ADR-010-LogicalPositionsAndSelections.md`,
`WebEditor/Docs/v2/milestones/WE-M1.4-Directive.md` (proposed, not authorized).

Updated: `WebEditor/Docs/v2/milestones/WE-M1.3-Directive.md` (revision 2.0), `WebEditor/Docs/v2/ENGINE_API.md`
(revision 1.2), `WebEditor/Docs/v2/migration-log-v2.md`, `WebEditor/Docs/v2/WE-SECURITY-REGISTER.md` (revision 1.5),
`WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md` (revision 1.6).

Code (implementation commit `198095d024212d27404ee6f2c83933432b2cc7df`, 26 files, +4,561/−14): 8 new engine source
files (`src/selection/{index,types,story,position,grapheme,movement,selection}.ts`, `src/snapshot/inline-read.ts`),
6 engine source files revised (`src/api.ts`, `src/index.ts`, `src/version.ts`, `src/snapshot/snapshot.ts`,
`src/snapshot/types.ts`, `src/traversal/address.ts`), 7 new test suites (157 tests), `tools/measure-m1-3-selection.mjs`
added, and the build-identity expectations retargeted in `tests/module-loading.test.ts`,
`e2e/engine/module-loading.spec.ts`, `e2e/blazor/interop.spec.ts`, `WebEditor.Tests/EngineInteropTests.cs`.

Nothing tracked was removed. No upstream fixture, expectation, or DocumentPlatform file was modified. No mutation,
transaction, position rebasing, undo/redo, history, clipboard, DOM Range synchronization, browser editing event,
production Blazor editing integration, IME session, layout-dependent navigation, table editing command, advanced
formatting authoring, paged or fixed layout, or collaboration functionality was introduced.
