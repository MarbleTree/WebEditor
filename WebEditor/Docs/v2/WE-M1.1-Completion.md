# WE-M1.1 completion report — Canonical document model, strict loading and canonical serialization

Revision: 1.0 | Date: 2026-11-29 | Scope: WE-M1.1 only (work packages A–H plus the public engine API)
Directive: `WebEditor/Docs/v2/milestones/WE-M1.1-Directive.md` revision 1.1, **authorized for implementation**.
Acceptance status: **accepted and closed** (recorded 2026-12-14; the WE-M1.2 directive revision 3.0 names WE-M1.1 as an "Accepted and closed" predecessor).

## 1. Revisions

| Item | Value |
|---|---|
| Baseline repository revision | `98e1a87c5373aaaeb75e1a1e2983c4ef94227029` (branch `master`, WE-M1.0 close-out) |
| Resulting repository revision | the WE-M1.1 commit created 2026-11-29 (contains this entry; see `git log`) |
| Upstream contract revision | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **verified unchanged**; `git ls-remote https://github.com/MarbleTree/DocumentPlatform.git HEAD main` returned the same SHA for `HEAD` and `refs/heads/main`, so no upstream drift reconciliation was required |
| Profile implemented | `urn:djson:schema:v2:r0.4:profile:m1-flow` (canonical flow only) |
| Corpus | `djson-v2-m2`, 53 fixtures + `manifest.json`, pinned by `PROVENANCE.json` (54 SHA-256s) |

## 2. Deliverables

| Deliverable | Location | Status |
|---|---|---|
| Revised directive (revision 1.1) | `WebEditor/Docs/v2/milestones/WE-M1.1-Directive.md` | Delivered |
| Lossless JSON architecture ADR | `WebEditor/Docs/v2/adr/ADR-008-LosslessJsonBoundary.md` | Delivered |
| Canonical model | `WebEditor/EditorEngine/src/model/{kinds,numeric,readers,binder,index}.ts` | Delivered |
| Strict reader | `WebEditor/EditorEngine/src/serialization/wire.ts` | Delivered |
| Canonical writer | `WebEditor/EditorEngine/src/serialization/writer.ts` | Delivered |
| Structural / semantic / capability validators | `WebEditor/EditorEngine/src/validation/{diagnostics,limits,validator,index}.ts` | Delivered |
| Shared fixture conformance runner | `WebEditor/EditorEngine/tests/fixtures-conformance.test.ts` | Delivered |
| WebEditor-authored tests | `tests/strict-reader.test.ts`, `tests/canonical-writer.test.ts` | Delivered |
| Public engine API | `WebEditor/EditorEngine/src/api.ts` | Delivered |
| Updated technical-debt register | `WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md` (revision 1.1) | Delivered |
| Updated security register | `WebEditor/Docs/v2/WE-SECURITY-REGISTER.md` (revision 1.1) | Delivered |
| This completion report | `WebEditor/Docs/v2/WE-M1.1-Completion.md` | Delivered |
| Updated migration log | `WebEditor/Docs/v2/migration-log-v2.md` | Delivered |
| Proposed WE-M1.2 directive | `WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md` | Delivered (proposed, not authorized) |

## 3. WE-M1.0 review findings — dispositions

