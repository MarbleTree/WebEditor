# WE-M1.4 completion report — WE-M1.4.1 transaction and position-mapping contracts

> **Corrective addendum (WE-M1.4.1-R1, including its final corrective follow-up).** The accepted WE-M1.4.1 checkpoint required
> a corrective foundation patch, implemented and recorded separately in `WE-M1.4.1-R1-Completion.md` (directive
> `milestones/WE-M1.4.1-R1-Directive.md`). Six findings (M14.1-F01…F06) were corrected with source-level evidence and 87
> permanent regression tests; the suite moved from 41 files / 872 tests to 47 files / 959 tests and the published bundle from
> 301,974 to 306,267 bytes. A final corrective follow-up (M14.1-F07, single-capture normalization of caller data) added 42
> further tests, taking the suite to 48 files / 1,001 tests and the published bundle to 311,711 bytes. Nothing in this report
> was edited retroactively; the numbers below are the WE-M1.4.1 measurements.

## 1. Revisions and authority

| Item | Value |
|---|---|
| Directive | `milestones/WE-M1.4-Directive.md`, **revision 2.0**, status *approved for implementation* (revision 1.0 retained as history; the amendment takes precedence where they differ) |
| Predecessor | WE-M1.3-R1 and its architectural closure, accepted at the WE-M1.3-R1 baseline; the closure documentation head is the repository baseline used here |
| Repository baseline | `7d732104aeb86dd126ac5e4d6d045625020dca3d` (branch `master`) — the WE-M1.3-R1 CI-evidence commit; re-verified before implementation, working tree clean, and the implementation commit's parent is exactly this commit, so **no drift reconciliation was required** |
| Implementation commit | `9812e14d36315cd20dbf43e0c1aa13101f734c2c` (branch `master`, pushed, `7d73210..9812e14`) |
| Documentation commit | the commit carrying this report (pushed); its own CI run is recorded in §4.3 |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **unchanged**; provenance re-verified in this run, no upstream contract, fixture or expectation was modified |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` (unchanged) |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |
| Scope of this report | **WE-M1.4.1 only** — transaction and mapping contracts, ownership model, resource-budget contract, identity mapping, contract documents and initial tests. WE-M1.4.2 … WE-M1.4.6 are **not started**; WE-M1.5 is **not started** |

The WE-M1.4.1 checkpoint is submitted for architectural review before WE-M1.4.2 proceeds, as the directive requires.

---

## 2. What WE-M1.4.1 delivers

All new code lives in `WebEditor/EditorEngine/src/transactions/`, extending the existing layer directory rather than
creating a parallel one. Dependency direction is respected: `transactions` → `selection` → snapshot/query
infrastructure → canonical model and validation. No selection, snapshot or canonical-model file was modified, so none of
them gained a transaction dependency.

| File | Delivered at WE-M1.4.1 |
|---|---|
| `src/transactions/types.ts` | Command discriminated unions for the seven authorized commands (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`), transaction result types (`applied` / `no-change` / `refused` plus the specialized `snapshot-mismatch` status), the closed typed refusal-code vocabulary (`TRANSACTION_CODE`), mapping result types (`MAPPING_STATUS` = `ok`, `invalid`, `mismatch`, `refused`, `unmappable`), and the mapping position/selection option key sets |
| `src/transactions/limits.ts` | The resource-budget contract: eight allowances (`maxCommands`, `maxInsertedCodePoints`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`, `maxWorkingCopyNodes`, `maxResultNodes`), each with an approved default, an approved ceiling and an inherited-node-budget rule that clamps to the model node ceiling |
| `src/transactions/validation.ts` | Runtime validation and normalization of every public record: plain-record proof (prototype must be `Object.prototype` or `null`), closed per-command key sets, address/position/selection freezing into engine-owned records, code-point length and unpaired-surrogate detection, mark request/list normalization against the canonical mark vocabulary, and command-list normalization that refuses an over-length list **before** copying it |
| `src/transactions/mapping.ts` | Mapping representation and ownership: module-private construction token, `WeakSet` of owned mappings plus a `WeakMap` of mapping state, `isOwnedMapping`, `mapPosition`, `mapSelection`, `createIdentityMapping`, composition plumbing, and refusal of fabricated or foreign mapping values before any derived state is read |
| `src/transactions/execution.ts` | `applyTransaction` lifecycle in the directive's order: snapshot-ownership proof → settings rejection → transaction limits → command normalization → inserted-text budget → per-command validation against the **origin** snapshot → working-copy budget → empty-command-list `no-change` → private working copy → primitive refusal. No intermediate state is ever published |
| `src/transactions/index.ts` | Public surface and layer metadata; `status` stays `DEFERRED` because mutation primitives are not implemented at this checkpoint |
| `src/index.ts` | Re-exports `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection` (the transaction surface is **not** added to `src/api.ts`, which would create a module cycle: `execution.ts` imports `loadDocument` from `../api`) |
| `tools/measure-m1-4-transactions.mjs` | Performance harness mirroring `tools/measure-m1-3-selection.mjs`, reporting the phases the directive names separately |

### 2.1 Contract documents created

| Document | Content |
|---|---|
| `adr/ADR-011-TransactionsAndPositionMapping.md` | The architecture decision record: transaction execution model, private working-copy lifecycle, mapping ownership, coordinate semantics, and the explicit non-decisions deferred to later checkpoints |
| `milestones/WE-M1.4-TransactionContract.md` | `applyTransaction` signature, execution sequence, result vocabulary, refusal codes, budget contract, atomicity and no-change semantics |
| `milestones/WE-M1.4-CommandCoverage.md` | Command coverage matrix: supported canonical kinds per command, refusal conditions, and the kinds deliberately out of scope |
| `milestones/WE-M1.4-PositionMappingContract.md` | Insertion, deletion, replacement, split and merge mapping tables; selection mapping per AD-05; composition; and the WE-M1.4.1 delivery status of every row |
| `milestones/WE-M1.4-Performance-Baseline.md` | Measured phase timings per benchmark shape, cold/warm separation, runtime versions, methodology, and the WE-M1.3-R1 selection refusal-ratio clarification |

### 2.2 Tests created

| Suite | Tests |
|---|---:|
| `tests/m14-1-transaction-lifecycle.test.ts` | 69 |
| `tests/m14-1-mapping-contract.test.ts` | 33 |
| **Total new** | **102** |

No existing test was removed or weakened: the 770 inherited TypeScript tests are all still present and green, and the
suite grew from 39 files / 770 tests to 41 files / 872 tests.

---

## 3. Contracts delivered unchanged

The accepted position, selection, traversal, ownership, snapshot and canonical-model contracts are unchanged. The
transaction layer consumes them; nothing in those layers consumes the transaction layer. The pinned upstream contract,
the 53 fixtures and their expectations are untouched, and canonical DJSON output is unchanged because no writer, model
or validation file was modified.

---

## 4. Verification evidence (Windows host, 2026-12-03, reported as measured)

| Command | Exit | Result |
|---|---:|---|
| `tsc --p tsconfig.json` (strict) | 0 | no diagnostics |
| `vitest run` | 0 | **41 files / 872 tests / 0 failures** (2.82 s) — 770 inherited tests preserved, 102 new WE-M1.4.1 tests |
| `vitest run` (the two WE-M1.4.1 suites alone) | 0 | 2 files / 102 tests (227 ms) |
| `tools/verify-fixture-provenance.mjs` | 0 | provenance verified against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; 54 files recorded/present; **19 accept / 34 refuse** (1 `migrationRequired`, 1 `recoveryNeeded`, 15 `semantic`, 12 `structural`, 3 `syntax`, 2 `unsupportedCapability`) |
| `vite build` | 0 | 43 modules transformed, `dist/webeditor-engine.esm.js` **301.97 kB** │ gzip 65.51 kB |
| `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` at **301,974 bytes** (WE-M1.3-R1 head 273,577; **+28,397**) |
| `playwright test` | 0 | **2/2** — `e2e/engine/module-loading.spec.ts`, `e2e/engine/selection-runtime.spec.ts` |
| `tools/run-blazor-interop.mjs` | 0 | live host at `http://localhost:5190`, served asset **301,974 chars**, preflight SHA-256 `3f440bb5374a9d3c5d65bb96b2d3bbd7863a57dc29c29d07282c07289b9e293d` identical to the bundle built in the same run, **2/2** Playwright specs passed |
| `dotnet build WebEditor.slnx` | 0 | `Build succeeded. 0 Warning(s) 0 Error(s)` |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `dist-verification/wwwroot/js/engine/index.mjs` at **301,974 bytes** |
| `dotnet test WebEditor.slnx` | 0 | Failed 0 / **Passed 122** / Skipped 0 / Total 122 (net10.0) |

The engine asset SHA-256 `3f440bb5374a9d3c5d65bb96b2d3bbd7863a57dc29c29d07282c07289b9e293d` is identical in `dist/`,
`WebEditor/wwwroot/js/engine/` and `dist-verification/`, so the published host serves exactly the bundle this run built.

### 4.1 Canonical byte-stability evidence

Byte stability is asserted by the vitest suites (`tests/canonical-envelope.test.ts`, `tests/canonical-writer.test.ts`,
`tests/selection-canonical-stability.test.ts`) and by the fixture conformance table above, whose 19 accepted fixtures all
report `stable`. All 19 accepted fixtures still produce byte-identical canonical round trips.

### 4.2 Linux CI evidence for the implementation commit

The implementation commit `9812e14d36315cd20dbf43e0c1aa13101f734c2c` was pushed to `master` and triggered the
`WE-M1 toolchain verification` workflow (`.github/workflows/we-m1-toolchain.yml`), which runs on Linux:

| Field | Value |
|---|---|
| Run | [47277696208](https://github.com/MarbleTree/WebEditor/actions/runs/47277696208) (event `push`, branch `master`) |
| Head SHA | `9812e14d36315cd20dbf43e0c1aa13101f734c2c` |
| Created | `2026-12-04T05:57:56Z` (UTC; the Windows host ran the same verification at 2026-12-03 local) |
| Status / conclusion | completed / **success** |
| Job `engine` (`144855376077`) | completed / success |
| Job `host` (`144855786948`) | completed / success |

Step measurements recorded in that run's logs:

| Step | Evidence |
|---|---|
| `engine` / TypeScript strict type check | `tsc --p tsconfig.json`, no diagnostics |
| `engine` / Editor engine build (publishes the Blazor asset) | `vite build` → 301.97 kB, gzip 65.51 kB; `tools/publish-to-blazor.mjs` → `wwwroot/js/engine/index.mjs` at **301,974 bytes** |
| `engine` / Verify upstream fixture provenance | 53 fixtures — **19 accept / 34 refuse**; "provenance verified: every committed fixture matches its recorded upstream SHA-256" |
| `engine` / Vitest unit tests | **Test Files 41 passed (41)**, **Tests 872 passed (872)** |
| `engine` / Playwright browser smoke tests | **2 passed** |
| `engine` / Live Blazor host browser interop test | served asset **301,974 chars**, SHA-256 `3f440bb5…9e293d` identical to the bundle built that run, **2 passed** |
| `host` / Build .NET host | `Build succeeded.` 0 warnings / 0 errors |
| `host` / Publish .NET host | engine asset present in the publish output at **301,974 bytes** |
| `host` / .NET tests (xUnit, bUnit, Blazor JS interop) | `Passed! - Failed: 0, Passed: 122, Skipped: 0, Total: 122` (net10.0) |

Linux CI runtime: node v26.13.1. Windows host runtime: node v26.14.0.

### 4.3 Documentation head CI evidence

The documentation commit `8149b8cf70f1e32c2abb6990bed9ffd7db697655` (this report plus the `migration-log-v2.md` WE-M1.4.1
entry) was pushed immediately after the implementation commit and triggered run
[47280815123](https://github.com/MarbleTree/WebEditor/actions/runs/47280815123) (event `push`, branch `master`, created
`2026-12-04T06:22:30Z` UTC), status completed / **success**, jobs `engine` `144865685385` and `host` `144866113276`, both
completed / success. That run re-ran the whole suite against the unchanged engine: 41 files / 872 tests, 53 fixtures
(19 accept / 34 refuse), bundle 301,974 bytes, 2 Playwright specs, 2 live Blazor interop specs, .NET build 0 warnings /
0 errors and 122 .NET tests. The addendum commit that records this run is pushed immediately afterwards; its own run is
reported in the WE-M1.4.1 submission notes to the reviewer.

---

## 5. Performance observations (measured, `tools/measure-m1-4-transactions.mjs`, bundle 301,974 bytes)

Full tables, methodology and cold/warm separation are in `milestones/WE-M1.4-Performance-Baseline.md`. Condensed warm
figures (node v26.14.0, Windows host):

| Shape | Working-copy construction | Total transaction latency (primitive refusal) | Identity mapping | Position mapping | Selection mapping |
|---|---:|---:|---:|---:|---:|
| small ordinary document | 0.0832 ms | 0.0496 ms | 0.0010 ms | 0.0042 ms | 0.0100 ms |
| long text paragraphs | 0.5336 ms | 0.5228 ms | 0.0005 ms | 0.0033 ms | 0.0076 ms |
| many formatted runs | 13.1298 ms | 13.1756 ms | 0.0006 ms | 0.0054 ms | 0.0132 ms |
| grapheme-heavy text | 4.0588 ms | 3.9645 ms | 0.0006 ms | 0.0043 ms | 0.0119 ms |
| wide document | 4.1692 ms | 4.1580 ms | 0.0005 ms | 0.0030 ms | 0.0091 ms |
| deeply nested document | 0.4965 ms | 0.4752 ms | 0.0004 ms | 0.2117 ms | 0.4520 ms |

- Working-copy construction dominates every shape at this checkpoint (TD-42); it is a print/re-read round trip, so cost is
  linear in document size with a larger constant than `createSnapshot`'s own copy (about 2.2 µs per structural node).
  **Full snapshot copying is not claimed suitable for interactive editing at every document size** — the 13.13 ms figure for
  6,003 structural nodes is reported as measured, and no structural sharing or incremental validation was introduced to
  improve it (both are out of scope per directive §10).
- Budget refusals cost 0.0019–0.0033 ms and allocate nothing; the deeply nested working-copy refusal costs 0.1090 ms because
  the node budget is charged against the origin's structural node count before `canonicalText()` is called.
- The deeply nested shape's mapping figures (0.2117 ms / 0.4520 ms) reflect a 61-step address path, not a different
  asymptotic cost per operation.
- Heap figures from this run are cumulative watermarks inside one process with no forced garbage collection (±2–77 MB of
  GC noise) and are reported only with that caveat; no per-operation allocation claim is made from them.
- The WE-M1.3-R1 selection refusal-ratio inconsistency is clarified in `milestones/WE-M1.4-Performance-Baseline.md` §5: the
  *deeply nested containers* row in the WE-M1.3-R1 addendum is **not** a refusal (its range holds a single fragment that fits
  the allowances, status `ok`, one allocated record), so the invariant evidence is the zero-allocated-records column and the
  flat 0.2–0.5 ms refusal band, not the 1.3–323.3× ratios.

---

## 6. Acceptance criteria against the WE-M1.4 exit gate

| # | Gate | Status at WE-M1.4.1 |
|---|---|---|
| 1 | Every authorized command implemented with explicit scope and refusal behavior | **Partial by design** — the full command vocabulary, per-command validation, supported-kind coverage and refusal conditions are implemented and tested; the mutation primitives belong to WE-M1.4.2–1.4.4 and are not started |
| 2 | All changed result snapshots produced through the accepted validation and construction path | **Not exercised** — WE-M1.4.1 produces no changed result; the private working copy is acquired through the accepted reader (`loadDocument`) and the construction route is specified in ADR-011 |
| 3 | Failed transactions leave the original snapshot unchanged and publish no partial results | **Met** — origin snapshot identity is pinned unchanged after every outcome, and no partial snapshot, partial mapping or working copy escapes (tested) |
| 4 | Position and selection mappings transaction-bound, immutable and deterministic | **Met for the delivered surface** — owned-mapping token/`WeakSet` ownership, fabricated-mapping refusal, foreign-snapshot refusal, immutability, determinism; step composition returns `unmappable` until WE-M1.4.5 |
| 5 | Multi-command coordinate semantics implemented and tested | **Partial by design** — origin-coordinate validation is implemented and tested (every supplied address is validated against the origin snapshot, never reinterpreted as a working-copy address); sequential execution and mapping composition are WE-M1.4.5 |
| 6 | Canonical identity, references, formatting and opaque content preserved | **Not exercised** — no mutation occurs at this checkpoint; the rules are specified in the contract documents |
| 7 | No-change transactions preserve original snapshot identity | **Met** — empty command list returns the origin snapshot identity with `commandsApplied: 0` and an identity mapping |
| 8 | All inherited and new verification suites pass | **Met** — 872 TypeScript tests, 122 .NET tests, 53 fixtures (19 accept / 34 refuse), 2 Playwright specs, 2 live Blazor interop specs, canonical byte-stability suites green |
| 9 | Resource behavior and performance documented | **Met** — eight allowances with defaults, ceilings and charge-before-allocate ordering; `WE-M1.4-Performance-Baseline.md` records measured phase timings |
| 10 | No WE-M1.5 functionality introduced | **Met** — no history stack, undo/redo, inverse transaction, command log, replay service or persistent transaction id |
| 11 | The completion report accurately reflects the implementation | **Met** — every figure in this report is measured output from this run |

WE-M1.4.1 checkpoint gate (the review checkpoint the directive requires before WE-M1.4.2):

| Item | Status |
|---|---|
| Command discriminated unions, transaction result types, typed refusal vocabulary | Delivered |
| Transaction option normalization | Delivered |
| Mapping representation and ownership, identity mapping | Delivered |
| Origin-coordinate command semantics, private working-copy lifecycle design, resource-budget contract | Delivered |
| Contract documents created before implementing mutations | Delivered (ADR-011 + four contract documents) |
| Initial transaction and mapping tests | Delivered (102 tests) |
| Submitted for architectural review before WE-M1.4.2 | **Yes — WE-M1.4.2 is not started** |

---

## 7. Remaining limitations and technical debt

Carried forward unchanged: TD-34 nested allowance-record validation in `src/api.ts`, TD-35 grapheme segmentation version
dependency, TD-36 per-snapshot story and caret index, TD-37 intermittent Blazor CI host startup, TD-38 story sort and linear
ancestor-address derivation, TD-39 retained caret table lifetime, TD-40 fixed selection-layer ceilings, TD-41
`occurrenceSpanCount()` linear-walk fast-path restriction.

New debt registered by WE-M1.4.1 (`WE-TECHNICAL-DEBT.md` §10):

- **TD-42** — the private working copy is acquired by printing the origin snapshot and re-reading it through `loadDocument`,
  because a snapshot's canonical model is reachable only through a private field and `copyCanonicalModel` stays inside the
  snapshot factory. Cost centre, not a defect: measured 0.0832 ms for 6 structural nodes and 13.13 ms for 6,003 structural
  nodes, and it is the dominant measured phase at this checkpoint.
- **TD-43** — the eight transaction allowances are their own option family with module ceilings, not members of the existing
  `settings.wire` / `settings.model` families (the same deferral shape as TD-40). The new family proves every record before
  use and rejects unknown keys, so it does not reproduce TD-34's validation-before-use defect at the transaction entry point.

Other limitations at this checkpoint:

- Mutation primitives (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`,
  `clearMarks`) are validated and refused with the typed `transaction.primitiveUnavailable` outcome; they are WE-M1.4.2–1.4.4
  work.
- Mapping step composition returns `unmappable` for any non-empty step list; only the identity mapping is produced at this
  checkpoint (WE-M1.4.5).
- The Unicode regression suites cover targeted UAX #29 cases and do **not** constitute complete official
  GraphemeBreakTest corpus verification; no such corpus verification has been executed.
- No performance claim is made for interactive editing at large document sizes (see TD-42 and §5).

---

## 8. Deliverables

Created: `WE-M1.4-Completion.md`, `adr/ADR-011-TransactionsAndPositionMapping.md`,
`milestones/WE-M1.4-TransactionContract.md`, `milestones/WE-M1.4-CommandCoverage.md`,
`milestones/WE-M1.4-PositionMappingContract.md`, `milestones/WE-M1.4-Performance-Baseline.md`,
`src/transactions/{types,limits,validation,mapping,execution}.ts`, `tests/m14-1-transaction-lifecycle.test.ts` (69 tests),
`tests/m14-1-mapping-contract.test.ts` (33 tests), `tools/measure-m1-4-transactions.mjs`.

Updated: `milestones/WE-M1.4-Directive.md` (revision 2.0), `src/transactions/index.ts` (public surface, `status: DEFERRED`),
`src/index.ts` (re-exports), `ENGINE_API.md` (revision 1.4, new transaction section), `WE-SECURITY-REGISTER.md` (revision 1.7,
SEC-08 and SEC-11 extended), `WE-TECHNICAL-DEBT.md` (revision 1.9, TD-42 and TD-43),
`milestones/WE-M1.3-PositionAndSelectionContract.md` (authorized mapping amendments and WE-M1.4.1 verification counts),
`migration-log-v2.md` (WE-M1.4.1 entry).

---

## 9. Proposed WE-M1.5 directive

The directive asks for a proposed WE-M1.5 directive as part of **WE-M1.4.6**. WE-M1.4.6 is not authorized and not started,
so no WE-M1.5 directive document is created at this checkpoint. The foundation WE-M1.5 will build on is fixed by ADR-011:
`applyTransaction` returns the result and forward mapping only, and WE-M1.5 will define history stacks, undo/redo, inverse
transactions, command logs, replay services and history coalescing on top of it. WE-M1.5 is not authorized and not started.
