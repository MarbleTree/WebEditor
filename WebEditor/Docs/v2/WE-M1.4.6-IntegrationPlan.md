# WE-M1.4.6 — Integration and Verification plan

Revision: 1.3 | Date: 2026-12-08 | Status: **delivered and accepted — WP1–WP6 complete at the WE-M1.4.6 head, architecturally accepted and verification closed 2026-12-08, completing WE-M1.4 within its authorized scope**

**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; normative
`Docs/Document_JSON_Specification_v2_r0.4.md`; profile `urn:djson:schema:v2:r0.4:profile:m1-flow`. The pinned upstream
contract, its fixtures and its expectations are not modified by this plan.

**Repository baseline for this plan:** `4c7de7b0164c3e29fd8354861a94c6bc1eaeb8be` (WE-M1.4.5-R1 closure head).
**CP0 implementation commit:** `5013ea58ee8e75cea4d5240c1569aaa3e67bc70b`.

---

## 1. What this milestone is, and is not

WE-M1.4.6 is the **final integration and verification checkpoint** for the complete WE-M1.4 transaction engine. It adds
no capability. Its deliverable is *evidence*: that the seven authorized mutation commands, the transaction result contracts,
the mapping lifecycle, the browser and Blazor interoperability boundary, and the resource and performance record together
form one coherent, tested, documented engine surface — and that the WE-M1.4 exit gate can then be closed.

Three things follow from that framing and are repeated in every work package below:

* **Verification, not expansion.** Every package exercises or audits behaviour that already exists. A package that finds a
  gap reports it against the exit gate; it does not invent a new command, a new document semantic, a new allowance or a new
  public type.
* **No new public surface.** WP1 is an *audit* whose expected outcome is "the exported surface is exactly what ENGINE_API
  and ADR-011 describe". If the audit finds something exported that the documents do not describe, the correction is to
  narrow the export, not to widen the document.
* **Measurement honesty.** WP5 distinguishes an actual elapsed measurement from a phase proxy. The WE-M1.4 performance
  baseline already contains both kinds of row; consolidation must not silently promote a proxy into a measurement.

### Explicit exclusions (unchanged from the WE-M1.4.6 directive)

No new mutation commands. No cross-container editing expansion. No new document semantics. No revision authoring. No
history or undo/redo. No inverse mapping. No collaboration. No incremental index redesign. No compact mapping optimization.
No Developer Playground. No production UI integration. No `DocumentPlatform` or DJSON specification changes.

### Architectural amendments carried by the authorization (revision 1.1)

The architect approved revision 1.0 and attached the observations and expectations below. Each one is a binding instruction
on the implementation, not a restatement of what was already planned:

| Amendment | What it changes in this plan |
|---|---|
| O01 counting documentation | WP6 must separate the public model allowance ceiling from the internal counting boundary, which may reach `MODEL_NODE_CEILING + 1` in order to distinguish overflow. Widening the boundary is not widening the allowance. The stale source comment claiming that structural traversal alone proves the whole model is countable is removed; structural occurrences, canonical model nodes and preserved payload nodes stay distinct counting domains. TD-65 keeps its exact bounded-materialization limitation. |
| O02 existing counting consumers | WP1 and WP2 audit every `countShapeNodes` consumer — intermediate working-state construction, structural split prediction, structural merge prediction, mark mutation prediction, and nested formatting and mark-value counting — and establish for each whether an incomplete count can reach it and whether its existing bounds make that case unreachable. Where it can reach, an incomplete count must never be read as a complete count in a resource-safety decision. Correct prediction mechanisms are not redesigned for uniformity. |
| O03 intermittent regression failure | The reported intermittent failure in `tests/m13-r1-selection-budgets.test.ts` is investigated to the actual failed assertion or timeout and the execution conditions around it. Isolated reruns passing is not evidence of a pre-existing timing issue. Resource and correctness assertions are preserved; any harness adjustment is justified and documented. |
| O04 governance | Implementation completion, architectural acceptance and verification closure stay distinct records. WE-M1.4.6 is not recorded as accepted before its own architectural review. |
| AD-I01 independent expectations | WP2 and WP3 add permanent integration cases with explicitly authored expected canonical content, logical text, formatting, authored occurrence identities, structural addresses, position and selection mappings, refusal codes and origin preservation. Comparing multi-command execution against the engine's own single-command resolution is retained but is never the sole oracle. |
| AD-I02 structural ordering | WP3 compares `compareStructuralPaths` with the actual canonical structural traversal order over the real supported child-container and ID-bearing occurrence vocabulary, distinguishing structural addresses from registry, metadata and preserved payload paths. A discrepancy is resolved narrowly against the accepted ordering, never by redefining document order. |
| AD-I03 real interoperability | WP4 exercises the compiled production module through the existing browser and live Blazor interoperability harness with independently specified expectations, and proves published and served asset identity. JSON-deserialized records are never treated as owned engine objects. |
| AD-I04 history architecture | The WE-M1.5 limitations below are stated as an open architectural question rather than a prescribed design. |