| Finding | Disposition |
|---|---|
| **M10-F01** Lossless numeric handling | **Resolved.** ADR-008 fixes the architecture before the model: numbers are carried as authored lexemes (`DomNumber { lexeme }`) from tokenisation until semantic context is known; field-specific conversion happens only in `src/model/readers.ts`; opaque numerics never pass through a JS number. `accept-opaque-extreme-exponent` keeps `1e401`, `1e-400`, `9007199254740993` and `1e000000000000000000401` byte-for-byte through load → save → reload. |
| **M10-F02** Diagnostic parity | **Resolved.** The conformance runner compares, per fixture, acceptance/refusal, the exact classification, the exact expected code set (accept: set equality both directions; refuse: every expected code present, superset allowed within `1..maxDiagnostics`), and the fixture-specific limit overrides. 53/53 match. |
| **M10-F03** Unknown-property preservation | **Resolved.** Three distinct carriers: ordinary unknowns in a per-node `UnknownBag` at their contract location, explicit `x` carriers in `ExtensionMap`, opaque payloads as inert `DomValue` subtrees. Nothing is relocated into `x`; unsupported structural features are refused (`refuse-unrepresentable-holder-extras` → `recoveryNeeded`). |
| **M10-F04** Serialization stability | **Resolved.** Canonical output carries no whitespace, uses upstream member order and upstream normalisation, and is byte-stable across load → write A → reload → write B for all 19 accepted fixtures. Original whitespace is deliberately not preserved (`accept-escaped-strings` and the authored pretty-printed test both normalise). |
| **M10-F05** Directive corrections | **Resolved** in directive revision 1.1: canonical top-level sections; the nonexistent `refuse-deferred-feature-declaration` reference removed (the real pair is `accept-deferred-feature-declaration` accepted with a warning vs `refuse-deferred-envelope-key` refused); `refuse-integer-extreme-exponent` named explicitly; manifest path corrected to `WebEditor/EditorEngine/fixtures/upstream/djson-v2-m2/manifest.json`; syntax, structural and semantic validation separated. |
| **M10-F06** CI coverage | **Resolved.** `.github/workflows/we-m1-toolchain.yml` engine job now runs `npm run test:blazor` after `npm run test:e2e`. |
| **M10-F07** Roadmap consistency | **Resolved** in the registers: selection → WE-M1.3, transactions → WE-M1.4, history → WE-M1.5, renderer/Blazor integration → WE-M1.6, advanced formatting → WE-M4, paged → WE-M6, fixed → WE-M8; resource authorization, transport and lifecycle moved to WE-M5.2/WE-M5.3 (SEC-01, SEC-07, SEC-08, SEC-09). No deferred capability was implemented during WE-M1.1. Removing a resource reference does not delete a shared StorageService object — no storage code was touched. |
| **M10-F08** Toolchain refinements | **Resolved.** `package.json` namespace corrected to `@marbletree/webeditor-engine` (the misspelling had propagated into `tests/module-loading.test.ts`, `e2e/engine/module-loading.spec.ts`, `e2e/blazor/interop.spec.ts` and `WebEditor.Tests/EngineInteropTests.cs`; all corrected). Build/test-only packages moved to `devDependencies` with `dependencies: {}`. Node pinned to 26 (`engines.node >= 26`, CI `node-version: '26'`), .NET SDK 11.0.100 pinned by the workflow. Generated asset verified in published output: `npm run build` publishes `WebEditor/wwwroot/js/engine/index.mjs` (186,538 bytes) and the .NET test asserts it is served from the static asset root. |

## 4. Files added

```text
WebEditor/EditorEngine/src/api.ts                        public load / validate / serialize surface
WebEditor/EditorEngine/src/model/kinds.ts                canonical model interfaces (discriminated unions)
WebEditor/EditorEngine/src/model/numeric.ts              numeric conversion, raw-JSON bounds
WebEditor/EditorEngine/src/model/readers.ts              field readers, preserveOrRefuse
WebEditor/EditorEngine/src/model/binder.ts               DOM → canonical model binding
WebEditor/EditorEngine/src/serialization/wire.ts         strict tokenizer + DOM reader
WebEditor/EditorEngine/src/serialization/writer.ts       canonical writer
WebEditor/EditorEngine/src/validation/diagnostics.ts     codes, severities, classification
WebEditor/EditorEngine/src/validation/limits.ts          wire and model limit families
WebEditor/EditorEngine/src/validation/validator.ts       structural / semantic / capability validation
WebEditor/EditorEngine/tests/fixtures-conformance.test.ts provenance gate + 53-fixture runner + round-trip
WebEditor/EditorEngine/tests/strict-reader.test.ts       authored reader tests
WebEditor/EditorEngine/tests/canonical-writer.test.ts    authored writer tests
WebEditor/Docs/v2/adr/ADR-008-LosslessJsonBoundary.md    lossless JSON architecture
WebEditor/Docs/v2/WE-M1.1-Completion.md                  this report
WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md        proposed next directive
```

## 5. Files modified

