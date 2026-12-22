# WE-M1.4-A4 — DJSON Formatting Interoperability Adoption

**Revision:** 1.0  
**Authority:** PL / Architecture  
**Authorization:** Full implementation within the defined scope  
**Status:** Authorized — §§1–12 are the directive as issued; **§13 records the verification-closure addendum from the PL review of head `5a89642a34488a9d20d24a8feac41a3cc63bedd6`**; **§14 records the final evidence reconciliation addendum from the PL review of head `c21a5e72995c5f133c3a0a0531ebc86c6db32f32`**; **§15 records the formal acceptance issued by the PL review of head `a771b40942373f0eedbeeac2ea249d737fc56e63`**

---

## 1. Background

DJSON Formatting Interoperability CP0 was architecturally accepted with mandatory implementation amendments **F-FI-01** through **F-FI-07**.

DocumentPlatform has completed **Amendment A4**, **A4-R1** and the A4-R1 closure patch. The complete DocumentPlatform delivery is architecturally accepted and Linux CI verified.

WebEditor is now authorized to adopt the amended canonical contract.

---

## 2. Authoritative baselines

### DocumentPlatform

- Repository: `MarbleTree/DocumentPlatform`
- Accepted implementation revision: `c7fbb991b8acfafd642e355a09ce659c658a4041`
- Final acceptance revision: `84af3e69af3a066ec1e4167cb1eb2c6bbe3bf2ee`
- Verified CI run: `50744462184`
- Specification revision: **r0.4.1**
- Canonical fixture count: **60**
- Accepted fixtures: **23**
- Refused fixtures: **37**

### WebEditor

- Repository: `MarbleTree/WebEditor`
- CP0 baseline: `c0fcab2c1636cfd03ed5e258a1f5e52f44036452`

### Authoritative documents

Read before implementation:

DocumentPlatform:

- `Docs/DJSON_v2_A4_WebEditor_Handoff.md`
- `Docs/DJSON_v2_r0.4_Mark_Independence_Amendment.md`
- `Docs/Document_JSON_Specification_v2_r0.4.1.md`
- `Docs/DJSON_v2_A4_Completion_Report.md`

WebEditor:

- `Docs/v2/WE-M1.4-DJSON-Formatting-Interoperability-CP0.md`
- `Docs/v2/ENGINE_API.md`
- `Docs/v2/milestones/WE-M1.4-TransactionContract.md`
- `Docs/v2/milestones/WE-M1.4-P-InteractionContract.md`
- `Docs/v2/milestones/WE-M1.4-P-VerificationPlan.md`

The accepted DocumentPlatform handoff **supersedes the original CP0 proposal** wherever implementation details differ.

---

## 3. Objective

Enable simultaneous foreground colour and background highlight on the same canonical text run.

These properties must be independent for:

- Application.
- Replacement.
- Removal.
- Rendering.
- Text and structural editing.
- Canonical serialization.
- Save and reload.

---

## 4. WP1 — Authoritative contract adoption

### 4.1 Specification

Adopt DJSON **r0.4.1** and Amendment **A4**. Preserve the historical r0.4 specification.

The following remain unchanged:

- `schema: "djson"`
- `version: 2`
- the M1 flow profile
- Schema identifier `urn:djson:schema:v2:r0.4:profile:m1-flow`
- JSON schema shape and contents.

Do not introduce a new wire-format version.

### 4.2 Fixture provenance

Re-pin `EditorEngine/fixtures/upstream/` to the accepted DocumentPlatform implementation revision.

Expected authoritative manifest Git blob: `9a82a76721a9c70e85313dc56dc2a483eb97182a`.

Import all **60** canonical fixtures and the manifest, producing **61** pinned files. Verify every upstream file against its authoritative Git blob content and digest.

The **53** inherited fixtures and their expectations remain unchanged. Do not independently modify fixture contents or expected outcomes.

Distinguish the normative specification revision **r0.4.1** from the fixture manifest's unchanged schema designation **djson-r0.4**.

### 4.3 Validator synchronization

In `EditorEngine/src/validation/validator.ts`, remove **only** the warning emitted for simultaneous `color` and `highlight` marks.

Re-pinning fixtures is not sufficient to synchronize the validator. The semantic source change must be implemented and verified explicitly.

Preserve:

- Subscript/superscript conflict errors.
- Duplicate mark detection.
- Mark payload validation.
- Unknown mark preservation.
- Extension-name validation.
- All unrelated diagnostics.

The new upstream fixture `refuse-mark-highlight-payload-invalid` expects `validation.colorInvalid` and `schemaValid: false`. Adopt the actual fixture expectation, not the earlier CP0 proposal wording.

---

## 5. WP2 — Canonical transaction interoperability

### 5.1 Protection predicate

Update `EditorEngine/src/transactions/protection.ts`. Remove **only** the colour/highlight conflict clause from `markSetSemanticallySafe()`.

Preserve existing protection for opaque content, unknown marks, unknown and extension carriers, extension marks, revision-family content and all other protected content.

This amendment does not authorize modifying previously protected runs.

### 5.2 Mark transaction semantics

Review `EditorEngine/src/transactions/markMutation.ts` and its dependent transaction paths.

Required behaviour:

- Applying colour preserves existing highlight.
- Applying highlight preserves existing colour.
- Replacing colour preserves highlight.
- Replacing highlight preserves colour.
- Clearing colour leaves highlight unchanged.
- Clearing highlight leaves colour unchanged.
- Clear Formatting retains its existing authorized removal scope.

Correct obsolete source comments and documentation that describe the colour pair as prohibited.

Preserve diagnostic inheritance, transaction atomicity, resource accounting, position mapping and selection ownership.

### 5.3 Text and structural editing

Verify combined-mark runs can participate normally in text insertion, text deletion, selection replacement, partial-run formatting, run splitting, compatible run merging, and paragraph splitting and merging.

Preserve the existing formatting-inheritance rules.

No new pending-mark, undo/redo or clipboard capability is authorized.

---

## 6. WP3 — Browser rendering and formatting interaction

### 6.1 Independent rendering

A run containing both marks must simultaneously render foreground colour and background highlight. Neither mark may overwrite, suppress or substitute the other.

### 6.2 Yellow foreground correction

Correct `EditorEngine/browser/src/coverage.ts` and `renderer.ts`. The existing foreground token mapping incorrectly associates `ffff00` with `we-highlightYellow`.

Create an independent foreground token `we-colorYellow { color: #ffff00 }`. Preserve `we-highlightYellow` for background highlighting. Verify imported DJSON containing yellow foreground colour, even though this value is not exposed in the foreground toolbar palette.

### 6.3 Palette policy

Keep the existing foreground and highlight palettes unchanged. Do not restrict canonical validation to the WebEditor authoring palettes.

Unsupported renderer colour representations must remain preserved in canonical DJSON, use the existing deferred or unmapped rendering mechanism, report the presentation limitation explicitly, never silently substitute another colour, and never prevent the independently supported foreground or highlight property from rendering.

Do not introduce arbitrary authored CSS.

### 6.4 Formatting interaction

Use the existing production-capable shared browser formatting implementation. Do not introduce Playground-only formatting logic. Preserve command-target capture, selection validation, focus ownership and transaction dispatch.

---

## 7. WP4 — Verification

### 7.1 Canonical validation

Verify all **60** upstream fixtures. Demonstrate that colour alone is accepted, highlight alone is accepted, both marks together are accepted with zero diagnostics, duplicate marks remain refused, the subscript/superscript conflict remains refused even when both colour marks are present, and invalid highlight values remain refused.

### 7.2 Formatting verification matrix

| Case | Expected result |
|---|---|
| Apply red, then yellow highlight | Red text on yellow background |
| Apply highlight, then foreground colour | Both marks present |
| Replace red with blue | Highlight unchanged |
| Replace yellow highlight with green | Foreground unchanged |
| Remove foreground colour | Highlight unchanged |
| Remove highlight | Foreground unchanged |
| Apply to partial selection | Correct run boundaries |
| Apply to mixed-format selection | Correct independent per-run results |
| Merge adjacent runs with identical marks | Compatible runs merge under existing rules |
| Merge runs with different foreground or highlight values | Distinct formatting preserved |
| Imported yellow foreground | Actual yellow text, not yellow background |
| Identical foreground and highlight values | Both properties represented |
| Unsupported foreground with supported highlight | Highlight renders; foreground limitation reported |
| Supported foreground with unsupported highlight | Foreground renders; highlight limitation reported |
| Protected content | Existing refusal behaviour preserved |
| Save and reload | Both canonical marks preserved |
| Export to DocumentPlatform | Accepted against upstream A4 contract |

