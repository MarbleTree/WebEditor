# WE-M1.3-R1 completion report — Position and selection correctness hardening

## 1. Revisions and authority

| Item | Value |
|---|---|
| Directive | `milestones/WE-M1.3-R1-Directive.md`, **revision 1.0**, status *approved corrective implementation* |
| Predecessor | WE-M1.3 (directive revision 2.0) and its architectural closure, accepted at the WE-M1.3-R1 baseline |
| Repository baseline | `4438ceb6c7504d613d1ae6755930dcc3f9635549` (branch `master`) — the WE-M1.3 CI-evidence commit; re-verified before implementation, working tree clean, and the implementation commit's parent is exactly this commit, so **no drift reconciliation was required** |
| Implementation commit | `4f82853b51ee63d3aa0ff180b136ee8e2dd31d83` (branch `master`, pushed) |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **unchanged**; provenance re-verified in this run, no upstream contract, fixture or expectation was modified |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` (unchanged) |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |
| Successor | WE-M1.4 — **not authorized, not started**; `milestones/WE-M1.4-Directive.md` stays a proposal |

The WE-M1.3 architectural direction was approved; the position and selection model was **not redesigned**. Only the
confirmed findings M13-F01…M13-F05 were addressed, each with a surgical change and permanent regression coverage.

---

## 2. Finding-by-finding disposition

| Finding | Severity | Disposition | Where |
|---|---|---|---|
| M13-F01 | 🟠 HIGH | **Resolved** | `src/selection/story.ts` `caretOffsetsOf()` |
| M13-F02 | 🟠 HIGH | **Resolved** | `src/traversal/types.ts`, `src/selection/story.ts` |
| M13-F03 | 🟡 MEDIUM | **Resolved with a tested resource-bound guarantee** | `src/selection/selection.ts`, `src/selection/types.ts`, `src/api.ts` |
| M13-F04 | 🟡 MEDIUM | **Verified; one confirmed discrepancy corrected** | `src/selection/movement.ts`, `src/selection/position.ts` |
| M13-F05 | 🟡 technical debt | **Retained and documented with conformance evidence** | `src/selection/grapheme.ts`, ADR-010 AD-03, TD-35 |

### M13-F01 — Numerical caret boundary ordering

`caretOffsetsOf()` previously sorted the caret offsets with the default `Array.prototype.sort()`, which is
lexicographical over the stringified numbers: a paragraph longer than ten logical units produced the order
`0, 1, 10, 100, 2, …`, so `caretAt()`'s binary search returned the wrong caret and cursor movement skipped or
duplicated boundaries.

The replacement builds two runs that are already numerically ascending — grapheme boundaries per text run
(`runEdges`) and the before/after boundaries of each atomic inline occurrence and line break (`runJoins`) — and
merges them with `mergeAscendingUnique()`. The result satisfies every required invariant: numerically ascending,
duplicate-free, every value within the container's logical length, inclusive of the container start and end, and
consistent with both grapheme and atomic-inline boundaries. Grapheme safety is unchanged: the grapheme boundaries
come from the same `Intl.Segmenter` walk as before.

Regression coverage (`tests/m13-r1-caret-ordering.test.ts`, 19 tests): ASCII paragraphs of 12, 105 and 1,005
logical units (crossing the 10, 100 and 1,000 boundaries), mixed Unicode paragraphs crossing the same boundaries,
adjacent formatted runs, atomic inline occurrences and line breaks, forward movement through every expected caret
boundary, backward movement through every expected caret boundary, explicit normalization and caret detection at
offsets above 9, and the logical forward/backward round-trip property over canonical caret positions.

### M13-F02 — Structural address integrity

`addressText()` renders a step as `container` or `container[index]` and joins the steps with `.`; that rendering is
ambiguous, so `[{container:'sections',index:0},{container:'blocks',index:0}]` and
`[{container:'sections[0].blocks',index:0}]` produced the same string and the story index resolved whichever
occurrence was inserted last. The defect also affected the pre-existing text-bearing container lookup, which was keyed
by that string.

`src/traversal/types.ts` now provides:

- `structuralPathKey(path)` — an injective serialization over the closed `CONTAINER_CHILD` vocabulary, emitting one
  `container:index;` segment per step, rejecting any unknown container name and any index that is not a nonnegative
  safe integer. Two distinct structural paths can never produce the same key, because the separator cannot appear in a
  container name and each segment carries its own index.
- `structuralPathsEqual(first, second)` — exact element-wise path verification.

`src/selection/story.ts` indexes text-bearing containers by `structuralPathKey` and `entryForAddress()` proves
membership through the chain *snapshot identity → key lookup → exact path comparison*, so a colliding or malformed
path cannot borrow an unrelated entry. `addressText()` is retained unchanged as a **diagnostic display representation**
and is no longer used as an identity key anywhere in the engine. No second structural addressing model was introduced:
the accepted `StructuralPath` shape and `SnapshotAddress` carrier are unchanged.

Regression coverage (`tests/m13-r1-address-integrity.test.ts`, 19 tests): the deliberately colliding malformed paths
above, unknown container names, invalid structural containment, out-of-range indexes, non-safe-integer and negative
indexes, foreign-snapshot addresses, independently built identical-content snapshots, and position creation,
resolution, comparison, normalization, movement and selection operations over the corrected identity.

### M13-F03 — Selection enumeration resource bounds

`selectRange()` bounded only text-bearing fragments through `maxFragments`; occurrence spans and structural boundary
records grew with the document unbounded, and an omitted allowance meant *unbounded* rather than the documented
ceiling, so a caller could ask for an enumeration whose allocation was limited only by the document.

The enumeration now budgets **three record classes independently**, each with its own ceiling:

| Allowance | Records bounded | Ceiling |
|---|---|---:|
| `maxFragments` | text-bearing `SelectionFragment`s | `MAX_SELECTION_FRAGMENTS = 65536` |
| `maxSpans` | `OccurrenceSpan`s across every fragment | `MAX_SELECTION_SPANS = 65536` |
| `maxBoundaries` | non-text-bearing `BoundaryRecord`s | `MAX_SELECTION_BOUNDARIES = 65536` |

Semantics delivered:

- **Defaults and ceilings.** An omitted or `null` allowance is the ceiling, not an unbound; a supplied allowance must
  be a safe integer between 1 and its ceiling, otherwise the call refuses with `settings.invalid`-style option
  validation (`selection.budgetExceeded` naming the offending key) **before** any range work begins.
- **Counted before allocated.** Fragment counts come from the story ordinals, boundary counts from the cumulative
  non-text prefix (`nonTextPrefix`), and span counts from two binary searches per fragment over the strictly
  increasing per-occurrence prefix. No record is allocated until every allowance has been checked, so an
  over-allowance range allocates nothing.
- **All-or-nothing preserved.** Exhaustion refuses with status `refused`, `truncated: true`, empty `fragments` and
  `boundaries`, and one diagnostic naming the actual count and the allowance. No partial range is ever returned, and
  reading order is unchanged.

Regression coverage (`tests/m13-r1-selection-budgets.test.ts`, 20 tests): wide documents, many inline runs inside one
paragraph, ranges containing many non-text-bearing blocks, each allowance at its ceiling and one past it, malformed
allowance values, and the new proof that an enumeration naming **no** allowance still stops at the ceiling — a
paragraph with 65,537 inline runs (logical length 131,074) enumerated with `null` options refuses with
`truncated: true`, zero fragments and zero boundaries, and a diagnostic naming "65537 occurrence spans".

### M13-F04 — Snapshot mismatch and runtime validation audit

All nine public entry points (`createPosition`, `resolvePosition`, `comparePositions`, `normalizePosition`,
`moveCursor`, `createSelection`, `getSelectionRange`, `collapseSelection`, `selectRange`) were audited against
malformed **data-only** runtime inputs at the compiled-JavaScript boundary, not only against TypeScript
compile-time restrictions.

One confirmed discrepancy: the exported `moveCursor()` wrapper classified only the origin position through a partial
check, so a foreign-snapshot position could reach the internal movement implementation and answer from the target
snapshot's own caret table instead of refusing. The wrapper now classifies through the shared `locate()` path
exported from `src/selection/position.ts`, so a foreign position refuses with the existing `snapshot-mismatch`
status and `position: null`, exactly as the other eight entry points do. No new mismatch vocabulary was introduced.

Regression coverage (`tests/m13-r1-api-audit.test.ts`, 31 tests) plus `e2e/engine/selection-runtime.spec.ts`, which
exercises ownership and malformed input against the **compiled bundle** rather than the TypeScript sources.

### M13-F05 — Unicode compatibility and documentation

The native `Intl.Segmenter` implementation is retained; no correctness defect was found, so no replacement was
introduced. Documented in ADR-010 AD-03 (and its new WE-M1.3-R1 amendments) and in TD-35:

- **Tested versions.** Node v26.14.0, V8 14.6.202.34-node.58, ICU 78.3, `process.versions.unicode` = 17.0.
- **Compatibility policy.** Refusal, not substitution: with no grapheme segmenter the movement surface returns
  `selection.segmenterUnavailable`; code-point movement is never silently substituted.
- **Runtime-dependent limitation.** Segmentation results are Unicode-version dependent. No cross-runtime
  determinism is claimed; the evidence is scoped to the measured version above.
- **Conformance evidence.** `tests/m13-r1-grapheme-conformance.test.ts` (19 tests) and
  `tests/grapheme-unicode.test.ts` pin UAX #29 behaviour over combining sequences, ZWJ emoji families, regional-indicator
  sequences (including four consecutive indicators and odd counts), variation selectors, Indic viraha forms, Hangul
  jamo/syllables, `\r\n`, control characters, and clusters that span adjacent formatted text runs.
- **Future adoption criteria.** A version-pinned segmentation implementation is adopted only when a table-driven
  UAX #29 segmenter (or a pinned ICU build) is vendored, the pinned Unicode version is recorded in the same places,
  and both suites pass against the pinned implementation without weakening either. That decision is not authorized at
  WE-M1.3-R1.

---

## 3. Delivered contracts unchanged

Container-relative logical positions, code-point offsets, grapheme-safe caret movement, snapshot-specific identity,
upstream/downstream affinity, directed anchor/focus selections, ordered selection ranges, private snapshot-bound story
caches and canonical serialization stability are all preserved. The public surface is still the same nine entry
points; `SelectRangeOptions` gained two allowance keys (`maxSpans`, `maxBoundaries`) alongside `maxFragments`.

---

## 4. Verification evidence (Windows host, 2026-12-03, reported as measured)

| Command | Exit | Result |
|---|---:|---|
| `tsc --p tsconfig.json` (strict) | 0 | no diagnostics |
| `vitest run` | 0 | **37 files / 671 tests / 0 failures** (4.01 s) — 563 inherited tests preserved, 108 new |
| `vitest run` (the five R1 suites alone) | 0 | 5 files / 108 tests |
| `tools/verify-fixture-provenance.mjs` | 0 | provenance verified against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; 54 files recorded/present; 19 accept / 34 refuse (1 `migrationRequired`, 1 `recoveryNeeded`, 15 `semantic`, 12 `structural`, 3 `syntax`, 2 `unsupportedCapability`) |
| `vite build` | 0 | 43 modules transformed, `dist/webeditor-engine.esm.js` 273.04 kB │ gzip 58.69 kB, built in 67 ms |
| `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` at **273,043 bytes** (WE-M1.3 baseline 270,667; +2,376) |
| `playwright test` | 0 | **2/2** — `e2e/engine/module-loading.spec.ts`, `e2e/engine/selection-runtime.spec.ts` (1.5 s) |
| `tools/run-blazor-interop.mjs` | 0 | live host at `http://localhost:5190`, served asset **273,043 chars**, preflight SHA-256 `0a4d61b031000975346be5ec9f5f81515ab11b5daa5cbfe224ffe120c0f590c4` identical to the bundle built in the same run, **2/2** Playwright specs passed |
| `dotnet restore/build WebEditor.slnx` | 0 | `Build succeeded. 0 Warning(s) 0 Error(s)` (5.66 s) |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `dist-verification/wwwroot/js/engine/index.mjs` at 273,043 bytes |
| `dotnet test WebEditor.slnx` | 0 | Failed 0 / **Passed 122** / Skipped 0 / Total 122 (25 s, net10.0) |
| `tools/measure-m1-3-selection.mjs` | 0 | seven shapes measured cold, warm and budget-exhausted (§5) |