### Delivery status (revision 1.2)

| Package | Delivered at | Evidence |
|---|---|---|
| WP1 public API consolidation | `19b8ef7fd6660602230ca2fd970920bd68818530` | `tests/m14-6-public-api-audit.test.ts` (57 tests). **No production change** — the exported surface already matched `ENGINE_API.md` and ADR-011, so the audit is pinned as a test rather than landed as a diff |
| WP2 integrated command verification | `abfd62614dbd2d77071beb8a096b339816d4c03f` | `tests/m14-6-integrated-commands.test.ts` (21 tests) with independently authored expectations, per AD-I01 |
| WP3 mapping integration | `d90e7f6a656516246f89d24da69f3c15f420b164` | `tests/m14-6-mapping-integration.test.ts` (32 tests) and the AD-I02 ordering correction in `src/traversal/types.ts`, `src/transactions/execution.ts` and `src/selection/story.ts` — the only substantive defect this milestone found |
| WP4 browser and Blazor interoperability | `45e319085b15966e16e17b66900bf5259a927634` | `e2e/blazor/transaction-verification.spec.ts` (7 tests), `e2e/engine/transaction-runtime.spec.ts` (2 tests), `wwwroot/js/engine-interop/verification.mjs`, `Components/EngineInterop.razor`, `WebEditor.Tests/EngineInteropTests.cs`; the served harness is recorded as TD-67 |
| WP5 resource and performance baseline | `fcbeafaec9390498a786bf1507aa37b78265409c` | `WE-M1.4-Performance-Baseline.md` §21, produced by `tools/measure-m1-4-6-consolidated.mjs` against the built bundle |
| WP6 documentation and milestone completion | the documentation commit recorded in `migration-log-v2.md` revision 1.27 | `WE-M1.4.6-Completion.md` plus every document §2 of this plan names |
| O01–O04 | `1af4cbf59cc3298dc686b210ca75907fa24cc65a` (O01 comment, O02 audit, O03 fixture hoist) and `343e8d8bf6eaf29bada861f12cc69f52086b6fca` (O03 harness cap) | `tests/m14-6-o02-counting-consumers.test.ts` (15 tests), `WE-TECHNICAL-DEBT.md` §25 and §26, `vitest.config.ts` |

---

## 2. Work packages

### WP1 — Public API consolidation

**Objective.** Audit the exported transaction and mapping API against `ENGINE_API.md`, `adr/ADR-011` and the accepted
contract documents (`milestones/WE-M1.4-TransactionContract.md`, `milestones/WE-M1.4-PositionMappingContract.md`,
`milestones/WE-M1.4-CommandCoverage.md`), and prove the audit result with a test rather than with prose.

