# WE-M1.2 completion report — Traversal, stable identity and reference resolution

Milestone: WE-M1.2 (work packages A–F plus index architecture)
Directive: `WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md` revision 3.0 — **Authorized for implementation**
Agent: GitHub Copilot (WE-M1.2 implementation agent)
Date: 2026-12-14

---

## 1. Revisions

| Item | Value |
|---|---|
| Baseline repository revision | `ae6211478f53a8e0e2d67711faf4c97fbf19cdaf` (branch `master`; working tree clean; independently verified successful Linux workflow run `46728648994`) |
| Resulting repository revision | `0a3775d5e6a3efda61befa64bc33f23e048ec27e` (branch `master`, "WE-M1.2 Document Traversal, Stable Identity and Reference Resolution", pushed 2026-12-14) |
| Pinned upstream contract revision | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (`MarbleTree/DocumentPlatform`, branch `main`) |
| Contract re-verification during WE-M1.2 | `git ls-remote https://github.com/MarbleTree/DocumentPlatform.git HEAD refs/heads/main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` for both `HEAD` and `refs/heads/main`, exit 0 — **unchanged**, so no upstream drift reconciliation was required |
| Implemented profile | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` only |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |
| Published engine bundle | 193,876 bytes at the accepted baseline → **228,970 bytes** after WE-M1.2 (vite reports 228.97 kB over 36 modules) |

## 2. Disposition of the WE-M1.1-R1 architecture findings

| Finding | Disposition | Evidence |
|---|---|---|
| **R1-F01** Malformed runtime models | **Resolved at WE-M1.2, before the snapshot factory was written.** `rejectMalformedModel()` is removed from `src/validation/validator.ts` and replaced by `src/validation/model-shape.ts` `checkModelShape()`: a table-driven iterative gate over 44 descriptor kinds covering the whole supported canonical model — nested arrays, `Map` member containers, registry entries, block containers, inline items, marks, list items, table rows/columns/cells, settings, unknown-property bags and opaque extension payloads. It distinguishes required / nullable / omitted properties, rejects `null` where an object is required, refuses unsupported runtime object types, detects cycles with ancestor-path close sentinels (`validation.cycleDetected`), charges findings directly to a bounded `ShapeFaultSink`, and returns before any snapshot copying or indexing. No blanket `try`/`catch` is used as a substitute for shape validation; no malformed runtime object is normalized. | `src/validation/model-shape.ts` (702 lines), `tests/model-shape.test.ts` (31 tests: malformed root, section, block, inline, registry, extension, cycle, unsupported runtime type, budget) |
| **R1-F02** Diagnostic budget consistency | **Resolved.** Malformed-model findings are charged directly to the bounded collector (no intermediate unbounded array). `truncated` is now part of the public `SerializeResult` and the public `api.ts` surface; writer refusal diagnostics are bounded by `wire.maxDiagnostics`; truncation is propagated from early duplicate-member refusal; `valid`/`ok`/`accepted` stay false when a diagnostic cannot be retained; configuration faults keep their own codes (`settings.invalid`, `validation.settingsInvalid`). No new upstream diagnostic code was invented. | `src/serialization/writer.ts`, `src/api.ts`, `tests/diagnostic-truncation.test.ts`, `tests/limit-configuration.test.ts` |
| **R1-F03** Source-to-output preservation | **Resolved.** `tests/preservation.ts` builds a preservation checker whose expectations come from the **original lossless JSON representation** (a lossless parse DOM of the fixture text), not from the already-loaded model, and compares preserved content at its actual structural location. It covers unknown property names and values, explicit `x` extension carriers, nested opaque objects and arrays, exact numeric lexemes, explicit `false` and explicit `null`, authored content IDs, significant collection ordering, and absent-versus-authored values. Only contract-authorized canonical normalization is allowed; byte equality between noncanonical input and canonical output is not required. `tests/preservation.test.ts` adds negative tests proving the checker detects a deliberately removed and a deliberately relocated unknown property. The weak model-derived `preservedProbe` in `tests/fixtures-conformance.test.ts` was replaced. | `tests/preservation.ts` (571 lines), `tests/preservation.test.ts` (6 tests), `tests/fixtures-conformance.test.ts` |
| **R1-F04** Writer allocation limits | **Carried to WE-M1.7 as TD-29** with planned resolution and verification criteria. No writer rewrite was undertaken during WE-M1.2. | `WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md` revision 1.3, §6, TD-29 |
| **R1-F05** Documentation reconciliation | **Resolved.** Bundle size corrected to 193,876 bytes at the accepted baseline (the 186,538-byte figure was the WE-M1.1 value and is now only used in that historical context); WE-M1.2 value 228,970 bytes recorded. Snapshot ownership terminology corrected (a snapshot **owns** an independent canonical model; the revision-2.0 "non-owning view" wording is superseded and recorded in §20.2). WE-M1.1 and WE-M1.1-R1 acceptance recorded as **accepted and closed** in `migration-log-v2.md`. CI evidence recorded per revision and never reused across revisions. Finding dispositions recorded in both registers. | `WE-M1.2-Directive.md` §20, `WE-TECHNICAL-DEBT.md` 1.3, `WE-SECURITY-REGISTER.md` 1.3, `migration-log-v2.md` 1.4, `WE-M1.1-R1-Completion.md` |

## 3. Architecture decisions taken

| Decision | Choice | Record |
|---|---|---|
| Snapshot ownership | A snapshot owns an independent canonical model instance produced by a bounded, table-driven, iterative deep copy. Rejected: non-owning view, recursive `Object.freeze`, `Proxy`/accessor discipline, structural-equality re-check as a guard, `JSON.stringify`/`JSON.parse` clone, shallow spread. Deferred: persistent data structures and structural sharing. | **ADR-009** `Docs/v2/adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md` |
| Index lifecycle | Full construction per snapshot, from the owned model; indexes private and effectively immutable; bound to opaque snapshot identity; rebuilt on every new snapshot; no index-mutation API; incremental indexing deferred. | ADR-009 §Index lifecycle |
| Identity vs revision | Opaque snapshot token (`'snapshot:' + seq36 + ':' + random`) is the identity; revision is session-local and never alone identifies a snapshot. Two independent snapshots may both be revision 1. | ADR-009, `tests/snapshot-ownership.test.ts` |
| Structural address representation | `AddressStep[]` of `{ container, index }`, deterministic, resolved against the owned model; not persisted; not promised stable across future edits. | `Docs/v2/ENGINE_API.md`, `src/traversal/address.ts` |
| Registry identity | Namespace + key, with the **`Map` key** as the identity (StyleDefinitionModel, NumberingInstanceModel and ResourceDescriptorModel carry no `id` property). Registry keys are never collapsed into the content-ID namespace. | `src/identity/registry-index.ts`, `tests/registry-references.test.ts` |
| Reference inventory | Derived from the canonical model and the pinned specification (§15.3–§15.5): block `styleId`, mark `styleId`, block `numberingId`, block `numberingInstanceId`, paragraph `format.numbering.numberingId`, image `resourceId`, extension-payload `resourceId`, style `basedOn`/`next`/`link`, font `substitute`, numbering-instance `numberingId`. `mark.href` is external and is never fetched. No speculative reference type was added. | `src/references/reference-index.ts` |
| Public surface shape | The directive's conceptual free functions are delivered as a **snapshot-owned query interface** because the indexes are private to the snapshot and cannot be passed separately; the `foreign` handle parameter exists only to demonstrate rejection. Justification recorded in `Docs/v2/ENGINE_API.md` §2 and the migration log deviations. | `Docs/v2/ENGINE_API.md` |

## 4. Implementation

### 4.1 Work package A — canonical boundary refinements

- **Added** `WebEditor/EditorEngine/src/validation/model-shape.ts` — `SHAPE_SOURCE` (44 kinds), `SHAPE_ENTRIES`/`SHAPE_NAMES`, `DOM_VALUE_KINDS`/`DOM_VALUE_NAMES`, `isPlainModelObject`, `MODEL_DEPTH_FACTOR = 4`, `PAYLOAD_DEPTH_BOUND = 256`, `ShapeFaultSink`, `checkModelShape(model, sink, limits)`.
- **Modified** `src/validation/validator.ts` — `rejectMalformedModel()` removed; `checkModelShape` wired into `validateDocument`; `MODELLED_NAMES` exported for the preservation checker.
- **Modified** `src/serialization/writer.ts`, `src/api.ts` — `truncated` propagated end to end; writer refusal diagnostics bounded by `wire.maxDiagnostics`.

### 4.2 Work package B — snapshot ownership

- **Added** `src/snapshot/types.ts` (`SnapshotOptions`, `SnapshotResult`), `src/snapshot/ownership.ts` (`copyCanonicalModel(model, limits): CopyOutcome { model, nodes, cycles, overBudget }` — iterative holder and DOM worklists driven by the same `SHAPE_ENTRIES` table, refuses at `nodes >= limits.maxNodes`, refuses unsupported runtime types, preserves ordered maps and arrays, depth bound `(maxBlockDepth + maxListDepth + maxTableDepth) * 4 + 16` = 368 at defaults), `src/snapshot/snapshot.ts` (private-field `Snapshot` class, `createSnapshot`).
- Pipeline: settings checks → shape gate → independent copy → full re-validation of the owned model → traversal → content index → registry index → reference-edge collection. Nothing escapes on failure.

### 4.3 Work package C — deterministic traversal

- **Added** `src/traversal/types.ts`, `walker.ts`, `address.ts`. Iterative, deterministic document order; container order fixed and documented; `TraversalNode` carries kind, container, child index, depth, address, parent and authored content ID; no text offsets, cursors or ranges.

### 4.4 Work package D — identity and addressing

- **Added** `src/identity/types.ts`, `content-index.ts`, `registry-index.ts`. Authored IDs only; no re-minting, no renumbering; duplicate and malformed IDs refused through the existing `validation.duplicateId` / `validation.idMalformed` semantics; typed `LookupResult` / `AncestorResult` / `RegistryResult` with `found`, `notFound`, `invalid`, `snapshot-mismatch`.

### 4.5 Work package E — typed registry indexing

- Styles (paragraph, character, and the approved table/numbering kinds), numbering definitions, numbering instances, resources. Namespace + key identity; ordering preserved where canonical serialization depends on it. `accept-cross-registry-same-key` verified explicitly.

### 4.6 Work package F — reference resolution

- **Added** `src/references/types.ts`, `reference-index.ts`, `resolver.ts`. Reference edges are separate from structural containment; `walk` never follows them; `followReferenceChain` uses visited-state tracking bounded by `MAX_CHAIN_CEILING = 1024`; resource references resolve to canonical descriptors only; no download, no fetch, no `StorageService`, no decoding.

### 4.7 Public surface

- **Modified** `src/api.ts` — `createSnapshot`, `walk`, `findById`, `resolveAddress`, `getParent`, `getAncestors`, `getChildAddresses`, `getSiblingAddresses`, `findRegistryEntry`, `resolveReferences`.
- **Modified** `src/index.ts` — re-exports the new surface; `src/identity/index.ts` layer status moved to `implemented` at WE-M1.2.
- **Modified** `src/validation/diagnostics.ts` — `export interface DiagnosticSink` so the shape gate can charge findings directly.
- Documented in `Docs/v2/ENGINE_API.md`.

## 5. Verification evidence

All commands were run on the Windows host 2026-12-14; the Linux CI run is recorded separately below.

| Command | Exit | Result |
|---|---|---|
| `npm ci` | 0 | dependencies installed |
| `npm run typecheck` (`tsc --p tsconfig.json`, strict) | 0 | no diagnostics |
| `npm run build` (`vite build` + `tools/publish-to-blazor.mjs`) | 0 | 36 modules, `dist/webeditor-engine.esm.js` 228.97 kB, published `WebEditor/wwwroot/js/engine/index.mjs` **228,970 bytes** |
| `npm run fixtures:verify` | 0 | 54/54 files hash-verified (19 accept / 34 refuse) |
| `npm run test:unit` (Vitest) | 0 | **15 files / 224 tests / 0 failures** (baseline 9 files / 140 tests) |
| `npm run test:e2e` (Playwright) | 0 | 1/1 — compiled bundle loads as an ES module in a browser, WE-M1.2 ping, 10 layers, implemented `interop, model, serialization, validation, identity`, accept/refuse probes, **plus snapshot ownership stability in the browser** |
| `npm run test:blazor` (`tools/run-blazor-interop.mjs`) | 0 | **2/2** against the live Blazor host — normal startup and delayed module import; served asset 228,970 chars, preflight SHA-256 `ed03f3b080a6ed2ca53d3566858f6e381d48273dbb415601d445f5236e0a0788`, identical to the bundle built in the same run |
| `dotnet restore` + `dotnet build WebEditor.slnx` | 0 | `Build complete. 0 Warning(s) 0 Error(s)` (14.61 s) |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | engine asset present at `dist-verification/wwwroot/js/engine/index.mjs`, **228,970 bytes** — output kept at the checkout root, outside the `WebEditor/` project tree, so the Blazor compiler does not report `BLAZOR106` |
| `dotnet test WebEditor.slnx` | 0 | **Failed 0 / Passed 122 / Skipped 0 / Total 122** (net10.0, 24 s) |
| `node tools/measure-m1-2-baseline.mjs` | 0 | four synthetic sizes measured, see `Docs/v2/milestones/WE-M1.2-Performance-Baseline.md` |
| `git ls-remote` (DocumentPlatform) | 0 | contract revision unchanged (§1) |

### 5.1 Per-suite unit counts (new suites)

| Suite | Tests |
|---|---|
| `tests/model-shape.test.ts` | 31 |
| `tests/preservation.test.ts` | 6 |
| `tests/snapshot-ownership.test.ts` | 14 |
| `tests/traversal.test.ts` | 12 |
| `tests/identity-addressing.test.ts` | 10 |
| `tests/registry-references.test.ts` | 9 |
| `tests/fixtures-conformance.test.ts` | 7 |
| `tests/module-loading.test.ts` | 6 |

### 5.2 Fixture conformance

- All **53** pinned upstream fixtures produced their expected runtime outcomes: 19 accepted with exact classification and exact code set, 34 refused with the expected classification and every expected code.
- All **19** accepted fixtures additionally pass the WE-M1.2 verification: valid snapshot creation, deterministic traversal, authored-ID and registry lookup, reference resolution, source-content preservation from the original lossless JSON representation at actual structural locations, canonical serialization unchanged by indexing, complete structural equivalence after round trip, and deterministic repeated canonical serialization.
- Upstream fixture contents and expected outcomes were never edited; provenance re-verified before every run (54/54 hashes).

### 5.3 Linux CI evidence

The Linux workflow run verifying the WE-M1.2 revision:

- Workflow: `WE-M1 toolchain verification`, branch `master`, `ubuntu-24.04`, jobs `engine` then `host` (`needs: engine`).
- Run: **`46800101138`** — https://github.com/MarbleTree/WebEditor/actions/runs/46800101138 — head `0a3775d5e6a3efda61befa64bc33f23e048ec27e` (this WE-M1.2 commit), status `completed`, conclusion **`success`**.
- Job `engine` `143184034815` — **success**: `npm ci`, typecheck clean, `vite build` publishing `dist/webeditor-engine.esm.js` 228.97 kB, `fixtures:verify` 19 accept / 34 refuse with the 53-fixture conformance table, `vitest run` **Test Files 15 passed (15), Tests 224 passed (224)**, `playwright test` **1 passed (987ms)**, `tools/run-blazor-interop.mjs` engine asset served at `/js/engine/index.mjs` (228,970 chars, sha256 `ed03f3b080a6ed2ca53d3566858f6e381d48273dbb415601d445f5236e0a0788` — identical to the bundle built in the same run), **2 passed (1.9s)**.
- Job `host` `143184454813` — **success**: `dotnet restore`/`build WebEditor.slnx` → `Build succeeded. 0 Warning(s) 0 Error(s)`, `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` with `ls -l dist-verification/wwwroot/js/engine/index.mjs` → `228970` bytes (publish output outside the Blazor project tree), `dotnet test WebEditor.slnx` → `Passed! - Failed: 0, Passed: 122, Skipped: 0, Total: 122`.

- Follow-up run: **`46800812740`** — https://github.com/MarbleTree/WebEditor/actions/runs/46800812740 — head `1845d1133cdcc6eb14dd96a5413ef52040834937` (the documentation-only commit that records the evidence above), status `completed`, conclusion **`success`**, jobs `engine` `143186471401` and `host` `143186905685`. It reproduces the same measurements (224 unit tests / 15 files, 53 fixtures, 228,970-byte bundle, 1 Playwright engine test, 2 live Blazor tests, 122 .NET tests).

The runs `46728648994` (baseline), `46727808667` (WE-M1.1-R1 corrective) and `46685497358` (WE-M1.1 CI fix) are evidence for those revisions only and are never reused as evidence for this revision.

## 6. Acceptance criteria

| Criterion | Result |
|---|---|
| R1-F01 resolved before snapshot implementation | ✅ shape gate written and tested before `src/snapshot/**` |
| R1-F02 diagnostic consistency resolved | ✅ `truncated` in `SerializeResult`, bounded collector, distinct configuration codes |
| R1-F03 source-to-output preservation strengthened | ✅ `tests/preservation.ts` + 6 negative tests |
| R1-F04 recorded for WE-M1.7 | ✅ TD-29 with resolution and verification criteria |
| R1-F05 documentation reconciled | ✅ §2 above |
| Snapshot owns an independent canonical model | ✅ `copyCanonicalModel` + private fields |
| External aliases cannot mutate snapshot content | ✅ `tests/snapshot-ownership.test.ts` (metadata/settings, sections/blocks, inline/marks, lists/tables, registry maps, unknown bags, extension carriers, opaque payloads, numeric lexemes) |
| Public query results cannot mutate private state | ✅ fresh arrays/nodes returned; mutation attempts asserted inert |
| Snapshot copying bounded and preserves canonical information | ✅ node budget, depth bound 368, cycle refusal, preservation tests |
| Snapshot identity distinct from revision | ✅ two independent snapshots at revision 1 are distinct |
| Foreign indexes and addresses rejected | ✅ `snapshot-mismatch` for foreign handles and foreign addresses |
| Older snapshots remain valid with their own indexes | ✅ asserted |
| Traversal deterministic and covers the supported profile | ✅ `tests/traversal.test.ts` (12 tests) |
| Content IDs preserved without reminting | ✅ no ID generated anywhere; asserted |
| Structural addresses resolve correctly | ✅ `tests/identity-addressing.test.ts` |
| Parent and ancestor relationships correct | ✅ `ancestors.length === address.length`, root is the empty address |
| Typed registry namespaces distinct | ✅ `accept-cross-registry-same-key` verified |
| Reference resolution separate from structural traversal | ✅ `walk` never follows reference edges |
| No external resource fetching | ✅ descriptors only; `mark.href` never fetched |
| No derived editor state in canonical DJSON | ✅ `canonicalText()` byte-identical to `serializeDocument` |
| All 53 upstream fixtures conformant | ✅ |
| All 19 accepted fixtures pass snapshot and round-trip verification | ✅ |
| TypeScript, browser and .NET tests pass | ✅ §5 |
| Published engine asset verified | ✅ 228,970 bytes, SHA-256 preflight match |
| Linux CI succeeds | ✅ run `46800101138`, conclusion `success` (§5.3) |
| Performance baseline recorded | ✅ `WE-M1.2-Performance-Baseline.md` |
| No unauthorized functionality introduced | ✅ no selection, positions, mutation, transactions, undo/redo, renderer, incremental indexing, persistent data structures |

## 7. Deviations, blockers and deferred items

**Deviations (all documented):**
1. The directive's conceptual free-function surface is delivered as a snapshot-owned query interface (`snapshot.walk()`, `snapshot.findById(id)`, …) rather than free functions taking a snapshot argument, because the indexes are private to the snapshot and passing them separately would create an index-mutation/aliasing surface. Justification in `Docs/v2/ENGINE_API.md` §2.
2. `getChildAddresses` and `getSiblingAddresses` are added beyond the conceptual list to satisfy §6 D.3 "appropriate sibling and child lookup".
3. `snapshot.referenceEdges()` and `followReferenceChain(...)` are exposed so the reference inventory and chain following are testable; both return fresh values and cannot mutate snapshot state.
4. Registry identity uses the registry `Map` key, because the pinned model's style, numbering-instance and resource descriptor objects carry no `id` property.

**Blockers:** none. No finding required a change to the approved DJSON contract; no new diagnostic code was invented.

**Deferred:** R1-F04 writer allocation limits (WE-M1.7, TD-29); incremental indexing and structural sharing (ADR-009); selection and positions (WE-M1.3); mutation and transactions (WE-M1.4); undo/redo (WE-M1.5); renderer and production Blazor editing (WE-M1.6); host transport/authorization/lifecycle (WE-M5.2/WE-M5.3); paged and fixed layout (WE-M6/WE-M8); external format conversion; v1 compatibility (withdrawn by ADR-007).

## 8. Architecture review recommendation

WE-M1.2 is ready for owner acceptance. Priority order for review before WE-M1.3:

1. Whether ADR-009's owned-independent-copy snapshot ownership is the approved direction for the WE-M1.4 transaction work. The alternative non-owning view was rejected because caller mutation would change what a snapshot reports.
2. Whether the measured full-copy cost (TD-30: ≈36.8 µs per wire node, ≈35 MB retained per 12k-node snapshot) should be revisited before WE-M1.4 or only when editing workloads justify it.
3. Whether the structural-address representation (container name plus child index) is sufficient for WE-M1.3 position affinity and future transaction position mapping, or whether addresses must also carry a content-ID component.
4. Whether upstream should name snapshot mismatch in the diagnostic vocabulary; the engine currently returns a typed `snapshot-mismatch` status rather than inventing a code.
5. Whether the `UnknownBag`/`ExtensionMap` ownership boundary (revision 2.0 open question 2) is sufficient for WE-M1.4 change control — deliberately not resolved by WE-M1.2.

## 9. Deliverables

| # | Deliverable | Location |
|---|---|---|
| 1 | Revised directive, revision 3.0 | `Docs/v2/milestones/WE-M1.2-Directive.md` |
| 2 | Canonical boundary refinements | `src/validation/model-shape.ts`, `src/validation/validator.ts`, `src/serialization/writer.ts`, `src/api.ts` |
| 3 | Snapshot ownership implementation | `src/snapshot/{types,ownership,snapshot}.ts` |
| 4 | Deterministic traversal implementation | `src/traversal/{types,walker,address}.ts` |
| 5 | Content identity and structural addressing | `src/identity/{types,content-index,registry-index}.ts`, `src/traversal/address.ts` |
| 6 | Typed registry indexes | `src/identity/registry-index.ts` |
| 7 | Reference resolution implementation | `src/references/{types,reference-index,resolver}.ts` |
| 8 | Regression and conformance tests | `tests/{model-shape,preservation,snapshot-ownership,traversal,identity-addressing,registry-references}.test.ts`, `tests/preservation.ts`, `tests/fixtures-conformance.test.ts` |
| 9 | ADR on snapshot ownership and index lifecycle | `Docs/v2/adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md` |
| 10 | Public API documentation | `Docs/v2/ENGINE_API.md` |
| 11 | Performance baseline evidence | `Docs/v2/milestones/WE-M1.2-Performance-Baseline.md`, `tools/measure-m1-2-baseline.mjs` |
| 12 | Updated technical debt and security registers | `WE-TECHNICAL-DEBT.md` 1.3, `WE-SECURITY-REGISTER.md` 1.3 |
| 13 | This completion report | `Docs/v2/WE-M1.2-Completion.md` |
| 14 | Updated migration log | `Docs/v2/migration-log-v2.md` 1.4 |
| 15 | Proposed WE-M1.3 directive | `Docs/v2/milestones/WE-M1.3-Directive.md` (proposal only, not authorized) |
