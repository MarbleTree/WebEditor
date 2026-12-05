# WE-M1.4.3 — Structural Mutation (`splitBlock`, `mergeBlocks`): Completion Report

**Directive revision:** WE-M1.4.3 — Structural Mutation Implementation Authorization, revision 1.0.
**Date:** 2026-12-06
**Status:** **implementation complete, submitted for architectural review.**
**Authorization:** authorized by the WE-M1.4.3 directive. WE-M1.4.2-R1 carries final architectural acceptance
(`WE-M1.4.2-R1-Completion.md` §16). WE-M1.4.4 and every later checkpoint remains **not authorized** until
architectural acceptance of WE-M1.4.3.
**Predecessor:** WE-M1.4.3-CP0 (`033214db9a03068b652603d1b350ebcf6a715481`; see `WE-M1.4.2-R1-Completion.md` §15).
**Repository baseline:** `6ab300d5aec7822bc5a03a12bf90466d90bed0a6`.
**Pinned upstream contract:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged; `DocumentPlatform` and DJSON
specification untouched).
**Implementation commit:** `534f785e921db4da43d8ff2add18c0f531f3cf14` (12 files, +3,601 / −27).
**Successor:** WE-M1.4.4 (planned subject to acceptance of this checkpoint; **not authorized** by this revision).

---

## 1. Baseline re-verification

| Item | Expected | Actual | Status |
|---|---|---|---|
| Repository baseline | `6ab300d5aec7822bc5a03a12bf90466d90bed0a6` | `git rev-parse origin/master` = `6ab300d5aec7822bc5a03a12bf90466d90bed0a6` | ✅ |
| Accepted CP0 implementation | `033214db9a03068b652603d1b350ebcf6a715481` | ancestor of the baseline (CP0 implementation → docs head `6ab300d`) | ✅ |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` | unchanged; `DocumentPlatform` not touched | ✅ |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` | unchanged | ✅ |
| Engine bundle at the baseline | 328,929 bytes | 328,929 bytes (WE-M1.4.3-CP0 published asset) | ✅ |
| TypeScript tests at the baseline | 1,320 (65 files) | 1,320 passed, 65 files | ✅ |
| .NET tests | 122 | 122 passed | ✅ |
| Upstream fixtures | 53 (19 accept / 34 refuse) | 19 accept / 34 refuse | ✅ |

**Discrepancies found at re-verification: none.**

---

## 2. Architectural answers Q1–Q7 as delivered