**Audit surface.** The transaction and mapping exports are exactly `applyTransaction`, `isOwnedMapping`, `mapPosition`,
`mapSelection` (`WebEditor/EditorEngine/src/index.ts:46`), plus the closed command and result record types in
`src/transactions/types.ts`. Nothing else in the transaction layer is reachable from the published bundle.

| # | Item | What is verified | Existing evidence | WP1 action |
|---|---|---|---|---|
| 1 | All seven mutation commands | `insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks` — the closed union in `src/transactions/types.ts:56-101` | `tests/m14-2-text-*.test.ts`, `m14-3-split-block`/`m14-3-merge-blocks`, `m14-4-mark-*`, `m14-5-composition` | Cross-check the union against `ENGINE_API.md` §9.1 and `WE-M1.4-CommandCoverage.md`; add an export-shape assertion if the audit needs one |
| 2 | Transaction option normalization and ownership | Eight allowances, each proved before use, omitted-means-default, unknown keys refused, nested allowance records shape-proved, caller records captured once and never frozen | `tests/r1-option-validation.test.ts` (41), `m14-1-r1-settings-normalization`, `m14-1-r1-caller-capture` | Confirm no allowance key exists that the contract does not name |
| 3 | Applied / no-change / refusal result contracts | `applied` with a new result snapshot; no-change returning origin snapshot identity with `commandsApplied: 0`; refusal returning a typed code with no snapshot and no mapping | `tests/m14-5-no-change.test.ts`, `m14-5-atomicity`, `m14-2-atomicity` | Confirm the status vocabulary in code equals the vocabulary in `ENGINE_API.md:488` |
| 4 | Snapshot and mapping ownership | Engine-owned frozen copies; `WeakSet`/construction-token mapping ownership; fabricated and foreign mapping refused before any derived state is read | `tests/m14-1-r1-deep-ownership`, `m14-1-mapping-contract`, `position-ownership`, `snapshot-ownership` | Confirm no published record hands out a caller-owned object |
| 5 | Public mapping-step nullability | `MappingStepRecord.container: SnapshotAddress \| null`; `targetContainer` already nullable | `tests/m14-5-r1-records.test.ts` (17), `m14-5-r1-closure.test.ts` (18) | Confirm `ENGINE_API.md` §9.5 states the same convention |
| 6 | Execution-stage offset semantics | A public step's `startOffset`/`endOffset`/`removedLength`/`insertedLength` are offsets in the stage the command ran in, **not** necessarily valid offsets in the snapshot its `container` names | `WE-M1.4.5-R1-Completion.md` §14 (C03B), `ENGINE_API.md` §9.5 | Confirm the four coordinate spaces are normative in ADR-011 and that no public record mixes them |
| 7 | Position and selection mapping | `mapPosition` / `mapSelection` over the composed mapping; forward, backward and logically collapsed selections | `tests/m14-5-mapping`, `m14-3-structural-mapping`, `m14-2-position-mapping` | Confirm determinism and the `unmappable` outcome are documented |
| 8 | Deterministic canonical output | Byte-stable canonical serialization of every accepted result | 64 byte-stability tests across `canonical-envelope` (21), `canonical-writer` (16), `selection-canonical-stability` (20), `fixtures-conformance` (7) | No change; re-run as part of the pipeline |
| 9 | Exact inherited constraints | Snapshot-derived allowances inherited and clamped down only | `tests/m14-2-r1-effective-constraints`, `m14-2-r1-inherited-limits`, `transactions/limits.ts:83`, `:126-131` | Add the CP0-A counting-ceiling statement to the contract text (already recorded at `WE-TECHNICAL-DEBT.md` §25) |
| 10 | Public versus internal export separation | No working-view token, stage-relative replay coordinate, occurrence-ledger record or `StageReplay` reachable publicly | `tests/m14-5-r1-records.test.ts`, `m14-5-r1-closure.test.ts` leakage cases | Add one consolidated export-surface test if the audit finds the guarantee is only proven piecemeal |