```text
.github/workflows/we-m1-toolchain.yml                 M10-F06: npm run test:blazor added
WebEditor/EditorEngine/package.json                   namespace, devDependencies split
WebEditor/EditorEngine/package-lock.json              name change
WebEditor/EditorEngine/src/index.ts                   exports the public API
WebEditor/EditorEngine/src/version.ts                 ENGINE_BUILD = WE-M1.1
WebEditor/EditorEngine/src/model/index.ts             MODEL_LAYER implemented
WebEditor/EditorEngine/src/serialization/index.ts     SERIALIZATION_LAYER implemented
WebEditor/EditorEngine/src/validation/index.ts        VALIDATION_LAYER implemented
WebEditor/EditorEngine/tests/module-loading.test.ts   namespace + WE-M1.1 layer expectations
WebEditor/EditorEngine/e2e/engine/module-loading.spec.ts  WE-M1.1 marker, layer set, load round trip
WebEditor/EditorEngine/e2e/blazor/interop.spec.ts     WE-M1.1 marker
WebEditor.Tests/EngineInteropTests.cs                 namespace spelling, WE-M1.1 marker
WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md                revision 1.1, M10-F07, TD-19…TD-23
WebEditor/Docs/v2/WE-SECURITY-REGISTER.md             revision 1.1, dispositions
WebEditor/Docs/v2/migration-log-v2.md                 WE-M1.1 entry
WebEditor/Docs/v2/milestones/WE-M1.1-Directive.md     revision 1.0 → 1.1
```

## 6. Files removed

None. No tracked file was deleted; the WE-M1.0 smoke surface was extended, not replaced. The temporary
diagnostic probe test (`tests/probe3.test.ts`) existed only inside the working tree and was deleted before
commit; it is not in the change set.

## 7. Dependencies introduced

**None.** `dependencies` remains `{}`; every toolchain package stays in `devDependencies`
(`@playwright/test ^1.65.1`, `@types/node ^26.6.11`, `eslint ^10.16.0`, `playwright ^1.65.1`,
`typescript ^7.0.2`, `vite ^8.4.0`, `vitest ^5.1.2`). ADR-008 §2 records why a maintained JSON library was
rejected rather than merely unused.

## 8. Commands and actual results (local Windows verification)

Environment: Node.js 26.13.1 (extracted toolchain, `engines.node >= 26`), npm 11.x, .NET SDK 11.0.100,
target `net10.0`, Windows 25H2, `ubuntu-24.04` for CI.

| Command | Exit | Result |
|---|---:|---|
| `npm ci` | 0 | lockfile restored, no runtime dependency added |
| `npm run typecheck` (`tsc --p tsconfig.json`, `strict`) | 0 | no diagnostics |
| `npm run build` (`vite build` + `tools/publish-to-blazor.mjs`) | 0 | `dist/webeditor-engine.esm.js` published to `WebEditor/wwwroot/js/engine/index.mjs`, **186,538 bytes** |
| `npm run fixtures:verify` | 0 | 54/54 files hash-verified; 19 accept / 34 refuse |
| `npm run test:unit` | 0 | **4 files, 53 tests, 0 failures** |
| `npm run test:e2e` (Playwright, Chromium) | 0 | 1/1 test |
| `npm run test:blazor` (`tools/run-blazor-interop.mjs`) | 0 | 1/1 test against the live Blazor host at `http://localhost:5190/engine-interop` |
| `dotnet build WebEditor.slnx` | 0 | `Build succeeded. 0 Warning(s) 0 Error(s)` |
| `dotnet test WebEditor.slnx` | 0 | `Failed: 0, Passed: 122, Skipped: 0, Total: 122` (net10.0, 27 s) |

The .NET count is unchanged from the WE-M1.0 baseline (122): no .NET test was added, and three assertions in
`EngineInteropTests.cs` were corrected to the fixed namespace and WE-M1.1 marker. No assertion was weakened.

## 9. Per-fixture conformance results

Runner: `WebEditor/EditorEngine/tests/fixtures-conformance.test.ts`. Provenance is verified before any fixture
executes; a hash mismatch fails the run. Comparison rules are the upstream rules (documented in §9.1).