No existing test was removed or weakened. The 19 accepted fixtures still produce canonical byte-stable round trips, and
`tests/selection-canonical-stability.test.ts` proves position, cursor and selection operations leave canonical
serialization byte-identical.

### 4.1 Per-suite new-test counts

| Suite | Tests |
|---|---:|
| `tests/m13-r1-caret-ordering.test.ts` | 19 |
| `tests/m13-r1-address-integrity.test.ts` | 19 |
| `tests/m13-r1-api-audit.test.ts` | 31 |
| `tests/m13-r1-grapheme-conformance.test.ts` | 19 |
| `tests/m13-r1-selection-budgets.test.ts` | 20 |
| **New total** | **108** |
| Inherited at the WE-M1.3 baseline | 563 (32 files) |
| **Total after WE-M1.3-R1** | **671 (37 files)** |

### 4.2 Linux CI evidence

Linux workflow run **`47049987522`** — https://github.com/MarbleTree/WebEditor/actions/runs/47049987522 — workflow `WE-M1 toolchain verification`, branch `master`, head `4f82853b51ee63d3aa0ff180b136ee8e2dd31d83` (this WE-M1.3-R1 implementation commit), status `completed`, conclusion **`success`** (run started 2026-12-03T06:26:01Z, completed 2026-12-03T06:28:39Z, attempt 1).