| Answer | Disposition in this implementation |
|---|---|
| **Q1 — Empty paragraphs** | Splitting at the start, middle and end of a paragraph is supported, and an empty paragraph splits into two empty paragraphs. The original paragraph keeps its authored identity; the tail receives the explicitly supplied `newId`. No empty text run is ever created to represent an empty paragraph (`content` stays `[]`). |
| **Q2 — Paragraph metadata** | Field-by-field matrix derived from the actual pinned `BlockModel` (see §5). Understood paragraph formatting (`format`, `layout`) and style reference (`styleId`) plus `type`/`kind` are copied to the tail. Authored identity, list/numbering attachments, and extension carrier metadata are never copied through a generic clone; a paragraph carrying any of them refuses. Merging requires equivalent understood metadata; equality of unsupported attachments is never used to justify a merge, and no precedence or conflict-resolution rule was invented. |
| **Q3 — References** | No reference rewriting or relocation exists anywhere in the module. References to the retained identity keep working because the original paragraph keeps its identity and address. Removal of a retired identity that carries a registry edge the retained paragraph does not also carry refuses with `transaction.resultInvalid`. The pinned reference vocabulary was verified: edges are registry-scoped (`styles`, `numbering`, `numberingInstances`, `resources`) and keyed by **source** node address; there are **no** text-range references and **no** edge targets a document-node identity (see §7). The accepted reference index and resolver (`Snapshot.referenceEdges()`, `findById`) are reused; nothing new was built. |
| **Q4 — Mapped selections** | Valid mapped cross-container selections are published by the accepted mapping layer unchanged. Endpoint roles, direction and affinity follow the accepted mapping contract. Cross-container selection *representation* was not conflated with cross-container *mutation authorization*: a mapped cross-container selection survives mapping, while cross-container mutation remains refused/out of scope. No valid mapped selection is collapsed or refused because text mutation cannot consume it. |
| **Q5 — Atomic boundaries** | Atomic inline occurrences occupy one logical unit. Splitting at a valid boundary before or after a supported atomic occurrence keeps the occurrence whole (its own record, marks, payload and identity travel unchanged). There is no representable integer logical position inside a one-unit atomic occurrence, so an interior offset refuses with the existing `selection.cursorNotCaret`. Malformed/out-of-range offsets use the existing position-validation diagnostics. Relocation of `opaque` and `ext:` inline content refuses because its contextual semantics are not established. Supported-kind coverage is documented in §6. |
| **Q6 — Address corrections** | Explicit bounded corrections are implemented. Every materialized correction, including required descendant corrections, is charged. Preflight enumeration (`idBearingSubtreeCount`) runs against `maxAddressCorrections` **before** a single correction record is allocated. All affected structural addresses are corrected while logical offsets are preserved. Allowance exhaustion refuses atomically. Compact prefix transformations are recorded as a future optimization (TD-52), not implemented. |
| **Q7 — Normalization** | Adjacent text runs are never coalesced. Merging concatenates the two supported inline collections in logical order without touching any run. Splitting rebuilds **only** the ordinary text run that straddles the boundary; neighbouring runs keep their own records, marks and boundaries, and zero-length barriers survive. |

---

## 3. Amendments AD-S01–AD-S04 as implemented

| Amendment | Implementation |
|---|---|
| **AD-S01 — Zero-length occurrence ownership** | For a split at logical offset `P`: an occurrence whose start is before `P` and whose end is at or before `P` stays in the head; every other occurrence (start at `P`, or start after `P`) moves to the tail. A zero-length occurrence sitting exactly at `P` therefore moves to the tail. The partition is independent of affinity, relative ordering is preserved, and tolerated empty occurrences are neither duplicated nor removed. |
| **AD-S02 — Grapheme validity after merging** | A merge can create a grapheme cluster across the former paragraph boundary. The mapped logical offset is preserved exactly; caret validity is recomputed against the **result** snapshot by `mapPosition`/`mapSelection` (the mapped `PositionContext.caret` flag), with no implicit snapping or normalization. Callers use the existing explicit normalization API. Permanent regression evidence: `tests/m14-3-structural-mapping.test.ts` combining-character and ZWJ cases. |
| **AD-S03 — Complete resource accounting** | Charges are `affectedOccurrences = content.length + createdRuns` for a split (`createdRuns` is 2 when a text run straddles the boundary, otherwise 0) and `content₁.length + content₂.length` for a merge; `structuralChanges = 3` for both (the edited paragraph, the created/retired paragraph, and the parent collection edit). `maxInsertedCodePoints` and `maxMarkRequests` are 0 for both commands. Result-node growth is **not** derived from the number of created paragraphs: the accepted `createSnapshot` walk bound enforces `maxResultNodes` over the whole result model, so reconstructed runs, copied formatting records, mark records, corrections and canonical nodes are all accounted. Engine-controlled enumeration and allocation are bounded by the preflight count. Inherited model, wire and diagnostic constraints are exact, and final canonical validation remains mandatory. |
| **AD-S04 — Warning safety** | The contradictory statement in structural plan §16 was corrected in place. Structural splitting does create reconstructed text runs and does copy mark sets, so `markSetSemanticallySafe()` and `protectedTextRun()` are reused: a run whose mark set is outside the pinned mark vocabulary, carries an `ext:` name, or contains both `color` and `highlight`, and a run with its own carrier metadata, is never partitioned, duplicated or merged — the command refuses with `transaction.resultInvalid`. Paragraph `format`/`layout` copies cannot introduce or worsen a tolerated violation because every `formatFindings` and `blockLayoutFindings` outcome is severity **error**, so a canonically valid origin paragraph contributes no warning through those records. Zero-length occurrences are preserved. Diagnostic truncation never establishes warning safety. The invariant is recorded as a source-level invariant with permanent regression evidence; no general warning-tracking subsystem was introduced. |