### 9.1 Comparison rules (upstream, not invented)

- **accept** — `accepted === true`, `document !== null`, zero error-severity findings, classification exactly
  `accepted`, and the reported code set equals the expected set in both directions.
- **refuse** — `accepted === false`, `document === null`, classification exactly as expected, between 1 and
  `maxDiagnostics` findings, every expected code present (additional codes permitted, matching upstream's
  "at least the expected codes" comparison), ordering not asserted.
- **fixture-specific limits** — `manifest.json` overrides are applied: `refuse-oversized` `maxEncodedBytes: 64`,
  `refuse-too-deep` `maxNestingDepth: 3`, `refuse-diagnostic-budget` `maxDiagnostics: 1`. Defaults elsewhere:
  67,108,864 bytes / 256 levels / 64 findings.
- **round-trip** — for every accepted fixture: load → serialize A → reload A → serialize B, with `A === B`
  byte equality and equal diagnostic code sets.

### 9.2 Accepted fixtures (19/19)

| Fixture | Classification | Findings | Round-trip |
|---|---|---|---|
| `accept-minimal-flow` | accepted | 0 | stable |
| `accept-paragraph-runs-marks` | accepted | 0 | stable |
| `accept-nested-lists-numbering` | accepted | 0 | stable |
| `accept-styles-resources` | accepted | 0 | stable |
| `accept-table-columns-spans` | accepted | 0 | stable |
| `accept-cross-registry-same-key` | accepted | 0 | stable |
| `accept-unknown-data` | accepted | 0 | stable |
| `accept-x-carriers` | accepted | 0 | stable |
| `accept-unicode-cjk-bidi` | accepted | 0 | stable |
| `accept-absent-vs-explicit` | accepted | 0 | stable |
| `accept-escaped-strings` | accepted | 0 | stable |
| `accept-empty-collections` | accepted | 0 | stable |
| `accept-full-m1-flow` | accepted | 3 × `validation.capabilityDeferred` (warning) | stable |
| `accept-opaque-extreme-exponent` | accepted | 0 | stable |
| `accept-extension-namespace-unknown` | accepted | 1 × `validation.extensionNamespaceInvalid` (warning) | stable |
| `accept-extension-declaration-name` | accepted | 1 × `validation.extensionNameInvalid` (warning) | stable |
| `accept-custom-scalar-kinds` | accepted | 0 | stable |
| `accept-deferred-feature-declaration` | accepted | 1 × `json.unsupportedCapability` (warning) | stable |
| `accept-wire-depth-past-legacy-ceiling` | accepted | 0 | stable |

No accepted fixture was rejected because its expected diagnostic list is nonempty: the four fixtures above carry
expected nonfatal diagnostics and are accepted with exactly those codes.

### 9.3 Refused fixtures (34/34)