| Job | Job ID | Result |
|---|---|---|
| `engine` | `144059200335` | success |
| `host` | `144059734538` | success |

`engine` job steps, all `success`: Pin Node.js toolchain, Record Node.js and npm versions, Restore Node dependencies (`npm ci`), TypeScript strict type check, Editor engine build (publishes the Blazor asset), Verify upstream fixture provenance, Vitest unit tests (14 s), Install Chromium for Playwright, Playwright browser smoke tests, Live Blazor host browser interop test. The only non-success step is the conditional `Upload browser failure diagnostics`, conclusion `skipped`, which is only reached when a browser step fails.

`host` job steps, all `success`: Publish the engine bundle into the Blazor asset root, Record Node.js and npm versions, Report .NET toolchain version, Restore .NET dependencies, Build .NET host, Publish .NET host and verify the generated engine asset is in the publish output, .NET tests (xUnit, bUnit, Blazor JS interop).

The Linux run reproduces the Windows measurements for this head: typecheck clean, `vitest run` 37 files / 671 tests passed, `playwright test` 2 passed (2.1 s), live Blazor interop 2 passed (2.9 s) with the served asset at 273,043 chars and preflight SHA-256 `0a4d61b031000975346be5ec9f5f81515ab11b5daa5cbfe224ffe120c0f590c4` identical to the bundle built in the same run, `dotnet build WebEditor.slnx` 0 warnings / 0 errors, `dotnet test WebEditor.slnx` Failed 0 / Passed 122 / Skipped 0 / Total 122 (8 s, net10.0). The Linux engine job runs Node v26.13.1 against the Windows run's Node v26.14.0, so the `m13-r1-grapheme-conformance` suite (19 tests) is green on both runtimes; this is conformance evidence on two runtimes, not a claim of cross-runtime deterministic segmentation (see M13-F05 and TD-35). Runs `47021002237`, `47025910012` and `47027506995` are evidence for the WE-M1.3 revision only and are not reused as evidence for this revision.