Additional amendments recorded in the plan: the exported validator mark vocabulary
(`KNOWN_MARK_TYPES`) is now runtime-immutable (`Object.freeze`), and obsolete private helpers were removed without
expanding the public engine API (the public surface stays `applyTransaction`, `isOwnedMapping`, `mapPosition`,
`mapSelection`).

---

## 4. Implementation surface

| Path | Change | Notes |
|---|---|---|
| `WebEditor/EditorEngine/src/transactions/structuralMutation.ts` | **new** (851 lines) | `applyStructuralMutationCommand(workingModel, origin, command, limits)` — plan, charge, execute, correct. Nothing is published inside the module; publication stays in the accepted transaction layer. |
| `WebEditor/EditorEngine/src/transactions/execution.ts` | modified | Command-shape validation admits `splitBlock`/`mergeBlocks`; step `10b` dispatches structural versus text mutation; step `10f` publishes structural step records plus `AddressCorrection` records into the accepted `publishMapping`. |
| `WebEditor/EditorEngine/src/transactions/mapping.ts` | modified | `applySteps` replays `split`/`merge` step records and structural address corrections (with a `rebound` guard so a corrected address is not shifted twice). |
| `WebEditor/EditorEngine/src/validation/validator.ts` | modified | `KNOWN_MARK_TYPES` exported as a frozen array (runtime-immutable vocabulary). |
| `WebEditor/EditorEngine/tools/measure-m1-4-3-structural-mutations.mjs` | **new** | Targeted structural measurement tool (see §12). |
| `WebEditor/EditorEngine/tests/m14-3-*.test.ts` | **new** ×6 | Permanent regression suites (see §10). |
| `.gitignore` | modified | `WebEditor/EditorEngine/.vitest/` added next to the existing `.vite/` entry. |

No parallel editable document model, no intermediate snapshot publication, no multi-command execution.

---

## 5. Paragraph metadata matrix (derived from the pinned canonical `BlockModel`)

The pinned validator's block-ownership rules (`validateBlockPayload`, `src/validation/validator.ts:2749`) decide which
fields a `type: "paragraph"` occurrence may carry. The implementation uses exactly that partition.

| Field class | Fields | Behavior on `splitBlock` | Behavior on `mergeBlocks` |
|---|---|---|---|
| **Copied to the tail** | `type`, `kind`, `styleId`, `format` (deep copy of the pinned `ParagraphFormatModel`), `layout` (deep copy of the pinned `BlockLayoutModel`) | Deep-copied, never aliased into the working model | Must be **equivalent** (`type`, `kind`, `styleId` by identity; `format`, `layout` by structural equality) or the merge refuses |
| **Authored identity** | `id` | Original retained on the head; tail receives the explicit `newId` (shape-checked, collision-checked) | First's identity retained; second's identity retired |
| **Refused when present (unsupported semantic attachment)** | `x`, `unknown`, `numberingId`, `numberingInstanceId`, `listFormat`, `tableFormat`, `image`, `format.numbering`, `ordered`, `start`, `restart`, and non-empty child collections `items`/`columns`/`rows`/`blocks` | Refused with `transaction.resultInvalid` before any mutation | Refused with `transaction.resultInvalid` before any mutation |
| **Pinned to canonical defaults for paragraph blocks by the validator** (nothing to copy) | `name`, `hidden`, `protected` (group only), `description`, `fallback` (opaque/extension only), `level` (heading only), `quoteStyle`, `quoteCitation` (blockquote only), `codeLanguage`, `showLineNumbers`, `wrap` (code only) | Left at canonical defaults on the tail; a canonically valid paragraph cannot carry them | Same |