Browser assertions must compare **exact** expected computed foreground and background values independently. Merely asserting that the two values differ is insufficient.

### 7.3 Regression test migration

Identify existing tests that enforce the superseded colour/highlight warning or protection restriction. Replace obsolete refusal expectations with positive A4 behaviour tests where appropriate. Record each intentional test expectation change and its authority. Do not remove unrelated safety assertions from those tests.

### 7.4 Inherited verification baseline

Preserve the accepted regression scope:

- **2 846** TypeScript unit tests across **113** files.
- **130** .NET tests.
- **4** engine browser tests.
- **9** live Blazor integration tests.
- **214** Chromium Playground tests.
- All inherited canonical fixtures, expanded from **53** to **60**.

Reproduce the appropriate Chromium and Firefox verification coverage. Report inherited browser limitations separately from new failures. Re-run default-production isolation and served-artifact identity verification.

---

## 8. WP5 — Governance and documentation

Record the formal CP0 architectural acceptance and its mandatory amendments, the adoption of the accepted DocumentPlatform Amendment A4 revision, updated canonical fixture provenance, revised validation and transaction semantics, updated rendering coverage, and revised functional parity and technical debt dispositions.

Reconcile affected documentation, including `ROADMAP.md`, `migration-log-v2.md`, `ENGINE_API.md`, `WE-FUNCTIONAL-PARITY.md`, `WE-TECHNICAL-DEBT.md`, the TransactionContract, InteractionContract and VerificationPlan, and relevant ADRs.

Historical acceptance records remain intact, with supersession annotations where necessary.

Do not claim the coordinated Amendment A4 acceptance until PL review.

---

## 9. IME deferral reconciliation

Carry forward **TD-72**. Correct the historical wording to state:

> Product-owner native Korean IME verification was attempted and failed. Native IME reliability remains deferred by product-owner decision.

Preserve existing R1 and R2 corrections. Preserve R3 diagnostic evidence and prototypes in an isolated archival branch or other committed archive outside the production build. Do not resume IME development or change the composition architecture.

---

## 10. Explicit exclusions

The following are not authorized:

- DocumentPlatform implementation changes.
- Additional DJSON specification amendments.
- New JSON schema or wire-format changes.
- Expanded colour palettes or custom colour pickers.
- Arbitrary CSS support.
- Native IME corrections.
- Keyboard navigation changes.
- Undo/redo.
- Pending marks.
- Rich clipboard.
- Production v1 editor changes.
- WE-M1.4-P.4.3.
- WE-M1.5 or subsequent milestones.

---

## 11. Required deliverables

1. WE-M1.4-A4 implementation directive of record.
2. Updated upstream specification and fixture provenance.
3. Canonical validator and transaction implementation.
4. Browser rendering correction.
5. Regression test inventory and results.
6. Canonical readback and round-trip evidence.
7. Documentation reconciliation.
8. `WE-M1.4-A4-Completion.md`.
9. Committed and pushed implementation.
10. Successful Linux CI evidence.

---

## 12. Acceptance gate

Implementation completion requires all authorized work packages and verification requirements to be satisfied.

Product-owner functional verification must demonstrate that foreground colour and highlight can be applied independently to the same text selection in WebEditor.

Architectural acceptance and coordinated Amendment A4 closure remain reserved for PL review.

Do not advance to WE-M1.4-P.4.3 until formal acceptance is issued. *(§15 records that the formal acceptance has since been issued; P.4.3 remains unauthorized, as §15 states.)*

---

## 13. Verification closure addendum (PL / Architecture)

**Reviewed head:** `5a89642a34488a9d20d24a8feac41a3cc63bedd6`. **Disposition recorded by the review:** implementation architecture accepted; final acceptance pending verification closure. **No production architecture change is requested**, and none was made — the only source change in the closure is the test file `EditorEngine/tests/m14-a4-formatting-matrix.test.ts`.