**Acceptance for WP1.** A written audit table in the completion report plus, where the audit found the guarantee to be
only implicit, one new test. **No unnecessary public API expansion** — the expected diff to `src/index.ts` is empty.

---

### WP2 — Integrated command verification

**Objective.** Exercise the seven authorized commands individually **and** in supported mixed transactions against
representative documents, without changing what any command supports.

**Individual coverage matrix** (one pass per command, existing suites retained and extended only where a cell is empty):

| Dimension | Commands it applies to | Representative shape |
|---|---|---|
| Supported documents | all seven | the 19 accepted pinned fixtures, plus the small authored documents already used in `m14-2-*`/`m14-3-*`/`m14-4-*` |
| Nested structures | `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks` | 12-level nesting (the existing deep shape) and a table-like nested container subtree |
| Unicode text | `insertText`, `deleteSelection`, `replaceSelection` | combining marks, ZWJ sequences, astral pairs, and the targeted UAX #29 cases already pinned in `m14-2-unicode-text-mutation` and `grapheme-unicode` |
| Protected content | all seven | revision-family marks (`tests/m14-4-r1-c01-revision-protection`, 68 tests), protected text runs, `ext:` and non-authorized inline kinds (`m14-3-r1-inline-relocation`) |
| Formatting | `setMarks`, `clearMarks` | the 14 authorized kinds; the 11 deferred and 19 bare kinds stay refused |
| References | all seven | `registry-references`, `m14-3-reference-safety`, `resolveReferences` |
| Identity | all seven | origin snapshot identity unchanged on every refusal; result snapshot identity distinct on `applied` |
| No-change behaviour | all seven | `m14-5-no-change` — origin identity, `commandsApplied: 0`, charge-the-work-you-did accounting |
| Refusal behaviour | all seven | the existing refusal matrix in `WE-M1.4-CommandCoverage.md`, unchanged |
| Transaction atomicity | all lists | `m14-5-atomicity`, `m14-3-structural-atomicity`, `m14-2-atomicity` |

**Mixed-transaction coverage.** Command lists that mix families, in execution order, each asserted against the engine's own
per-command resolution rather than against a hand-computed expectation:

* `insertText` → `splitBlock` → `setMarks` (text, structural, mark growth in one transaction);
* `setMarks` → `clearMarks` (the F04 growth/shrinkage pair, already proven at `tests/m14-5-r1-intermediate.test.ts`);
* `splitBlock` → `mergeBlocks` (structural rebound, the SEC-12 class);
* `deleteSelection` → `mergeBlocks` (text deletion then a structural retirement);
* a list whose middle command refuses (atomicity: nothing published, `commandsApplied: 0`).

**Preservation rule.** The existing coverage and refusal matrix is preserved. A cell that would require a *new* supported
semantic (cross-container selection, a new mark kind, a new block kind) is recorded as a limitation, not implemented.

---

### WP3 — Mapping integration

**Objective.** Verify the complete mapping lifecycle end to end: origin coordinates → ordered actual transformations →
final result.