**Comment/annotation attachments:** the pinned `BlockModel` has **no** block-level comment or annotation attachment field.
Annotation-adjacent content appears as inline `noteRef` occurrences (preserved whole by the partition) and as registry
reference edges (handled by the reference-safety rule in §7). No policy was invented for a representation the contract
does not have.

---

## 6. Supported parent-kind and inline-kind coverage (exact)

**Parent kinds.** Both commands require the two paragraphs to sit in the **same child collection of the same parent**.
Any canonically valid parent whose child collection holds paragraphs is supported without reparenting or restructuring:
the document root (`blocks`), `group` (`blocks`), `blockquote` (`blocks`) and table cells (`cell.blocks`). Structural
addresses are validated through the accepted selection contract, so path length is never assumed (a paragraph directly
in `s1` has a 2-step address; a paragraph in a table cell has a 5-step address).

**Inline kinds preserved whole.** The pinned inline vocabulary is `text`, `lineBreak`, `tab`, `image`, `noteRef`,
`field`, `bookmark`, `symbol`, `math`, `contentControl`, `opaque`, plus any `ext:` name. Every kind except `opaque`
and `ext:` is relocated whole (record, payload, marks and identity unchanged). `opaque` and `ext:` occurrences refuse
when a command would move them, because their contextual semantics are not established.

**Text runs.** Only the single ordinary `text` run that straddles a split boundary is rebuilt (two records, each a
spread copy of the original record with a sliced `text`, so canonical `x`/unknown carriers and marks survive). A
boundary inside a non-`text` occurrence refuses. A run that is protected (own carriers present) or carries a
warning-bearing mark set refuses.

---

## 7. Reference-vocabulary finding (reported ambiguity, not invented policy)

The directive requires refusing removal of a paragraph identity with inbound references. The pinned reference vocabulary
was verified before implementing:

* `ReferenceEdge` is registry-scoped — namespaces `styles`, `numbering`, `numberingInstances`, `resources` — and keyed
  by the **source** node address (`sourceKind`, `address`, `namespace`, `role`, `key`).
* No edge targets a document-node identity, and the contract expresses **no** text-range references.

Consequently "an inbound reference to a paragraph identity" has no representation in the pinned contract: nothing can
point *at* a paragraph. The implemented refusal therefore covers every registry edge the retired paragraph itself
carries that the retained paragraph does not also carry (in practice its `styleId` edge), which is the only reference
safety the contract can express. This is recorded as **TD-51** in `WE-TECHNICAL-DEBT.md` rather than answered by
inventing a reference form. No reference rewriting, redirection or relocation exists in the implementation.

---

## 8. Structural address corrections

* Domain: ID-bearing subtrees only (`ID_BEARING_KINDS` via `CHILD_CONTAINERS`/`CONTAINER_CHILD`), so inline occurrences
  (which have no structural address) are never enumerated.
* Split: every sibling at index ≥ `i + 2` and every ID-bearing descendant of those siblings is corrected from the
  origin address (sibling index − 1) to the published address; the tail itself receives no correction record because it
  is a created occurrence, not a moved one.
* Merge: every sibling after the retired paragraph and their ID-bearing descendants are corrected from origin index + 1
  to the published index.
* Preflight: `idBearingSubtreeCount` counts without allocating; exhaustion refuses with
  `transaction.budgetExceeded` before any correction record exists.
* Mapping: `applySteps` replays corrections with a `rebound` guard so a position already moved by a split/merge step is
  not shifted a second time.

Measured correction counts for the shapes in §12: split of a 2,000-paragraph document = **1,999** corrections; merge =
**1,998**; deep 12-level nesting = **12** (split) / **11** (merge); small document = **2** / **1**.

---

## 9. Diagnostics emitted