Follow-up Linux run **`47053668017`** — https://github.com/MarbleTree/WebEditor/actions/runs/47053668017 — branch `master`, head `4cd107410e15eb6d92128db8fe6466261fcbdf3d` (the documentation-only commit recording this evidence), status `completed`, conclusion **`success`** (started 2026-12-03T06:54:41Z, completed 2026-12-03T06:57:08Z, attempt 1), jobs `engine` `144071597593` and `host` `144071983962`, both success with the same step set and the same conditional `Upload browser failure diagnostics` step `skipped`. That run reproduces the same measurements on the documentation head: typecheck clean, `vitest run` 37 files / 671 tests passed, `playwright test` 2 passed, live Blazor interop 2 passed with the served asset at 273,043 chars, `dotnet build WebEditor.slnx` 0 warnings / 0 errors, `dotnet test WebEditor.slnx` Failed 0 / Passed 122 / Total 122. No code, test, fixture or project file changed between the two heads.

---

## 5. Performance observations (measured, `tools/measure-m1-3-selection.mjs`, bundle 273,043 bytes)

Runtime: node 26.14.0, unicode 17.0, `Intl.Segmenter` present. Full tables are in
`milestones/WE-M1.3-Performance-Baseline.md` §6 (the WE-M1.3-R1 addendum).