| Fixture | Classification | Codes |
|---|---|---|
| `refuse-truncated-json` | syntax | `json.syntax` |
| `refuse-missing-colon` | syntax | `json.syntax`, `json.syntax` |
| `refuse-duplicate-top-level` | structural | `json.duplicateMember` |
| `refuse-duplicate-escaped-names` | structural | `json.duplicateMember` |
| `refuse-lone-surrogate` | syntax | `json.invalidUnicode`, `json.syntax` |
| `refuse-nonfinite-number` | structural | `json.nonFiniteNumber` |
| `refuse-integer-extreme-exponent` | structural | `json.limitExceeded` |
| `refuse-oversized` (`maxEncodedBytes: 64`) | structural | `json.oversized` |
| `refuse-too-deep` (`maxNestingDepth: 3`) | structural | `json.syntax`, `json.tooDeep`, `json.syntax` |
| `refuse-malformed-id` | semantic | `validation.idMalformed` |
| `refuse-duplicate-content-id` | semantic | `validation.duplicateId` |
| `refuse-dangling-style` | semantic | `validation.dangling-reference` |
| `refuse-wrong-kind-style` | semantic | `validation.styleKindMismatch` |
| `refuse-image-wrong-kind` | semantic | `validation.resourceKindMismatch` |
| `refuse-numbering-instance-dangling` | semantic | `validation.dangling-reference` |
| `refuse-numbering-instance-mismatch` | semantic | `validation.numberingInstanceMismatch` |
| `refuse-empty-columns` | semantic | `validation.tableColumnsMissing` |
| `refuse-span-invalid` | semantic | `validation.spanInvalid` |
| `refuse-span-overlap` | semantic | `validation.tableSpanOverlap` |
| `refuse-unsupported-layout` | unsupportedCapability | `json.unsupportedCapability` |
| `refuse-v1-migration` | migrationRequired | `json.migrationRequired` |
| `refuse-extension-carrier-empty` | semantic | `validation.extensionNamespaceInvalid` |
| `refuse-extension-payload-multiple` | semantic | `validation.extensionPayloadInvalid` |
| `refuse-unsafe-url` | semantic | `validation.linkSchemeInvalid` |
| `refuse-invalid-unknown-payload` | structural | `json.typeMismatch`, `validation.extensionPayloadInvalid` |
| `refuse-deferred-envelope-key` | unsupportedCapability | `json.unsupportedCapability` |
| `refuse-custom-null` | structural | `json.typeMismatch` |
| `refuse-deferred-block-type` | semantic | `validation.blockTypeUnknown` |
| `refuse-text-newline` | semantic | `validation.textNewline` |
| `refuse-unrepresentable-holder-extras` | recoveryNeeded | `json.unknownPayloadInvalid` |
| `refuse-int-out-of-range` | structural | `json.limitExceeded` |
| `refuse-unknown-payload-size` | structural | `json.limitExceeded` |
| `refuse-nesting-past-wire-ceiling` | structural | `json.syntax`, `json.tooDeep`, `json.syntax` |
| `refuse-diagnostic-budget` (`maxDiagnostics: 1`) | structural | `validation.dangling-reference` |

**Total: 53 fixtures, 53 expected outcomes matched, 0 failures.** Upstream fixture contents and expected
outcomes were never edited.

## 10. Round-trip and preservation results

- 19/19 accepted fixtures: load → serialize → reload → serialize produced byte-identical canonical output
  (`stable` in §9.2), with equal diagnostic code sets.
- Opaque extreme numerics survive without loss: `1e401`, `1e-400`, `9007199254740993`,
  `1e000000000000000000401`, `-1.5e-300` and `1e2000000000` keep their authored lexemes; the last one is
  written as eleven characters, not expanded.
- Unknown content survives at every supported level (envelope, settings, section, block, inline item, mark)
  including nested objects, arrays, strings, booleans, `null` and numeric tokens.
- Extension carriers keep their namespace and declaration; unknown extension namespaces are reported as a
  warning and still preserved.
- Absent versus explicit: a preserved explicit `null` stays on the wire; an absent property is not invented.
  A known optional field the model holds as `null` is not written, matching upstream (`styleId`), and a
  known boolean whose authored value is the upstream default (`trackRevisions: false`) is not re-emitted —
  semantic preservation, verified by re-serialising the canonical output.
- Stable IDs: no fixture's `id` changed across load → save → reload.

## 11. Diagnostic parity results

- Classifications: all 53 fixtures report the upstream classification exactly.
- Codes: 19 accepted fixtures match the expected code set with set equality in both directions; 34 refused
  fixtures contain every expected code within the fixture's diagnostic budget.
- Fixture-specific limits honoured: the three manifest overrides are applied and produce the expected
  classification and codes.
- Classification precedence is the upstream order (unrepresentable → recovery-needed; truncated → structural;
  `json.syntax` → syntax; duplicate/type-mismatch/envelope-conflict/limit/non-finite → structural; error
  `json.unsupportedCapability` → unsupported-capability; `json.migrationRequired` → migration-required;
  otherwise semantic).

## 12. Authored (WebEditor) test coverage

`tests/strict-reader.test.ts` (27 tests) and `tests/canonical-writer.test.ts` (16 tests) are labelled
WebEditor-authored in their header comments; no local fixture file was needed because the authored inputs
cover the gaps directly.

