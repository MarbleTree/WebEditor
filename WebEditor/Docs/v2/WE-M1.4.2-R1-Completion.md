# WE-M1.4.2-R1 — Text Mutation Corrective Hardening: Completion Report

**Directive revision:** 1.0 (see `milestones/WE-M1.4.2-R1-Directive.md`)
**Date:** 2026-12-05
**Status:** **implementation complete, submitted for architectural review.**
**Authorization:** authorized by WE-M1.4.2-R1 directive revision 1.0. WE-M1.4.2's architecture is approved;
WE-M1.4.3 remains **not authorized** until architectural acceptance of this corrective patch.
**Predecessor:** WE-M1.4.2 (`9a62bdb5216d4c87d4f50d48186ce8e1c1923577`; see `WE-M1.4.2-Completion.md`).
**Successor:** WE-M1.4.3 (planned subject to acceptance of this corrective patch; **not authorized** by this revision).
**Disposition:** WE-M1.4.2-R1 is **conditionally accepted** (accepted implementation baseline `6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`).
The two remaining corrections became mandatory entry prerequisites for WE-M1.4.3 and are delivered as **WE-M1.4.3-CP0**
(see §15). No R2 milestone was created.

---

## 1. Baseline re-verification

| Item | Expected | Actual | Status |
|---|---|---|---|
| Repository baseline | `02311e49593c367846cd31ec023a8f888ab05159` | `git rev-parse origin/master` = `02311e49593c367846cd31ec023a8f888ab05159` | ✅ |
| Implementation under review | `9a62bdb5216d4c87d4f50d48186ce8e1c1923577` | parent chain `02311e4` → `56023b2` (docs) → `9a62bdb` (implementation) | ✅ |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` | unchanged; `DocumentPlatform` not touched | ✅ |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` | unchanged | ✅ |
| Engine bundle at the baseline | 322,910 bytes | 322,910 bytes (WE-M1.4.2 published asset) | ✅ |
| TypeScript tests at the baseline | 1,163 (55 files) | 1,163 passed, 55 files | ✅ |
| .NET tests | 122 | 122 passed | ✅ |
| Upstream fixtures | 53 (19 accept / 34 refuse) | 19 accept / 34 refuse | ✅ |

**Discrepancies found at re-verification: none.** The only reported baseline drift was the expected one — the
repository baseline is the WE-M1.4.2 migration-log entry commit, one documentation commit ahead of the implementation
commit under review.

---

## 2. Architectural answers A–H as delivered

| Answer | Disposition in this patch |
|---|---|
| **A — Replacement mapping** | Implemented exactly as approved. `applySteps` in `src/transactions/mapping.ts` already satisfied the rule for every `A ≤ offset ≤ B` (each endpoint collapses to the side its own affinity selects); the reported-gap annotations were removed from `WE-M1.4-PositionMappingContract.md` §5 and the rule recorded as architecturally approved, together with the new §13 amendment table and the ADR-011 amendment row. |
| **B — Interior-grapheme refusal** | Reuses `selection.cursorNotCaret` (`src/selection/types.ts`); no new diagnostic code introduced. |
| **C — Formatting inheritance** | Empty inline-mark sets are produced when the affinity-selected neighbour is absent, atomic or otherwise not a supported text run; an empty container inherits no marks; paragraph properties and document-level styles are preserved; no search across atomic occurrences; no pending typing marks. Recorded in ADR-011. |
| **D — Replacement inheritance** | Implemented: `inheritAffinity = range.collapsed ? selection.focus.affinity : start.affinity`, resolved before any content is deleted or modified. Covered by the collapsed-selection tests in `m14-2-r1-empty-edits.test.ts` and the inherited `m14-2-text-replacement` suite. |
| **E — Affected-occurrence allowance** | Default corrected to **1024** (ceiling 65536 retained) in `src/transactions/limits.ts`; recorded in ADR-011 and the security register. |
| **F — Atomic occurrences** | Deletion of a completely selected, supported, nonopaque atomic occurrence is approved and implemented (logical length one); an occurrence beginning at the deletion end is not selected; unsupported inline link occurrences still refuse. |
| **G — Empty code content** | Deleting all content of a `code` container refuses with `invalid` / `validation.blockPayloadInvalid` from the pinned canonical validator; the engine does not convert, remove or pad the block. Regression evidence in `m14-2-r1-zero-length-runs.test.ts` and `m14-2-r1-inherited-limits.test.ts`. |
| **H — Technical debt** | TD-44 and TD-46 remain open; TD-47 and TD-48 remain deferred with accurate wording; no JavaScript sandboxing was attempted. Arbitrary caller-executed JavaScript is distinguished from engine-controlled resource consumption in the security register (SEC-08/SEC-11). |

---

## 3. Corrective findings

### M14.2-F01 — Preserve semantic metadata

* **Confirmed behavior (defect).** Every reconstruction of an existing text run went through `blankTextRun()`, which
  emitted only `{ type, text, marks }`. Slices of a run carrying canonical `x` or an unknown payload therefore lost that
  metadata on insertion, partial deletion and partial replacement, and merged runs lost it too.