| Status | Code | Condition |
|---|---|---|
| `refused` | `transaction.containerNotTextBearing` | address locates a non-text-bearing container |
| `refused` | `transaction.selectionInvalid` | non-paragraph block kind; identical pair; different parent or collection; second not the immediate next sibling |
| `refused` | `transaction.addressInvalid` | empty (root) address, malformed address, unresolvable parent/collection |
| `refused` | `transaction.containerUnresolved` | proved container missing from the private working copy |
| `refused` | `selection.cursorNotCaret` | offset inside a grapheme cluster or inside an atomic occurrence |
| `refused` | `transaction.identityInvalid` | `newId` outside the pinned node-id shape, or already used in the origin document |
| `refused` | `transaction.resultInvalid` | unsupported semantic attachment; opaque/unsupported inline relocation; protected or warning-bearing straddled run; metadata inequivalence; lost registry edge; working-copy identity/occurrence mismatch |
| `refused` | `transaction.budgetExceeded` | `maxAffectedOccurrences`, `maxStructuralChanges` or `maxAddressCorrections` exceeded (all before allocation) |
| `invalid` | `validation.settingsInvalid` | a zero allowance is a configuration fault, not a refusal |
| `invalid` | `validation.*` | final canonical validation of the result model (mandatory) |

Command-shape validation of `newId` (normalization) is distinguished from semantic collision checking against the
origin document (`nodeIdShape` + `findById`).

---

## 10. Permanent regression suites

| Suite | Tests | Coverage |
|---|---|---|
| `tests/m14-3-split-block.test.ts` | 47 | Start/middle/end/empty-paragraph splits; ordinary formatted text-run partitioning; existing run boundaries; supported atomic boundaries; protected and warning-bearing refusal; opaque/unsupported relocation refusal; leading, trailing and repeated zero-length occurrences (AD-S01); explicit identity validation and collisions; paragraph metadata copy and refusal; nested list-item, group, blockquote and table-cell parents where canonically supported |
| `tests/m14-3-merge-blocks.test.ts` | 25 | Adjacent compatible paragraphs; empty/nonempty combinations; two empty paragraphs; first identity preservation; retired identity removal; inbound-reference refusal; metadata incompatibility; unsupported semantic attachments; preservation of inline boundaries; protected-content behavior; different parents, reversed order and nonadjacency |
| `tests/m14-3-structural-mapping.test.ts` | 25 | Both split-boundary affinities; merge offsets; unaffected siblings and descendants; forward and backward selections; logically collapsed selections with differing affinities; valid mapped cross-container selections; grapheme changes at merge joins (combining marks, ZWJ sequences); foreign or fabricated mappings; exact origin/result ownership |
| `tests/m14-3-structural-address-correction.test.ts` | 20 | Correction enumeration and bounds; descendant corrections; allowance boundary and beyond; preflight-before-allocation behavior |
| `tests/m14-3-reference-safety.test.ts` | 15 | Registry-edge preservation for retained identities; refusal on lost edges; no rewriting; reference index/resolver reuse |
| `tests/m14-3-structural-atomicity.test.ts` | 36 | Every applicable allowance at its boundary and beyond; custom inherited model, wire and diagnostic limits; complete result-node accounting; canonical validation failure; warning safety; no result or mapping on refusal; byte-identical origin after success and refusal; deterministic canonical output |
| **New total** | **168** | |

Inherited suites were not modified: **1,320 tests across 65 files** remain green unchanged.

---

## 11. Verification pipeline