| Area | Cases |
|---|---|
| Strict numeric lexemes | leading zero, no fraction digits, no exponent digits, leading plus, document truncated inside a number, extreme exponents still read |
| Opaque extreme numerics | load without overflow/underflow, lexemes preserved on write, no unbounded expansion, nested unknown numerics at every depth |
| Duplicate members | escaped-name collision, duplicates before envelope binding, duplicates inside a nested unknown object, same name in different objects stays legal |
| Unicode integrity | unpaired surrogate in encoded bytes, unpaired surrogate at a string entry point, lone low surrogate, valid pair preserved not normalised |
| Prototype safety | `__proto__`/`constructor`/`prototype` carried as data, `Object.prototype` stays clean, hostile key round-trips without becoming reachable |
| Limit boundaries | allowance exactly the encoded size accepted, one byte over refused before parsing, nesting allowance counts the root object, raw-JSON payload beyond the allowance refused rather than kept |
| Diagnostic budget | budget of one reports a single finding and refuses, budget of one still accepts a clean document |
| Canonical stability | write is a pure function of the model, no source formatting survives, load→write→reload→write idempotent, member order fixed regardless of authored order |
| Invalid models refused | unknown block type, duplicated content id, dangling style reference, non-finite length has no JSON form, `validateDocument` agrees with the writer |
| Preservation through the writer | unknown content at every level, explicit null distinct from absent, authored `false` inside preserved content, collection order preserved, no derived editor state on the wire |

## 13. Architectural decisions recorded

1. **ADR-008** — bounded custom tokenizer/DOM/writer; no runtime JSON dependency (§7).
2. **Two-pass reader** — pre-scan then DOM parse, mirroring upstream so size, depth and Unicode refusals
   happen before allocation and so paired `json.syntax` + `json.tooDeep` reporting is reproducible.
3. **Numeric lexemes are the wire currency** — no JS `number` in the reader path; conversion is field-scoped.
4. **Duplicate detection precedes binding** — an ambiguous object yields no model at all.
5. **Two limit families** — `WireLimits` and `ModelLimits` kept separate so host transport limits can never
   substitute for canonical DJSON limits (transport integration deferred to WE-M5.3).
6. **Validation split into syntax / structural / semantic / capability** — the reader owns syntax and the
   structural envelope ladder; the validator owns semantic invariants; capability decisions are explicit.
7. **Writer validates before writing** — an invalid model is refused, never emitted.
8. **No identity/traversal API** — WE-M1.2 owns that surface; the validator uses internal traversal only.

## 14. Deviations, blockers and deferred work

**Deviations (all recorded, none weakens a test):**
- `LoadResult` exposes `truncated` and `unrepresentable` beyond upstream's read result shape (TD-21).
- The validator's finding helper carries no registry `key` (TD-22); no fixture depends on it.
- `wireLimitsOf` accepts an override only when it is a safe integer ≥ 1, so the manifest's `0` placeholders
  fall back to defaults; without this the three limit fixtures would refuse everything.
- The engine's own smoke assertions were advanced from WE-M1.0 to WE-M1.1 (namespace spelling, marker,
  implemented-layer set) — required by M10-F08 and by the milestone change, not a relaxation.
- Modules are one-per-concern rather than one-per-node-kind (TD-19).

**Blockers:** none. No contract ambiguity reached the wire; no work package was stopped.

**Deferred (not implemented, per §14 of the directive):** traversal/IDs/references (WE-M1.2), positions and
selection (WE-M1.3), commands and transactions (WE-M1.4), undo/redo (WE-M1.5), renderer and production Blazor
editing integration (WE-M1.6), advanced formatting (WE-M4), paged layout (WE-M6), fixed layout (WE-M8),
external format conversion, collaboration, host resource authorization/transport/lifecycle (WE-M5.2/WE-M5.3),
and any v1 compatibility work (withdrawn by ADR-007).

## 15. CI evidence

Workflow: `WE-M1 toolchain verification` (`.github/workflows/we-m1-toolchain.yml`), branch `master`,
`ubuntu-24.04`. Engine job steps: checkout → Node 26 pin → `npm ci` → typecheck → build → provenance verify
→ Vitest → Chromium install → Playwright → **live Blazor interop (`npm run test:blazor`, added by M10-F06)**.
Host job: checkout → Node 26 pin → `npm ci` → build → `dotnet --version` → restore → build → `dotnet test`.