| shape | text-bearing containers | fragments | spans | boundaries |
|---|---:|---:|---:|---:|
| long text runs | 8 | 8 | 7 | 0 |
| many adjacent formatted runs | 8 | 8 | 3,584 | 0 |
| grapheme-heavy unicode text | 8 | 8 | 1,792 | 0 |
| wide document | 4,000 | 4,000 | 3,999 | 0 |
| deeply nested containers | 1 | 1 | 0 | 0 |
| many non-text-bearing blocks | 2 | 2 | 1 | 2,000 |
| many inline runs in one paragraph | 2 | 2 | 2,000 | 0 |

- Cold-versus-warm ratios (one-time story build versus cached query): 402.5, 5,727.4, 3,848.7, 16,953.9, 47.4,
  5,124.1, 5,149.7 — the same shape as the WE-M1.3 baseline, i.e. the corrections did not change the asymptotics.
- `selectRange` on the wide document costs 1,212 ns/fragment (97.0 ms for 4,000 fragments × 20 repetitions); the
  refusal path costs 1,426 ns per call, a **323.3×** reduction against the full enumeration.
- Budget exhaustion with every allowance set to 1 refuses in 0.2–0.3 ms and allocates **0 records** in six of the
  seven shapes. The exception is *deeply nested containers*, whose range holds a single fragment and therefore **fits**
  the allowances: that row measures a successful enumeration (status `ok`, `truncated: false`, 1 allocated record), not
  a refusal, and is reported as such.
- Heap figures are cumulative watermarks within one process (no forced garbage collection in this runtime), as in the
  WE-M1.3 baseline.

---

## 6. Acceptance criteria against the WE-M1.3-R1 exit gate

| # | Gate | Status |
|---|---|---|
| 1 | M13-F01 and M13-F02 resolved | Met — numerical caret merge and collision-free structural identity, each with 19 permanent regression tests |
| 2 | M13-F03 has a tested resource-bound guarantee | Met — three allowances, 65,536 ceilings, counted before allocation, all-or-nothing refusal, 20 tests |
| 3 | M13-F04 verified and any confirmed discrepancy corrected | Met — the `moveCursor` wrapper discrepancy corrected; 31 audit tests plus a compiled-bundle spec |
| 4 | M13-F05 documented with conformance evidence and technical debt | Met — versions, refusal policy, limitations and adoption criteria recorded; TD-35 extended |
| 5 | All existing and new verification suites pass | Met — 671 TypeScript tests, 122 .NET tests, 2 Playwright specs, 2 live Blazor specs, 53 fixtures |
| 6 | Canonical DJSON output unchanged | Met — no writer, model or validation change; canonical-stability suite green; fixture round trips byte-identical |
| 7 | The completion report reflects the actual implementation | Met — every figure above is measured output from this run |

No WE-M1.4 mutation functionality, transaction, rebasing, undo/redo, history, clipboard, DOM synchronization, IME
session, rendering change or upstream contract change was introduced.

---

## 7. Remaining limitations and technical debt

Carried forward unchanged: TD-34 nested option-record validation in `src/api.ts`, TD-35 grapheme segmentation
version dependency (extended by the M13-F05 documentation in this milestone), TD-36 per-snapshot story and caret index,
TD-37 intermittent Blazor CI host startup.

New debt registered by WE-M1.3-R1 itself (TD-38…TD-40, `WE-TECHNICAL-DEBT.md` §9): the story index still performs one
sort of the block paths per snapshot and linear ancestor-address derivation per fragment (recorded as optimization
opportunities, not defects); the caret table of a queried container is retained for the snapshot's lifetime; and the
selection-layer ceilings are fixed constants rather than settings-derived limits.

---

## 8. Deliverables

Created: `milestones/WE-M1.3-R1-Directive.md` (revision 1.0), `WE-M1.3-R1-Completion.md`.

Updated: `ENGINE_API.md` (revision 1.3), `adr/ADR-010-LogicalPositionsAndSelections.md` (R1 amendments),
`milestones/WE-M1.3-PositionAndSelectionContract.md`, `milestones/WE-M1.3-Performance-Baseline.md` (R1 addendum),
`WE-SECURITY-REGISTER.md` (revision 1.6), `WE-TECHNICAL-DEBT.md` (revision 1.7, TD-38…TD-40),
`migration-log-v2.md` (WE-M1.3-R1 entry), and `milestones/WE-M1.4-Directive.md` retargeted to the corrected baseline
(still **proposed, not authorized**).