| # | Lifecycle property | How it is verified | Existing evidence |
|---|---|---|---|
| 1 | Multiple structural rebounds | A list with two or more `splitBlock`/`mergeBlocks` commands; replay equivalence asserted at every stage boundary against the engine's own resolution | `tests/m14-5-r1-rebound.test.ts` (13), `m14-5-composition` |
| 2 | Created and retired occurrence provenance | Content created inside the transaction keeps a `null` origin address; a genuinely retired original publishes its origin-qualified `targetContainer` even when no earlier command enumerated it | `tests/m14-5-r1-closure.test.ts` (11 provenance cases) |
| 3 | Net correction ownership | The published net `addressCorrections` list is composed across stages and filtered on the transaction-local occurrence ledger | `tests/m14-5-r1-records.test.ts`, `m14-5-r1-closure.test.ts` |
| 4 | Origin document ordering | The published net list is ordered by origin document path (`compareStructuralPaths`), while internal per-stage groups stay in execution order | `tests/m14-5-r1-closure.test.ts` (7 ordering/enumeration cases) |
| 5 | Ordering function versus canonical traversal order | For supported heterogeneous child-container structures, compare `compareStructuralPaths` against the order canonical traversal produces, and state where they agree and where they are only *defined* to agree | **new** — this is the one genuinely new check in WP3. Shapes: paragraphs with mixed `content`/`unknown`/`customField` children, a `meta`/`settings`/`styles` record alongside block children, and a wide sibling collection. Expected outcome: agreement on supported structures; the comparison is recorded, and no ordering function is changed |
| 6 | Position and selection affinity | Split affinity on both sides of the boundary; merge offsets; unaffected siblings and descendants | `tests/m14-3-structural-mapping` |
| 7 | Forward and backward selections | `mapSelection` over both directions, with differing affinities preserved | `tests/m14-3-structural-mapping`, `selection-ranges` |
| 8 | Logically collapsed selections | Collapsed selections map with their recorded affinity rather than being normalized away | `tests/m14-3-structural-mapping`, `m14-1-mapping-contract` |
| 9 | Mapping immutability | Every published mapping record is frozen and engine-owned; caller records stay writable | `tests/m14-5-r1-records.test.ts`, `m14-1-r1-deep-ownership` |
| 10 | Fabricated and mismatched mapping refusal | A hand-built mapping record, a mapping over a foreign snapshot, and a mapping re-qualified against a snapshot it does not name all refuse before any derived state is read | `tests/m14-1-mapping-contract`, `m14-5-r1-records` |

**Boundary.** No inverse mapping and no history. `mapPosition`/`mapSelection` map forward from the origin snapshot to the
result snapshot only. A caller asking "where did this come from" is out of scope for WE-M1.4 and stays out of scope for
WE-M1.4.6.

---

### WP4 — Browser module and Blazor interoperability

**Objective.** Verify the **compiled production JavaScript module** — not the TypeScript sources — through the actual
browser and Blazor interoperability boundary.

| # | Verification | Harness | What is asserted |
|---|---|---|---|
| 1 | Published asset identity | `tools/publish-to-blazor.mjs`, `tools/run-blazor-interop.mjs` | `WebEditor/wwwroot/js/engine/index.mjs` is byte-identical to `dist/webeditor-engine.esm.js`, and the asset the live host serves has the same SHA-256 as the bundle built in the same run |
| 2 | Canonical document loading | `e2e/blazor/interop.spec.ts`, `e2e/engine/module-loading.spec.ts` | `loadDocument` over a canonical fixture returns `applied`/valid and the module exposes only the documented entry points |
| 3 | Snapshot creation | same | `createSnapshot` succeeds and `isOwnedSnapshot` is true for the returned snapshot and false for a hand-built record |
| 4 | Transaction execution | same | `applyTransaction` over a representative multi-command list returns `applied` with a result snapshot distinct from the origin |
| 5 | Mapping results | same | `mapPosition`/`mapSelection` over the published mapping return the same coordinates the Node-side suite computes for the same input |
| 6 | Canonical serialization | same | `serializeDocument` of the result round-trips byte-stably in the browser exactly as in Node |
| 7 | Refusal results | same | an oversized or invalid command list answers the same typed refusal code in the browser as in Node, with no result snapshot |
| 8 | Architecture preserved | `e2e/engine/module-loading.spec.ts` | the module touches no DOM, Blazor, `ArticleService` or `StorageService` at load time; the engine stays browser-independent |

**Harness rule.** Use the **existing** interoperability harness (`tools/run-blazor-interop.mjs` plus the three Playwright
specs). A new harness is not introduced. The Blazor host startup wait stays configurable at the accepted five minutes
(`WE-M1.4.5-R1-Completion.md` records the accepted decision).

**Out of scope.** The production editing UI and the Developer Playground are not implemented. WP4 verifies that the engine
*can be driven* from the browser and Blazor boundary; it does not build an editor.

---