* **Root cause.** `blankTextRun()` conflated two responsibilities: creating a *new* run (which legitimately carries only
  inherited marks) and *reconstructing* an existing one (which must carry the run's own fields).
* **Correction.** Added `sliceTextRun(source, text)` → `{ ...source, text }` and `mergeTextRuns(left, right)` →
  `{ ...left, text: left.text + right.text }`; `blankTextRun()` is now used **only** for newly inserted text.
  `carriersPresent(item)` detects canonical `x` or an unknown payload on a text run: a run that must be **split** refuses
  with `transaction.resultInvalid` (the partitioning semantics of that payload are undefined, so it cannot be duplicated
  to both sides), and a run that would be **removed as a whole** refuses for the same reason. Non-text occurrences are
  **not** carrier-checked: removing a whole atomic occurrence carries its own payload away with it, which is authorized
  (answer F) — this is why bookmark deletion inside a metadata-bearing paragraph succeeds.
* **Source-level justification for the pinned fields.** `InlineItemModel` (`src/validation/kinds.ts:236–247`) is
  `{ type, text, kind, clear, noteId, description, marks, image, x, unknown }`. `clear` and `description` are rejected on
  plain text runs by the pinned validator (`validation.blockPayloadInvalid`, "The field clear belongs to a different
  resource kind"), so the regression fixtures use `x` (a text-run field) and `unknown` (the opaque bag) rather than
  inventing fields. Bookmark canonical fields (`name`, `edge`) live in the occurrence's `unknown` bag, which is why the
  carrier check is confined to text runs.
* **Regression coverage.** `tests/m14-2-r1-metadata-preservation.test.ts` — 14 tests: insertion inside a metadata-bearing
  run refuses rather than duplicating metadata; a surviving slice keeps every authored field of the run it came from
  (`x`, `unknown`, `kind`, `clear`, `noteId`, `description`, marks); merging equivalent runs keeps their shared metadata
  exactly once; unrelated metadata is never touched; bookmark deletion inside a metadata-bearing paragraph succeeds and
  preserves the surviving run's `x`; unrelated extension data survives; the origin snapshot is unchanged after success and
  refusal.
* **Remaining limitation.** Refusal is deliberately conservative: an edit that would split a run carrying `x` or unknown
  data is rejected rather than given an invented partitioning rule. Widening that behavior needs a semantic review of
  those fields (see the architectural questions).

### M14.2-F02 — Bound local normalization

* **Confirmed behavior (defect).** The merge loop merged a created run with its predecessor, then re-marked the merged
  result as created and stepped the index back, so a chain of metadata-equivalent runs could be absorbed without bound —
  O(chain) work and array `splice` per merge, bypassing the affected-occurrence allowance.
* **Correction.** The window is now explicit and charged during **planning**: `windowStart = firstCreated > 0 ? firstCreated - 1 : 0`
  and `windowEnd = lastCreated + 1 < content.length ? lastCreated + 1 : content.length - 1`, i.e. the created runs plus at
  most one immediate neighbour on each side. Those neighbours are charged to `maxAffectedOccurrences` before any result
  structure is allocated, so the allowance cannot be bypassed through merging. Execution rebuilds the window once into a
  fresh array (left-associative fold, no per-merge `splice`) and copies it back; runs outside the window are never examined.
* **Charging rule (documented in `textMutation.ts` and TransactionContract §6.1).** The window charge is the number of
  immediate neighbours that participate: 0, 1 or 2. A middle insertion in a long chain therefore charges 6 = target run
  + 2 neighbours + 3 created runs; an allowance of 5 refuses and 6 applies.
* **Regression coverage.** `tests/m14-2-r1-normalization-window.test.ts` — 15 tests: insertion, deletion and replacement
  in the middle run of a 12-run chain of metadata-equivalent runs (unrelated boundaries preserved, exactly two runs
  absorbed); a chain of metadata-distinct runs (zero absorbed); the exact normalization-window budget and one occurrence
  beyond it; deterministic byte-identical canonical output for repeated identical inputs.
* **Measured effect.** The locality evidence is structural, not a timing comparison: the 4,000-run chain absorbs exactly
  **2** runs (4,000 → 3,998) and the metadata-distinct chain absorbs **0**, so the number of runs rebuilt does not grow
  with chain length, and the window charge stays **6** regardless of the chain length (allowance 5 refuses, 6 applies).
  §7 measures warm total-transaction latency on the 4,000-run shapes only; no isolated normalization-phase timing was
  taken and **no statistical-equivalence claim is made** between differently-sized shapes.

### M14.2-F03 — Empty edit behavior

* **Correction.** `planTextMutation` returns a `noChange` plan before any window walk when `endOffset === startOffset`
  and `insertedLength === 0`, after ownership, command-shape, target and endpoint preconditions have been validated.
  `applyTextMutationCommand` then returns `{ ok, changed: false, step: null }`, and `execution.ts` step 7b short-circuits
  a single-command transaction that `isLogicallyEmptyTextEdit(origin, command)` proves to be a valid no-change **before**
  working-copy acquisition: it publishes `no-change` with the exact origin snapshot, an identity mapping,
  `commandsApplied: 0`, `diagnostics: []`, `truncated: false`.
* **Endpoint preconditions are not bypassed.** Foreign or malformed endpoints, non-caret selections and interior-grapheme
  endpoints still refuse (`selection.cursorNotCaret`) even when the edit is logically empty.
* **Accepted weakening (documented, not silent).** An unfaithful working copy would now answer no-change instead of
  `workingCopyUnavailable` for a provably empty edit. The working copy is an engine invariant rather than caller input,
  and the command cannot alter canonical content; this is recorded in TransactionContract §12.
* **Regression coverage.** `tests/m14-2-r1-empty-edits.test.ts` — 20 tests: empty insertion at start, middle and end;
  empty insertion inside a formatted and inside a metadata-bearing run; collapsed deletion and collapsed replacement with
  empty text; equivalent adjacent runs; restrictive affected-occurrence allowances; foreign or malformed endpoints;
  interior-grapheme endpoint refusal; no-change preserves the exact snapshot identity and charges no budget.

### M14.2-F04 — Repeated prefix offsets (tolerated zero-length runs)

* **Confirmed behavior (defect).** Zero-length text runs inside the affected window produced negative slice lengths and
  were silently dropped, so tolerated canonical occurrences disappeared and the fold re-merged across them.
* **Correction.** Zero-length text runs are preserved verbatim and act as a **barrier** in the bounded fold: the outer
  guard requires `current.text !== ''` and the inner scan stops at `candidate.text === ''`. No mutation introduces a new
  empty run, and no unrelated canonical warning is repaired. Where preservation would conflict with a supported mutation
  the operation refuses rather than inventing a policy (deleting all content of a `code` container answers
  `validation.blockPayloadInvalid`, answer G).
* **Regression coverage.** `tests/m14-2-r1-zero-length-runs.test.ts` — 14 tests: leading, trailing and consecutive empty
  runs preserved; an empty run between differently formatted runs stays a barrier; empty runs at insertion and deletion
  boundaries; an empty run inside a nonempty selected range preserved; no mutation repairs an unrelated warning or
  manufactures an empty run.
* **Canonical facts recorded in the tests.** The shorthand `{ "text": "" }` binds `type: ''` and is refused
  (`validation.inlineTypeUnknown`); an empty run must be written `{ "type": "text", "text": "" }`, which yields the
  tolerated **warning** `validation.textEmpty`; the canonical writer omits `text` for empty runs.

### M14.2-F05 — Warning preservation and inherited constraints

* **Confirmed behavior (defect).** `createSnapshot` received only `{ maxNodes: limits.maxResultNodes }`, so every other
  model limit came from the global defaults rather than the origin's applicable limits, and the result's validation
  diagnostics were discarded.
* **Correction.** `execution.ts` now constructs the result snapshot under the origin's inherited limit family:
  `resultModelLimits = { maxNodes: limits.maxResultNodes }` plus `maxBlockDepth`, `maxListDepth` and `maxTableDepth`
  re-derived from `origin.limits.depthBound` through the documented inverse
  `depthBound = (maxBlockDepth + maxListDepth + maxTableDepth) × 4 + 16` with the default distribution, guarded by
  `MODEL_DEPTH_CEILING`, and `maxDiagnostics` inherited from `origin.limits.maxDiagnostics` unless the transaction
  options override it. Only `maxNodes` is narrowed (by `maxResultNodes`); no unrelated limit is widened.
* **Warning policy (documented in TransactionContract §12).** `applied` outcomes publish with `diagnostics: []`:
  diagnostics carry refusal findings, and a result carrying canonical **warnings** publishes because the accepted snapshot
  layer accepts warnings; canonical **errors** refuse the transaction. Meaningful diagnostics are never silently discarded
  from a refusal. Evidence is produced by re-validating the result's canonical text through the public
  `validateDocument(loadDocument(text, null).document, null)` path, which shows the tolerated warning preserved and no
  new violation introduced.
* **Regression coverage.** `tests/m14-2-r1-inherited-limits.test.ts` — 10 tests: a tolerated warning survives without a
  new violation; a result that would be canonically invalid refuses atomically; the limit family the origin was built under
  is inherited by the result snapshot; failure atomicity under the inherited limits.
* **Source-level justification (no change needed).** The origin snapshot is never mutated on any path: `execution.ts`
  returns `origin` itself for no-change and a fresh snapshot for `applied`, and refuses without touching it; the
  permanent `m14-2-atomicity` suite re-asserts byte-identity after every outcome.

---

## 4. Changed files

**Modified (engine):**

* `src/transactions/textMutation.ts` — +300 lines net: `noChange`/`inheritAffinity` plan fields, `sliceTextRun`,
  `mergeTextRuns`, `carriersPresent`, answer-D focus affinity, the F03 empty-edit plan short-circuit, the F04 zero-length
  preservation and fold barrier, the F02 neighbour charge and bounded fold, the F01 carrier refusals, the exported
  `isLogicallyEmptyTextEdit`, and the updated budget-unit header comment.
* `src/transactions/execution.ts` — +52 lines net: step 7b empty-edit short-circuit, the F05 inherited depth family and
  `maxDiagnostics` in `createSnapshot`, plus the two new imports.

**Created (engine):**

* `tests/m14-2-r1-metadata-preservation.test.ts` (14 tests)
* `tests/m14-2-r1-normalization-window.test.ts` (15 tests)
* `tests/m14-2-r1-empty-edits.test.ts` (20 tests)
* `tests/m14-2-r1-zero-length-runs.test.ts` (14 tests)
* `tests/m14-2-r1-inherited-limits.test.ts` (10 tests)
* `tools/measure-m1-4-2-r1-normalization.mjs` (targeted normalization-window and empty-edit measurements)

**Modified (documentation):** `Docs/v2/ROADMAP.md`, `Docs/v2/ENGINE_API.md`,
`Docs/v2/milestones/WE-M1.4-TransactionContract.md`, `Docs/v2/milestones/WE-M1.4-PositionMappingContract.md`,
`Docs/v2/milestones/WE-M1.4-CommandCoverage.md`, `Docs/v2/milestones/WE-M1.4-Performance-Baseline.md`,
`Docs/v2/adr/ADR-011-TransactionsAndPositionMapping.md`, `Docs/v2/WE-SECURITY-REGISTER.md`,
`Docs/v2/WE-TECHNICAL-DEBT.md`, `Docs/v2/migration-log-v2.md`.

**Created (documentation):** `Docs/v2/milestones/WE-M1.4.2-R1-Directive.md`, `Docs/v2/WE-M1.4.2-R1-Completion.md`.

No public signature changed; no `DocumentPlatform` or upstream contract file was touched.

---

## 5. Mapping behavior as delivered

* Mapping is derived from executed mutations, never inferred by comparing snapshots.
* Insertion, deletion and replacement step replay is unchanged from WE-M1.4.2 and already satisfied answer A; the
  replacement rule is now documented as approved rather than as a reported gap.
* No-change results publish an identity mapping bound to the origin snapshot (`createIdentityMapping(origin)`), including
  the new F03 short-circuit path.
* Mapped addresses rebind to the result snapshot; foreign-snapshot mapping attempts refuse; published mapping records are
  deep-owned and immutable.
* Full-position change metadata now matches the implementation: no-change preserves the original snapshot identity and
  reports `commandsApplied: 0`.

---

## 6. Resource-budget accounting as delivered

| Allowance | Default / ceiling | Unit and charging rule after this patch |
|---|---|---|
| `maxAffectedOccurrences` | **1024** / 65536 | Origin occurrences the command will rewrite (target runs, atomic occurrences, runs wholly inside the range) **plus** newly created runs **plus** the immediate normalization neighbours (0–2). Charged during planning, before allocation; unbypassable through merging. |
| `maxStructuralChanges` | 1024 / 65536 | One per container whose run list is rewritten (always 1 for a supported text command). |
| `maxResultNodes` | origin-derived | Result structural node count. |
| `maxMappingSteps` | 1024 / 65536 | One step per executed mutation. |
| `maxAddressCorrections` | 1024 / 65536 | Addresses rebound by the published mapping. |
| `maxInsertedCodePoints` | 65536 / 1048576 | Enforced (unchanged). |
| `maxWorkingCopyNodes` | origin-derived | Enforced (unchanged); **not** consumed by a proven empty edit. |
| `maxCommands` | 256 / 4096 | Enforced (unchanged). |
| `maxDiagnostics` | 1024 | Now inherited from the origin snapshot when the transaction options do not override it. |

Budget refusals publish no snapshot and no mapping. Predictable over-budget mutations are rejected during planning before
oversized result structures are allocated.

---

## 7. Performance measurements (actual)

Methodology: Node.js v26.14.0 (same runtime as the WE-M1.4.2 baseline), Windows 11, `tools/measure-m1-4-2-r1-normalization.mjs`
run against the freshly built bundle; 20 discarded warm-up iterations then 100 measured iterations per operation;
`performance.now()` milliseconds per operation; peak `process.env` heap RSS reported by the tool. Cold = first transaction
on a freshly loaded snapshot; warm = repeated identical transactions.

| Shape (runs / canonical bytes / structural nodes) | Cold insert | Warm insert | Warm delete | Warm replace | Budget refusal | Empty edit |
|---|---|---|---|---|---|---|
| Equivalent 12-run chain (12 / 1,058 B / 25) | 0.14 ms | 0.029 ms | 0.029 ms | 0.034 ms | 0.014 ms | 0.0062 ms |
| Equivalent 4,000-run chain (4,000 / 180,162 B / 8,003) | 78.86 ms | 40.08 ms | 40.89 ms | 44.83 ms | 19.41 ms | 0.0087 ms |
| Distinct 12-run chain (12 / 1,082 B / 25) | 0.14 ms | 0.034 ms | 0.034 ms | 0.034 ms | 0.014 ms | 0.0052 ms |
| Distinct 4,000-run chain (4,000 / 184,162 B / 8,003) | 78.90 ms | 43.23 ms | 43.55 ms | 42.46 ms | 19.77 ms | 0.0091 ms |

Findings:

* **Normalization locality is supported by run-count evidence, not by an isolated phase timing.** The tool measures **total
  transaction latency only** — it does not measure normalization, working-copy acquisition or validation as separate phases,
  so no phase-level equivalence is claimed. What is demonstrated is that the **bounded normalization window** work stays
  constant while the chain grows: inserting into the middle run of the equivalent 4,000-run chain absorbs exactly **2** runs
  (4,000 → 3,998, i.e. the inserted run plus its two immediate neighbours) and the affected-occurrence charge is **6**
  regardless of chain length, while total latency at 4,000 runs (40.08 ms) sits in the same band as the 6,003-node `many runs`
  shape measured in §11 of the performance baseline (≈40–45 ms). The distinct-metadata chain absorbs **0** runs at the same
  total cost, because no merge is permitted. The 12-run chains in the table below cost 0.029–0.034 ms warm, so the **total**
  latency difference between a 12-run and a 4,000-run container is dominated by complete container reconstruction, working-copy
  acquisition and canonical validation — all of which are O(document) — and not by window work.
* **Empty edits are ~5,000× cheaper than changed transactions** (0.0087 ms versus 43.47 ms on the 4,000-run chain), which
  demonstrates that no working copy is acquired for a proven no-change.
* **Budget refusal costs 19.4–19.8 ms/op** on the 4,000-run chain — planning-only, with no result allocation and no mapping
  published.
* **Full-copy transaction latency remains the WE-M1.4 limitation** documented in the performance baseline: ~40 ms per
  operation at 180 KB of canonical text. No incremental validation, structural sharing or alternative snapshot architecture
  was introduced in this checkpoint.
* **Bundle growth:** 322,910 → 325,855 bytes (+2,945, +0.91 %); gzip 70.77 kB; 50 modules transformed.

---

## 8. Regression coverage

* **New permanent suites:** 5 files, **73 tests** (14 + 15 + 20 + 14 + 10), all named `m14-2-r1-*`.
* **Inherited assertions:** **no inherited test was changed in the corrective patch.** All 1,163 WE-M1.4.2 tests pass unchanged,
  so no assertion was weakened. (The 26 inherited assertion updates that replaced `transaction.primitiveUnavailable` were made
  in WE-M1.4.2 itself and are justified in `WE-M1.4.2-Completion.md` §9.1; none of them is revisited here.)
* **Total engine suite after the corrective patch: 60 files / 1,236 tests, all passing.**
* **Closure patch (see §14):** three new permanent suites — `tests/m14-2-r1-protected-metadata.test.ts` (13),
  `tests/m14-2-r1-effective-constraints.test.ts` (17), `tests/m14-2-r1-warning-safety.test.ts` (13) — plus 8 new tests added
  to `tests/m14-2-r1-empty-edits.test.ts` (20 → 28) for the CP02 caret-proof cases, and **three individually justified
  expectation updates** in `tests/m14-2-r1-metadata-preservation.test.ts` (justified in §14.1 as correcting obsolete
  contract expectations under the clarified metadata policy, with status, refusal code, null snapshot, null mapping and
  byte-identical origin all still asserted). **Total after the closure patch: 63 files / 1,287 tests, all passing.**

---

## 9. Verification evidence (actual results)

| Step | Command | Exit | Result |
|---|---|---|---|
| TypeScript strict type check | `node node_modules/typescript/bin/tsc --p tsconfig.json` | 0 | 0 errors |
| Complete engine test suite | `node node_modules/vitest/vitest.mjs run` | 0 | **Test Files 60 passed (60) · Tests 1236 passed (1236)** in 3.85 s |
| Fixture provenance + conformance | `node tools/verify-m1-4-1-fixtures.mjs` | 0 | 53 fixtures: 19 accept / 34 refuse (refuse breakdown 12 structural, 3 syntax, 2 unsupportedCapability); "provenance verified: every committed fixture matches its recorded upstream SHA-256" |
| Byte-stable canonical round trips | 19 accepted fixtures (same tool) | 0 | byte-identical |
| Production engine build | `node node_modules/vite/bin/vite.js build` | 0 | ✓ 50 modules transformed; `dist/webeditor-engine.esm.js` 325.85 kB, gzip 70.77 kB |
| Published engine asset verification | `node tools/publish-engine-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` = **325,855 bytes** |
| Playwright tests | `node "@playwright/test/cli.js" test` | 0 | **2 passed** (775 ms) |
| Live Blazor interoperability | `node tools/run-blazor-interop-tests.mjs` | 0 | **2 passed** (1.5 s); served asset 325,855 chars, sha-256 `138b676340193dcb61aacee3e4649b9a97c05c343e464e30852573f44d746a39`, identical to the bundle built this run; host `http://localhost:5190` |
| .NET restore | `dotnet restore WebEditor.slnx` | 0 | — |
| .NET build | `dotnet build WebEditor.slnx` | 0 | 0 Warning(s), 0 Error(s) |
| .NET publish | `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | — |
| Complete .NET test suite | `dotnet test WebEditor.slnx` | 0 | **Passed! Failed 0, Passed 122, Skipped 0, Total 122** (28 s, `WebEditor.Tests.dll` net10.0) |
| **Linux CI** | GitHub Actions | — | **NOT OBSERVED.** The GitHub Actions MCP tools failed in this session (`MCP error -32020: missing Mcp-Param-owner header`), `web_fetch` returns 404 for the private repository and no `gh` CLI is installed. **No Linux CI run was observed for this patch and it must not be reported as passed.** |
| Implementation commit | `git rev-parse HEAD` | 0 | **`a52d6324f66af3f89c7db1810bc68832bd97a6f8`** (8 files, +1,988 / −34) |
| Upstream contract | pinned | 0 | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, unchanged |

---

## 10. Remaining limitations

* **TD-44** (open) and **TD-46** (open) are retained unchanged; **TD-47** and **TD-48** remain deferred with accurate
  wording. **TD-49** was introduced by the corrective patch and is **resolved by the architectural closure patch**: the
  transaction layer no longer re-inverts `depthBound`; it reads the origin snapshot's effective `ModelLimits`, `WireLimits`
  and `maxDiagnostics` through the engine-owned `effectiveConstraintsOf` accessor and applies them to both working-copy
  acquisition and result snapshot construction (see §14).
* **Conservative refusal for metadata-bearing run splits.** An edit that would split a text run carrying canonical `x` or
  an unknown payload refuses with `transaction.resultInvalid`. This is the safe reading of the contracts; a narrower rule
  needs a semantic review of those fields.
* **Empty code content refuses.** Deleting all content of a `code` container answers `validation.blockPayloadInvalid`
  (answer G); no conversion, removal or placeholder insertion is attempted.
* **Tolerated zero-length runs are preserved, never repaired.** Canonical warnings such as `validation.textEmpty` survive a
  mutation unchanged; the engine does not normalize unrelated content.
* **Full-copy transaction latency** at large documents remains the documented WE-M1.4 limitation (see §7).
* **Cross-container deletion/replacement, structural and mark commands, multi-command execution** remain out of scope
  (WE-M1.4.3–WE-M1.4.6).

---

## 11. Deviations from the directive

1. **Linux CI could not be observed** from this session (see §9). Reported as not observed rather than as passed.
2. **The F05 depth family is re-derived from `depthBound`** rather than read directly, because `SnapshotLimitSummary` does
   not expose the individual depth allowances. This is a read-only derivation of the origin's own recorded limit and is
   recorded as TD-49; no limit is widened. **Superseded by the closure patch**, which replaces the derivation with exact
   effective-constraint inheritance and resolves TD-49 (§14.3).
3. **`maxStructuralChanges` remains charged as one per rewritten container** rather than being redefined; the directive
   asked that existing budgets not be silently redefined, and the affected-occurrence unit is the one that carries the
   run-creation, split, merge and removal accounting.
4. **No inherited assertion was changed**, which is stricter than the directive allowed.
5. Otherwise the directive was followed as written: no new command kinds, no structural or mark commands, no multi-command
   execution, no cross-container editing, no `DocumentPlatform` or DJSON specification change, no incremental validation or
   structural sharing.

---

## 12. Architectural questions requiring review

The four questions below were raised by the corrective patch and **answered by the architectural review**; the answers are
implemented in the closure patch (§14) and recorded in ADR-011 and TransactionContract §13.

1. **Metadata-bearing run splits.** Answered: **conservative refusal is the current policy.** No general-purpose
   partitioning rule is authorized, and no extension-specific partitioning rule may be introduced. The closure patch
   widens the protected set to include a mark payload carrying `x` or unknown metadata and forbids modification, split,
   removal **and** merge of a protected occurrence.
2. **Merging across a tolerated zero-length run.** Answered: **approved** — tolerated zero-length occurrences are preserved
   as normalization barriers together with their metadata.
3. **Inheriting the depth family from `depthBound`.** Answered: **exact limits are required**; the combined value is not an
   invertible representation of the individual allowances. A narrowly scoped WebEditor snapshot-layer enhancement is
   authorized (the engine-owned `effectiveConstraintsOf` accessor); the public read-only summary is not widened and
   `DocumentPlatform` is untouched. TD-49 is resolved.
4. **Warning diagnostics on `applied` outcomes.** Answered: **presentation is deferred to WE-M1.4.6**, but prevention of new
   or worsened tolerated violations is required now and is established by source-level invariants plus targeted regression
   evidence.

No further question is raised by the closure patch; the residual items are the recorded limitations in §14.5.

---

## 13. Exit-gate status

| Gate | Status |
|---|---|
| 1. Answers A–H reflected in the authoritative contracts | ✅ PositionMappingContract §5 + §13, TransactionContract §6.1 + §12, CommandCoverage §10, ADR-011 amendment table, ENGINE_API, security register, debt register, migration log |
| 2. Collapsed replacement uses the approved focus-affinity rule | ✅ `inheritAffinity = range.collapsed ? focus.affinity : start.affinity`, regression-tested |
| 3. Existing semantic metadata preserved or unsafe mutation refuses | ✅ F01 helpers + 14 regression tests, **completed by CP01** (protected runs cannot be modified, split, removed or merged; 13 new regression tests) |
| 4. Normalization explicitly local and budgeted | ✅ F02 window + neighbour charge + 15 regression tests + measurements |
| 5. Empty edits cannot alter canonical content | ✅ F03 short-circuit + 20 regression tests, **completed by CP02** (caret proof required before every empty-edit no-change; 28 tests in the suite) |
| 6. Repeated-prefix behavior verified | ✅ F04 zero-length preservation + 14 regression tests, re-pinned by CP04's count invariant |
| 7. Warning and inherited-limit guarantees established | ✅ **CP03** exact effective-constraint inheritance (17 regression tests, TD-49 resolved) + **CP04** warning-safety invariant and evidence (13 regression tests) |
| 8. All required verification passes | ⚠️ Everything executed passes; **Linux CI not observed** for the new documentation head (see §14.7) |

---

## 14. WE-M1.4.2-R1 architectural closure patch (CP01–CP04)

The architectural review approved the shared planning/execution algorithm, the bounded normalization approach, the
zero-length occurrence preservation and answers A–H, and requested four focused closure items. **No separate R2 milestone
was created.** Baseline for the closure patch: `f0ca948933ae79d1272b95ddd7defe0b83dfff10` (the corrective documentation
head); pinned upstream `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, unchanged. Implementation commit
**`6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`** (see §14.6 for the verification record).

### 14.1 CP01 — Complete metadata protection

* **Confirmed behavior.** The corrective patch protected a text run only on its own canonical `x` or unknown payload. A run
  whose `marks` array carried a mark with an opaque or unknown payload could still be split, rewritten or merged, which
  carried the mark's payload along text the engine rewrote.
* **Root cause.** The protection predicate `carriersPresent(item)` inspected only the run record, and the inheritance
  selection could pick a neighbour whose marks carried opaque payloads.
* **Correction** (`src/transactions/textMutation.ts`). `markPayloadOpaque(item)` detects canonical `x` or an unknown payload
  on any mark of a run; `protectedTextRun(item) = carriersPresent(item) || markPayloadOpaque(item)`. The window walk now
  refuses in two distinct conditions — a **split** condition (`beforeLength > 0 && afterLength > 0`) and a
  **modification/removal** condition (`beforeLength + afterLength < spanEnd - spanStart`) — so a protected run cannot be
  modified, split or removed. The bounded merge fold treats **either** side being protected as a barrier, so two protected
  occurrences carrying equivalent unknown payloads are never merged (equality of unknown payloads does not establish merge
  semantics). Inheritance selection excludes a mark-payload-opaque neighbour. Insertion at an adjacent valid boundary
  remains supported because the protected occurrence itself is unchanged. No extension-specific partitioning rule was
  introduced.
* **Regression coverage.** `tests/m14-2-r1-protected-metadata.test.ts` (13 tests): prefix deletion, suffix deletion, partial
  replacement leaving one surviving slice, merge candidates carrying equivalent unknown metadata, adjacent insertion
  preserving protected content, unchanged origin after refusal. `tests/m14-2-r1-metadata-preservation.test.ts` (14 tests)
  carries **three individually justified expectation updates**: the assertions that previously authorized (a) splitting a
  run carrying `x` and preserving it on both slices, (b) splitting a run carrying an unknown payload, and (c) merging two
  runs carrying equivalent unknown payloads, now assert `refused` / `transaction.resultInvalid`. Each encoded an expectation
  that the clarified architectural policy supersedes — preserving an unknown payload while changing the text it describes
  does not establish semantic preservation, and payload equality does not establish merge semantics. Coverage is not
  weakened: each case still asserts the exact status, the exact refusal code, a null result snapshot, a null mapping and a
  byte-identical origin.
* **Remaining limitation.** A protected run that lies entirely outside the affected window is preserved untouched; a
  supported mutation whose edited range touches one refuses. Authorizing partitioning of `x`/unknown payloads requires an
  explicit semantic review, which is not authorized in this checkpoint.

### 14.2 CP02 — Empty-edit caret proof

* **Confirmed behavior.** `isLogicallyEmptyTextEdit()` treated a logically collapsed selection as sufficient proof that the
  caret sits on a grapheme boundary, so an empty edit inside a combining-character grapheme or inside an emoji ZWJ sequence
  answered `no-change` instead of the accepted typed refusal.
* **Root cause.** The collapsed test compares resolved offsets; it never consults the grapheme-boundary rule the accepted
  selection layer already implements.
* **Correction** (`src/transactions/textMutation.ts`). `caretProvenEmptyEditAt(origin, container, offset)` proves the resolved
  entry is non-null, that its block type classifies as `text-bearing`, and that the offset is a caret under the accepted
  `caretAt` rule. All three `isLogicallyEmptyTextEdit` branches require that proof before returning a no-change plan, so
  `insertText` with empty text, collapsed `deleteSelection` and collapsed `replaceSelection` with empty text each establish
  their grapheme-safe endpoint precondition explicitly. An interior-grapheme caret answers `selection.cursorNotCaret`; an
  offset beyond the container answers `selection.offsetInvalid`. The no-working-copy optimization is retained for valid
  empty edits only.
* **Regression coverage.** `tests/m14-2-r1-empty-edits.test.ts` (28 tests): collapsed deletion and empty replacement inside
  a combining-character grapheme (`"a\u0301b"` at offset 1), collapsed deletion and empty replacement inside an emoji ZWJ
  sequence (couple emoji at offsets 1 and 2), a valid collapsed selection whose anchor and focus affinities differ (answers
  `no-change` with origin identity), and a valid no-change under restrictive working-copy allowances.
* **Remaining limitation.** None inside the accepted scope; caret validity for mapped positions continues to be recomputed
  against the result snapshot by `mapPosition` (unchanged).

### 14.3 CP03 — Exact effective limit inheritance

* **Confirmed behavior.** The corrective patch re-derived `maxBlockDepth`, `maxListDepth` and `maxTableDepth` from the
  combined `SnapshotLimitSummary.depthBound` using the documented inverse with the **default distribution**, so two origins
  with the same combined bound but different individual allowances behaved identically, and the payload allowances
  (`maxTextRunCodePoints`, `maxInlineExtensionBytes`, `maxResourceInlineBytes`) were not inherited at all.
* **Root cause.** `depthBound = (maxBlockDepth + maxListDepth + maxTableDepth) × 4 + 16` is not invertible: it records only
  the sum, so the individual allowances cannot be recovered from it.
* **Correction** (`src/snapshot/types.ts`, `src/snapshot/snapshot.ts`, `src/transactions/execution.ts`). `EffectiveSnapshotConstraints { model, wire, maxDiagnostics }` is added to the snapshot type layer; `class OwnedSnapshot` gains `effectiveConstraints()` and the module-level `effectiveConstraintsOf(candidate)` (guarded by `isOwnedSnapshot`) returns **frozen defensive copies** of the seven effective model allowances, the three wire allowances and the effective diagnostic allowance. `applyTransaction` reads them at step 3b — an origin whose constraints cannot be read refuses `invalid` / `transaction.snapshotUnowned` before any work — and applies them at **both** the private working-copy acquisition (`workingCopyModelLimitsOf`) and the result snapshot construction (`resultModelLimitsOf`, `inheritedWireLimits`). The `depthBound` re-derivation is removed. Transaction-specific options may narrow an applicable allowance (`narrowedAllowance`) and never widen an inherited one. `SnapshotLimitSummary` is unchanged, nothing new is re-exported through `src/index.ts`, and the public surface stays `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`.
* **Regression coverage.** `tests/m14-2-r1-effective-constraints.test.ts` (17 tests): nondefault asymmetric depth families
  with identical combined bounds (`{40,4,2}` and `{20,20,6}` both bound 200 but refuse different mutations), exact
  inheritance of each individual depth allowance, origins larger and smaller than the global defaults, custom text-run
  allowance, custom extension and resource payload allowances, applicable custom wire allowances narrowed without widening,
  refusal of a mutation exceeding an inherited constraint, defensive ownership (the retrieved records are frozen and are not
  the snapshot's own objects), failure atomicity.
* **Remaining limitation.** `maxEncodedBytes` is a **wire input** allowance enforced by `api.ts` `loadDocument` and never in
  model→snapshot construction, so a transaction cannot cross it; the closure patch narrows the inherited value for
  completeness rather than inventing a new enforcement point. TD-49 is resolved; TD-44 (conservative working-copy bound)
  and TD-46 (bounded validation work) stay open and are not redefined.

### 14.4 CP04 — Warning safety

* **Confirmed behavior.** A successful text mutation could in principle manufacture the tolerated `validation.textEmpty`
  warning by creating a new empty text run, and nothing proved that a tolerated condition was not worsened; the accepted
  snapshot construction path accepts warnings, so success alone is not evidence.
* **Correction — source-level invariant plus a targeted regression invariant** (`src/transactions/textMutation.ts`).
  (1) The mutation writes only `text` into existing occurrences and only whole new runs, so no new inline `type`, `kind`,
  mark payload, reference or extension name is manufactured; `validation.textEmpty` is therefore the only warning category
  a text mutation could manufacture (verified against the validator's warning set: `markUnknown`, `extensionNameInvalid`,
  `markConflict`, `imageAltMissing`, `capabilityDeferred`, `resourceMetadataMissing/Invalid`, `extensionUnknown`,
  `inlineTypeUnknown`, `textEmpty`). (2) No new empty run is created, and after normalization the engine proves the target
  container's **zero-length text-run count is unchanged**; a mismatch refuses `refused` / `transaction.resultInvalid` before
  any result or mapping is published. (3) `createSnapshot` refuses when validation is `!valid || truncated`, so diagnostic
  truncation cannot be mistaken for warning safety. No general-purpose warning tracking subsystem was introduced and the
  successful-result warning presentation API remains deferred to WE-M1.4.6.
* **Regression coverage.** `tests/m14-2-r1-warning-safety.test.ts` (13 tests): the warning multiset is preserved across
  insert/delete/replace on a document carrying tolerated `validation.textEmpty` warnings; empty-run barriers survive in the
  canonical output (written `"{\"type\":\"text\"}"`, since the canonical writer omits an empty `text` member); empty inserted
  text answers `no-change` with the exact origin snapshot identity; whole-run deletion adds no empty run; emptying a `code`
  block refuses; `createSnapshot` with `maxDiagnostics: 2` on a four-warning document reports `ok: false, truncated: true`;
  the same transaction under `{ maxDiagnostics: 2 }` answers `invalid` with exactly two `validation.textEmpty` findings and
  null snapshot and mapping and a byte-identical origin, while the same command succeeds under the inherited allowance.
* **Remaining limitation.** Result warnings are not surfaced on an `applied` outcome (deferred to WE-M1.4.6); they remain
  discoverable by re-validating the result's canonical text.

### 14.5 Closure measurements (actual, closure patch)

Same methodology as §7 (Node v26.14.0, Windows 11, 20 discarded warm-up iterations then 100 measured iterations, total
transaction latency only — no isolated phase timings are measured). Bundle **328,734 bytes** (gzip 71.40 kB, 50 modules).

| Shape (runs / canonical bytes / structural nodes) | Cold insert | Warm insert | Warm delete | Warm replace | Budget refusal | Empty edit |
|---|---:|---:|---:|---:|---:|---:|
| Equivalent 4,000-run chain (4,000 / 180,162 B / 8,003) | 76.75 ms | 38.72 ms | 39.13 ms | 38.93 ms | 18.83 ms | 0.0075–0.0136 ms |
| Distinct 4,000-run chain (4,000 / 184,162 B / 8,003) | 49.94 ms | 39.85 ms | 39.95 ms | 40.36 ms | 19.32 ms | 0.0066–0.0335 ms |

* **Bounded normalization-window work:** the equivalent chain absorbs **2** runs (4,000 → 3,998) and the distinct chain
  absorbs **0**, with the affected-occurrence charge **6** in both cases (allowance 5 refuses, 6 applies) — identical to the
  corrective-patch figures, so the window did not change with the closure work.
* **Complete container reconstruction, working-copy acquisition and canonical validation** remain the O(document) component
  of total latency (~39–40 ms warm at 180 KB of canonical text); the tool does not separate those phases, so no phase-level
  equivalence is claimed.
* **Empty edits** cost 0.0066–0.0136 ms per operation on the equivalent chain (≈3,000× cheaper than a changed transaction
  at these shapes), which is the measurement evidence that no working copy is acquired for a proven empty edit.
* **Bundle growth at the closure patch:** 325,855 → **328,734 bytes** (+2,879, +0.88 %); gzip 70.77 → 71.40 kB; 50 modules.

### 14.6 Closure verification (actual results)

| Step | Command | Exit | Result |
|---|---|---|---|
| TypeScript strict type check | `node node_modules/typescript/bin/tsc --p tsconfig.json` | 0 | 0 errors |
| Complete engine test suite | `node node_modules/vitest/vitest.mjs run` | 0 | **Test Files 63 passed (63) · Tests 1,287 passed (1,287)** (1,236 inherited + 51 new) |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | 0 | 53 fixtures: 19 accept / 34 refuse (12 structural, 3 syntax, 2 unsupportedCapability, 1 migrationRequired, 1 recoveryNeeded, 15 semantic); "provenance verified: every committed fixture matches its recorded upstream SHA-256" |
| Fixture conformance + canonical byte-stability | `vitest run tests/fixtures-conformance.test.ts tests/selection-canonical-stability.test.ts` | 0 | 2 files / **27 tests** passed; all 19 accepted fixtures byte-stable |
| Production engine build | `node node_modules/vite/bin/vite.js build` | 0 | ✓ 50 modules; `dist/webeditor-engine.esm.js` **328,734 bytes**, gzip 71.40 kB |
| Published engine asset | `node tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` = **328,734 bytes** |
| Playwright tests | `node "@playwright/test/cli.js" test` | 0 | **2 passed** (791 ms) |
| Live Blazor interoperability | `node tools/run-blazor-interop.mjs` | 0 | **2 passed** (1.4 s); served asset 328,734 chars, sha-256 `97d59246ac2976baa17b67b617a8a3d35b81801b29f0886f60f1813432abf1cf`, identical to the bundle built this run; host `http://localhost:5190` |
| .NET restore / build / publish | `dotnet restore\|build WebEditor.slnx`, `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 / 0 / 0 | 0 Warning(s), 0 Error(s) |
| Complete .NET test suite | `dotnet test WebEditor.slnx` | 0 | **Failed 0, Passed 122, Skipped 0, Total 122** (25 s, net10.0) |
| Targeted measurements | `node tools/measure-m1-4-2-r1-normalization.mjs` | 0 | both shapes resolved (§14.5) |
| Implementation commit | `git rev-parse HEAD` | 0 | **`6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`** (9 files, +1,418 / −71) |
| Linux CI (previous documentation head) | architect-verified | — | run **`47489593638`**, conclusion **success**, for the previous documentation head `f0ca948933ae79d1272b95ddd7defe0b83dfff10` (independently verified by the architect) |
| Linux CI (new documentation head) | GitHub Actions | — | **NOT OBSERVED** — the GitHub Actions MCP tools still fail (`MCP error -32020: missing Mcp-Param-owner header`), `web_fetch` returns 404 for the private repository and no `gh` CLI is installed; not reported as passed |
| Upstream contract | pinned | — | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, unchanged |

### 14.7 Closure deviations and limitations

1. **Linux CI for the new documentation head could not be observed** from this session; the architect's independently
   verified run `47489593638` covers the **previous** documentation head only. Exit-gate item 8 is therefore partially
   satisfied by local verification.
2. **Three inherited assertions were updated** in `tests/m14-2-r1-metadata-preservation.test.ts`, each individually justified
   above as correcting an obsolete contract expectation under the clarified metadata policy (not weakening coverage).
3. **`maxEncodedBytes` is not enforceable on the model→snapshot path** (it bounds wire input in `api.ts` `loadDocument`), so
   the closure patch inherits and narrows it without inventing a new enforcement point.
4. **Result warning presentation** remains deferred to WE-M1.4.6; prevention is established now.
5. No structural mutation, mark mutation, multi-command execution, history, undo/redo, UI integration, Developer Playground,
   upstream specification change or snapshot architecture redesign was introduced. WE-M1.4.3 remains unauthorized.

**Recommendation:** submit the closure patch for architectural acceptance. WE-M1.4.3 remains unauthorized until acceptance.

---

## 15. WE-M1.4.3-CP0 — transaction foundation prerequisites

The architect conditionally accepted WE-M1.4.2-R1 and authorized **WE-M1.4.3-CP0**: two corrections that must hold before
any structural mutation code is introduced. CP0 is delivered on the accepted baseline; no R2 milestone was created and no
structural primitive was implemented.

**Baseline re-verified:** repository head `29371a6d997b0b30fdd012f0c031f33e396da12e` (matches the directive's repository
head), accepted implementation baseline `6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`, pinned upstream
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d` unchanged. **No discrepancy was found.**
**CP0 implementation commit:** `033214db9a03068b652603d1b350ebcf6a715481`.

### 15.1 C01 — diagnostic allowance inheritance

| Field | Evidence |
|---|---|
| Confirmed behavior | before CP0 the result snapshot was constructed with `settings.maxDiagnostics === null ? origin.limits.maxDiagnostics : settings.maxDiagnostics`, so a caller-supplied allowance **larger** than the origin's own allowance widened the document's diagnostic capacity, and the effective allowance was not inherited across a chain of transactions |
| Root cause | the transaction treated the caller override as authoritative instead of narrowing it against the inherited constraint, unlike every other allowance, which already goes through `narrowedAllowance` |
| Correction | `src/transactions/execution.ts` computes `resultMaxDiagnostics = narrowedAllowance(inheritedConstraints.maxDiagnostics, settings.maxDiagnostics)` (block `3c`, immediately after the `unownedOrigin` refusal for a `null` inherited-constraint record) and passes it to the result `createSnapshot`. An omitted override inherits exactly, a smaller override narrows, an equal override is accepted, a larger override is clamped to the origin value. The guarantee composes across successive transactions |
| Deliberately unchanged | the caller-facing **reporting** budget `maxFindings` (the number of findings normalized commands may report) remains the accepted quantity pinned at `MAX_DIAGNOSTICS_CEILING` by `tests/m14-1-r1-resource-budget.test.ts`; TD-46 records that retained diagnostics and validation work are different bounds, and CP0 does not merge them |
| Regression coverage | `tests/m14-3-cp0-diagnostic-inheritance.test.ts` (13): omitted / smaller / equal / larger override, origin allowances above and below the default, inheritance across successive transactions, truncation refusal with failure atomicity, allowance-bounded refusal report |
| Remaining limitations | diagnostic **presentation** on an `applied` outcome remains deferred to WE-M1.4.6; no diagnostic handling was redesigned and the public result contract is unchanged |

### 15.2 C02 — warning-bearing mark protection

| Field | Evidence |
|---|---|
| Confirmed behavior | the CP04 proof covers `validation.textEmpty`, but a mutation can copy or partition an existing **mark set** without inventing a mark value, and the pinned validator emits warnings for unknown mark types (`validation.markUnknown`, emitted **twice** per occurrence — once in `markPayload`, once in `validateMarkSet`), for malformed extension mark names (`validation.extensionNameInvalid`) and for a simultaneous `color` + `highlight` pair (`validation.markConflict`). Such an occurrence could therefore be duplicated or partitioned while carrying no opaque payload |
| Root cause | the CP01 predicate inspected only canonical `x` / unknown payload carriers, so "no opaque payload" was treated as proof of safe partitioning |
| Correction | `src/transactions/textMutation.ts` exports `markSetSemanticallySafe(marks)`: false when any mark type is not in the pinned `KNOWN_MARK_TYPES`, when any mark type is an extension name (`ext:` prefix, well formed or malformed), or when the set contains both `color` and `highlight`. `protectedTextRun(item)` = own carriers present **or** mark set unsafe, and is exported. The validator exports `KNOWN_MARK_TYPES` and `isExtensionName` so the predicate reads the pinned tables rather than duplicating them. Consequences: a protected run cannot be split, modified, removed or merged (`transaction.resultInvalid`); an unsafe neighbour is never selected for formatting inheritance; insertion at an adjacent valid boundary remains supported because the protected occurrence is unchanged |
| Audit of accepted representations | unknown mark kinds without `x`/unknown carriers, extension mark kinds without carriers, malformed `ext:` names and color+highlight pairs were each exercised through the real canonical loader and validator; the color/highlight test uses the pinned `ColorValue` JSON form (a string colour such as `"#FF0000"`), which an earlier probe proved is **not** `{ kind, hex }` — that shape is refused `json.unknownPayloadInvalid` by `src/model/readers.ts` `colorMember()` |
| Regression coverage | `tests/m14-3-cp0-warning-bearing-marks.test.ts` (20): unknown mark type, well-formed `ext:` type, malformed `ext:` type, color+highlight pair, equivalent extension-mark merge barrier, known-mark positive case (a plain `bold` run still edits), inheritance refusal, adjacent insertion preserved, refusal atomicity |
| Reuse for later primitives | `markSetSemanticallySafe` and `protectedTextRun` are exported so the structural and mark primitives reuse one policy; no semantic policy is duplicated |
| Remaining limitations | semantic **editing** of marks (WE-M1.4.4) and any authorized partitioning rule for extension marks remain unauthorized; conservative refusal is the current policy (TD-50) |

### 15.3 CP0 verification (actual results)

| Step | Command | Exit | Result |
|---|---|---|---|
| Strict type-check | `tsc --p tsconfig.json` | 0 | no diagnostics |
| Full TypeScript suite | `vitest run` | 0 | **Test Files 65 passed (65) / Tests 1,320 passed (1,320)** (11.5 s) = 1,287 inherited + 33 new, **no inherited assertion changed** |
| CP0 suites | `vitest run tests/m14-3-cp0-*.test.ts` | 0 | 13/13 and 20/20 |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | 0 | **53 fixtures, 19 accept / 34 refuse** (12 structural, 3 syntax, 2 unsupportedCapability, 1 migrationRequired, 1 recoveryNeeded, 15 semantic); 54 files recorded/present; provenance verified against the unchanged pinned contract |
| Conformance + canonical stability | `vitest run tests/fixtures-conformance.test.ts tests/canonical-writer.test.ts tests/selection-canonical-stability.test.ts` | 0 | **3 files / 43 tests** |
| Production build | `vite build` | 0 | 50 modules, `dist/webeditor-engine.esm.js` **328,929 bytes** │ gzip 71.47 kB (+195 over the closure head 328,734) |
| Asset publication | `node tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` **328,929 bytes** |
| Playwright | `@playwright/test cli.js test` | 0 | **2 passed** (2.6 s) |
| Live Blazor interop | `node tools/run-blazor-interop.mjs` | 0 | host `http://localhost:5190`, served asset **328,929 chars**, SHA-256 `97a269522478965f7ee2c046e188ea5d6d1c55a296d40eacc0f7d466967373a6` identical to the built bundle, **2 passed** |
| .NET build / publish | `dotnet restore` / `dotnet build WebEditor.slnx` / `dotnet publish` | 0 | `0 Warning(s) 0 Error(s)` |
| .NET suite | `dotnet test WebEditor.slnx` | 0 | **Failed 0, Passed 122, Skipped 0, Total 122** (28 s, net10.0) |
| Targeted measurements | `node tools/measure-m1-4-2-r1-normalization.mjs` | 0 | see §15.4 |
| Implementation commit | `git rev-parse HEAD` | 0 | **`033214db9a03068b652603d1b350ebcf6a715481`** (5 files, +710 / −22) |
| Linux CI (previous head) | architect-verified | — | run **`47536618338`**, conclusion **success**, for repository head `29371a6…` (independently verified by the architect); run `47489593638` covers the earlier head `f0ca948…` |
| Linux CI (CP0 head) | GitHub Actions | — | **NOT OBSERVED** — the Actions MCP tools still fail with `MCP error -32020: missing Mcp-Param-owner header`, `web_fetch` returns 404 for the private repository and no `gh` CLI is installed; not reported as passed |
| Upstream contract | pinned | — | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, unchanged |

### 15.4 Targeted measurements (Windows 11, Node v26.14.0, bundle 328,929 bytes)

The tool measures **total transaction latency only**; no isolated phase timings were taken and no statistical-equivalence
claim is made.

- Empty edits (no working copy acquired): **0.0242 – 0.0399 ms/op**, with "snapshot identity preserved: yes".
- Budget refusal one occurrence beyond the charge: **66.97 – 67.60 ms/op**.
- Changed `insertText` (warm): **142.2 – 143.6 ms/op**; cold first `insertText` **184.39 ms**.
- Shape: **184,162 bytes / 8,003 structural nodes / 4,000 text runs**; normalization window result runs **4,000** versus
  origin **4,000** (zero absorbed, because the chain carries distinct metadata), affected-occurrence charge **6** applied
  and **5** refused (one beyond).

### 15.5 CP0 deviations and limitations

1. **Linux CI for the CP0 head could not be observed** from this session; the architect's run `47536618338` covers the
   previous head `29371a6…`. Verification is otherwise green locally.
2. **No inherited assertion was changed** in CP0 — all 1,287 inherited tests are green unchanged.
3. `maxFindings` (reporting budget) is intentionally distinct from the result diagnostic allowance (TD-46's distinction).
4. Mark semantic editing, extension-mark partitioning rules and successful-result warning presentation remain unauthorized
   (TD-50 records the conservative mark-set protection deferral).
5. No structural mutation, mark mutation, multi-command execution, history, undo/redo, UI integration, Developer Playground,
   `DocumentPlatform` change or DJSON specification change was introduced. The structural plan for WE-M1.4.3 is submitted
   as `milestones/WE-M1.4.3-StructuralPlan.md` for architectural review and **no structural code was written**.

**Recommendation:** CP0 satisfies both entry prerequisites; submit CP0 and the structural plan for architectural review
before `splitBlock` or `mergeBlocks` is implemented.

---

## 16. Final architectural acceptance (2026-12-06)

**WE-M1.4.2-R1 receives final architectural acceptance.** The acceptance is recorded here as the closing entry for this
corrective patch; nothing in this section changes any behavior, register or test that this patch delivered.

| Item | Value |
|---|---|
| Accepted CP0 implementation | `033214db9a03068b652603d1b350ebcf6a715481` |
| Repository baseline at acceptance | `6ab300d5aec7822bc5a03a12bf90466d90bed0a6` |
| Pinned upstream contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged) |
| Architect-verified Linux CI | run **`47547734075`**, conclusion **success**, for repository head `6ab300d…` |
| C01 — diagnostic allowance inheritance | **accepted** |
| C02 — warning-bearing mark protection | **accepted** |
| Consequence | WE-M1.4.3 implementation is **authorized** (directive `milestones/WE-M1.4.3-StructuralPlan.md`, accepted with amendments recorded there) |

The limitation in §15.5 item 1 (Linux CI for the CP0 head not observable from the implementation session) is closed by the
architect's independent verification of run `47547734075`. The remaining §15.5 items stay open as recorded: they are
deferrals for later milestones, not unresolved defects in this patch.

WE-M1.4.4 and subsequent checkpoints remain **not authorized** until architectural acceptance of WE-M1.4.3.

## 17. Consequence record for WE-M1.4.3-R1 (2026-12-07)

The WE-M1.4.3-R1 corrective directive records architectural approval of the core structural mutation architecture and
authorizes a focused corrective patch (F01 explicit inline relocation authorization, F02 remaining-budget-aware address-correction
enumeration, F03 complete resource accounting and result-node preflight). Nothing in that patch changes any behavior, register
or test delivered by this corrective patch or by WE-M1.4.3-CP0: the C01 diagnostic-allowance inheritance and the C02 warning-bearing
mark protection remain the accepted entry prerequisites, and both predicates are still the ones the structural module reuses
(`markSetSemanticallySafe()`, `protectedTextRun()`). The full record of that patch is `WE-M1.4.3-R1-Completion.md`.

WE-M1.4.3 is **not** described as finally accepted: the architect approved the architecture and requested the corrective patch,
so acceptance of WE-M1.4.3 awaits architectural review of that patch. WE-M1.4.4 remains **not authorized**.