### 15.1 CI run 7 (WE-M1.1 push) — failure and fix

The WE-M1.1 push triggered a run in which every engine step passed through `npm run test:e2e`, and the host
job's .NET steps passed, but `npm run test:blazor` failed: the page rendered, the trigger button was found and
clicked, and the `[data-role="engine-ping"]` placeholder stayed empty for the whole 30 s allowance.

**Cause.** `WebEditor/Components/EngineInterop.razor` imports the engine module in `OnAfterRenderAsync(firstRender)`
and only the `@onclick` handler re-renders the placeholder. A click that arrives while the dynamic `import()` is
still pending sees `_module == null`, returns without setting `_pingText`, and nothing re-renders afterwards. The
race is invisible on a warm local host (the import completes in a few milliseconds, so the first click already
renders the text) and manifests on a slower CI host. It is a pre-existing WE-M1.0 host behaviour, not a WE-M1.1
contract change: the engine bundle grew from 1,953 to 186,538 bytes, which widened the window.

**Fix (host test surface only, no production editing feature introduced):**
- `e2e/blazor/interop.spec.ts` now clicks until the placeholder is populated (up to five attempts, 10 s each) and
  still asserts the exact `@marbletree/webeditor-engine@2.0.0+WE-M1.1` string, so an empty placeholder can never
  pass. On failure it prints the page console and the interop DOM.
- `tools/run-blazor-interop.mjs` now performs a pre-flight GET of `/js/engine/index.mjs` before any browser work,
  failing with a precise message if the Blazor static asset root does not serve the published bundle or serves a
  stale one, and logging the served size (`186538 chars` locally) when it does. This turns the ordering requirement
  recorded as TD-17 into an enforced check instead of a browser timeout.

### 15.2 CI run 8 (the fix push) — second failure and second change

Run 8 failed again, but with a different signature: `Test timeout of 30000ms exceeded` together with
`page.evaluate: Target page, context or browser has been closed`. Two facts follow directly:

- the pre-flight passed (`engine asset served at /js/engine/index.mjs (186538 chars)`), so the TD-17 ordering
  fault is ruled out — the Blazor static asset root does serve the WE-M1.1 bundle in the engine job;
- Playwright's **30 s per-test default** was cutting the retry loop before its diagnostic branch ran, so the
  console and DOM dumps never printed and the retry count is unknown.

Change: the spec now calls `test.setTimeout(120_000)`, uses three attempts of 8 s, and on failure prints the page
console, an in-page direct-import probe of `/js/engine/index.mjs` (separating a broken module from broken interop
wiring), the resource-timing entries (which name the fingerprinted asset URL the compiled component resolved) and
the interop DOM. Local evidence: `npm run test:blazor` exit 0, `ok 1 … (1.9s)`, `1 passed`, pre-flight line present;
`npm run typecheck` clean.

### 15.3 Observation limits

The run result of the push following this fix could not be read from this session: the repository is private, so
the unauthenticated REST endpoint returns 404 (`GET /repos/MarbleTree/WebEditor/actions/runs` → 404), no GitHub
CLI is installed, and no authenticated Actions/workflow-run tool is available here. The local Windows signal in
§8 is reported separately from the Linux CI signal, per the WE-M1.0 convention.

### 15.4 Follow-up: fix initialization rather than retrying clicks

The next supplied Linux log reached the 120 s test timeout before diagnostics could run. The old
`waitForFunction(callback, { timeout: 8_000 })` passed the timeout object as the callback argument, not
Playwright options (the third parameter), so the first wait could consume the entire test allowance.
The console handler also captured `message.text` rather than calling `message.text()`.

The component now explicitly calls `StateHasChanged` after its initial import and ping, because completing
`OnAfterRenderAsync` does not automatically render. The trigger button is disabled until the module is
available. The browser test no longer retries clicks: both normal startup and a deliberately blocked module
import must render the exact ping and count `1` automatically, then a single click must advance the count to
`2`. The blocked-import case also checks the disabled button, empty ping and count `0` before releasing the
module request. This resolves TD-24.