| Step | Command | Exit | Result |
|---|---|---|---|
| Strict TypeScript check | `tsc --p tsconfig.json` | 0 | no diagnostics |
| Complete TypeScript regression suite | `vitest run` | 0 | **Test Files 71 passed (71) / Tests 1,488 passed (1,488)** (13.25 s) = 1,320 inherited + 168 new |
| New suites in isolation | `vitest run tests/m14-3-*.test.ts` | 0 | 47 / 25 / 25 / 20 / 15 / 36, all passing |
| Fixture conformance | `tests/fixtures-conformance.test.ts`, `tests/canonical-writer.test.ts`, `tests/selection-canonical-stability.test.ts` | 0 | 3 files / 43 tests |
| Upstream fixtures + provenance | `tools/verify-fixture-provenance.mjs` | 0 | **53 fixtures, 19 accept / 34 refuse**, 54 files recorded/present, provenance verified |
| Canonical byte stability | canonical writer + selection stability suites | 0 | deterministic canonical output |
| Production build | `vite build` | 0 | 50 modules, `dist/webeditor-engine.esm.js` **346,044 bytes** (+17,115 over the CP0 head 328,929, +5.20 %) |
| Asset publication | `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` **346,044 bytes** |
| Asset hash | `sha256` of bundle and served asset | 0 | both `7033aa89d1222e7ede5a7693f5282beef5631da96820bea040ceada5c8d5b658` |
| Playwright | `@playwright/test cli.js test` | 0 | **2 passed** |
| Live Blazor interop | `tools/run-blazor-interop.mjs` | 0 | host `http://localhost:5190`, served asset 346,044 chars, SHA-256 identical to the built bundle, **2 passed** |
| .NET restore / build / publish | `dotnet restore`, `dotnet build WebEditor.slnx`, `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `0 Warning(s) 0 Error(s)`; published asset present |
| .NET suite | `dotnet test WebEditor.slnx` | 0 | **Failed 0 / Passed 122 / Skipped 0 / Total 122** |
| Targeted measurements | `tools/measure-m1-4-3-structural-mutations.mjs` | 0 | see §12 |
| Implementation commit | `git rev-parse HEAD` | 0 | `534f785e921db4da43d8ff2add18c0f531f3cf14` |
| Linux CI | GitHub Actions | — | run **`47574172255`** (run number 48, workflow `WE-M1 toolchain verification`, `.github/workflows/we-m1-toolchain.yml`), conclusion **success**, for repository head `244f6cefb87e8acb9ae63e426d4b273e63ee2001`; job **engine** `145843611840` success on `ubuntu-24.04` (strict type check, engine build and asset publication, fixture provenance, Vitest unit tests, Chromium install, Playwright, live Blazor interop); job **host** `145843905177` success on `ubuntu-24.04` (engine bundle published into the Blazor asset root, .NET restore, build, publish with the generated engine asset verified in the publish output, .NET test suite) |

---

## 12. Targeted structural measurements

Environment: Windows 11, Node **v24.22.1** (earlier milestone rows used v26.14.0, so rows are **not** directly
comparable across milestones), bundle 346,044 bytes. Total latency and isolated phase timings are reported separately.

### 12.1 Total transaction latency

| Shape | Source bytes | Nodes | `splitBlock` | `mergeBlocks` |
|---|---|---|---|---|
| Small paragraph | 338 | 8 | **0.8274 ms/op** | **0.6429 ms/op** |
| Wide sibling run (2,000 paragraphs) | 153,899 | 4,002 | **162.7388 ms/op** | **162.7184 ms/op** |
| Run-heavy paragraph (1,200 runs) | 36,325 | 1,205 | **19.5972 ms/op** | **19.726 ms/op** |
| Deeply nested parents (12 levels) | 2,688 | 62 | **4.0581 ms/op** | **3.3037 ms/op** |

The wide and run-heavy rows run under widened allowances (`maxAddressCorrections` 8192,
`maxAffectedOccurrences` 65536); under **default** allowances both refuse with `transaction.budgetExceeded`
(charges 1,999 and 1,202 against `maxAffectedOccurrences` 1024).

### 12.2 Isolated phase timings (wide shape, 2,000 paragraphs)

| Phase | Timing |
|---|---|
| Origin load and snapshot creation (contrast) | 107.4914 ms/op |
| Canonical validation of the result model | 17.0901 ms/op |
| Result snapshot publication | 74.6163 ms/op |
| Canonical serialization of the result | 0.0001 ms/op |
| `mapPosition` through the published split mapping | 0.028 ms/op |
| Refusal path (one correction beyond the allowance) | 66.1785 ms/op |

Small shape for contrast: validation 0.0765 ms/op, publication 0.1885 ms/op, mapping 0.0195 ms/op, refusal 0.5474 ms/op.
Deep shape: validation 0.3124 ms/op, publication 1.3779 ms/op, mapping 0.0028 ms/op, refusal 1.5928 ms/op.

### 12.3 Growth, corrections and charge pricing

| Shape | Node growth (split) | Node growth (merge) | Corrections (split / merge) | Exact charge applied | One beyond |
|---|---|---|---|---|---|
| Small | 8 → 10 | 8 → 7 | 2 / 1 | 2 | 1 → `transaction.budgetExceeded` |
| Wide (2,000) | 4,002 → 4,004 | 4,002 → 4,001 | 1,999 / 1,998 | 1,999 | 1,998 → `transaction.budgetExceeded` |
| Run-heavy (1,200 runs) | 1,205 → 1,207 | 1,205 → 1,204 | 1 / 0 | 1 | 0 → `invalid` / `validation.settingsInvalid` (zero allowance is a configuration fault) |
| Deep (12 levels) | 62 → 64 | 62 → 61 | 12 / 11 | 12 | 11 → `transaction.budgetExceeded` |

---

## 13. Deviations, limitations and deferred items

1. **Reference vocabulary ambiguity** (§7 / TD-51): the pinned contract cannot express an inbound reference to a
   paragraph identity, so the directive's "refuse removal of a paragraph identity with inbound references" is satisfied
   to the extent the contract can express it (registry edges carried by the retired paragraph). No reference form was
   invented.
2. **Correction enumeration is explicit, not compacted** (TD-52): a wide document publishes ~2,000 correction records per
   split. A compact prefix transform is recorded as a future optimization; correctness is unaffected and the count is
   charged and bounded.
3. **Affected-occurrence charge is conservative** (TD-53): the whole paragraph occurrence collection is charged, not only
   the occurrences the command rewrites. This makes wide documents refuse under default allowances (1,999 > 1,024) even
   though the mutation itself touches two runs. The refusal is safe and deterministic; a tighter charge is deferred.
4. **Node version drift**: this session runs Node v24.22.1 while earlier performance rows used v26.14.0. Rows are labelled
   and not compared across milestones.
5. **Scope exclusions honored**: no heading or code splitting, no automatic list restructuring, no table-row or table-cell
   structural editing, no cross-parent merge, no cross-container deletion or replacement, no mark mutation, no
   multi-command execution, no history or undo/redo, no Developer Playground or production UI integration, no upstream
   `DocumentPlatform` or DJSON specification change.
6. **Linux CI** was observed for the pushed WE-M1.4.3 head: run `47574172255`, conclusion **success** (see §11). The
   documentation-only follow-up commit that records this CI evidence triggers the next run of the same workflow; its
   outcome is reported in the migration log rather than chased further.

---

## 14. Exit gate

| # | Gate | Status |
|---|---|---|
| 1 | Both structural commands satisfy their authorized scope | ✅ paragraph-only, same-parent adjacency, explicit `newId`, no scope creep |
| 2 | Identity and reference safety established | ✅ original identity retained, explicit newId validated and collision-checked, registry-edge loss refused, no rewriting |
| 3 | Metadata and protected-content policies enforced | ✅ §5 matrix, equivalence proof for merges, protected/warning-bearing refusal |
| 4 | Zero-length occurrences preserved deterministically | ✅ AD-S01 partition, ordering preserved, no duplication or removal |
| 5 | Structural address corrections and position mappings correct and bounded | ✅ preflight count, charged corrections, `rebound` guard, §12 measurements |
| 6 | Warning safety and exact constraint inheritance established | ✅ AD-S04 invariant, `markSetSemanticallySafe`/`protectedTextRun` reuse, inherited model/wire/diagnostic limits |
| 7 | Failure remains atomic | ✅ no result, no mapping, byte-identical origin on refusal (36-test atomicity suite) |
| 8 | All required verification passes | ✅ locally green; Linux CI run `47574172255` conclusion **success** for head `244f6ce…` |
| 9 | Documentation accurately reflects implemented guarantees | ✅ §9–§13 record exact coverage and the reported ambiguity |

WE-M1.4.4 remains **not authorized** pending architectural acceptance of WE-M1.4.3.
