# WE-M1.2-R1 completion report — Snapshot and traversal contract hardening

Revision: 1.1 | Date: 2026-12-02 | Status: architectural review closure patch, ready for final acceptance
Predecessor: WE-M1.2 | Successor: WE-M1.3 | Classification: Corrective milestone plus corrective closure patch

---

## 1. Revisions and authority

| Item | Value |
|---|---|
| Directive | `WebEditor/Docs/v2/milestones/WE-M1.2-R1-Directive.md` revision 1.0 |
| Implementation commit | `8f847831299883b7866b20f476dd294c6c2679d9` (branch `master`, pushed) |
| Baseline commit | `3a23369f8ece489fd652a3610e115f60ebda23a9` (WE-M1.2 evidence commit; working tree clean before implementation) |
| Closure baseline commit | `45f6245a3d00862fd26118c48b99452f2d1ddc78` (branch `master`, working tree clean before the closure patch) |
| Closure implementation commit | `d4096c9c1b2697e12f8a4af765032e5a8f851ed6` (branch `master`; CP-01…CP-04 code and the four closure regression suites) |
| Pinned upstream contract | `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Upstream re-verification | `git ls-remote https://github.com/MarbleTree/documentplatform.git` returned the same SHA for `HEAD` and `refs/heads/main` during WE-M1.2-R1; no drift reconciliation was required |
| Profile | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` only |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |

---

## 2. Finding-by-finding resolution matrix

| Finding | Title | Disposition | Implementation | Regression evidence |
|---|---|---|---|---|
| M12-F01 | Public API option validation | **Resolved** | `src/validation/limits.ts`: `rejectInvalidAllowanceRecord` (plain-object gate, bounded key echo, unknown-key refusal), `wireLimitsOf` / `modelLimitsOf` / `rejectInvalidSnapshotSettings` / `rejectInvalidWalkOptions` accept an omitted record (`undefined`, absent property, or declared `null`) and refuse every other value. Ceilings: `MAX_ENCODED_BYTES_CEILING` 67,108,864; `MAX_NESTING_DEPTH_CEILING` 256; `MAX_DIAGNOSTICS_CEILING` 1024; `MODEL_DEPTH_CEILING` 10,000; `MODEL_NODE_CEILING` 100,000,000; `MODEL_PAYLOAD_CEILING` 1,048,576; `REVISION_CEILING` 2,147,483,647; `MAX_EDGES_CEILING` 1,000,000; `MAX_CHAIN_CEILING` 1,024. Wire-family faults refuse as `settings.invalid`; snapshot and walk query options as `validation.settingsInvalid`. A configuration fault is always reported at the approved default diagnostic budget (64), so a bad budget cannot suppress the fault it caused. | `tests/r1-option-validation.test.ts` (41 tests): zero, negative, fractional, `NaN`, `+Infinity`, `-Infinity`, above ceiling, wrong runtime type, array/`null`-prototype/non-plain option records, unknown keys, omitted-versus-explicit distinction for every family |
| M12-F02 | Diagnostic truncation correctness | **Resolved** | `src/serialization/wire.ts` replaces the per-call `truncated: false` early returns with a private `ScanReport { findings, truncated }` and a `pushFinding` helper used by all eleven scan-failure sites (syntax, duplicate member, invalid Unicode, non-finite number, limit exceeded, oversized, too deep, unsupported capability, migration required, unknown payload invalid). `refused(diagnostics, classification, knownTruncated, budget)` in `src/api.ts` derives `truncated` from the budget actually applied, so no early refusal helper can force `false`. `truncated` is true **only when a finding was actually dropped**; hitting the budget exactly is complete reporting. | `tests/r1-diagnostic-truncation.test.ts` (19 tests) distinguishing complete reporting, exact-budget reporting and incomplete reporting across wire scanning, duplicate members, canonical validation, snapshot construction and the writer; all 53 fixture expectations unchanged |
| M12-F03 | Snapshot construction and ownership enforcement | **Resolved** | `src/snapshot/snapshot.ts` publishes `interface Snapshot` (read-only) implemented by the module-private `class OwnedSnapshot`; `createSnapshot` is the only exported construction path. `OWNED_SNAPSHOTS: WeakSet<object>` records authenticity; every public query in `src/api.ts` and `src/snapshot/snapshot.ts` refuses an object that is not in the set with `validation.snapshotUnowned` (an engine query diagnostic, not a document validation code). Public query results, traversal nodes and resolved node wrappers are `Object.freeze`d so writes into handed-out state throw in strict mode instead of corrupting an index. Registry **entry payloads** stay unfrozen deliberately: an existing ownership test asserts a caller write into an entry payload must not reach the snapshot, and freezing the payload would change that test's premise. No additional deep cloning was introduced. | `tests/r1-snapshot-authenticity.test.ts` (20 tests): forged look-alike objects refused by every query, input mutation cannot reach a snapshot, handed-out results refuse writes, snapshots independent; exercised through the compiled bundle (JavaScript runtime) as well as the TypeScript sources |
| M12-F04 | Snapshot-bound structural addresses | **Resolved** | `src/traversal/types.ts` separates `StructuralPath = readonly AddressStep[]` (a shape) from `SnapshotAddress { snapshotId, path }` (a location in one snapshot). `snapshotId` is the opaque token `'snapshot:' + seq + ':' + random`, never derived from revision, content, or path shape. `TraversalNode.address`/`parent`, lookup results, child/sibling lists, registry addresses, registry locations, document locations and reference edge addresses all carry it. `snapshotAddress(snapshot, path)` is the exported qualifier; `addressText` takes a `StructuralPath`. Cross-snapshot use returns `LOOKUP_STATUS.mismatch = 'snapshot-mismatch'`; a non-address value returns `LOOKUP_STATUS.invalid`. Parent, ancestor, child, sibling and direct resolution enforce the same ownership rule. Caller-provided address objects are never mutated (the qualified copy is frozen). No cross-snapshot rebasing or address migration was introduced. | `tests/r1-address-ownership.test.ts` (18 tests): an address from snapshot A refused against snapshot B, independently created snapshots of identical content remain distinct, a raw path returns `invalid`, caller arrays not mutated, results carry the snapshot identity; plus migrated `tests/traversal.test.ts`, `tests/identity-addressing.test.ts`, `tests/snapshot-ownership.test.ts`, `tests/registry-references.test.ts` |
| M12-F05 | Reference coverage verification | **Verified; twelve confirmed omissions resolved** | `src/references/reference-index.ts` now collects the holder-inside-a-registry positions: style entry marks and their carriers, catalog default marks and their carriers, style condition marks and their carriers, style `format.numbering.numberingId`, numbering level marks and their carriers, numbering level carriers, numbering definition carriers, and the settings node (outside structural traversal, recorded as a `DocumentLocation`). Each reference is recorded against the **holder that carries it** (`RegistryLocation` for a mark inside an entry, `RegistryAddress` for the entry itself). Full matrix in `milestones/WE-M1.2-R1-Reference-Coverage.md`. No upstream specification change, no new diagnostic code, no semantics inferred for opaque payloads. | `tests/r1-reference-coverage.test.ts` (20 tests): positive collection and resolution for every reachable role at its holder location, negative tests for the contract rules the collector assumes (`resourceKindMismatch`, `dangling-reference`, `styleKindMismatch`, `numberingFieldMisplaced`), opaque payloads contributing no edge, and the six positions the pinned validator's evaluation order refuses |
| M12-F06 | Traversal resource budgeting | **Resolved (not deferred)** | `src/traversal/walker.ts` replaces eager child-list materialization with a cursor frame `{ kind, container, childIndex, depth, address, parent, containerIndex, cursor }` and `nextChild(frame)` that yields one child at a time; the node allowance is charged before the next frame is built. Order is unchanged (verified by the migrated traversal suite). Measured in `tools/measure-traversal-allocation.mjs`. | `tests/r1-traversal-allocation.test.ts` (11 tests): order preserved on wide and deep documents, budget-limited walk on a 100,000-block document returns exactly the allowance with `validation.limit-exceeded`, deep documents at the supported canonical limit (63 nested groups, deepest depth 66) traverse completely, no recursion regression |

---

## 2b. Architectural review closure findings (CP-01…CP-05)

The WE-M1.2-R1 architectural direction was approved; the closure patch below answers the five corrective items raised
against it. The baseline for the patch is `45f6245a3d00862fd26118c48b99452f2d1ddc78`.

| Item | Finding | Disposition | Implementation | Regression evidence |
|---|---|---|---|---|
| CP-01 | Runtime snapshot construction | **Resolved** | A module-private `CONSTRUCTION_TOKEN` is the first constructor parameter of `class OwnedSnapshot`; the constructor throws unless the caller presents that exact object, so a JavaScript caller that reads the constructor out of a published instance through its prototype (`snapshot.constructor`, or `Object.getPrototypeOf(…).constructor`) cannot publish anything. The published instance is `Object.freeze`d, so a caller cannot shadow a query method, replace `identity`/`revision`/`limits`, or add a property to the object the factory handed out. The `OWNED_SNAPSHOTS` WeakSet membership check is preserved unchanged and still refuses hand-built look-alikes. | `tests/r1-closure-construction.test.ts` (12 tests) driven through the compiled JavaScript runtime: the prototype constructor refuses with and without plausible arguments, `Reflect.construct` refuses, a frozen published instance refuses method and property replacement while its query surface stays readable, and WeakSet membership is unchanged |
| CP-02 | Structural address ownership | **Resolved** | `frozenAddress` copies every step (`{ container, index }`) before freezing the copy, so no caller-owned object is frozen or mutated on the way in; `AddressStep` declares both properties `readonly`. A caller-owned array of caller-owned steps therefore stays writable after qualification, while every step, array and `SnapshotAddress` the engine hands back is an independent frozen copy. | `tests/r1-closure-address-steps.test.ts` (11 tests): caller arrays and steps stay writable, the caller can keep extending its own path, handed-out addresses, path arrays and individual steps refuse writes, and two qualifications of one shape are distinct objects |
| CP-03 | Parent address validation | **Resolved** | `Snapshot.getParent` resolves the **complete** source address before taking its parent, and `siblingAddressesOf` does the same before answering with the parent's collection, so a nonexistent occurrence, an invalid container name, a non-integral or negative index refuse with the same status direct resolution gives (`not-found` / `invalid`). The documented root behaviour is preserved: the root resolves, has no enclosing occurrence, no ancestors and no siblings, and does have children. Ownership is still checked before validation, so a foreign address stays `snapshot-mismatch`. | `tests/r1-closure-parent-validation.test.ts` (15 tests) asserting one status across direct resolution, parent, ancestor, child and sibling queries for missing, malformed and foreign addresses, plus the root and a valid nested occurrence |
| CP-04 | Option validation consistency | **Resolved** | (a) *Null-prototype policy*: the code and `tests/r1-option-validation.test.ts` already accepted a `null`-prototype record as a plain allowance record, while the comment and `ENGINE_API.md` said it was refused. The documented contract is now the code's rule — a record whose prototype is neither `Object.prototype` nor `null` is refused — and the reason is stated: a null-prototype record inherits no allowance, so it cannot smuggle a hidden one, and refusing it would reject records callers legitimately build with `Object.setPrototypeOf`. No existing test was changed. (b) *Validation order*: `rejectInvalidWalkOptions(options)` now proves the record before reading the budget, and `loadDocument`, `validateDocument`, `serializeDocument` and `createSnapshot` refuse a malformed option record before reading the limit families it names, so a throwing accessor inside a rejected record never runs. (c) *Omitted values*: an absent record, an absent property, `null` where the property is declared nullable and `undefined` all mean "use the approved default" at every entry point. (d) *Walk budget ceiling*: no separate ceiling is invented; the effective ceiling is documented and enforced as `min(requested, limits.maxNodes)`, where `limits.maxNodes` is itself bounded by `MODEL_NODE_CEILING`. (e) *Direct methods and wrappers*: the exported wrappers delegate to the snapshot methods, so both refuse the same faults with the same codes. | `tests/r1-closure-option-consistency.test.ts` (15 tests): throwing accessors inside rejected records never run, `undefined` option records are accepted by every entry point, the null-prototype policy is pinned in both directions, the walk clamp is pinned at the snapshot's own allowance, and a direct snapshot method refuses what the wrapper refuses |
| CP-05 | Documentation | **Resolved** | `ENGINE_API.md` records the corrected option-record contract, the walk-budget ceiling rule, the construction capability, the address-step ownership rule and the source-address validation rule. ADR-009 gains the construction-capability, step-ownership and source-validation paragraphs and corrects the registry-entry representation. `WE-TECHNICAL-DEBT.md` revision 1.5 reconciles TD-33 with the actual runtime representation and resolves it; TD-32 stays an upstream DocumentPlatform investigation with no engine-side ordering change. The pinned upstream contract is untouched. | See the closure commit's documentation diff and the four new suites above |

**Registry entry representation (TD-33 reconciliation).** The entry a caller received was the snapshot's own internal
index record, handed out unfrozen — not a document payload. A write into it therefore mutated index state, even though
lookup keys on the `Map` and the existing ownership test counts only writes that silently succeed. The closure patch
hands out `frozenRegistryEntry` copies from `findRegistryEntry` and `registryIndexHandle().lookup`, so documentation,
runtime representation and test premise now agree at the stronger guarantee. `tests/snapshot-ownership.test.ts` still
passes unchanged and unweakened.

---

## 3. Architectural decisions

1. **Truncation means "something was dropped", not "a budget was reached."** This is the only semantics that can be
   stated truthfully for every refusal path, and it is what the R1.2 tests pin.
2. **A configuration fault is reported at the approved default diagnostic budget.** A caller who supplies
   `maxDiagnostics: 0` (or any invalid budget) must still learn about that fault; suppressing it would make the
   invalid value unobservable, which is the failure M12-F01 is about.
3. **Snapshot authenticity is runtime, not type-level.** A `WeakSet` membership check costs one hash lookup per query
   and closes the JavaScript-runtime bypass that `interface` cannot. It is recorded in ADR-009 as a strengthening of
   the existing ownership decision, not a new decision.
4. **Address qualification is a value, not a check.** `SnapshotAddress` carries the snapshot identity in the value the
   API consumes, so ownership verification cannot be forgotten by a caller who holds an address. Structural paths
   remain available as `StructuralPath` for shape-only operations and never acquire snapshot semantics implicitly.
5. **The collector follows the contract, the validator's evaluation order stays untouched.** Six of the twelve added
   positions are unreachable today because the pinned validator checks them before the registry they name is
   populated. Collecting them is correct and keeps the inventory honest; the ordering is recorded as a refusal and as
   a documented limitation, not changed.
6. **Traversal budgeting is incremental enumeration, not a limit workaround.** The alternative (raise the canonical
   limits) would have weakened a resource guarantee, which the directive forbids.

---

## 4. Intentional public API changes

| Change | Reason | Caller impact |
|---|---|---|
| `resolveAddress`, `getParent`, `getAncestors`, `getChildAddresses`, `getSiblingAddresses` consume `SnapshotAddress` (was `AddressStep[]`) | M12-F04 | Existing callers pass `snapshot.resolveAddress(...)` results through, which already produce `SnapshotAddress`; a caller holding a raw path must call `snapshotAddress(snapshot, path)` |
| `TraversalNode.address` and `parent` are `SnapshotAddress` | M12-F04 | `addressText(node.address)` becomes `addressText(node.address.path)` |
| `snapshotAddress(snapshot, path)` and `isOwnedSnapshot(value)` exported from `src/index.ts` | M12-F03/F04 | Additive |
| `SnapshotOptions.maxDiagnostics: null` now refuses; only `undefined` selects the default | M12-F01 | `null` was previously coerced to the default; `revision: null` and `WalkOptions.maxNodes: null` keep the documented "use the default" sentinel |
| Lookup statuses `snapshot-mismatch` and `invalid` are now returned for foreign and non-address inputs | M12-F04 | No new diagnostic code was invented |

---

## 5. Verification evidence (Windows host, reported as measured)

| Command | Result |
|---|---|
| `tsc --p tsconfig.json` (strict) | exit 0, no diagnostics |
| `vite build` | exit 0, 36 modules, `dist/webeditor-engine.esm.js` 238.16 kB |
| `tools/publish-to-blazor.mjs` | `WebEditor/wwwroot/js/engine/index.mjs` **238,161 bytes** (WE-M1.2 was 228,970; +9,191) |
| `tools/verify-fixture-provenance.mjs` | exit 0, every committed fixture matches its recorded upstream SHA-256, 19 accept / 34 refuse |
| `vitest run` | exit 0, **21 files / 353 tests / 0 failures** (2.33 s); WE-M1.2 baseline was 15 files / 224 tests |
| `playwright test` | exit 0, 1/1 (`e2e/engine/module-loading.spec.ts`) |
| `tools/run-blazor-interop.mjs` | exit 0, 2/2 against the live Blazor host; served asset 238,161 chars, SHA-256 `3cf04cc977a0e8c9a494ea0bac0f19907c062b5e105881f3373baec17b59ecfe`, identical to the bundle built in the same run |
| `dotnet build WebEditor.slnx` | exit 0, 0 warnings / 0 errors |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | exit 0, `dist-verification/wwwroot/js/engine/index.mjs` 238,161 bytes |
| `dotnet test WebEditor.slnx` | exit 0, Failed 0 / Passed 122 / Skipped 0 / Total 122 (net10.0, 31 s) |
| `tools/measure-m1-2-baseline.mjs` | exit 0, four synthetic sizes re-measured against the WE-M1.2-R1 bundle (see §7) |
| `tools/measure-traversal-allocation.mjs` | exit 0, wide and deep allocation measured (see §7) |

### 5.1 Per-suite unit counts

Pre-existing suites keep their WE-M1.2 totals (15 files / 224 tests). New suites:

| Suite | Tests |
|---|---|
| `tests/r1-option-validation.test.ts` | 41 |
| `tests/r1-diagnostic-truncation.test.ts` | 19 |
| `tests/r1-snapshot-authenticity.test.ts` | 20 |
| `tests/r1-address-ownership.test.ts` | 18 |
| `tests/r1-reference-coverage.test.ts` | 20 |
| `tests/r1-traversal-allocation.test.ts` | 11 |
| **new total** | **129** |

No existing test was removed or weakened. The four WE-M1.2 suites that consumed structural addresses
(`traversal`, `identity-addressing`, `snapshot-ownership`, `registry-references`) were migrated to the qualified-address
vocabulary without changing any assertion's intent.

### 5.2 Fixture conformance

All 53 pinned upstream fixtures keep their expected runtime outcomes: 19 accepted with exact classification and exact
code set, 34 refused with the expected classification and every expected code. The 19 accepted fixtures additionally
still produce a valid snapshot, deterministic traversal, authored-ID and registry lookup, reference resolution,
source-content preservation, unchanged canonical serialization and byte-identical repeated serialization.

### 5.3 Linux CI evidence

Linux workflow `WE-M1 toolchain verification`, run **`46842164623`** —
https://github.com/MarbleTree/WebEditor/actions/runs/46842164623 — branch `master`, head
`8f847831299883b7866b20f476dd294c6c2679d9` (this WE-M1.2-R1 commit), status `completed`, conclusion **`success`**.

- Job `engine` `143325249848` success: TypeScript strict type check clean; `vite build` published to
  `WebEditor/wwwroot/js/engine/index.mjs`; `fixtures:verify` 19 accept / 34 refuse with the 53-fixture table;
  `vitest run` **21 files / 353 tests passed**; `playwright test` 1 passed;
  `tools/run-blazor-interop.mjs` served asset 238,161 chars with preflight SHA-256
  `3cf04cc977a0e8c9a494ea0bac0f19907c062b5e105881f3373baec17b59ecfe` identical to the bundle built in the same run and
  2 passed.
- Job `host` `143325674916` success: `dotnet build WebEditor.slnx` 0 warnings / 0 errors;
  `dotnet publish` with `dist-verification/wwwroot/js/engine/index.mjs` at 238,161 bytes;
  `dotnet test WebEditor.slnx` Failed 0 / Passed 122 / Skipped 0 / Total 122.

Earlier runs (`46800101138`, `46800812740`, `46728648994`, `46727808667`, `46685497358`) are evidence for earlier
revisions only and are not reused here.

Follow-up Linux run **`46851221989`** — https://github.com/MarbleTree/WebEditor/actions/runs/46851221989 — head
`84646182f97fb3d1b51521b30f4bf738d8d2b866` (the documentation-only commit recording this evidence), status `completed`,
conclusion **`success`** (jobs `engine` `143356140309`, `host` `143356856065`), reproducing the same measurements:
typecheck clean, `vitest run` 21 files / 353 tests, `playwright test` 1 passed, live Blazor interop 2 passed with the
served asset at 238,161 bytes, `dotnet build` 0 warnings / 0 errors, `dotnet test` Failed 0 / Passed 122 / Total 122.

**Closure patch Linux CI evidence.** Linux workflow run **`46953646706`** —
https://github.com/MarbleTree/WebEditor/actions/runs/46953646706 — workflow `WE-M1 toolchain verification`, branch
`master`, head `6e3c7fc9e458789349c5333d057b094d3ddb483a` (the documentation-only commit recording the closure evidence),
status `completed`, conclusion **`success`** (jobs `engine` `143721699146`, `host` `143722400276`), reproducing the
closure measurements: typecheck clean, `vite build` published to `WebEditor/wwwroot/js/engine/index.mjs`, `fixtures:verify`
19 accept / 34 refuse with the 53-fixture table, `vitest run` **25 files / 406 tests passed**, `playwright test` 1 passed,
`tools/run-blazor-interop.mjs` served asset 239,386 chars with preflight SHA-256
`fcd05b3530448fb7a8b1f383ca783a839ac536148dd712f71b6b1780d7504643` identical to the bundle built in the same run and 2
passed; host job `dotnet build WebEditor.slnx` 0 warnings / 0 errors, `dotnet publish` with
`dist-verification/wwwroot/js/engine/index.mjs` at 239,386 bytes, `dotnet test WebEditor.slnx` Failed 0 / Passed 122 /
Skipped 0 / Total 122.

The first closure run, **`46948552950`** (head `a50458529a77f2b699256a4c26ec08c4d2c4e85b`), concluded `failure` on one
step only: the live Blazor host never answered within the interop tool's startup window although the host build itself
succeeded, while typecheck, build, fixture provenance, `vitest run` 25 files / 406 tests and `playwright test` all passed.
The same step passed on the run above, so the difference is host-startup timing in that run, not a code regression; both
runs are reported rather than only the successful one.

---

### 5.4 Closure patch verification (Windows host, 2026-12-02, reported as measured)

The complete existing verification suite was re-run unchanged after the closure patch; no test was removed or weakened.

| Command | Result |
|---|---|
| `tsc --p tsconfig.json` (strict) | exit 0, no diagnostics |
| `vite build` | exit 0, 36 modules, `dist/webeditor-engine.esm.js` 239.39 kB |
| `tools/publish-to-blazor.mjs` | `WebEditor/wwwroot/js/engine/index.mjs` **239,386 bytes** (WE-M1.2-R1 implementation was 238,161; the closure patch adds 1,225 bytes) |
| `tools/verify-fixture-provenance.mjs` | exit 0, every committed fixture matches its recorded upstream SHA-256, 19 accept / 34 refuse |
| `vitest run` | exit 0, **25 files / 406 tests / 0 failures** (2.26 s); the WE-M1.2-R1 21 files / 353 tests are unchanged and all pass, plus 53 closure tests |
| `playwright test` | exit 0, 1/1 (`e2e/engine/module-loading.spec.ts`) |
| `tools/run-blazor-interop.mjs` | exit 0, 2/2 against the live Blazor host; served asset 239,386 chars, SHA-256 `fcd05b3530448fb7a8b1f383ca783a839ac536148dd712f71b6b1780d7504643`, identical to the bundle built in the same run |
| `dotnet build WebEditor.slnx` | exit 0, 0 warnings / 0 errors |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | exit 0, `dist-verification/wwwroot/js/engine/index.mjs` 239,386 bytes |
| `dotnet test WebEditor.slnx` | exit 0, Failed 0 / Passed 122 / Skipped 0 / Total 122 (net10.0, 30 s) |
| `tools/measure-m1-2-baseline.mjs` | exit 0, four synthetic sizes re-measured against the closure bundle |
| `tools/measure-traversal-allocation.mjs` | exit 0, wide and deep allocation measured |

### 5.4.1 Closure per-suite unit counts

| Suite | Tests | Status |
|---|---|---|
| `tests/r1-closure-construction.test.ts` | 12 | new (CP-01) |
| `tests/r1-closure-address-steps.test.ts` | 11 | new (CP-02) |
| `tests/r1-closure-parent-validation.test.ts` | 15 | new (CP-03) |
| `tests/r1-closure-option-consistency.test.ts` | 15 | new (CP-04) |
| every pre-existing suite | 353 | unchanged, all passing |

---

## 6. Acceptance criteria against the milestone exit gate

| Gate | Status |
|---|---|
| M12-F01 … M12-F04 resolved | met (§2) |
| M12-F05 verified, all confirmed omissions resolved | met — twelve omissions collected, matrix recorded |
| M12-F06 resolved or documented deferral | met — resolved, no deferral needed |
| Existing verification suites pass | met (§5) |
| New regression tests pass | met — 129 new tests, 0 failures |
| Documentation reflects the actual implementation | met (§4 and the updated registers) |
| Corrected API provides a reliable foundation for WE-M1.3 | met — WE-M1.3 §3 already requires "every position, anchor and focus carries the snapshot it belongs to" and refusal with the typed `snapshot-mismatch` status; the delivered `SnapshotAddress` contract satisfies that requirement without changing the WE-M1.3 proposal |

---

## 7. Performance observations

### 7.1 Traversal allocation (M12-F06), `tools/measure-traversal-allocation.mjs`

Node v26.14.0, Windows 11 x64, forced GC unavailable (heap figures are an upper bound). Bundle 238,161 bytes.

| Shape | Full walk | Budget-limited walk | Eager child-frame list (WE-M1.2 strategy, reconstructed) |
|---|---|---|---|
| wide 1,000 blocks (2,002 occurrences) | 2.4 ms, 2,002 nodes, 1,179.9 ns/occurrence | 0.1 ms, +0.01 MB, 8 nodes, `validation.limit-exceeded` present | 0.3 ms, +0.84 MB, 1,000 frames |
| wide 100,000 blocks (200,002 occurrences) | 94.9 ms, +58.34 MB, 474.3 ns/occurrence | 0.0 ms, +0.01 MB, 8 nodes, `validation.limit-exceeded` present | 5.6 ms, +32.71 MB, 100,000 frames |
| deep 16 nested groups (20 occurrences, deepest depth 19) | 0.1 ms, +0.02 MB | 0.0 ms, 4 nodes, stopped mid-chain | - |
| deep 63 nested groups (67 occurrences, deepest depth 66) | 0.1 ms, +0.07 MB | 0.0 ms, 4 nodes, stopped mid-chain | - |

The finding is closed by the bounded column: a budget of 8 against a 100,000-block section allocates 0.01 MB rather
than the 32.71 MB the WE-M1.2 strategy's eager child list required, and the allowance is consulted before the next
frame exists. Deep traversal at the supported canonical limit (63 nested groups, the maximum under
`maxBlockDepth = 64`) completes in 0.1 ms with 0.07 MB and no stack-related failure. Traversal order is unchanged,
which the migrated traversal suite asserts independently of the allocation change.

### 7.2 Comparison against the WE-M1.2 baseline harness

`tools/measure-m1-2-baseline.mjs` was re-run unchanged against the WE-M1.2-R1 bundle. Absolute figures are **not
directly comparable** to `WE-M1.2-Performance-Baseline.md`: that file records Node 26.13.1 on one run, this run is
Node 26.14.0, and operations WE-M1.2-R1 did not touch also moved (for example `loadDocument` 15,954.5 → 4,137.8 ns per
wire node), which is an environment difference rather than an optimization. The comparable figures are the same-harness
ratios:

| Operation (large, 12,017 wire nodes / 20,817 occurrences) | WE-M1.2 recorded | WE-M1.2-R1 measured | Note |
|---|---|---|---|
| `walk` | 3,155.4 ns/occurrence | 556.0 ns/occurrence | same harness, different environment; the R1 walker does strictly less temporary allocation |
| `createSnapshot` | 36,798.2 ns/wire node | 8,466.0 ns/wire node | includes the added index work |
| `resolveReferences` | 541.8 ns/edge | 187.7 ns/edge | 2,591 edges, 0 unresolved, 0 mismatched |
| `findById` / `resolveAddress` / `getParent` | 1.9 / 2.5 / 2.5 ns | 0.6 / 0.5 / 0.6 ns | lookup cost independent of document size |

Scaling within the R1 run stays linear: medium → large ratios are 0.79 (`loadDocument`), 1.04 (`createSnapshot`),
1.36 (`walk`), 1.00 (`findById`), 1.00 (`resolveAddress`). The `walk` ratio of 1.36 is the cursor overhead being
amortized at medium size, not a regression — the per-occurrence cost still falls into the same order of magnitude and
the wide-document measurement above shows 474.3 ns/occurrence at 200,002 occurrences.

`WE-M1.2-Performance-Baseline.md` carries an addendum recording these figures so the WE-M1.7 writer work and any future
incremental-indexing work compare against a fixed reference rather than a stale one.

### 7.3 Closure patch cost of the added validation (same harness, 2026-12-02)

CP-03 adds one full source-path resolution to `getParent` and to `getSiblingAddresses`, and CP-02 copies each address step
before freezing it. Measured in the closure run of `tools/measure-m1-2-baseline.mjs`, `getParent` costs 15.2 ns per
occurrence at the small size and 4.4 ns at the medium size, against 8.1 ns and 2.8 ns for `resolveAddress` in the same run
- the parent query is therefore about 1.6-1.9× a direct resolution, which is the price of proving the complete source
address before answering. `createSnapshot` stays within the same order of magnitude (124,665 ns per wire node at the tiny
size in the closure run against 125,291 ns in the WE-M1.2-R1 run), so the closure patch did not change the linear shape
recorded for TD-30. Only same-run ratios are interpreted.

---

## 8. Remaining technical debt

| ID | Item | Status |
|---|---|---|
| TD-29 | Writer allocation limits (R1-F04 carried from WE-M1.2) | unchanged, still WE-M1.7 |
| TD-30 | Full independent copy plus full re-validation per snapshot | unchanged; the R1 measurements confirm the shape is still linear |
| TD-31 | Eager index construction | unchanged |
| TD-32 | Six contract-defined reference positions (`numbering` definition and level carriers and marks, `settings.x`, `styles.defaults.marks[].styleId`) are collected but cannot appear in an accepted document because the pinned validator evaluates them before the registry they name is populated | **Preserved as an upstream DocumentPlatform investigation.** Recorded in `WE-TECHNICAL-DEBT.md`; resolvable only through an upstream evaluation-order proposal carrying architectural approval. Neither WE-M1.2-R1 nor the architectural review closure changed any evaluation order, and the pinned upstream contract and its fixtures stay authoritative |
| TD-33 | A registry entry view was handed out as the snapshot's own internal index record, unfrozen | **Resolved at the architectural review closure.** `findRegistryEntry` and `registryIndexHandle().lookup` now return frozen defensive copies of the index record; the entry's `RegistryAddress` payload stays a plain location value. `tests/snapshot-ownership.test.ts` keeps its premise without being weakened |

---

## 9. Known limitations

1. The six unreachable reference positions of TD-32 are collected but unobservable through an accepted snapshot today.
   The R1 suite pins the refusal so the behaviour is not silent.
2. Snapshot authenticity is enforced at the query boundary, not by proxying every nested value. A caller who deep-copies
   a snapshot's public result gets an ordinary object, which is correct — it simply is not a snapshot.
3. `Object.freeze` is shallow by design. Nested containers inside a handed-out result are fresh copies, so freezing the
   top level is sufficient to prevent index corruption. TD-33 recorded the earlier registry-entry representation; the
   closure patch hands out frozen copies of the index record, so every handed-out index structure is now frozen while
   the entry's `RegistryAddress` payload stays a plain location value.
4. Address qualification does not promise stability across edits. WE-M1.2 §6 D.3 already states structural addresses are
   not stable across future edits; WE-M1.3 must not turn that into an implicit promise, and no rebasing was introduced.
5. Absolute performance figures are environment-specific. Only same-run ratios are interpreted.

---

## 10. Deliverables

Created: `WebEditor/Docs/v2/milestones/WE-M1.2-R1-Directive.md`,
`WebEditor/Docs/v2/WE-M1.2-R1-Completion.md`,
`WebEditor/Docs/v2/milestones/WE-M1.2-R1-Reference-Coverage.md`.

Updated: `WebEditor/Docs/v2/ENGINE_API.md`, `WebEditor/Docs/v2/adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md`,
`WebEditor/Docs/v2/WE-SECURITY-REGISTER.md`, `WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md`,
`WebEditor/Docs/v2/migration-log-v2.md`, `WebEditor/Docs/v2/milestones/WE-M1.2-Performance-Baseline.md`.

Code: 14 engine source files revised, 4 existing test suites migrated, 6 new test suites and
`tools/measure-traversal-allocation.mjs` added. Nothing tracked was removed. No upstream fixture, expectation, or
DocumentPlatform file was modified.

### 10.1 Closure patch deliverables

Created: `WebEditor/EditorEngine/tests/r1-closure-construction.test.ts`,
`WebEditor/EditorEngine/tests/r1-closure-address-steps.test.ts`,
`WebEditor/EditorEngine/tests/r1-closure-parent-validation.test.ts`,
`WebEditor/EditorEngine/tests/r1-closure-option-consistency.test.ts`.

Revised: `WebEditor/EditorEngine/src/snapshot/snapshot.ts`, `src/api.ts`,
`src/traversal/types.ts`, `src/traversal/address.ts`, `src/validation/limits.ts`,
`WebEditor/Docs/v2/ENGINE_API.md`, `WebEditor/Docs/v2/adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md`,
`WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md`, `WebEditor/Docs/v2/WE-M1.2-R1-Completion.md`,
`WebEditor/Docs/v2/migration-log-v2.md`.

Closure code: 5 engine source files revised, 4 new test suites (53 tests) added, no test file or assertion removed or
weakened, no existing test migrated. Nothing tracked was removed. No upstream fixture, expectation, or
DocumentPlatform file was modified. No position, selection, mutation or rendering functionality was introduced.
