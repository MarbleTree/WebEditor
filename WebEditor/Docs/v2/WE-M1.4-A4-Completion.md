# WE-M1.4-A4 — DJSON Formatting Interoperability Adoption: completion record

**Status:** **formally accepted and closed.** All authorized work packages (WP1–WP5) are delivered, the inherited verification baseline is reproduced, and Linux CI is green at the delivered head. *(The original record claimed neither the architectural acceptance of WE-M1.4-A4 nor the coordinated Amendment A4 closure, both of which were reserved for PL review; §14 records that review's disposition — both are now accepted and closed.)* §12 records the WE-M1.4-A4 verification closure (C01 cross-implementation interoperability, C02 targeted coverage, C03 governance reconciliation) against the reviewed head `5a89642a34488a9d20d24a8feac41a3cc63bedd6`; product-owner functional acceptance was pending there and is now confirmed — the product owner reports all six manual acceptance scenarios passing. §13 records the final evidence reconciliation against the reviewed head `c21a5e72995c5f133c3a0a0531ebc86c6db32f32`: the C01 exported-JSON transcription is corrected, the actual artifacts and harnesses are preserved under `verification/WE-M1.4-A4/`, and their byte counts and SHA-256 digests are re-verified. No production implementation change was made in either closure.**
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

The R3 diagnostic evidence and prototypes are **preserved in an isolated archival branch**: `archive/WE-M1.4-P.4.2b-R3-ime-prototype` at `c92e3d8` (parent `c0fcab2c1636cfd03ed5e258a1f5e52f44036452`), whose commit carries **13** paths — added: `browser/src/imeDiagnostics.ts`, `browser/tests/imeDiagnostics.test.ts`, `ime-poc/src/index.ts`, `ime-poc/src/surfaces.ts`, `ime-poc/tests/surfaces.test.ts`, `playground/tests/ime-trace.test.ts`, `vite.ime-poc.config.ts`; modified: `Components/PlaygroundPanel.razor`, `browser/src/index.ts`, `playground/src/host.ts`, `playground/src/index.ts`, `tsconfig.json`, `vitest.config.ts`. That branch is **not** an ancestor of `master`, is **excluded from every production build**, and none of its paths overlaps any WE-M1.4-A4 file — verified before branching.

**Inventory correction (verification closure, C03).** The earlier wording in this record and in the historical R3 inventories (`ROADMAP.md`, `migration-log-v2.md`, `WE-TECHNICAL-DEBT.md` §45) listed **`session-probe.mjs`** among the preserved artifacts. That is **corrected**: `session-probe.mjs` is **not** in the archive branch, is **not** present in any revision of any branch (`git log --all -- '*session-probe*'` is empty) and is **not** on disk. It was an untracked working-tree scratch file that was never committed, so it could not be archived and is **unrecoverable from version control**; the loss is recorded rather than papered over, and the IME investigation is **not** restarted to replace it. The archive branch also carries the **modified** `browser/src/index.ts`, which the earlier list omitted. The reconciled inventory is therefore the **13** paths above. **IME development is not resumed** and the composition architecture is **not** changed.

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

Firefox is not a CI lane. It was reproduced locally at the delivered head: 219 cases run,
202 passed, 11 failed, 6 skipped, with all 11 failures the inherited `editing.spec.ts`
cases recorded under E-R1-03 and the same case set as at the inherited head. No new Firefox
failure was introduced. *(The earlier wording said "213 cases run", which does not reconcile with
202 + 11 + 6 = 219; corrected by the verification closure in §12.)*

The WebEditor CP0 baseline head `c0fcab2c1636cfd03ed5e258a1f5e52f44036452` was itself green in run
161 (`50655013934`), so the movement above is attributable to this workstream alone rather than to
drift between the two heads.

---

## 10. Exclusions respected

No DocumentPlatform implementation change, additional DJSON specification amendment, JSON schema or wire-format change, palette expansion, custom colour picker, arbitrary CSS support, native IME correction, keyboard navigation change, undo/redo, pending-mark, rich-clipboard or production v1 change was made. `WebEditor/wwwroot/js/editor/*` (tracked v1 assets) are untouched. WE-M1.4-P.4.3, WE-M1.5 and subsequent milestones were not advanced.

---

## 11. Acceptance gate

**Satisfied:** all five work packages delivered; all 60 canonical fixtures verified; the §7.2 matrix proved on the engine and in the browser with exact computed foreground and background values; the regression migration inventoried with its authority; the inherited baseline reproduced with the inherited Firefox limitation reported separately; default-production isolation and served-artifact identity re-run; documentation reconciled; implementation committed and pushed; Linux CI green at the delivered head.

**Product-owner functional verification** that foreground colour and highlight apply independently to the same selection was **pending** when this section was written. The 5 Playground cases on Chromium and Firefox read the computed `color` and `background-color` of the rendered run and compare each to its own expected value, and all 5 are green on both browsers; that is **automated browser evidence, not a product-owner confirmation**. *(Superseded: the product owner has since confirmed the actual editor behavior — all six manual acceptance scenarios passed — as recorded in §13 and in `WE-FUNCTIONAL-PARITY.md`.)*

**Not claimed:** the architectural acceptance of WE-M1.4-A4 and the coordinated Amendment A4 closure. Both remain **reserved for PL review**. **WE-M1.4-P.4.3 must not be advanced** until formal acceptance is issued, and the WE-M1.4-P.4.2b functional closure gate remains open.

---

## 12. Verification closure (WE-M1.4-A4, reviewed head `5a89642a34488a9d20d24a8feac41a3cc63bedd6`)

The PL / Architecture review of the delivered head accepted the implementation architecture and requested
verification closure with three items: **C01** cross-implementation interoperability, **C02** targeted
verification coverage with claim corrections, and **C03** governance reconciliation. **No production
architecture change was requested**, and none was made: the only source change in this closure is the
test file `EditorEngine/tests/m14-a4-formatting-matrix.test.ts`.

### 12.1 C01 — cross-implementation interoperability

A canonical DJSON document was produced by an **actual WebEditor formatting transaction** and read back
by **DocumentPlatform's accepted A4 canonical reader at implementation revision
`c7fbb991b8acfafd642e355a09ce659c658a4041`**.

**Method.** The WebEditor side drives the **published production engine artifact** —
`WebEditor/wwwroot/js/engine/index.mjs`, the same bundle CI verifies — rather than a test-only build, so
the bytes under examination are the bytes the editor actually emits. The DocumentPlatform side is a scratch
console project with a `ProjectReference` to `src/DocumentPlatform.Core/DocumentPlatform.Core.csproj`
checked out at the accepted revision. The harnesses were originally run in the session working area; they and
both artifacts are now **preserved in this repository under `verification/WE-M1.4-A4/`** (see §13), a
verification-only tree that no build or test lane references. **No production dependency on DocumentPlatform
is added to WebEditor** and no DocumentPlatform production code is modified.

**Reproducible commands.**

```powershell
# 1. WebEditor: one real setMarks transaction carrying both marks, then canonical serialization
node verification/WE-M1.4-A4/export-from-webeditor.mjs
#    imports WebEditor/wwwroot/js/engine/index.mjs; loads a two-paragraph flow document
#    (p1 = "The quick brown fox", pZ = "untouched neighbour"), resolves p1 with findById and
#    applies one command
#    { kind: 'setMarks',
#      selection: { anchor: { container: <p1 address>, offset: 0,    affinity: 'downstream' },
#                   focus:  { container: <p1 address>, offset: 19,   affinity: 'downstream' } },
#      marks: [ { type: 'color',     value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } },
#              { type: 'highlight', value: { kind: 'hex', hex: 'ffff00', theme: '', tint: 1 } } ] }
#    and writes result.snapshot.canonicalText() verbatim to webeditor-a4-export.json

# 2. DocumentPlatform: accepted A4 reader, then canonical writer, then reader again
dotnet run --project verification/WE-M1.4-A4/interop/InteropA4.csproj `
  "-p:DocumentPlatformA4Dir=<DocumentPlatform checkout at c7fbb991…>" -- `
  verification/WE-M1.4-A4/webeditor-a4-export.json
#    DocumentJsonReader.Read → DocumentValidator → DocumentJsonWriter.Write → DocumentJsonReader.Read,
#    writing documentplatform-a4-reexport.json next to the input

# 3. WebEditor reads DocumentPlatform's canonical output back (symmetry check)
node verification/WE-M1.4-A4/read-back-in-webeditor.mjs
```

**Input identity.**

| Item | Value |
|---|---|
| Engine artifact | `WebEditor/wwwroot/js/engine/index.mjs`, `389 325` bytes, SHA-256 `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` |
| Engine identity reported by the bundle | `@marbletree/webeditor-engine` `2.0.0` |
| Transaction result | `status: applied`, `commandsApplied: 1`, `diagnostics: []` |
| Exported bytes | `379`, SHA-256 `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf` |
| Exported text | `{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"type":"text","text":"The quick brown fox","marks":[{"type":"color","value":"#ff0000"},{"type":"highlight","value":"#ffff00"}]}]},{"id":"pZ","type":"paragraph","content":[{"type":"text","text":"untouched neighbour"}]}]}]}` *(the final closing brace was missing from this row until the acceptance record; see §14)* |
| Artifact in the repository | `verification/WE-M1.4-A4/webeditor-a4-export.json` — the exact bytes above, pinned to LF by `.gitattributes` |

**DocumentPlatform A4 reader result.**

| Check | Result |
|---|---|
| Document accepted | `Accepted: True`, `Classification: accepted` |
| Both marks preserved | `color` and `highlight` both present on the formatted text run; the neighbour run carries none |
| Exact values preserved | `color value=hex:ff0000::1`, `highlight value=hex:ffff00::1` — the exact foreground `#ff0000` and highlight `#ffff00` the transaction authored |
| No colour/highlight conflict diagnostic | **Zero diagnostics of any kind** — `Diagnostics: []`, so no `validation.markConflict` and no `validation.colorInvalid` |
| Reader internals | `EncodedBytes: 379`, `NodeCount: 4` |
| Canonical read/write round-trip | `Written: True`, `413` bytes, SHA-256 `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697`; re-read `Accepted: True`, `Classification: accepted`, **byte-stable** (`documentplatform-a4-reexport.json` is identical to itself after a second write) |
| Artifact in the repository | `verification/WE-M1.4-A4/documentplatform-a4-reexport.json` — the exact bytes above, pinned to LF by `.gitattributes` |
| Overall | `RESULT: PASS` |

**Symmetry check.** The same document was fed back through the WebEditor engine in the opposite direction:
DocumentPlatform's canonical output is **accepted** by `loadDocument` with **zero** diagnostics and
re-serialized with both marks intact (`color/hex:ff0000::1,highlight/hex:ffff00::1`).

**Honest limitation on byte identity.** The two canonical writers do **not** emit identical bytes for the
same model: DocumentPlatform emits empty optionals (`"minor": 0`, `"meta": {}`) where WebEditor omits them,
so the WebEditor re-serialization of DocumentPlatform's document is `393` bytes rather than `413`. **Byte
identity is therefore claimed only within an implementation** — WebEditor bytes are stable across a WebEditor
read/write, and DocumentPlatform bytes are stable across a DocumentPlatform read/write. **Across
implementations the claim is at the level the C01 item asks for: the document is accepted, both marks are
preserved, the exact foreground and highlight values are preserved, and no colour/highlight conflict
diagnostic is produced.** Both writers are conformant to the same schema; neither output is presented as
byte-equal to the other.

### 12.2 C02 — targeted verification coverage

**Ten** targeted cases were added to `EditorEngine/tests/m14-a4-formatting-matrix.test.ts`, which grows
from **30** to **40** cases:

| Required case | Added case | Asserted |
|---|---|---|
| Merging compatible adjacent runs carrying identical colour and highlight marks | `a paragraph merge of two combined-mark paragraphs keeps both marks on every run` | both hex values on every run of the merged paragraph, and the opaque neighbour still refused |
| Preserving distinct runs when either colour property differs | `a paragraph merge keeps runs distinct when the foreground differs` and `…when the highlight differs` | each run keeps **its own** `color`/`highlight` pair; no blending |
| Removing one mark from an actual combined-mark run | `clearing one mark from a combined-mark run leaves the other on the same run` | `highlight` alone after clearing `color`, `color` alone after clearing `highlight`, on the same run address |
| Splitting a combined-mark run at an interior position | `splitting a paragraph inside a combined-mark run keeps both marks on both halves` | both hex values on both halves, with the split boundary at the run interior |
| Paragraph merging with combined-mark runs | the two merge rows above, plus `a paragraph merge of combined-mark paragraphs with differing marks keeps both marks per run` | run count, per-run marks, and text boundaries |
| Transaction-authored canonical byte stability after read/write | `transaction-authored canonical bytes are stable across a read and write` | `serializeDocument(loadDocument(serializeDocument(snapshot)))` is byte-identical, with both marks, the run text boundaries, unrelated metadata (`title`, `styleId`, `attrs`, `version`, `revision`, `annotations`) and the protection guarantee all preserved |

**Two behavioural facts learned while writing them, recorded rather than assumed.** First, a newly applied
mark is **appended after** the marks already on a run, so a run that starts `[bold]` and receives colour then
highlight reads `[bold, color, highlight]` — the earlier matrix expectations were corrected to match. Second,
`mergeBlocks` **concatenates** the two paragraphs' runs and does **not** blend adjacent runs even when their
mark sets are identical; compatible-run merging remains a property of text-mutation paths, not of the paragraph
merge, and the tests assert the actual behaviour. A third correction was mechanical: `findById` reports a
missing node with `status: 'not-found'`.

**Unit-test movement.** `113 → 114 → 114` files and `2 846 → 2 882 → 2 892` tests: the closure adds **10**
cases to the existing matrix file, so the file count does not move.

**Re-run gates at the closure head.**

| Gate | Command | Result |
|---|---|---|
| Strict typecheck | `node node_modules/typescript/lib/tsc.js -p tsconfig.json --noEmit` | exit **0** |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | `upstream: MarbleTree/DocumentPlatform@c7fbb991…`, `files recorded: 61 \| files present: 61`, `accept fixtures: 23`, `refuse fixtures: 37` |
| Unit tests | `node node_modules/vitest/vitest.mjs run` | **114 files / 2 892 tests**, 0 failures |
| Engine browser e2e | `node node_modules/playwright/cli.js test` (in `EditorEngine/`) | **4 passed** |
| Live Blazor interop | `node node_modules/playwright/cli.js test e2e/engine-interop` | **9 passed** |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed**, 0 failed, `Duration: 23 s` |
| Chromium Playground | `node tools/run-playground.mjs` | **219 passed, 0 failed** |
| Default-production isolation | `node tools/verify-production-isolation.mjs` | green — engine `389 325` bytes `fb1c5ba4…` unchanged, five dev routes HTTP 404, `/js/engine/index.mjs` HTTP 200 |
| Firefox Playground | `$env:PLAYGROUND_PLAYWRIGHT_ARGS = "--browser firefox"; node tools/run-playground.mjs` | **219 run: 202 passed / 11 failed / 6 skipped**, all 11 failures the inherited set, all 5 A4 cases green |

The engine bundle was rebuilt and republished before the browser gates
(`node node_modules/vite/bin/vite.js build` then `node tools/publish-to-blazor.mjs`), and the Playground
artifacts with `node tools/publish-playground-to-blazor.mjs`, because `run-playground.mjs` verifies rather
than publishes the engine asset. A stale `WebEditor.exe` dev host held a lock on the apphost during the
Blazor gate and was stopped by PID before the gate was re-run.

### 12.3 C03 — governance reconciliation

- **Product-owner functional acceptance was recorded as pending.** Every claim that the product-owner
  requirement "is demonstrated" by the Playground cases has been corrected to **pending until the product
  owner confirms the actual editor behavior** — in §11 of this record, in `migration-log-v2.md`, and in
  `WE-FUNCTIONAL-PARITY.md` (which already recorded "no — pending product-owner verification"). The automated
  browser evidence stands as evidence, not as acceptance. *(Superseded at the final evidence reconciliation:
  the product owner has confirmed the actual editor behavior, all six manual acceptance scenarios passing —
  see §13. The correction itself stands; it was the claim of acceptance on automated evidence that was wrong,
  and automated evidence is still not acceptance.)*
- **The R3 archival inventory is reconciled** as recorded in §9: the archive branch carries **13** paths
  including the modified `browser/src/index.ts`, and **`session-probe.mjs` is not among them** — it was never
  tracked in any revision and is not on disk, so it is unrecoverable and its loss is recorded. **The IME
  investigation is not restarted** and no attempt is made to reconstruct the probe.
- **TD-72 and every existing IME deferral decision are preserved unchanged**, including the R1 and R2
  corrections and the corrected wording *"product-owner native Korean IME verification was attempted and failed.
  Native IME reliability remains deferred by product-owner decision."*

### 12.4 Claim corrections made in this closure

| Claim | Correction |
|---|---|
| Firefox "**213** cases run" | **219** — the reported split is 202 passed + 11 failed + 6 skipped = 219 |
| Archive branch carries `session-probe.mjs` | It does not; the probe was never tracked and is unrecoverable. The branch also carries the modified `browser/src/index.ts`, previously omitted |
| Product-owner functional verification "is demonstrated by the 5 Playground cases" | **Pending** until the product owner confirms actual editor behavior |
| §7.2 matrix coverage "30 cases" | **40** cases after the closure additions |
| Cross-implementation byte identity | Not claimed; byte identity is intra-implementation, cross-implementation identity is document acceptance, both marks, exact values and no conflict diagnostic |

### 12.5 Closure commit and CI

The closure is delivered as commit `a744314a104f2e3b8a6f1734b18f8098aa6366e9` on top of `5a89642a34488a9d20d24a8feac41a3cc63bedd6`.

**Linux CI run 164 (`50899982079`)** of the `WE-M1 toolchain verification` workflow (`.github/workflows/we-m1-toolchain.yml`) is **green** at that head, attempt 1, on two `ubuntu-24.04` jobs: engine job `157117677376` (21:11:02Z–21:12:49Z) and host job `157118895415` (21:12:52Z–21:20:37Z). Every step succeeded; the only step that did not run is `Upload browser failure diagnostics`, skipped because no browser failure artifacts exist.

| Lane | Reported measures |
|---|---|
| Engine | `upstream: MarbleTree/DocumentPlatform@c7fbb991b8acfafd642e355a09ce659c658a4041`, `corpus: djson-v2-m2 \| spec: djson-r0.4 \| profile: m1-flow`, `files recorded: 61 \| files present: 61`, `accept fixtures: 23`, `refuse fixtures: 37`, `provenance verified: every committed fixture matches its recorded upstream SHA-256`; `Test Files 114 passed` / `Tests 2892 passed` (37.78s); `4 passed (1.8s)` engine browser tests; `9 passed (7.1s)` live Blazor interop tests, with the engine asset served at `389325` chars `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` identical to the bundle built in the run and the verification harness at `14202` chars `a380dd9f3ab74630c1a4f85d3a8b139886b55181743da51a4628b3ecc8a8b763` |
| Host | `Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130, Duration: 9 s - WebEditor.Tests.dll (net10.0)`; `219 passed (6.2m)` Playground cases with served identities engine `389325` chars `fb1c5ba4…`, browser `231225` chars `431596372f7c7eb87e5008f774fd2019a6c396f7477567285032ea7037ce7514` and Playground `52766` chars `03e56ec5…`; isolation gate `ok the engine asset is published unchanged: 389325 bytes sha256 fb1c5ba4…` with `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404 |

Movement against run 163 (`50878546999`) at the previous head is **+10 unit tests only** (2 882 → 2 892): unit files, .NET, engine browser, live Blazor, Playground cases, fixture counts and all three served artifact identities are **unchanged**, which is the expected signature of a closure that adds tests and documentation and changes no production source. Firefox remains outside CI and was reproduced locally at the closure head as **219 run: 202 passed / 11 failed / 6 skipped** with the inherited failure set and all 5 A4 cases green.

The transcription of that run is itself a documentation-only commit, `edb80605a9c5622cff024da34462d2c34592f683`, and it is **also green**: **Linux CI run 165 (`50903306326`)**, attempt 1, on two `ubuntu-24.04` jobs — engine job `157129069090` (21:28:18Z–21:29:32Z) and host job `157129884516` (21:29:34Z–21:37:18Z) — with `Upload browser failure diagnostics` the only step that did not run. The engine lane repeats the same provenance block and reports `Test Files 114 passed` / `Tests 2892 passed` (26.34s), `4 passed (1.3s)` engine browser tests and `9 passed (4.8s)` live Blazor interop tests with the served engine asset at `389325` chars `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` identical to the bundle built in the run. Every measure is identical to run 164, which is the expected signature of a commit that changes no source and no test. That transcription head is itself green: **Linux CI run 166 (`50909015374`)**, attempt 1, on two `ubuntu-24.04` jobs — engine job `157148590596` (21:58:32Z–22:00:04Z) and host job `157149571038` (22:00:06Z–22:07:54Z) — with `Upload browser failure diagnostics` the only step that did not run and every measure identical to runs 164 and 165.

---

## 13. Final evidence reconciliation (WE-M1.4-A4, reviewed head `c21a5e72995c5f133c3a0a0531ebc86c6db32f32`)

The PL / Architecture review accepted **C02** and **C03** and confirmed **product-owner functional acceptance**:
all six manual acceptance scenarios passed. The remaining request was **documentation and evidence reconciliation
only** — **no production implementation change is authorized or required**, and none was made. The only non-document
files added by this step live under `verification/WE-M1.4-A4/`, which no build or test lane references. The reviewed head is itself green on **Linux CI run 166 (`50909015374`)** — engine job `157148590596` (21:58:32Z–22:00:04Z) and host job `157149571038` (22:00:06Z–22:07:54Z), both `ubuntu-24.04`, attempt 1 — with every measure identical to runs 164 and 165.

### 13.1 The C01 transcription error, and its correction

The §12.1 "Exported text" row dropped the content of the untouched neighbour paragraph: it showed
`{"id":"pZ","type":"paragraph","content":[]}` where the actual artifact carries
`{"id":"pZ","type":"paragraph","content":[{"type":"text","text":"untouched neighbour"}]}`. The row is corrected in
place to the artifact's exact bytes. Two secondary inaccuracies in the same section were corrected with it:

| Claim | Correction |
|---|---|
| `pZ` is an empty paragraph in the exported document | It carries the run `untouched neighbour` with no marks — the control that the transaction did not touch the neighbour |
| The transaction is `{ kind: 'setMarks', target: { container: 'p1', offset: 0, length: 18 }, marks: [ { type: 'color', value: '#ff0000' }, … ] }` | The command carries a `selection` of `anchor`/`focus` points (`offset: 0` and `offset: 19`, both `affinity: 'downstream'`, both on the `findById` address of `p1`) and mark **payloads** `{ type: 'color', value: { kind: 'hex', hex: 'ff0000', theme: '', tint: 1 } }` / `{ type: 'highlight', value: { kind: 'hex', hex: 'ffff00', theme: '', tint: 1 } }` |
| The base document is "a one-run document" | It is a two-paragraph flow document: `p1` = `The quick brown fox`, `pZ` = `untouched neighbour` |
| `DocumentPlatform-a4-reexport.json` | The file is `documentplatform-a4-reexport.json` (lower-case `d`) |

The recorded **byte counts and digests were already correct** — see §13.2.

### 13.2 Artifact preservation, and byte/digest confirmation

The actual exported DJSON, DocumentPlatform's canonical re-export, and both harnesses are now preserved in the
repository under **`verification/WE-M1.4-A4/`** (see `verification/WE-M1.4-A4/README.md` for the reproduction
procedure). The location is verification-only by construction: it is outside `WebEditor/`, so the SDK-style
`WebEditor/WebEditor.csproj` default compile globs cannot pick up the C# harness, and it is referenced by no
solution, package manifest, test configuration or workflow. `.gitattributes` pins `verification/** text eol=lf`
so the digests below hold on any checkout.

| Artifact | Bytes | SHA-256 | Status |
|---|---|---|---|
| `verification/WE-M1.4-A4/webeditor-a4-export.json` | `379` | `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf` | **matches** the §12.1 record exactly |
| `verification/WE-M1.4-A4/documentplatform-a4-reexport.json` | `413` | `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697` | **matches** the §12.1 record exactly |
| Engine bundle `WebEditor/wwwroot/js/engine/index.mjs` | `389 325` | `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` | unchanged |

The original artifacts were still available, so the recorded identities were confirmed directly; the harnesses were
**also re-run** anyway, from the committed copies, so the evidence is reproducible rather than merely archived.

### 13.3 Re-run of the C01 harnesses at this head

```
$ node verification/WE-M1.4-A4/export-from-webeditor.mjs
engine identity: "@marbletree/webeditor-engine" "2.0.0"
engine bundle: <repo>/WebEditor/wwwroot/js/engine/index.mjs
transaction: status=applied commandsApplied=1 diagnostics=[]
export bytes=379 characters=379
export sha256: b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf
engine readback: accepted=true classification=accepted diagnostics=[] byteStable=true

$ dotnet run --project verification/WE-M1.4-A4/interop/InteropA4.csproj `
    "-p:DocumentPlatformA4Dir=<DocumentPlatform checkout>" -- verification/WE-M1.4-A4/webeditor-a4-export.json
input bytes      : 379
input sha256     : b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf
read accepted    : True      read classification: accepted
read p1[0] marks=[color value=hex:ff0000::1, highlight value=hex:ffff00::1]
read pZ[0] text="untouched neighbour" marks=[]
read colour hex  : [ff0000]  read highlight hex: [ffff00]
write written    : True      bytes: 413
reexport sha256  : 8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697
roundtrip accepted: True classification: accepted diagnostics: 0
roundtrip byte-stable: True
RESULT: PASS - the WebEditor-authored colour pair is accepted, preserved and byte-stable under the accepted A4 contract

$ node verification/WE-M1.4-A4/read-back-in-webeditor.mjs
webeditor read of the DocumentPlatform re-export: accepted=true classification=accepted
diagnostics: []
webeditor re-serialize ok=true bytes=393
run: text|The quick brown fox|color/hex:ff0000::1,highlight/hex:ffff00::1
```

Every value reproduces the §12.1 record: acceptance with **zero diagnostics**, both marks, the exact
`#ff0000` / `#ffff00` values, intra-implementation byte stability on both sides, and the honest cross-implementation
asymmetry (`393` vs `413` bytes) that §12.1 already declines to claim as byte identity. The DocumentPlatform
checkout used for the run is at the accepted implementation revision `c7fbb991b8acfafd642e355a09ce659c658a4041`
and is clean; **no DocumentPlatform production code was modified and no dependency was added**.

### 13.4 Product-owner functional acceptance

The product owner reports **all six manual acceptance scenarios passing**. Product-owner functional acceptance of
WE-M1.4-A4 is therefore **confirmed**, and this replaces the pending record in §11, §12.3, `WE-FUNCTIONAL-PARITY.md`,
`ROADMAP.md`, `WE-TECHNICAL-DEBT.md`, `migration-log-v2.md`, `WE-M1.4-P-VerificationPlan.md` and the directive's
closure addendum.

**Honest scope of this record.** The six scenarios are the product owner's own manual acceptance list; **the
repository does not hold that list verbatim**, and this record does not invent one. What the repository does hold
is the automated counterpart: the 5 A4 Playground cases in `EditorEngine/e2e/playground/editing.spec.ts` (green on
Chromium and Firefox) and the §7.2 verification matrix, whose rows requiring a human operating the editor are
apply-then-colour / colour-then-highlight, replace one property while the other is unchanged, remove one property,
partial and mixed-format selections, imported yellow foreground rendering as **text** colour rather than a background,
and save/reload preservation. The product owner's confirmation covers the actual editor behavior those rows describe.

### 13.5 What this step did **not** do

No production source, test, schema, fixture, palette, transaction, validator or renderer file was changed. No
DocumentPlatform code was touched. No additional corrective milestone was opened. **WE-M1.4-P.4.3 was not advanced**
and the coordinated Amendment A4 closure is still **not claimed** — the directive states no additional corrective
milestone is required, but formal architectural acceptance remains a PL determination. *(Superseded by §14: that
determination has since been made, and both WE-M1.4-A4 and the coordinated Amendment A4 workstream are accepted and
closed. The statement above is preserved as the record of what this step claimed at the time.)*

### 13.6 CI evidence at the reconciliation head

The reconciliation commit `1ffbedb6768d44271a77de8a60a8bffd1430a054` is green on **Linux CI run 167
(`50930352740`)**: engine job `157220865346` (`23:58:22Z`–`00:00:14Z`) and host job `157221868514`
(`00:00:17Z`–`00:09:28Z`), both `ubuntu-24.04`, attempt 1, with `Upload browser failure diagnostics` the only step
that did not run (no browser failure artifacts were produced).

| Lane | Recorded measures |
|---|---|
| engine | `upstream: MarbleTree/DocumentPlatform@c7fbb991b8acfafd642e355a09ce659c658a4041`, `corpus: djson-v2-m2 \| spec: djson-r0.4 \| profile: m1-flow`, `files recorded: 61 \| files present: 61`, `accept fixtures: 23`, `refuse fixtures: 37`, `provenance verified: every committed fixture matches its recorded upstream SHA-256`; `Test Files 114 passed`, `Tests 2892 passed` (42.64 s); 4 engine browser tests; 9 live Blazor interop tests; engine asset served at `389 325` chars `fb1c5ba4…` identical to the bundle built this run, verification harness `14 202` chars `a380dd9f…` identical to the asset on disk |
| host | `Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130, Duration: 10 s - WebEditor.Tests.dll (net10.0)`; Playground browser integration tests `219 passed (6.6m)` after printing the served identity of the browser layer (`231 225` chars `431596372f7c7eb8…`) and the Playground runtime (`52 766` chars `03e56ec5…`), each identical to the artifact on disk; default-production isolation with the five development paths HTTP 404, `/js/engine/index.mjs` HTTP 200 and `the engine asset is published unchanged: 389325 bytes sha256 fb1c5ba4…` |

Against runs 164 (`50899982079`), 165 (`50903306326`) and 166 (`50909015374`) the only movement is wall-clock:
every count, both job step lists and all three served artifact identities are identical. That is the expected
signature of a step that adds verification-only files and documentation and changes no production source, test,
schema or fixture — and it confirms the claim in §13.2 that `verification/WE-M1.4-A4/` is referenced by no lane,
since neither job gained or lost a step and the engine bundle digest is unchanged.

Firefox remains outside the CI lanes; it was reproduced locally at the closure head as **219 run: 202 passed /
11 failed / 6 skipped** with the inherited `editing.spec.ts` failure set and all 5 A4 cases green, and that inherited
limitation is reported separately from the new evidence rather than folded into it.

The transcription of this record is itself a documentation-only commit, `57596e7f088dd8c4c7d08d8765fac44100aa3134`,
and it is **also green**: Linux CI run 168 (`50935094199`) — engine job `157236912857` (`00:27:12Z`–`00:28:29Z`) and
host job `157237640255` (`00:28:31Z`–`00:37:13Z`), both `ubuntu-24.04`, attempt 1, with `Upload browser failure
diagnostics` the only step that did not run. Both jobs run the identical step list as run 167 and every lane measure
is unchanged; the engine job's shorter wall-clock is dependency-cache warmth, not a difference in what ran. This is
the **terminal CI record** for WE-M1.4-A4: a run is always recorded one commit behind itself, so the run of the commit
that adds this sentence is confirmed green out-of-band rather than transcribed as a further entry, following the
precedent that a record does not start an endless transcription sequence.

---

## 14. Formal acceptance (PL / Architecture)

**Reviewed head:** `a771b40942373f0eedbeeac2ea249d737fc56e63`. **Verified Linux CI:** run **170 (`50941503995`)** —
`success`, attempt 1, on two `ubuntu-24.04` jobs, engine `157258463939` (`01:06:56Z`–`01:08:30Z`) and host
`157259330459` (`01:08:33Z`–`01:17:06Z`), with `Upload browser failure diagnostics` the only step that did not run.

**Disposition recorded by the review.** **WE-M1.4-A4 and its verification closure are formally accepted and closed**, and
the **coordinated DocumentPlatform–WebEditor Amendment A4 workstream is formally closed**. All implementation and
verification findings are resolved. **No production code, test or contract change is authorized by this acceptance, and
none was made** — this step is documentation only.

| Acceptance condition | Evidence in this repository |
|---|---|
| All implementation and verification findings resolved | WP1–WP5 (§§2–6), the closure items C01–C03 (§12) and the reconciliation items 1–5 (§13) are each recorded as delivered against the reviewed heads `5a89642a…` and `c21a5e72…`. The closure's three corrected claims, the reconciliation's transcription defect and the transcription defect found in this step are all closed against evidence; **no finding remains open** |
| Both committed interoperability artifacts independently parsed and hash-verified | `verification/WE-M1.4-A4/webeditor-a4-export.json` **379** bytes `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf` and `verification/WE-M1.4-A4/documentplatform-a4-reexport.json` **413** bytes `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697`. Both parse as valid JSON with `schema=djson`, `version=2`, `layoutMode=flow`, `features=["styles","sections"]` and blocks `p1,pZ`; in **both** artifacts the formatted run carries `color="#ff0000"` and `highlight="#ffff00"` and the neighbour run carries no marks. The digests match the recorded values byte for byte |
| All six product-owner manual acceptance tests passed | Recorded at §13.4 and in the directive's reconciliation addendum. **Honest scope preserved:** the six scenarios are the product owner's own list and are not reproduced verbatim here; they map to the §7.2 matrix rows that require a human operating the editor |
| The accepted DocumentPlatform A4 baseline remains unchanged | The upstream contract stays `c7fbb991b8acfafd642e355a09ce659c658a4041` (final acceptance revision `84af3e69af3a066ec1e4167cb1eb2c6bbe3bf2ee`, verified CI run `50744462184`); the harness checkout is clean at that revision, no DocumentPlatform production code was modified, and no production dependency on it was added |
| TD-72 and the inherited Firefox limitations remain open without affecting A4 acceptance | **TD-72 stays 🟠 MEDIUM and open**, every IME deferral decision is preserved and the investigation is not restarted; the inherited Firefox Playground limitation (**219 run: 202 passed / 11 failed / 6 skipped**) stays disclosed as inherited. Neither bears on A4: all **5** A4 Playground cases are green on both engines and the Firefox failures are the inherited `editing.spec.ts` set recorded at the closure head |

**Documentation correction made while recording acceptance.** The §12.1 "Exported text" row was still one character short
of the artifact: its **final closing brace** was missing, so the transcription ended `…}]}]}]` where the committed bytes
end `…}]}]}]}`. The row is corrected to the artifact's exact bytes and annotated in place. This is a documentation-only
correction — the artifact itself is unchanged, its byte count and digest are unaffected, and the harness output that
§13.3 records was produced from the unchanged bytes.

**Governance after acceptance.** WE-M1.4-A4 is **architecturally accepted and closed**, product-owner functional
acceptance is **confirmed**, and the coordinated Amendment A4 workstream is **closed**. **No further CI transcription
cycle is initiated:** the acceptance record does not require a subsequent commit merely to transcribe its own CI result,
so **run 170 (`50941503995`) is the last run recorded** in this milestone's documents. **WE-M1.4-P.4.3, WE-M1.5, WE-M1.6
and M2 remain unauthorized** — this acceptance removes the A4 precondition that gated P.4.3, but it does not itself
authorize P.4.3 or any later milestone, each of which requires its own directive. **TD-72 remains open** and no IME
development is resumed.
