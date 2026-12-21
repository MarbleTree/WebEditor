# WE-M1.4-A4 — DJSON Formatting Interoperability Adoption: completion record

**Status:** **implemented and verified. All authorized work packages (WP1–WP5) are delivered, the inherited verification baseline is reproduced, and Linux CI is green at the delivered head. This record claims neither the architectural acceptance of WE-M1.4-A4 nor the coordinated Amendment A4 closure, both of which remain reserved for PL review.**
**Directive:** `milestones/WE-M1.4-A4-Directive.md` (revision 1.0, authority PL / Architecture, baseline `c0fcab2c1636cfd03ed5e258a1f5e52f44036452`, the WebEditor CP0 baseline).
**Adopts:** DocumentPlatform **Amendment A4**, DJSON specification revision **r0.4.1**.
**Amends:** `milestones/WE-M1.4-P-VerificationPlan.md` (new §24), `milestones/WE-M1.4-TransactionContract.md`, `milestones/WE-M1.4-P-InteractionContract.md`, `milestones/WE-M1.4-P.3-Acceptance.md`, `adr/ADR-011-TransactionsAndPositionMapping.md`, `ROADMAP.md` (1.56 → **1.57**), `migration-log-v2.md` (1.70 → **1.71**), `WE-TECHNICAL-DEBT.md` (1.65 → **1.66**, new §46), `WE-FUNCTIONAL-PARITY.md` (1.7 → **1.8**), `ENGINE_API.md` (1.19 → **1.20**).

---

## 1. Commit identities