### WP5 — Resource and performance baseline

**Objective.** Consolidate the accepted performance evidence from WE-M1.4.1 through WE-M1.4.5-R1 into one WE-M1.4 baseline
that states, per row, whether the figure is an **actual elapsed measurement** or a **phase proxy**.

**Consolidation rule.** `milestones/WE-M1.4-Performance-Baseline.md` currently carries per-milestone sections (§11 … §20)
written at different times on different Node versions. The consolidated section adds a WE-M1.4.6 roll-up that (a) names the
runtime and bundle for every row, (b) marks each row `elapsed` or `proxy`, and (c) refuses to compare rows across Node
versions — the existing document already established that §16's 45.55 ms/op on Node v24.22.1 is not comparable to §16.2's
figures on v26.

**Shapes to measure** (one row each, warm, on the WE-M1.4.6 bundle):

| # | Shape | Why it is in the set |
|---|---|---|
| 1 | Small documents | the floor cost of the whole pipeline, dominated by working-copy acquisition |
| 2 | Long text containers | the inherited per-run text-length scan and run reconstruction |
| 3 | Many inline runs | mark-command cost and normalization window |
| 4 | Wide documents | correction enumeration (the 1 190 charged steps against 590 published records at TD-52) |
| 5 | Deeply nested documents | traversal-frame bounding from CP01 |
| 6 | Mixed multi-command transactions | the transaction-wide cumulative charge over one working copy |
| 7 | Repeated public position and selection mapping | whether a composed multi-stage mapping costs more than a single-stage one (R02 measured 3.83 / 10.62 ms per 1 000 calls) |
| 8 | Wide-document net correction publication | charged work versus published records |
| 9 | Early and late resource refusals | where the refusal actually lands in the cost curve (R07) |
| 10 | No-change planning | the work a no-change command genuinely pays (R05) |
| 11 | **CP0-A counting boundary** | new: the cost of the distinguished count at the allowance, and confirmation that the correction did not add a traversal |