Verification on Windows: both new browser cases failed against the original component, then passed after
the lifecycle fix (`2 passed`, 4.5 s). Strict TypeScript checking, the host build and all three targeted
`EngineInteropTests` passed. The browser configuration retains failure traces and screenshots, and CI uploads
`test-results` as `playwright-failure-diagnostics`; console, page errors and failed requests are logged as they
occur. Linux CI has not been rerun from this session: the Actions tool returned a parameter-header error, so
these results are local evidence only.

## 16. Acceptance criteria — self-assessment

| Criterion | Result |
|---|---|
| M10-F01–F08 addressed or dispositioned | ✅ §3 |
| Lossless JSON architecture documented | ✅ ADR-008 |
| Strict TypeScript compilation succeeds | ✅ exit 0, `strict` |
| Canonical flow model implemented | ✅ `src/model/**` |
| All 53 upstream fixtures match expected runtime outcomes | ✅ 53/53, 0 failures |
| Diagnostic classifications and required codes match | ✅ §11 |
| Fixture-specific limits honoured | ✅ §9.1 |
| All 19 accepted fixtures pass canonical round-trip tests | ✅ 19/19 stable |
| Opaque extreme numeric values survive without loss | ✅ §10 |
| Unknown properties and extension carriers preserved | ✅ §10 |
| Stable IDs and absent/explicit distinctions preserved | ✅ §10 |
| Duplicate members and invalid Unicode refused | ✅ §9.3 + authored tests |
| Prototype pollution prevented | ✅ authored tests |
| Resource limits and diagnostic budgets enforced | ✅ §9.1 + authored tests |
| Canonical serialization deterministic | ✅ §12 |
| Invalid model serialization refused | ✅ authored tests |
| Fixture provenance verification passes | ✅ 54/54 |
| Applicable .NET, Vitest and Playwright tests pass | ✅ 122 / 53 / 1 |
| Live Blazor interop test passes locally and in Linux CI | Local: 2/2 browser cases pass after the §15.4 lifecycle fix; Linux CI rerun pending (not yet verified) |
| No unauthorized editing or rendering features implemented | ✅ no selection, transactions, history, renderer |

## 17. Stop condition

WE-M1.1 is complete. **Architecture review is requested before WE-M1.2 begins.** The proposed
`WE-M1.2-Directive.md` is a planning document only and is **not** authorized for implementation.

## 18. WE-M1.1-R1 disposition (corrective milestone)

WE-M1.1 was conditionally accepted and corrected by **WE-M1.1-R1** (findings M11-F01…M11-F08). This report is not
edited retroactively; the corrections and their evidence live in
`WebEditor/Docs/v2/WE-M1.1-R1-Completion.md` and the directive
`WebEditor/Docs/v2/milestones/WE-M1.1-R1-Directive.md`. What changed after this report:

| Item in this report | Status after WE-M1.1-R1 |
|---|---|
| §12 "Canonical serialization deterministic" / the `modelDigest()` comparison used by the conformance runner | **Superseded.** The depth-96, delimiter-based digest helper was replaced by the complete structural comparison `structuralDifference` in `WebEditor/EditorEngine/tests/model-equivalence.ts` (finding M11-F05) |
| `LoadOptions.policyMode` (transitional read policy) | **Removed** (finding M11-F03); the engine implements the canonical v2 profile only |
| `wireLimitsOf()` accepting zero/negative/fractional values by re-defaulting them | **Refused as a configuration fault** with `settings.invalid` / `validation.settingsInvalid` (finding M11-F04) |
| Validity derived from the retained diagnostic array | **Truncation-aware validity** — `truncated` is propagated through every stage and a truncated collection never establishes validity (finding M11-F02) |
| Bundle size 186,538 bytes | **193,876 bytes** after the corrective revision (TD-23) |
| §15.3 "Linux CI rerun pending" | Resolved: the baseline run `46685497358` succeeded, and the corrective revision is verified by its own new run (see `WE-M1.1-R1-Completion.md` §8 and the migration log) |
| Vitest 4 files / 52 tests | **9 files / 140 tests** after the corrective revision |