| Item | Requirement | Status |
|---|---|---|
| **C01** | Produce canonical DJSON through an actual WebEditor formatting transaction containing both foreground colour and highlight, and validate it with DocumentPlatform's accepted A4 canonical reader at implementation revision `c7fbb991b8acfafd642e355a09ce659c658a4041`; verify acceptance, both marks preserved, exact values preserved, no colour/highlight conflict diagnostic, and canonical read/write round-trip preservation, with reproducible commands, input identity and results recorded. Do not modify DocumentPlatform production code or add a production dependency. | **Delivered.** The WebEditor side drives the published production engine bundle; the DocumentPlatform side is a scratch console project outside this repository. Export **379** bytes `b62bc44f…`; reader `Accepted: True`, `Classification: accepted`, **`Diagnostics: []`**; marks `hex:ff0000::1` and `hex:ffff00::1`; canonical writer **413** bytes `8c4bd736…`, re-read accepted and byte-stable; reverse direction also accepted with zero diagnostics. Byte identity is claimed **within** an implementation only, because the two canonical writers differ on empty-optional emission. Evidence in `WE-M1.4-A4-Completion.md` §12.1 and VerificationPlan §24.6. *(Amended by §14: the exported document, the canonical re-export and both harnesses are now preserved in this repository under `verification/WE-M1.4-A4/`, and the exported-JSON transcription in §12.1 is corrected against the artifact.)* |
| **C02** | Add or strengthen tests for merging compatible adjacent runs with identical colour and highlight marks, preserving distinct runs when either property differs, removing one mark from an actual combined-mark run, splitting a combined-mark run at an interior position, paragraph merging with combined-mark runs, and transaction-authored canonical byte stability after read/write — asserting both mark values, text boundaries, unrelated metadata and existing protection guarantees. Correct completion-report claims to match the evidence actually produced. | **Delivered.** **10** cases added (**30 → 40** in the matrix file, **2 882 → 2 892** unit tests in the same **114** files). Three claims corrected against evidence: the Firefox run size (**213 → 219**), the R3 archive inventory, and the product-owner functional claim; the §7.2 matrix count moves **30 → 40** |
| **C03** | Record product-owner functional acceptance as pending until the product owner confirms the actual editor behavior; reconcile the R3 archival inventory including `session-probe.mjs` without restarting the IME investigation; preserve TD-72 and all existing IME deferral decisions. | **Delivered.** Product-owner functional acceptance is recorded as **pending** in `WE-M1.4-A4-Completion.md` §11, `migration-log-v2.md`, `ROADMAP.md` and `WE-TECHNICAL-DEBT.md` §46. The archive branch `archive/WE-M1.4-P.4.2b-R3-ime-prototype` (`c92e3d8`) carries **13** paths including the modified `browser/src/index.ts`; **`session-probe.mjs` was never tracked in any revision and is not on disk**, so it is unrecoverable and its loss is recorded. **TD-72 remains 🟠 MEDIUM and open**, the R1 and R2 corrections and the corrected IME wording are preserved, and the investigation is not restarted |

**Delivery.** Targeted and inherited gates re-run at the closure head (strict typecheck exit 0; provenance 61 pinned files, 23 accept / 37 refuse; **114** files / **2 892** unit tests; **130** .NET tests; **4** engine browser tests; **9** live Blazor integration tests; **219** Chromium Playground cases; default-production isolation and served-artifact identity green with the engine asset unchanged at `389 325` bytes `fb1c5ba4…`; Firefox **219 run: 202 passed / 11 failed / 6 skipped** with the inherited failure set and all 5 A4 cases green), then committed as `a744314a104f2e3b8a6f1734b18f8098aa6366e9`, pushed, and verified by Linux CI run 164 (`50899982079`) — green on both lanes, engine job `157117677376` and host job `157118895415`, with the only movement against run 163 being **+10 unit tests**. The transcription of that evidence is a documentation-only commit `edb80605a9c5622cff024da34462d2c34592f683`, itself green on Linux CI run 165 (`50903306326`) with engine job `157129069090` and host job `157129884516` and every measure identical to run 164. The reconciliation commit `1ffbedb6768d44271a77de8a60a8bffd1430a054` is itself green on Linux CI run 167 (`50930352740`) — engine job `157220865346`, host job `157221868514` — with every measure identical to runs 164, 165 and 166, and the transcription of that record green on run 168 (`50935094199`) at head `57596e7f088dd8c4c7d08d8765fac44100aa3134` with identical measures.