| Item | Identity | Note |
|---|---|---|
| Directive baseline | `c0fcab2c1636cfd03ed5e258a1f5e52f44036452` | the WE-M1.4-P.4.2b native IME deferral and CP0 proposal submission head; also the WebEditor CP0 baseline named in §2 of the directive |
| Upstream contract | `c7fbb991b8acfafd642e355a09ce659c658a4041` | DocumentPlatform accepted implementation revision; final acceptance revision `84af3e69af3a066ec1e4167cb1eb2c6bbe3bf2ee`; verified CI run `50744462184` |
| Implementation head | `521f433` | 26 files changed, **+586 / −128**, plus **10** new files (7 fixtures, the matrix suite, this record and the directive) |
| Archival branch | `archive/WE-M1.4-P.4.2b-R3-ime-prototype` at `c92e3d8` | the suspended R3 IME prototype and diagnostic evidence, committed **outside** the production build; **not** an ancestor of `master` |
| Canonical engine | **389 325** chars `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` | supersedes **389 556** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`; the −231 bytes are the retired validator warning block, the retired protection clause and the corrected comments |
| Shared browser layer | **231 225** chars `431596372f7c7eb87e5008f774fd2019a6c396f7477567285032ea7037ce7514` | supersedes **231 198** `a11c75e7c7706ae4d5dcb39e89f74562092230e2d828f5e848acc1cf01b388a3`; **+27** chars, the whole rendering correction |
| Playground runtime | **52 766** chars `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` | **byte-identical** to the R2 head — no Playground host or runtime source changed |

---

## 2. WP1 — contract adoption

### 2.1 Specification

The adopted contract is DJSON **r0.4.1** with **Amendment A4**, which declares the canonical `color` and `highlight` marks **independent**. The historical r0.4 specification is preserved and no new wire-format version is introduced. Unchanged and re-verified: `schema: "djson"`, `version: 2`, `layoutMode: "flow"` (the M1 flow profile), the schema identifier `urn:djson:schema:v2:r0.4:profile:m1-flow`, and the JSON schema shape and contents.

The normative **specification** revision r0.4.1 is deliberately distinguished from the fixture manifest's unchanged **schema** designation `djson-r0.4`: the manifest header names the schema, which Amendment A4 did not rename. `EditorEngine/fixtures/upstream/PROVENANCE.json` records both.

### 2.2 Fixture provenance

`EditorEngine/fixtures/upstream/` is re-pinned to `c7fbb991b8acfafd642e355a09ce659c658a4041`.

| Property | Value | Verification |
|---|---|---|
| Pinned files | **61** (60 fixtures + `manifest.json`) | every file compared against its authoritative Git blob content and blob SHA-1 |
| Manifest Git blob | `9a82a76721a9c70e85313dc56dc2a483eb97182a` | matches the expected authoritative value exactly |
| Canonical fixtures | **60** | **23** accepted, **37** refused |
| Inherited fixtures | **53** | byte-unchanged, with their expectations unchanged |
| Newly imported fixtures | **7** | `accept-mark-color-highlight-both`, `-partial-selection`, `-roundtrip`, `-with-unrelated-marks`; `refuse-mark-duplicate-color`, `refuse-mark-color-highlight-plus-sub-sup`, `refuse-mark-highlight-payload-invalid` |

No fixture content and no expected outcome was authored on the WebEditor side. Where the CP0 proposal's wording differed from the accepted handoff, **the fixture wins**: `refuse-mark-highlight-payload-invalid` expects `validation.colorInvalid` with `schemaValid: false`, not the CP0 proposal's wording, and the engine conforms to the fixture.

### 2.3 Validator synchronization

`EditorEngine/src/validation/validator.ts` removes **only** the three-line block that emitted `validation.markConflict` at severity `warning` when a mark set carried both `color` and `highlight`. The change is in the semantic source, not in the fixture corpus: re-pinning alone would have left the engine emitting a diagnostic the accepted contract no longer defines.

Preserved and re-verified by the matrix in §5: the subscript/superscript conflict **error**, duplicate-mark detection (`validation.markDuplicate`), mark payload validation (`validation.colorInvalid`), unknown-mark preservation (`validation.markUnknown`), extension-name validation (`validation.extensionNameInvalid`), and every unrelated diagnostic. The `validation.markConflict` code itself is **retained** — it is still emitted for the subscript/superscript conflict, as the pinned fixture `refuse-mark-color-highlight-plus-sub-sup` proves.

---

## 3. WP2 — canonical transaction interoperability

### 3.1 Protection predicate

`EditorEngine/src/transactions/protection.ts`: `markSetSemanticallySafe()` no longer tracks `hasColor` / `hasHighlight` and no longer refuses their conjunction. That clause is the **only** removal. Opaque content, unknown marks, unknown and extension carriers, extension marks, revision-family content and every other protected class still refuse, and each is re-asserted by an existing test that was deliberately left asserting refusal. Previously protected runs are not newly made mutable beyond what the amendment itself implies: the pair was protected *because* it carried a diagnostic, and the diagnostic is gone.

### 3.2 Mark transaction semantics

`EditorEngine/src/transactions/markMutation.ts` required **no behavioural change**. Its mark application, replacement and clearing paths already addressed one mark kind at a time and rebuilt the resulting set from the run's existing marks, so colour and highlight were already independent in the implementation; what was wrong were the comments and the protection predicate that claimed otherwise. Three comment blocks are corrected (the module-level mark-independence note, the `resultingSetFault()` rationale, and the Clear Formatting scope note), and `resultingSetFault()`'s code is unchanged. `EditorEngine/src/transactions/textMutation.ts` no longer lists the colour pair among protected content.

Verified behaviour, each by an assertion that fails without the change: applying colour preserves existing highlight; applying highlight preserves existing colour; replacing colour preserves highlight; replacing highlight preserves colour; clearing colour leaves highlight unchanged; clearing highlight leaves colour unchanged; Clear Formatting keeps its existing authorized removal scope. Diagnostic inheritance, transaction atomicity, resource accounting, position mapping and selection ownership are unchanged — §5 asserts that a refused command leaves the position mapping unpublished and that the origin snapshot is untouched.

### 3.3 Text and structural editing

Combined-mark runs participate normally in text insertion, text deletion, selection replacement, partial-run formatting, run splitting, compatible run merging, and paragraph splitting and merging, with the existing formatting-inheritance rules preserved: insertion adjacent to a combined-mark run now **inherits** the pair (it previously refused), adjacent runs with equivalent complete metadata merge, and runs with different colour or highlight values stay distinct. No pending-mark, undo/redo or clipboard capability was added.

---

## 4. WP3 — browser rendering

### 4.1 The yellow foreground defect

`EditorEngine/browser/src/coverage.ts` mapped the foreground value `ffff00` to `we-highlightYellow`, a **background** token. Imported DJSON carrying `{"type":"color","value":"#FFFF00"}` therefore rendered as yellow *background* text — the foreground property was silently substituted by the highlight property, which is exactly the failure mode §6.3 forbids.

Correction: `COLOR_TOKENS['ffff00']` now points at a new independent token, and `EditorEngine/browser/src/renderer.ts` adds `.we-colorYellow{color:#ffff00}` to the renderer stylesheet. `.we-highlightYellow{background-color:#ffff00}` is unchanged and keeps its background role. Both authoring palettes are unchanged, and `ffff00` remains intentionally absent from the foreground toolbar palette while remaining renderable on import.

### 4.2 Independent rendering and the deferred mechanism

A run carrying both marks renders both properties: the mark renderer emits the colour token and the highlight token independently, so neither overwrites, suppresses nor substitutes the other. Colour values outside the two palettes keep the existing mechanism — `we-mark-deferred` plus a `data-we-color` / `data-we-highlight="unmapped"` marker — which preserves the value in canonical DJSON, reports the presentation limitation explicitly, authors no CSS, substitutes nothing, and does not suppress the independently supported property.

### 4.3 Formatting interaction

The existing production-capable shared browser formatting implementation is used; no Playground-only formatting logic was introduced. Command-target capture, selection validation, focus ownership and transaction dispatch are untouched — `playground/src/host.ts` and the Playground runtime are byte-identical to the R2 head.

---

## 5. WP4 — verification

### 5.1 Canonical validation of all 60 fixtures

`EditorEngine/tests/fixtures-conformance.test.ts` runs the whole corpus against the manifest: **60** fixtures, **23** accepted, **37** refused, **zero** mismatches. Demonstrated individually:

| Requirement | Evidence |
|---|---|
| Colour alone accepted | `accept-mark-color` fixture + matrix test "a foreground colour alone is accepted with no diagnostic" |
| Highlight alone accepted | `accept-mark-highlight` fixture + matrix test "a background highlight alone is accepted with no diagnostic" |
| Both marks together accepted with **zero** diagnostics | `accept-mark-color-highlight-both` + matrix tests "both marks on one run are accepted with no diagnostic" and "the pinned both-marks fixture is accepted with no diagnostic codes" |
| Duplicate marks still refused | `refuse-mark-duplicate-color` → `validation.markDuplicate`, `schemaValid: true` |
| Subscript/superscript conflict still refused **even with both colour marks present** | `refuse-mark-color-highlight-plus-sub-sup` → `validation.markConflict` only |
| Invalid highlight values still refused | `refuse-mark-highlight-payload-invalid` → `validation.colorInvalid`, `schemaValid: false` |

### 5.2 The §7.2 matrix

The engine side is `EditorEngine/tests/m14-a4-formatting-matrix.test.ts` — **30** cases in seven groups: canonical contract independence (8), one-mark-preserves-the-other (6), partial and mixed selection boundaries (3), run merging under the existing compatibility rules (3), palette-external values preserved not substituted (4), protection and atomicity unchanged (3), and canonical readback and round-trip (3). The browser side is the 5 new Playground cases in `e2e/playground/editing.spec.ts`, which assert **exact** computed foreground and background values independently rather than merely that the two differ.

| §7.2 case | Where proved |
|---|---|
| Apply red, then yellow highlight | matrix "apply red, then yellow highlight: both marks are present"; Playground "a foreground colour and a highlight render independently on the same run" (`rgb(255,0,0)` on `rgb(255,255,0)`) |
| Apply highlight, then foreground colour | matrix "apply highlight, then foreground colour: both marks are present" |
| Replace red with blue, highlight unchanged | matrix "replacing the foreground colour leaves the highlight unchanged" |
| Replace yellow highlight with green, foreground unchanged | matrix "replacing the highlight leaves the foreground colour unchanged" |
| Remove foreground colour, highlight unchanged | matrix "removing the foreground colour leaves the highlight unchanged"; Playground protection suite case "clearing one half of the pair leaves the other half unchanged" |
| Remove highlight, foreground unchanged | matrix "removing the highlight leaves the foreground colour unchanged" |
| Apply to partial selection, correct run boundaries | matrix "applying a highlight to a partial selection splits the run at the selection edges only" and "…keeps the colour on every slice"; Playground "…on a partial selection" coverage in `accept-mark-color-highlight-partial-selection` |
| Apply to mixed-format selection, independent per-run results | matrix "applying a foreground colour across a mixed-format selection gives each run its own correct result" |
| Merge adjacent runs with identical marks | matrix "adjacent runs that end up with identical marks merge" |
| Merge runs with different foreground or highlight values | matrix "adjacent runs with different foreground values stay distinct" and "clearing one half of a pair does not merge a run with its differently marked neighbour" |
| Imported yellow foreground renders as text | Playground "an imported yellow foreground renders as text colour, never as a yellow background" |
| Identical foreground and highlight values | matrix "identical foreground and highlight values are both represented"; Playground "identical foreground and highlight values are both represented and both rendered" |
| Unsupported foreground with supported highlight | matrix "a foreground value the renderer cannot display is preserved beside a displayable highlight"; Playground "an unsupported foreground is reported as a limitation while the highlight still renders" |
| Supported foreground with unsupported highlight | matrix "a highlight value the renderer cannot display is preserved beside a displayable foreground"; Playground "an unsupported highlight is reported as a limitation while the foreground still renders" |
| Protected content keeps existing refusal | matrix "a run carrying an opaque payload bag is still refused" and "a command that would put subscript and superscript on a colour pair is refused atomically"; the untouched protection suites in `m14-4-mark-protection.test.ts` |
| Save and reload preserves both marks | matrix "a pair survives serialize, reload and re-serialize byte-stably", "a pair authored by a transaction survives the same round-trip", "the pinned round-trip fixture is accepted and byte-stable" |
| Export to DocumentPlatform accepted against the upstream A4 contract | the 60-fixture conformance run against the manifest pinned at the accepted upstream revision, with the engine's own canonical writer re-reading byte-stably through `loadDocument` |

### 5.3 Canonical readback and round-trip evidence

Three cases close this requirement. A hand-authored pair document is serialized, re-loaded through `loadDocument` and re-serialized, and the two serializations are **byte-identical** with both marks present in canonical order (`{"type":"color","value":"#FF0000"}` then `{"type":"highlight","value":"#00FF00"}`). A pair **authored by a transaction** (not merely imported) survives the same round-trip, which proves the canonical writer emits both properties rather than the loader tolerating one. The pinned upstream fixture `accept-mark-color-highlight-roundtrip` is accepted and byte-stable, tying the local round-trip to the upstream contract.

### 5.4 Regression test migration inventory

Every intentional expectation change, with its authority. **No unrelated safety assertion was removed.**

| # | File | Superseded expectation | New expectation | Authority |
|---|---|---|---|---|
| 1 | `tests/m14-3-cp0-warning-bearing-marks.test.ts` | `describe('a simultaneous color and highlight pair is protected')` with `test('the origin carries the markConflict warning once')` | `describe('a simultaneous color and highlight pair is an ordinary mark set under Amendment A4')` with `test('the origin carries no diagnostic, and specifically no markConflict')` | Accepted DocumentPlatform Amendment A4 (r0.4.1) retires the diagnostic; the fixture corpus at the accepted revision confirms it |
| 2 | same file | `test('shortening the protected run refuses')` | `test('shortening the run applies and keeps both marks')` | Amendment A4 — the run is no longer warning-bearing, so it is no longer protected |
| 3 | same file | `test('replacing part of the protected run refuses')` | `test('replacing part of the run applies and keeps both marks')` | Amendment A4 |
| 4 | same file | `test('insertion at the container start applies without inheriting the colour pair')` | `test('insertion at the container start inherits the colour pair')` | Amendment A4 plus the **existing** formatting-inheritance rule, which the directive §5.3 requires to be preserved — inheritance was suppressed only because the pair was protected |
| 5 | same file | `describe('the origin is unchanged after every protected refusal')` listed the colour-pair document | the colour-pair source is removed from that list; the unknown-mark, extension and malformed-extension sources **remain** | Amendment A4 — the pair is no longer a protected document, so it no longer belongs in a list of protected documents |
| 6 | same file | *(new)* | `test('the origin is unchanged when nothing is applied to it')` | Positive control added so the group still proves the origin is not mutated |
| 7 | `tests/m14-3-r1-inline-relocation.test.ts` | the warning-bearing relocation loop ran over `['pMarkUnknown', 'pMarkConflict']` | the loop runs over `['pMarkUnknown']`, and a new `test('a run carrying both a colour and a highlight mark is re-hosted whole')` asserts the pair **is** re-hosted with no `validation.markConflict` | Amendment A4 — the pair is not warning-bearing, so structural re-hosting is authorized; the unknown-mark refusal is preserved |
| 8 | `tests/m14-4-mark-formatting.test.ts` | `test('a simultaneous color and highlight pair is protected, so a command that would change it refuses')` asserting `refused` / `resultInvalid` | `test('a simultaneous color and highlight pair is an ordinary run, so a command that changes it applies')` asserting `applied` with **both** colour marks still present in the result | Amendment A4; the two colour marks are asserted so the proof is that only the requested kind changed |
| 9 | same file | `test('a command that provably changes nothing on a warning-bearing run keeps it untouched')` used the colour pair as its warning-bearing source | the same guarantee is now proved on a genuinely warning-bearing source — an unknown mark `{"type":"bogus"}` — with the assertion unchanged | **Not an expectation change**: the guarantee is preserved, only its witness moves, because Amendment A4 makes the pair no longer warning-bearing |
| 10 | `tests/m14-4-mark-protection.test.ts` | `describe('a mark set the pinned contract reports as a warning is protected rather than repaired')` with `test('setting a mark over a simultaneous color and highlight pair refuses')` | `describe('a simultaneous color and highlight pair is an ordinary mark set under Amendment A4')` with `test('the pair carries no diagnostic, which is why it is no longer protected')` and `test('setting a mark over the pair applies and keeps both colour marks')` | Amendment A4 |
| 11 | same file | `test('clearing one half of the pair is refused too, because the run is protected outright')` | `test('clearing one half of the pair leaves the other half unchanged')`, asserting the surviving mark exactly | Amendment A4, directive §5.2 "Clearing colour leaves highlight unchanged" |
| 12 | same file | the `colorPairSource` comment described the pair as "a warning the mark set itself carries" | the comment now records that the pair carries no diagnostic and is kept as the **positive control** | Amendment A4; the source is retained rather than deleted so the file still proves the contrast |
| 13 | `tests/fixtures-conformance.test.ts` | `all 53 upstream fixtures…`, `19` accepted, `34` refused | `all 60 upstream fixtures…`, `23` accepted, `37` refused | The re-pinned upstream manifest at the accepted DocumentPlatform revision |
| 14 | `tests/selection-canonical-stability.test.ts` | `test('nineteen accepted fixtures are present')` | `test('twenty-three accepted fixtures are present')` | The re-pinned upstream manifest |

**Counts.** The migration removed **0** safety assertions and deleted **0** test cases: every superseded case was rewritten in place, and **3** new positive cases were added inside the migrated groups (items 6, 7 and 10/11). The unit-test count moves **2 846 → 2 882** across **113 → 114** files, and the **+36** decomposes exactly: **+30** from the new `m14-a4-formatting-matrix.test.ts`, **+4** from the four newly accepted fixtures entering the existing per-fixture loop in `selection-canonical-stability.test.ts` (19 → 23), **+1** from the positive case added in `m14-3-cp0-warning-bearing-marks.test.ts` and **+1** from the positive case added in `m14-4-mark-protection.test.ts`. In `m14-3-r1-inline-relocation.test.ts` the change is **net zero**: the warning-bearing loop shrinks from two ids to one (−1 generated case) and the new re-hosting test adds one back (+1). `fixtures-conformance.test.ts` and `m14-4-mark-formatting.test.ts` change assertions and titles in place with no count change.

---

## 6. WP4 — inherited verification baseline

| Suite | Command | Result |
|---|---|---|
| Strict typecheck | `node node_modules/typescript/lib/tsc.js -p tsconfig.json --noEmit` | exit **0** |
| TypeScript unit tests | `node node_modules/vitest/vitest.mjs run` | **114 files / 2 882 tests, 0 failures** (inherited 2 846 across 113 files) |
| Canonical fixtures | inside the unit run | **60** verified, **23** accept / **37** refuse, **61** pinned files, manifest blob match |
| Engine browser e2e | `node node_modules/playwright/playwright-cli.mjs test -c playwright.engine.config.ts` | **4 passed** |
| Live Blazor interop | `node tools/run-blazor-interop.mjs` | **9 passed** |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed**, 0 failed, 0 skipped |
| Chromium Playground | `node tools/run-playground.mjs` | **219 passed, 0 failed** (inherited 214 + 5 new A4 cases) |
| Firefox Playground | `$env:PLAYGROUND_PLAYWRIGHT_ARGS = "--browser firefox"; node tools/run-playground.mjs` | **213 run — 202 passed / 11 failed / 6 skipped** |
| Default-production isolation | `node tools/verify-production-isolation.mjs` | **green** |
| Served-artifact identity | printed by the Playground and isolation harnesses | all three assets identical to disk |

### 6.1 Inherited browser limitation, reported separately

The full Firefox Playground run is **not green**, exactly as recorded at VerificationPlan §§21.4, 22.3 and 23.3. The **11** failures at the A4 head are the same inherited `editing.spec.ts` set (lines 1092, 1141, 1587, 1695, 1799, 1814, 1833, 1860, 2403, 2440, 2542) — no new failure appears on Firefox, and **all 5 new Amendment A4 cases pass on Firefox**. The **6** DevTools-Protocol composition cases report **skipped** on Firefox, as designed. This is an inherited limitation, not a WE-M1.4-A4 regression.

### 6.2 A harness defect found and corrected during verification

`tools/run-playground.mjs` rebuilds and publishes the **browser** and **playground** artifacts and only *verifies* the engine asset against disk — it never rebuilds the engine. The published `WebEditor/wwwroot/js/engine/index.mjs` was therefore stale, and the first Playground run failed on an engine-level refusal of the colour pair. The engine was rebuilt explicitly (`node node_modules/vite/bin/vite.js build` then `node tools/publish-to-blazor.mjs`), the new bundle was confirmed to contain no residual `hasColor` / `hasHighlight` predicate and to retain the three legitimate `markConflict` references, and the re-run was green. **No harness source was changed** — the harness behaves as designed and correctly proved the served asset matched disk; the operator had to rebuild the engine. This is recorded rather than hidden because it can silently mask engine-level regressions.

`tools/verify-production-isolation.mjs` pins the accepted engine artifact identity, so the A4 engine change necessarily invalidates it. The constants are re-recorded to **389 325** / `fb1c5ba4…` with the superseded **389 556** / `ab2cf4e5…` identity kept in a comment, so the tool keeps proving identity while recording what changed.

---

## 7. WP5 — governance and documentation

| Document | Revision | Change |
|---|---|---|
| `milestones/WE-M1.4-A4-Directive.md` | **1.0** (new) | the implementation directive of record |
| `WE-M1.4-A4-Completion.md` | **1.0** (new) | this record |
| `ROADMAP.md` | 1.56 → **1.57** | new WE-M1.4-A4 sub-milestone entry and header record; the CP0 governance sentence and the R3 retention clause carry supersession annotations rather than being rewritten |
| `migration-log-v2.md` | 1.70 → **1.71** | new appended entry on the entry template; the deferral entry's final bullet carries a forward annotation |
| `WE-TECHNICAL-DEBT.md` | 1.65 → **1.66** | new **§46**; TD-72 carried forward with two recorded conditions superseded (§9 IME wording correction, R3 archive); §§43–45 historical wording preserved |
| `WE-FUNCTIONAL-PARITY.md` | 1.7 → **1.8** | the foreground-colour-plus-highlight row moves from **blocked** to implemented with the new evidence columns; the IME row's wording corrected per §9 |
| `ENGINE_API.md` | 1.19 → **1.20** | new revision paragraph recording the API-compatible contract change, the validator diagnostic-profile change and the new engine digest; three annotations at the affected sections |
| `milestones/WE-M1.4-TransactionContract.md` | — | supersession annotations in the C02 and AD-10 cells |
| `milestones/WE-M1.4-P-InteractionContract.md` | — | new **Adoption (2026-12-21, WE-M1.4-A4)** paragraph after §24.4 |
| `milestones/WE-M1.4-P-VerificationPlan.md` | — | new **§24** with the canonical, engine, browser and measures tables, the inherited Firefox limitation and a "what this section does not close" paragraph |
| `milestones/WE-M1.4-P.3-Acceptance.md` | — | the affected row annotated "Superseded for the pair only (2026-12-21, WE-M1.4-A4)" |
| `adr/ADR-011-TransactionsAndPositionMapping.md` | — | new "Supersession of one C02 condition" paragraph |

Historical acceptance records remain intact. No acceptance is claimed anywhere that PL has not issued.

---

## 8. §9 IME deferral reconciliation

**TD-72 is carried forward**, 🟠 MEDIUM and open, with its substance unchanged. The historical wording is corrected to state: **product-owner native Korean IME verification was attempted and failed. Native IME reliability remains deferred by product-owner decision.** The R1 and R2 corrections recorded at `WE-TECHNICAL-DEBT.md` §§43 and 44 are preserved unchanged, and the §§43–45 historical text is annotated rather than rewritten.

The R3 diagnostic evidence and prototypes are **preserved in an isolated archival branch**: `archive/WE-M1.4-P.4.2b-R3-ime-prototype` at `c92e3d8`, carrying `browser/src/imeDiagnostics.ts`, `browser/tests/imeDiagnostics.test.ts`, `ime-poc/src/index.ts`, `ime-poc/src/surfaces.ts`, `ime-poc/tests/surfaces.test.ts`, `playground/tests/ime-trace.test.ts`, `vite.ime-poc.config.ts`, `session-probe.mjs` and the modified `Components/PlaygroundPanel.razor`, `playground/src/host.ts`, `playground/src/index.ts`, `tsconfig.json` and `vitest.config.ts`. That branch is **not** an ancestor of `master`, is **excluded from every production build**, and none of its paths overlaps any WE-M1.4-A4 file — verified before branching. **IME development is not resumed** and the composition architecture is **not** changed.

---

## 9. Linux CI evidence

The delivered head was pushed and verified by the `WE-M1 toolchain verification` workflow
(`.github/workflows/we-m1-toolchain.yml`), the repository's Linux CI lane.

| Lane | Run | Job | Runner | Result |
|---|---|---|---|---|
| Workflow | 162 (`50871368067`) | attempt 1 | — | success |
| Engine | — | `157018793943` | `ubuntu-24.04`, 18:38:19Z–18:40:04Z | success |
| Host | — | `157019950877` | `ubuntu-24.04`, 18:40:07Z–18:48:28Z | success |

The head commit recorded on the run is `521f4332fa6645f57b05fc852f0a7771f3d99e9b`. Every
step succeeded; the only step that did not run is `Upload browser failure diagnostics`, which
is skipped whenever no browser failure artifacts exist.

Engine lane output:

```text
upstream: MarbleTree/DocumentPlatform@c7fbb991b8acfafd642e355a09ce659c658a4041
corpus: djson-v2-m2 | spec: djson-r0.4 | profile: m1-flow
files recorded: 61 | files present: 61
accept fixtures: 23
refuse fixtures: 37
provenance verified: every committed fixture matches its recorded upstream SHA-256

Test Files  114 passed (114)
     Tests  2882 passed (2882)
  Duration   40.45s

Running 4 tests using 1 worker … 4 passed (1.8s)
Running 9 tests using 1 worker … 9 passed (6.3s)
[blazor-interop] engine asset served at /js/engine/index.mjs (389325 chars), sha256
  fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69 — identical to the
  bundle built this run
```

Host lane output:

```text
Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130, Duration: 11 s - WebEditor.Tests.dll (net10.0)

Running 219 tests using 1 worker … 219 passed (6.8m)
[playground] /js/engine/index.mjs served (389325 chars), sha256 fb1c5ba4… — identical to the artifact on disk
[playground] /js/browser/index.mjs served (231225 chars), sha256 431596372f7c7eb87e5008f774fd2019a6c396f7477567285032ea7037ce7514
[playground] /js/playground/index.mjs served (52766 chars), sha256 03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7

ok   the engine asset is published unchanged: 389325 bytes sha256 fb1c5ba4…
ok   /playground is not served (HTTP 404)
ok   /engine-interop is not served (HTTP 404)
ok   /js/browser/index.mjs is not served (HTTP 404)
ok   /js/playground/index.mjs is not served (HTTP 404)
ok   /js/engine-interop/verification.mjs is not served (HTTP 404)
ok   /js/engine/index.mjs is served (HTTP 200)
```

The served-artifact identity verification and the default-production isolation gate therefore
both passed in CI against the re-pinned engine digest, and the fixture provenance step verified
the 61 pinned files against the accepted upstream revision on Linux as well as locally.

Movement against the inherited green run 159 (`50584466322`) at the WE-M1.4-P.4.2b-R2 head:

| Measure | Inherited | This run |
|---|---|---|
| Unit test files | 113 | 114 |
| Unit tests | 2 846 | 2 882 |
| Upstream fixtures | 53 (19 accept / 34 refuse) | 60 (23 accept / 37 refuse) |
| Playground cases | 214 | 219 |
| Engine browser tests | 4 | 4 |
| Live Blazor interop tests | 9 | 9 |
| .NET tests | 130 | 130 |

Firefox is not a CI lane. It was reproduced locally at the delivered head: 213 cases run,
202 passed, 11 failed, 6 skipped, with all 11 failures the inherited `editing.spec.ts`
cases recorded under E-R1-03 and the same case set as at the inherited head. No new Firefox
failure was introduced.

The WebEditor CP0 baseline head `c0fcab2c1636cfd03ed5e258a1f5e52f44036452` was itself green in run
161 (`50655013934`), so the movement above is attributable to this workstream alone rather than to
drift between the two heads.

---

## 10. Exclusions respected

No DocumentPlatform implementation change, additional DJSON specification amendment, JSON schema or wire-format change, palette expansion, custom colour picker, arbitrary CSS support, native IME correction, keyboard navigation change, undo/redo, pending-mark, rich-clipboard or production v1 change was made. `WebEditor/wwwroot/js/editor/*` (tracked v1 assets) are untouched. WE-M1.4-P.4.3, WE-M1.5 and subsequent milestones were not advanced.

---

## 11. Acceptance gate

**Satisfied:** all five work packages delivered; all 60 canonical fixtures verified; the §7.2 matrix proved on the engine and in the browser with exact computed foreground and background values; the regression migration inventoried with its authority; the inherited baseline reproduced with the inherited Firefox limitation reported separately; default-production isolation and served-artifact identity re-run; documentation reconciled; implementation committed and pushed; Linux CI green at the delivered head.

**Product-owner functional verification** that foreground colour and highlight apply independently to the same selection is demonstrated by the 5 Playground cases on Chromium and Firefox, which read the computed `color` and `background-color` of the rendered run and compare each to its own expected value.

**Not claimed:** the architectural acceptance of WE-M1.4-A4 and the coordinated Amendment A4 closure. Both remain **reserved for PL review**. **WE-M1.4-P.4.3 must not be advanced** until formal acceptance is issued, and the WE-M1.4-P.4.2b functional closure gate remains open.