**Retained costs and technical debt to document, not remove:** TD-42 (print/re-read working-copy acquisition, now applied
across a whole command list), TD-52 (enumerated correction records rather than a compact representation), TD-62 (lower-bound
prediction), TD-63, TD-65 (the intermediate gate runs at view rebuild, so an oversized intermediate model is materialized once
before refusal), TD-66 (stage records retained for the published mapping's lifetime).

**Prohibited in WP5.** No structural sharing, no incremental indexes, no compact mappings, no unrelated optimization. If a
measurement shows a regression, it is reported against the prior figure with the delta, as the existing baseline already does.

---

### WP6 — Documentation and milestone completion

**Objective.** Reconcile the documentation set so a reader can learn the engine's contract from the documents alone, then
prepare the WE-M1.4.6 completion report structure and the complete WE-M1.4 exit gate.

| Document | Reconciliation expected |
|---|---|
| `ENGINE_API.md` | the seven command kinds named as they are in code (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks` — the header currently names four stale kinds and is corrected at CP0); the working-copy allowance paragraph carries the CP0-A distinguishability statement |
| `adr/ADR-011-TransactionsAndPositionMapping.md` | status records WE-M1.4.5-R1 as finally accepted and closed at CP0; the C03A row no longer asserts that final validation resolves the ceiling corner; the CP0 amendments section is normative |
| `milestones/WE-M1.4-TransactionContract.md` | result contracts, option normalization and the intermediate bound stated in the same words the code uses |
| `milestones/WE-M1.4-CommandCoverage.md` | the refusal matrix unchanged; every cell traceable to a named suite |
| `milestones/WE-M1.4-PositionMappingContract.md` | the four coordinate spaces, step nullability, stage-offset non-replayability, and the ordering comparison WP3 will establish |
| `milestones/WE-M1.4-Performance-Baseline.md` | the consolidated WE-M1.4.6 roll-up with `elapsed`/`proxy` labelling |
| `WE-SECURITY-REGISTER.md` | SEC-08's engine half extended with the counting-distinguishability guarantee (done at CP0, revision 1.22) |
| `WE-TECHNICAL-DEBT.md` | TD-55 and TD-64 finally closed; TD-65 retained with its exact limitation and reconciled with CP0-A; §25 records the correction (done at CP0, revision 1.23) |
| `ROADMAP.md` | WE-M1.4.5-R1 and its closure patch finally accepted; WE-M1.4.6 CP0 delivered; WE-M1.4.6 implementation gated on architectural review (done at CP0, revision 1.15) |
| `migration-log-v2.md` | one appended WE-M1.4.6 CP0 entry; historical entries never edited (done at CP0, revision 1.25) |

**Completion report structure to prepare** (the shape the WE-M1.4.6 report will follow, matching the accepted pattern of
the prior completion reports):

1. Disposition and authority (baseline, pinned upstream, acceptance state).
2. WP1 audit table with the exported-surface finding.
3. WP2 command matrix and mixed-transaction results.
4. WP3 mapping lifecycle results, including the ordering-function comparison.
5. WP4 browser/Blazor results with served-asset identity.
6. WP5 consolidated baseline with `elapsed`/`proxy` labelling.
7. Verification pipeline: actual counts, commit SHAs, bundle size and SHA-256, CI identifiers and conclusions.
8. Exit gate table.
9. Remaining limitations, including those relevant to WE-M1.5.

**WE-M1.4 exit gate — the complete gate to be closed at WE-M1.4.6.** The WE-M1.4.1 report's gate (§6, 11 rows) had three
rows marked "partial by design" or "not exercised". The complete gate closes them:

| # | Gate | Closed by |
|---|---|---|
| 1 | Every authorized command implemented with explicit scope and refusal behaviour | WP2 — all seven implemented and individually exercised |
| 2 | All changed result snapshots produced through the accepted validation and construction path | WP2 — every `applied` result passes the mandatory final canonical validation |
| 3 | Failed transactions leave the origin unchanged and publish no partial results | WP2 atomicity rows |
| 4 | Position and selection mappings transaction-bound, immutable, deterministic | WP3 items 9-10 |
| 5 | Multi-command coordinate semantics implemented and tested | WP3 items 1-8 |
| 6 | Canonical identity, references, formatting and opaque content preserved | WP2 identity/references/formatting rows plus the 64 byte-stability tests |
| 7 | No-change transactions preserve original snapshot identity | WP2 no-change rows |
| 8 | All inherited and new verification suites pass | the full pipeline, counts reported |
| 9 | Resource behaviour and performance documented | WP5 |
| 10 | No WE-M1.5 functionality introduced | WP3 boundary; verified by the absence of history, undo/redo, inverse mapping and command logs |
| 11 | The completion report accurately reflects the implementation | every figure measured in the run that produced the report |
| 12 | **New at WE-M1.4.6:** the public API is exactly the documented API, with no unnecessary expansion | WP1 |
| 13 | **New at WE-M1.4.6:** the compiled module is verified through the real browser and Blazor boundary, with asset identity proven | WP4 |
| 14 | **New at WE-M1.4.6:** every intermediate working state is bounded, and the bound is distinguishable at its own boundary | CP0-A plus WP5 row 11 |

**Remaining limitations relevant to WE-M1.5** (identified, not implemented — and the architecture to address them stays
undecided): the engine maps forward only. A published mapping answers "where did this origin coordinate land?" and there is
no history, no undo/redo, no inverse transformation and no retained command log, so `mapPosition`/`mapSelection` cannot answer
"where did this come from?". The occurrence ledger is transaction-local and discarded at publication, so it cannot serve as
a cross-transaction provenance record, and the stage records retained for a published mapping's lifetime (TD-66) are scoped
to that lifetime and are not a history store.

What WE-M1.5 should do about that is **an open architectural question**. Per-command retained origin snapshots and per-command
inverse transformations are only two candidate designs among several — transaction-level snapshot history, a persistent
structural log, or a redesign of what a published transaction retains are all live options — and this plan deliberately
does not designate any of them as the required architecture, does not pre-allocate structures for them, and does not treat
the existing forward-only mapping as a partial implementation of one. Any of those designs would be decided in WE-M1.5's own
architectural review.

---

## 3. Sequencing and authorization

| Phase | Authorized now? | Notes |
|---|---|---|
| CP0-A counting investigation and correction | **Yes — delivered** at commit `5013ea58ee8e75cea4d5240c1569aaa3e67bc70b` | see `WE-M1.4.6-CP0-Completion.md` |
| CP0-B this plan | **Yes — delivered** | plan only |
| WP1–WP6 implementation | **Yes — delivered** | authorized on the CP0 CI entry gate: Linux CI run `48102963571` (run 66, head `855c1ea1650ba5614c60c6332e1b8e09dfc5a460`) concluding `success`, confirmed before WP1 began, with WE-M1.4.5-R1 verification closure recorded at the same time. All six packages are complete; the completion report is `WE-M1.4.6-Completion.md` |
| WE-M1.5, WE-M1.6 | **No** | unauthorized |

Within WP1–WP6, the recommended order is WP1 → WP2 → WP3 → WP4 → WP5 → WP6: the API audit fixes the vocabulary the later
packages report against; the command matrix produces the documents the mapping lifecycle runs over; the browser package
verifies the artifact the baseline measures; and documentation closes last so it can quote measured figures.

---

## 4. Verification pipeline this milestone must keep green

| Stage | Command | Current baseline |
|---|---|---|
| Typecheck | `tsc -p tsconfig.json --noEmit` | clean |
| Unit suite | `vitest run` | **2,181 tests across 99 files**, 0 failures (2,056 / 95 at the CP0 head, plus 125 tests in four new WE-M1.4.6 files) |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | **53 fixtures**, 19 accept / 34 refuse, every `PROVENANCE.json` hash verified |
| Canonical byte stability | the four suites named in WP1 item 8 | **4 files / 64 tests** |
| Revision-family protection | `tests/m14-4-r1-c01-revision-protection.test.ts` | **68 tests** |
| R1 and closure regression suites | `m14-5-r1-intermediate` (12), `m14-5-r1-closure` (18), `m14-5-r1-rebound` (13), `m14-5-r1-records` (17), `m14-5-r1-accounting` (17) | **5 files / 77 tests** |
| WE-M1.4.6 integration suites | `vitest run m14-6` | **5 files / 149 tests** — CP0-A 24, O02 consumers 15, WP2 commands 21, WP1 API audit 57, WP3 mapping 32 |
| Build and publish | `vite build` then `node tools/publish-to-blazor.mjs` | **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, byte-identical to `dist/` (389,527 at the CP0 head) |
| Browser | `playwright test` | **4 tests across 3 specs** (`module-loading`, `selection-runtime`, `transaction-runtime`) |
| Live Blazor interop | `node tools/run-blazor-interop.mjs` | **9 tests across 2 specs**, served engine asset and served verification harness both identical to the files built on disk in the same run |
| Host | `dotnet build WebEditor.slnx`, `dotnet publish WebEditor/WebEditor.csproj -c Release`, `dotnet test WebEditor.slnx` | **123 tests**, 0 failed, 0 skipped (122 at the CP0 head plus the WP4 interop test) |
| CI | `.github/workflows/we-m1-toolchain.yml` (engine job + host job) | runs 63 (`47953152922`), 65 (`47954286394`), 66 (`48102963571`), 67 (`48186839645`, implementation plus WP6 documentation) and 68 (`48187861946`, the current `master` tip) all **success** |

Bundle outputs are gitignored (`.gitignore:371` for `WebEditor/EditorEngine/dist/`, `:377` for `WebEditor/wwwroot/js/engine/`),
so bundle identity is **reported** in documentation, never committed.
