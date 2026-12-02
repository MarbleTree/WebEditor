# WE-M1.1-R1 completion report — Canonical boundary corrections

Revision: 1.0 | Date: 2026-12-02 | Scope: WE-M1.1-R1 only (work packages A–H, corrective milestone)
Directive: `WebEditor/Docs/v2/milestones/WE-M1.1-R1-Directive.md` revision 1.0, **authorized for implementation**.
Predecessor: WE-M1.1 (`WebEditor/Docs/v2/WE-M1.1-Completion.md`), conditionally accepted at the time this report was written; findings M11-F01…M11-F08.
Acceptance status: **accepted and closed** (recorded 2026-12-14; the WE-M1.2 directive revision 3.0 names WE-M1.1 and WE-M1.1-R1 as "Accepted and closed" predecessors). WE-M1.2 also corrects the bundle-size figure used in this report: 193,876 bytes is the accepted WE-M1.2 baseline value; 186,538 bytes was the WE-M1.1 value.

## 1. Revisions

| Item | Value |
|---|---|
| Baseline repository revision | `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b` (branch `master`, "CI fix") |
| Resulting repository revision | the WE-M1.1-R1 commit created 2026-12-02 (contains this entry; see `git log`) |
| Previously verified CI run (M11-F07 evidence) | run `46685497358`, head `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b`, completed, **conclusion success** — https://github.com/MarbleTree/WebEditor/actions/runs/46685497358 |
| Upstream contract revision | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **re-verified unchanged** during WE-M1.1-R1: `git ls-remote https://github.com/MarbleTree/DocumentPlatform.git HEAD main` returned the same SHA for `HEAD` and `refs/heads/main`, so no upstream drift reconciliation was required |
| Profile implemented | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` only |
| Corpus | `djson-v2-m2`, 53 fixtures + `manifest.json`, pinned by `WebEditor/EditorEngine/fixtures/upstream/PROVENANCE.json` (54 SHA-256s), never edited |
| Engine build marker | `src/version.ts` `ENGINE_BUILD` unchanged (`WE-M1.1`); published bundle 193,876 bytes (was 186,538) |

## 2. Deliverables

| Deliverable | Location | Status |
|---|---|---|
| Corrective directive (revision 1.0) | `WebEditor/Docs/v2/milestones/WE-M1.1-R1-Directive.md` | Delivered |
| Canonical envelope enforcement | `WebEditor/EditorEngine/src/{model/kinds,model/binder,validation/validator,serialization/writer,api}.ts` | Delivered |
| Truncation-safe validation and propagation | `WebEditor/EditorEngine/src/{validation/validator,api,serialization/writer}.ts` | Delivered |
| Transitional processing removed | `WebEditor/EditorEngine/src/{api,model/binder}.ts`, `tests/{strict-reader,fixtures-conformance}.test.ts` | Delivered |
| Strict limit configuration | `WebEditor/EditorEngine/src/validation/limits.ts`, `src/api.ts`, `tests/fixtures-conformance.test.ts` | Delivered |
| Complete structural equality + preservation | `WebEditor/EditorEngine/tests/model-equivalence.ts` (replaces the baseline `modelDigest()` helper in `tests/fixtures-conformance.test.ts`) | Delivered |
| Resource limits enforced during processing | `WebEditor/EditorEngine/src/{serialization/wire,serialization/writer,validation/validator,api}.ts` | Delivered |
| CI evidence + tooling record | `.github/workflows/we-m1-toolchain.yml`, `WebEditor/Docs/v2/TOOLCHAIN.md`, `.gitignore` | Delivered |
| New regression tests | `tests/{canonical-envelope,diagnostic-truncation,limit-configuration,resource-limits,model-equivalence}.test.ts` + `tests/model-equivalence.ts` | Delivered (140 tests / 9 files) |
| Updated technical-debt register | `WebEditor/Docs/v2/WE-TECHNICAL-DEBT.md` (revision 1.2) | Delivered |
| Updated security register | `WebEditor/Docs/v2/WE-SECURITY-REGISTER.md` (revision 1.2) | Delivered |
| Updated ADR evidence | `WebEditor/Docs/v2/adr/ADR-007-V2-Only-No-Legacy-Compatibility.md`, `ADR-008-LosslessJsonBoundary.md` | Delivered |
| Updated WE-M1.1 completion report | `WebEditor/Docs/v2/WE-M1.1-Completion.md` (§18) | Delivered |
| This completion report | `WebEditor/Docs/v2/WE-M1.1-R1-Completion.md` | Delivered |
| Revised WE-M1.2 directive | `WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md` (revision 1.0 → 2.0) | Delivered (planning only, **not** authorized) |
| Updated migration log | `WebEditor/Docs/v2/migration-log-v2.md` (revision 1.3) | Delivered |

## 3. Per-finding completion

### M11-F01 — Canonical v2 enforcement

* **Original finding:** loader, validator and writer did not enforce the canonical envelope consistently; a
  `we-content`/version-1 document and a transitional representation were reachable, and the model declarations
  were widened enough that a non-canonical runtime object could be treated as valid.
* **Root cause:** envelope acceptance was policy-driven (`policyMode: 'transitional'`), the validator and writer
  trusted the in-memory shape without re-deriving the envelope, and `DocumentModel` declared `schema: string`
  / `version: number` / `layout: string`.
* **Resolution:** `src/model/kinds.ts` narrows the envelope to the canonical literal types
  (`schema: 'djson'`, `version: 2`, `layout: 'flow'`) and exports `CANONICAL_SCHEMA`, `CANONICAL_VERSION`,
  `CANONICAL_LAYOUT`. `src/model/binder.ts` `envelopeDecision()` refuses: legacy schema → `json.migrationRequired`,
  version 1 → `json.migrationRequired`, non-integer version → `json.envelopeConflict`, future major version →
  `json.unsupportedCapability`, any other non-canonical version → `json.envelopeConflict`; `layoutMode` absent
  keeps the contract default (canonical flow, written explicitly), a non-string or unnamed layout mode →
  `json.envelopeConflict`, `paged`/`fixed` → `json.unsupportedCapability`. `src/validation/validator.ts` adds
  `rejectNonCanonicalEnvelope()` (null-safe) and `rejectMalformedModel()` and returns refusal before any
  semantic work when either reports. `src/serialization/writer.ts` `serializeDocument()` refuses a non-canonical
  model instead of repairing it. `src/api.ts` routes every public entry point through the same contract.
* **Affected files:** `src/model/kinds.ts`, `src/model/binder.ts`, `src/validation/validator.ts`,
  `src/serialization/writer.ts`, `src/api.ts`.
* **Regression tests:** `tests/canonical-envelope.test.ts` (21 tests: legacy schema, unknown schema, validator
  and writer refusal of a legacy model, version 1, future version, below-canonical version, fractional version,
  paged/fixed/unnamed layout, the old top-level `layout` string not read as a layout mode, absent layout mode,
  missing schema/version/`sections`, `sections` not an array, hand-built non-canonical model, wrong runtime
  types, canonical model still writes the canonical envelope); `tests/fixtures-conformance.test.ts`
  "a canonical v2 envelope is the only shape the validator and writer accept".
* **Verification evidence:** `npm run typecheck` exit 0 (strict); `npm run test:unit` exit 0, 140/140;
  `npm run fixtures:verify` exit 0, 54/54 provenance hashes; 53/53 fixture outcomes unchanged.
* **Remaining limitations:** the malformed-model shape guard covers the document, section and block containers;
  malformed shapes deeper than that are still reported by the existing structural walk rather than by the guard.
  Envelope conflicts classify as `structural` because the approved upstream `CLASSIFICATION` vocabulary has no
  `envelopeConflict` entry — recorded, not invented.
* **Disposition:** **Resolved.**

### M11-F02 — Diagnostic truncation cannot conceal an invalid document

* **Original finding:** the binding context can record diagnostic truncation independently of the final merged
  collection, so validity was effectively derived from the retained diagnostic array.
* **Root cause:** `mergeFindings` in `src/api.ts` dropped the `truncated` flags of the binding context and of the
  validator, and `accepted` was computed from `hasError` over the retained array only.
* **Resolution:** `ValidationContext` carries `truncated` and charges the budget inside `add()`;
  `validateDocument` returns `{ valid, diagnostics, nodeCount, truncated }` with `valid = !context.truncated`;
  `mergeFindings(first, second, maxDiagnostics, alreadyTruncated)` is called with `ctx.truncated || validation.truncated`
  and propagates the merged flag; `accepted = !hasError && !merged.truncated && !ctx.unrepresentable && validation.valid`.
  `LoadResult`, `ValidationResult` and the serialization result expose `truncated`, so a collection limit is
  distinguishable from successful validation. The writer refuses when `validation.truncated`.
* **Affected files:** `src/validation/validator.ts`, `src/api.ts`, `src/serialization/writer.ts`.
* **Regression tests:** `tests/diagnostic-truncation.test.ts` (13 tests) covering all seven required cases —
  warnings filling the budget before a structural error, before a semantic error, two stages independently
  exhausting their budgets, count exactly at the limit (not truncation), count one above the limit (truncation),
  a valid document producing nonfatal diagnostics, an invalid in-memory model exhausting the budget during
  serialization, plus the validator alone reporting the truncation of an invalid model.
* **Verification evidence:** `npm run test:unit` exit 0, 140/140; `refuse-diagnostic-budget` fixture still refused
  with classification `structural` and its expected code.
* **Remaining limitations:** upstream does not define a diagnostic code for "the diagnostic budget was exhausted",
  so the engine exposes the additive boolean `truncated` (already recorded as TD-21) instead of inventing a wire
  code. Architecture review is requested on whether upstream should add that condition (§11).
* **Disposition:** **Resolved** within the approved contract; the vocabulary ambiguity is documented, not resolved
  by inventing semantics.

### M11-F03 — Transitional processing removed

* **Original finding:** a publicly selectable `transitional` policy and a legacy `layout` fallback existed in the
  engine, which the v2-only governance (ADR-007) does not permit.
* **Root cause:** the read surface exposed a policy switch, and envelope binding accepted the legacy top-level
  `layout` string as a substitute for canonical `layoutMode`.
* **Resolution:** `LoadOptions.policyMode` removed; no transitional branch remains in envelope binding, schema/version
  declarations, layout handling, validation policies or serialization policies; the legacy `layout` string is never
  interpreted as `layoutMode`. Unknown-property preservation is retained unchanged (verified by the 53-fixture
  conformance run and the `preservedProbe` in `tests/model-equivalence.ts`), so removing transitional interpretation
  did not authorize dropping ordinary unknown content. No compatibility adapter was introduced.
* **Affected files:** `src/api.ts`, `src/model/binder.ts`, `tests/strict-reader.test.ts`,
  `tests/fixtures-conformance.test.ts`.
* **Regression tests:** `tests/canonical-envelope.test.ts` "the old top-level layout string is not read as a layout
  mode", "a we-content document is refused rather than migrated", "a version 1 document is refused rather than
  migrated"; the 34 refusal fixtures (including `refuse-v1-*` cases) still refuse with their expected codes.
* **Verification evidence:** 53/53 fixture outcomes match; `npm run test:unit` exit 0.
* **Remaining limitations:** none.
* **Disposition:** **Resolved.**

### M11-F04 — Invalid limit configuration is explicitly refused

* **Original finding:** `wireLimitsOf()` and the equivalent validation-limit helpers silently replaced invalid
  values with approved defaults, so invalid caller configuration was indistinguishable from an omitted limit
  (and the fixture runner relied on zero-valued placeholders).
* **Root cause:** the resolvers accepted only safe integers ≥ 1 and fell back to defaults for everything else,
  including `0`, negatives, fractions, `NaN`, `Infinity`, over-ceiling values and wrong types.
* **Resolution:** only `undefined` counts as absent; a supplied value is applied verbatim after validation.
  `rejectInvalidWireSettings(overrides, resolved)` reports `settings.invalid` and
  `rejectInvalidModelSettings(overrides, resolved)` reports `validation.settingsInvalid`, both **before** any
  document input is processed. The table in the directive is implemented exactly: omitted → approved default;
  valid positive integer within ceiling → applied; zero, negative, fractional, `NaN`/`Infinity`, above ceiling,
  non-number type → configuration fault. Approved ceilings are recorded in `src/validation/limits.ts`
  (`MODEL_DEPTH_CEILING` 10 000, `MODEL_NODE_CEILING` 100 000 000, `MODEL_PAYLOAD_CEILING` 1 048 576). Partial
  overrides remain supported, and a partial model override that leaves the family inconsistent
  (`maxListDepth`/`maxTableDepth` above `maxBlockDepth`) is refused. The same rules apply to reader, validator and
  writer. The public API documents the configuration-error behaviour in `src/api.ts` (header comment) and in
  `WebEditor/Docs/v2/TOOLCHAIN.md`. The fixture runner now builds `WireLimitOverrides`/`ModelLimitOverrides`
  carrying only the allowances a fixture declares, instead of a full limit object with `0` placeholders.
* **Affected files:** `src/validation/limits.ts`, `src/api.ts`, `tests/fixtures-conformance.test.ts`.
* **Regression tests:** `tests/limit-configuration.test.ts` (24 tests) — defaults for omitted/empty configuration,
  partial wire and model overrides, exact-boundary and ceiling allowances, writer refusal of unusable configuration,
  zero as a configuration fault (distinct from an oversized document), limits validated before input is read,
  inconsistent partial override refused, approved defaults unchanged.
* **Verification evidence:** `npm run typecheck` exit 0; `npm run test:unit` exit 0; fixture runner passes declared
  allowances verbatim and 53/53 outcomes are unchanged.
* **Remaining limitations:** the manifest declares no zero-valued allowances, so the runner change is a
  representation change (omitted instead of `0`) rather than a new refusal path; upstream's meaning of each limit
  is unchanged and was not redefined.
* **Disposition:** **Resolved.**

### M11-F05 — Complete structural equality and source-to-output preservation

* **Original finding:** the existing `modelDigest()` comparison was depth-limited and delimiter-based, so it could
  silently ignore deeply nested values and could not be used as proof of structural equality.
* **Root cause:** the baseline helper (`tests/fixtures-conformance.test.ts` at the baseline revision) returned the
  placeholder `'<bounded>'` for anything below depth 96 and encoded structure by concatenating delimiter-separated
  digests, which is ambiguous (separators are not escaped) and incomplete.
* **Resolution:** the helper was removed and replaced by `structuralDifference(left, right, path)` in
  `tests/model-equivalence.ts`, which walks the complete supported structure with no depth cap and returns the
  first differing path instead of an encoding. It compares objects, arrays, `Map`s (insertion order is significant,
  matching the model's use of ordered maps), primitives, numeric lexemes as their authored spelling, opaque payloads,
  unknown properties, explicit extension carriers, and distinguishes an absent member from a member authored as
  `null` and an empty collection from an absent one. `preservedProbe` extracts preserved names, authored lexemes and
  explicit nulls from a model, and the conformance runner asserts each of them reaches the canonical output.
  For every accepted fixture the runner now verifies: successful load → required source-content preservation
  (names, lexemes, explicit nulls, authored content IDs collected from the source text) → successful serialization →
  successful reload → complete structural equivalence (`structuralDifference(loaded, reloaded)`) → deterministic
  repeated canonical serialization (byte-stable second write).
* **Affected files:** `tests/model-equivalence.ts` (new), `tests/model-equivalence.test.ts` (new),
  `tests/fixtures-conformance.test.ts` (baseline `modelDigest()` removed).
* **Regression tests:** depth 120 difference detected and depth 120 equality confirmed (beyond the old depth-96 cap),
  map-carried difference below the cap, absent vs explicit `null`, empty array vs absent member, map insertion order,
  number vs its string spelling, probe sees preserved names/lexemes/explicit nulls, every preserved name and lexeme
  reaches the canonical output, reloaded model structurally equal to the loaded one (10 tests).
* **Verification evidence:** `npm run test:unit` exit 0; 19/19 accepted fixtures pass the strengthened round trip;
  53/53 fixture outcomes unchanged; `npm run fixtures:verify` exit 0.
* **Remaining limitations:** the comparison is a test-side verification helper, not a production API; no production
  structural-equality primitive was added, because WE-M1.1-R1 authorizes no new public surface (the primitive would
  belong to WE-M1.2's read-only addressing surface).
* **Disposition:** **Resolved.**

### M11-F06 — Resource limits enforced during processing

* **Original finding:** limits were enforced only after full allocation — the reader encoded the whole input before
  checking its size, the writer built the whole output before checking it, and the validator could collect an
  unbounded diagnostic array that was truncated afterwards.
* **Root cause:** `src/api.ts` measured inputs with `TextEncoder` before the size check; `src/serialization/writer.ts`
  accumulated chunks and checked afterwards; `src/validation/validator.ts` appended findings without a budget.
* **Resolution:** **Reader** — `encodedSizeWithin(text, maxBytes)` computes the UTF-8 encoded size with a bounded
  running total and refuses before any `TextEncoder` allocation, emitting the same approved `json.oversized` finding
  as `scanWire`, so strict Unicode validation and upstream diagnostic behaviour are preserved. **Writer** —
  `push()` stops accumulating as soon as `bytes > maxEncodedBytes - added` and records
  `outputOversizedReported` idempotently; `serializeDocument` returns refusal (never partial JSON) when the limit is
  exceeded; opaque numeric lexemes are written as their authored lexeme, so an extreme exponent is preserved rather
  than expanded to fit a limit; `writeDomValueGuarded` enforces `effectiveNestingDepth(wire)` and detects cycles by
  identity, returning `WRITE_REFUSED` without stack exhaustion. **Validator** — the budget is charged inside
  `ValidationContext.add()` while walking, `truncated` is recorded at the point of exhaustion, and
  `rejectMalformedModel` refuses malformed in-memory shapes without recursing into them.
* **Affected files:** `src/api.ts`, `src/serialization/writer.ts`, `src/validation/validator.ts`,
  `src/serialization/wire.ts` (unchanged behaviour, referenced).
* **Regression tests:** `tests/resource-limits.test.ts` (18 tests) — input exactly at and one byte above the
  allowance, multibyte measured in bytes not code units, oversized string refused without being encoded, byte-array
  input measured the same way, output exactly at and one byte below the allowance (no partial JSON), multibyte
  preserved value counted in bytes on the write, extreme exponent preserved as a lexeme, nesting exactly at and one
  past the allowance, canonical write refuses an over-nested model, budget exactly the finding count and one short,
  budget charged while walking, cyclic preserved payload and self-referencing array refused without exhausting the
  stack, preserved payload past the raw-JSON allowance refused. Small configurable limits are used throughout; no
  enormous test document is allocated.
* **Verification evidence:** `npm run test:unit` exit 0, 140/140; `npm run build` exit 0; `npm run typecheck` exit 0.
* **Remaining limitations:** arbitrary cyclic JavaScript object graphs are not supported (per the directive) — they
  are refused, not modelled. The shape guard covers document/section/block containers (as M11-F01 notes).
* **Disposition:** **Resolved.**

### M11-F07 — CI evidence

* **Original finding:** the WE-M1.1 corrective work had no recorded CI evidence for the accepted baseline.
* **Resolution:** the already verified run is recorded here and in the migration log: run `46685497358`,
  head `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b`, completed, conclusion **success**
  (https://github.com/MarbleTree/WebEditor/actions/runs/46685497358). No additional CI repair was performed for the
  baseline. The WE-M1.1-R1 push is verified by its **own** new Linux run (§8); the baseline run is never used as
  evidence for the corrective revision.
* **Disposition:** **Resolved** (evidence recorded).

### M11-F08 — Tooling and housekeeping

* **Original finding:** toolchain versions were not recorded or pinned reproducibly, local and CI configuration were
  not shown to agree, transient session artifacts were tracked, clean-checkout dependency restoration and
  `dotnet publish` asset inclusion were unverified, and the static-asset preflight only checked a namespace marker.
* **Resolution:** `WebEditor/Docs/v2/TOOLCHAIN.md` records the pinned and observed versions (Node `v26.13.1`,
  npm `11.20.0`, .NET CLI `11.0.100`, target `net10.0`, and the committed lockfile versions of TypeScript 7.0.2,
  Vite 8.4.0, Vitest 5.1.2, Playwright 1.65.1, `@types/node` 26.6.11) plus the exact build/publish commands.
  `.github/workflows/we-m1-toolchain.yml` gained "Record Node.js and npm versions" steps in both jobs (the host job
  already reported `dotnet --version`), and a new host-job step runs `dotnet publish WebEditor/WebEditor.csproj
  -o dist-verification` and asserts `dist-verification/wwwroot/js/engine/index.mjs` exists, so asset inclusion in
  the actual published output is enforced in CI. The output directory is deliberately a sibling of the `WebEditor/`
  project directory: publishing into `WebEditor/dist-verification` put a second
  `wwwroot/Components/Layout/ReconnectModal.razor.js` inside the project tree, and the next build of
  `WebEditor.csproj` then failed with `BLAZOR106` (Linux run `46725258004`, reproduced locally). `dist-verification/`
  was added to `.gitignore`. Four tracked transient session artifacts were removed
  (`session-state/baseline-test-output.txt`, `session-state/files/scratch/json-contract-probe.cs`,
  `session-state/m0-build.txt`, `session-state/m0-test.txt`); the WE-M0 evidence they carried is preserved as text in
  `WebEditor/Docs/v2/WE-M0-Discovery.md` (mismatch row 13 and the command table) and in the migration log.
  The static-asset preflight in `tools/run-blazor-interop.mjs` was strengthened with a non-blocking SHA-256
  comparison of the served bundle against the bundle built by the same run, while the hard gate (HTTP 200 +
  engine namespace) and the normal-startup and delayed-import browser regression tests are preserved.
  No unrelated dependency upgrade and no broad repository cleanup was performed.
* **Affected files:** `.github/workflows/we-m1-toolchain.yml`, `.gitignore`,
  `WebEditor/EditorEngine/tools/run-blazor-interop.mjs`, `WebEditor/Docs/v2/TOOLCHAIN.md`, the four removed
  `session-state/**` blobs.
* **Verification evidence:** local `dotnet publish` produced
  `dist-verification/wwwroot/js/engine/index.mjs` at 193,876 bytes (exit 0);
  `npm ci` exit 0 and `dotnet restore WebEditor.slnx` exit 0 from the current checkout;
  `npm run test:blazor` exit 0 with the preflight reporting the served asset identical to the built bundle
  (SHA-256 `017cd7f7f146bc2d2808d39cc7aa9c617136811fe93b82b85ac9d7637c856087`, 193,876 chars) and 2/2 browser
  cases passing; `git status` clean for the publish output directory.
* **Remaining limitations:** the SHA-256 preflight comparison is deliberately non-blocking (the browser spec asserts
  the engine marker in the page that actually loaded the module); the removed session artifacts are no longer
  reproducible as executables, only as recorded evidence.
* **Disposition:** **Resolved.**

## 4. Verification commands and actual results (local Windows, 2026-12-02)

| Command | Exit | Result |
|---|---|---|
| `npm ci` (WebEditor/EditorEngine) | 0 | lockfile installed exactly, `found 0 vulnerabilities` |
| `npm run typecheck` (`tsc --p tsconfig.json`, strict) | 0 | no diagnostics |
| `npm run build` (`vite build` + `tools/publish-to-blazor.mjs`) | 0 | 24 modules transformed, `dist/webeditor-engine.esm.js` 193.87 kB, published `WebEditor/wwwroot/js/engine/index.mjs` **193,876 bytes** |
| `npm run fixtures:verify` | 0 | 54/54 files hash-verified; accept 19 / refuse 34; refuse/structural 12, refuse/syntax 3, refuse/unsupportedCapability 2 (plus the remaining refusal classifications) |
| `npm run test:unit` (`vitest run`) | 0 | **Test Files 9 passed (9), Tests 140 passed (140), failures 0**, duration 1.54 s |
| `npm run test:e2e` (`playwright test`) | 0 | 1 passed (2.8 s) — compiled bundle loads as an ES module |
| `npm run test:blazor` (live Blazor host) | 0 | **2 passed (4.4 s)** — normal startup and delayed import |
| `dotnet restore WebEditor.slnx` | 0 | `All projects are up-to-date for restore.` |
| `dotnet build WebEditor.slnx` | 0 | `Build succeeded. 0 Warning(s) 0 Error(s)`, 8.19 s |
| `dotnet test WebEditor.slnx` | 0 | `Failed: 0, Passed: 122, Skipped: 0, Total: 122, Duration: 30 s` (net10.0) |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `dist-verification/wwwroot/js/engine/index.mjs` present, 193,876 bytes |
| `git ls-remote https://github.com/MarbleTree/DocumentPlatform.git HEAD main` | 0 | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` for `HEAD` and `refs/heads/main` |

Per-file Vitest counts: `module-loading` 6, `strict-reader` 27, `canonical-writer` 16,
`fixtures-conformance` 5, `canonical-envelope` 21, `diagnostic-truncation` 13,
`limit-configuration` 24, `resource-limits` 18, `model-equivalence` 10 → **140**.
Baseline was 4 files / 52 tests; the corrective revision adds 5 test files and 88 tests.

## 5. Fixture results

* Provenance: 54/54 committed fixture files match their recorded upstream SHA-256 (`PROVENANCE.json`), re-verified
  by the conformance runner before every run.
* Conformance: **53/53** upstream fixtures produce their expected runtime outcomes — 19 accepted with the exact
  expected classification and exact code set, 34 refused with the expected classification and every expected code.
  No upstream fixture content or expectation was edited.
* Strengthened round trip for all **19/19** accepted fixtures: load → source-content preservation (preserved names,
  authored numeric lexemes, explicit nulls, authored content IDs) → serialize → reload → complete structural
  equivalence via `structuralDifference` → deterministic repeated canonical serialization (byte-stable).
* `refuse-diagnostic-budget` (fixture-declared `maxDiagnostics: 1`) still refuses with classification `structural`
  and the expected code, confirming the truncation work did not change upstream expectations.

## 6. Preservation and round-trip results

Preservation is asserted from the original source text through the canonical output for: ordinary unknown
properties, explicit `x` carriers (namespace → payload map), nested opaque objects and arrays, extreme numeric
exponents (kept as authored lexemes, never expanded), large exact integers, explicit `false`, explicit `null`
where permitted, empty versus absent collections, stable content IDs (authored IDs are never re-minted) and
significant collection ordering (map insertion order is part of the comparison).

## 7. Toolchain and publish evidence

See `WebEditor/Docs/v2/TOOLCHAIN.md` (revision 1.0) for the pinned versions, the clean-checkout restoration
commands (`npm ci`, `dotnet restore WebEditor.slnx`), the engine build/publish commands and the host
build/publish/test commands. The publish evidence is the file
`dist-verification/wwwroot/js/engine/index.mjs` at 193,876 bytes produced by `dotnet publish`, which is
the same generated bundle `npm run build` publishes into the gitignored Blazor asset root.

## 8. CI evidence

* Baseline (M11-F07, recorded, not re-run): run `46685497358` on head `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b`,
  completed, conclusion **success**.
* Corrective revision: the WE-M1.1-R1 push is verified by its own Linux run of the workflow
  `WE-M1 toolchain verification` (`.github/workflows/we-m1-toolchain.yml`). The first corrective run
  `46725258004` (head `bf8f7ccc944a92e435e039ab2217f3100ac0f396`) **failed** the `host` job at the `.NET tests`
  step with `BLAZOR106` - the new publish-verification step had written its output inside the `WebEditor/` project
  tree, so the Blazor compiler found a second `wwwroot/Components/Layout/ReconnectModal.razor.js`. The cause was
  reproduced locally, fixed by moving the publish output to `dist-verification` at the checkout root, and the
  resulting revision `05969ce9945f2c347bd81a5ec2f3e5b8c6bb5fea` is verified by run
  **`46727808667`**, completed with conclusion **success** on Ubuntu 24.04:
  `engine` job `142930546787` (19:34:15Z-19:35:14Z) - checkout, Node pinning, version recording, `npm ci`,
  strict type check, engine build, fixture provenance, Vitest, Chromium install, Playwright smoke tests and the
  live Blazor host interop test all success;
  `host` job `142931232394` (19:35:15Z-19:36:35Z) - `npm ci`, engine bundle publish, version recording,
  `dotnet --version`, restore, build, `dotnet publish` plus the engine-asset assertion, and `.NET tests` all
  success. The baseline run `46685497358` above is **not** substituted for this verification.

## 9. Acceptance criteria — self-assessment

| Criterion | Result |
|---|---|
| M11-F01 loader, validator and writer enforce canonical DJSON v2 | ✅ §3 M11-F01, 21 envelope tests |
| M11-F02 diagnostic truncation cannot conceal invalid documents | ✅ §3 M11-F02, 13 truncation tests |
| M11-F03 unnecessary transitional processing removed | ✅ §3 M11-F03, `policyMode` and legacy `layout` gone |
| M11-F04 invalid limit configurations explicitly refused | ✅ §3 M11-F04, 24 limit tests |
| M11-F05 complete structural equality and preservation tests pass | ✅ §3 M11-F05, 10 equivalence tests + 19/19 round trips |
| M11-F06 resource limits enforced during processing | ✅ §3 M11-F06, 18 resource tests |
| M11-F07 previous successful CI evidence recorded | ✅ §3 M11-F07, run 46685497358 |
| M11-F08 tooling and housekeeping resolved | ✅ §3 M11-F08, TOOLCHAIN.md + CI steps + artifact removal |
| All 53 upstream fixtures remain conformant | ✅ 53/53, 0 failures |
| All 19 accepted fixtures pass strengthened round-trip verification | ✅ 19/19 |
| Existing Blazor lifecycle regression tests pass | ✅ 2/2 (normal startup, delayed import) |
| Generated engine asset verified in published output | ✅ 193,876 bytes in `dotnet publish` output |
| Applicable TypeScript, browser and .NET tests pass | ✅ typecheck 0 / 140 Vitest / 1 e2e + 2 blazor / 122 .NET |
| Linux CI succeeds for the corrective revision | ✅ run `46727808667` conclusion success (head `05969ce9945f…`) |
| Revised WE-M1.2 directive ready for review | ✅ revision 2.0, planning only |
| No unauthorized feature implementation | ✅ no snapshot system, no index, no mutation, no selection, no rendering |

## 10. Deviations, blockers and deferred work

* **Deviations:** the complete structural comparison is a test-side verification helper rather than a production
  API (no new public surface is authorized at WE-M1.1-R1); the diagnostic-budget condition is exposed as the
  additive `truncated` boolean (TD-21) because the approved upstream vocabulary has no code for it; envelope
  conflicts classify as `structural` because `CLASSIFICATION` has no `envelopeConflict` entry; the fixture runner
  passes declared allowances as sparse overrides instead of a full limit object with `0` placeholders.
* **Blockers:** none. No finding required a change to the approved DJSON contract; the two vocabulary ambiguities
  above are recorded for architecture review rather than resolved by inventing semantics.
* **Deferred:** document snapshot ownership, deterministic traversal, content-ID indexing, parent/ancestor
  resolution, typed registry indexing, reference resolution, read-only addressing and snapshot-specific indexes
  (WE-M1.2); positions and selection (WE-M1.3); commands, transactions and the mutation primitives
  `replaceNode`/`insertNode`/`removeNode` (WE-M1.4); undo/redo (WE-M1.5); renderer and production Blazor editing
  integration (WE-M1.6); advanced formatting (WE-M4); paged layout (WE-M6); fixed layout (WE-M8); host resource
  authorization, transport and lifecycle (WE-M5.2/WE-M5.3); external format conversion; collaboration; all v1
  compatibility work (withdrawn by ADR-007).

## 11. Architecture review recommendation

Review WE-M1.1-R1 before any WE-M1.2 work, in this priority order:

1. Whether the approved upstream vocabulary should name the "diagnostic budget exhausted" condition and the
   envelope-conflict classification explicitly, so the engine's additive `truncated` flag (TD-21) and the
   `structural` classification of envelope conflicts can be replaced by contract terms.
2. Whether `rejectMalformedModel` should cover every container depth, or whether the structural walk is the
   authoritative malformed-model detector.
3. Whether the canonical model shape in `src/model/kinds.ts` remains the shape WE-M1.2 indexes unchanged (decision
   D-R1.1 says yes; confirm against the snapshot design).
4. Which snapshot ownership mechanism is approved (deep copy, recursive freeze with map projections, accessor
   discipline, plus a structural-equality guard) — required before WE-M1.2 implementation.
5. Whether the generated bundle should remain gitignored and regenerated in CI (TD-17/TD-23) now that the bundle
   grew to 193,876 bytes and publish inclusion is asserted in CI.

## 12. Stop condition

WE-M1.1-R1 is complete. **Architecture review is requested before WE-M1.2 begins.** The revised
`WebEditor/Docs/v2/milestones/WE-M1.2-Directive.md` (revision 2.0) is a planning document only and is **not**
authorized for implementation. **Do not begin WE-M1.2 without separate authorization.**