**Still not claimed.** Product-owner functional acceptance, the architectural acceptance of WE-M1.4-A4 and the coordinated Amendment A4 closure. **WE-M1.4-P.4.3 must not be advanced independently.** *(Superseded in part by §14: product-owner functional acceptance is now confirmed; the architectural acceptance of WE-M1.4-A4 and the coordinated Amendment A4 closure remain unclaimed and reserved for PL review.)*

---

## 14. Final evidence reconciliation addendum (PL / Architecture)

**Reviewed head:** `c21a5e72995c5f133c3a0a0531ebc86c6db32f32`. **Disposition recorded by the review:** **C02 and C03 are accepted; product-owner functional acceptance is confirmed — all six manual acceptance tests passed.** **No production implementation change is authorized or required**, and none was made; **no additional corrective milestone is required**.

| Item | Requirement | Status |
|---|---|---|
| 1 | Correct the C01 exported JSON transcription in `WE-M1.4-A4-Completion.md` §12.1. | **Delivered.** The exported-text row showed the untouched neighbour paragraph as `content: []`; the artifact carries the run `untouched neighbour` with no marks. Three secondary inaccuracies in the same section are corrected with it: the recorded command shape (a `selection` of `anchor`/`focus` points at offsets 0 and 19 with `affinity: 'downstream'`, and full `ColorValue` mark payloads, not the shorthand `target`/`value` form), the description of the base document as "a one-run document" (it is a two-paragraph flow document), and the re-export filename case (`documentplatform-a4-reexport.json`) |
| 2 | Preserve the actual exported DJSON artifact and the reproducible interoperability harness in a verification-only location. | **Delivered.** `verification/WE-M1.4-A4/` holds `webeditor-a4-export.json`, `documentplatform-a4-reexport.json`, `export-from-webeditor.mjs`, `read-back-in-webeditor.mjs`, `interop/Program.cs`, `interop/InteropA4.csproj` and `README.md`. The tree is outside `WebEditor/` because `WebEditor/WebEditor.csproj` keeps default compile items enabled and would otherwise compile the C# harness into the production host; it is referenced by no solution, project, package manifest, test configuration or workflow; the DocumentPlatform checkout is supplied through the `DocumentPlatformA4Dir` MSBuild property rather than a committed path, so no dependency is added; `.gitattributes` pins `verification/** text eol=lf` |
| 3 | Confirm the recorded byte count and SHA-256 match the actual artifact. | **Confirmed.** `webeditor-a4-export.json` **379** bytes `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf`; `documentplatform-a4-reexport.json` **413** bytes `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697`; engine bundle **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`. Every recorded value matches |
| 4 | If the original artifact is unavailable, reproduce the interoperability test and record the actual output. | **Not required — the artifact was available — but the harnesses were re-run from the committed copies anyway.** Export: `status=applied commandsApplied=1 diagnostics=[]`, `bytes=379`, digest above, `byteStable=true`. DocumentPlatform reader/writer/reader: `Accepted: True`, `Classification: accepted`, zero diagnostics, `color value=hex:ff0000::1` and `highlight value=hex:ffff00::1`, `write written: True bytes: 413`, digest above, `roundtrip byte-stable: True`, **`RESULT: PASS`**. WebEditor read-back of the re-export: `accepted=true classification=accepted diagnostics=[]`, both marks intact, WebEditor re-serialization **393** bytes (the recorded cross-implementation asymmetry). The DocumentPlatform checkout used is clean at `c7fbb991b8acfafd642e355a09ce659c658a4041`; its production code is unmodified |
| 5 | Record the product owner's successful manual verification of all six acceptance scenarios. | **Recorded.** Product-owner functional acceptance of WE-M1.4-A4 is **confirmed** with all six manual acceptance scenarios passing, and the pending record is superseded in `WE-M1.4-A4-Completion.md` §§11 and 12.3, `WE-FUNCTIONAL-PARITY.md` (Manual column closed), `ROADMAP.md` 1.59, `WE-TECHNICAL-DEBT.md` §46, VerificationPlan §24.6 and this directive. **Honest scope:** the six scenarios are the product owner's own manual acceptance list and are not reproduced verbatim in this repository; the automated counterparts are the 5 A4 Playground cases and the §7.2 matrix rows that require a human operating the editor, and no list is invented on the owner's behalf |

**Delivery.** Documentation and evidence only: no production source, test, schema, fixture, palette, transaction, validator or renderer file changed, so the inherited measures stand unchanged (**114** files / **2 892** unit tests, **130** .NET tests, **4** engine browser tests, **9** live Blazor integration tests, **219** Chromium Playground cases, **61** pinned fixture files with **23** accept / **37** refuse, engine asset `389 325` bytes `fb1c5ba4…`). Strict typecheck and fixture provenance were re-run at this head; the inherited Firefox Playground limitation remains reported separately. Committed, pushed and verified by Linux CI (recorded in `WE-M1.4-A4-Completion.md` §13.6).

**Still not claimed.** The architectural acceptance of WE-M1.4-A4 and the coordinated Amendment A4 closure remain **reserved for PL review**. **WE-M1.4-P.4.3 must not be advanced independently.** *(Superseded by §15: both are now claimed, on the PL review of head `a771b40942373f0eedbeeac2ea249d737fc56e63`. P.4.3 remains unauthorized.)*

---

## 15. Formal acceptance record (PL / Architecture)

**Reviewed head:** `a771b40942373f0eedbeeac2ea249d737fc56e63`. **Verified Linux CI:** run **170 (`50941503995`)**, `success`, attempt 1, on two `ubuntu-24.04` jobs — engine `157258463939` (`01:06:56Z`–`01:08:30Z`) and host `157259330459` (`01:08:33Z`–`01:17:06Z`) — with `Upload browser failure diagnostics` the only step that did not run.

**Disposition.** **WE-M1.4-A4 and its verification closure are formally accepted and closed**, and the **coordinated DocumentPlatform–WebEditor Amendment A4 workstream is formally closed**. **No production code, test or contract change is authorized by this acceptance, and none was made.**

| Condition recorded by the review | Where it is evidenced |
|---|---|
| All implementation and verification findings are resolved | `WE-M1.4-A4-Completion.md` §§2–6 (WP1–WP5), §12 (C01–C03) and §13 (reconciliation items 1–5); the closure's corrected claims and the reconciliation's transcription correction are closed against evidence, and the one further transcription defect found at this step — the missing final closing brace in the §12.1 exported-JSON row — is corrected in the same record (§14) |
| Both committed interoperability artifacts were independently parsed and hash-verified | `verification/WE-M1.4-A4/webeditor-a4-export.json` **379** bytes `b62bc44f…` and `verification/WE-M1.4-A4/documentplatform-a4-reexport.json` **413** bytes `8c4bd736…`: both parse as valid JSON (`schema=djson`, `version=2`, `layoutMode=flow`, blocks `p1,pZ`), both carry `color="#ff0000"` and `highlight="#ffff00"` on the formatted run and no marks on the neighbour, and both digests match the recorded values |
| All six product-owner manual acceptance tests passed | `WE-M1.4-A4-Completion.md` §§13.4 and 14, and this directive §15; the owner's list is not reproduced verbatim in the repository and is mapped to the §7.2 matrix rows requiring a human |
| The accepted DocumentPlatform A4 baseline remains unchanged | Upstream contract `c7fbb991b8acfafd642e355a09ce659c658a4041` (final acceptance revision `84af3e69…`, CI `50744462184`); the harness checkout is clean at that revision, its production code is unmodified, and no production dependency was added |
| TD-72 and the inherited Firefox limitations remain open without affecting A4 acceptance | `WE-TECHNICAL-DEBT.md` §46 and `WE-M1.4-A4-Completion.md` §14: **TD-72 stays 🟠 MEDIUM and open** with every IME deferral decision preserved, and the inherited Firefox Playground limitation (**219 run: 202 passed / 11 failed / 6 skipped**) stays disclosed; all **5** A4 Playground cases are green on both engines |

**Governance after acceptance.** WE-M1.4-A4 is **accepted and closed**; product-owner functional acceptance is **confirmed**; the coordinated Amendment A4 workstream is **closed**. **No further CI transcription cycle is initiated** — the acceptance record does not require a subsequent commit merely to transcribe its own CI result, so **run 170 is the last run recorded** for this milestone. **WE-M1.4-P.4.3, WE-M1.5, WE-M1.6 and M2 remain unauthorized:** this acceptance removes the A4 precondition that gated P.4.3 but authorizes nothing in its place, and each later milestone requires its own directive. **TD-72 remains open**, the IME investigation is not restarted and the composition architecture is unchanged.
