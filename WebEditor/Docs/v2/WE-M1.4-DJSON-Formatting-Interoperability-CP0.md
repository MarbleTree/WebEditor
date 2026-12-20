# WE-M1.4-DJSON-Formatting-Interoperability — CP0 coordinated proposal

**Directive:** CP0 — DJSON formatting interoperability, revision 1.0
**Date:** 2026-12-20
**Authority:** Project Lead / Architecture
**Authorization:** contract investigation, documentation reconciliation and implementation planning **only**. This record authorizes **no** change to the normative DJSON specification, **no** change to either canonical validator, **no** change to any production implementation, and **no** new milestone. The proposal below is submitted for architectural approval; the sequence in §10 begins only when that approval is recorded.
**Repositories:** `MarbleTree/DocumentPlatform` (contract authority) and `MarbleTree/WebEditor` (consumer).
**WebEditor baseline:** `5a4847987cf15ee284c1386041cf735e57f4d108` (the WE-M1.4-P.4.2b-R2 CI transcription head).
**DocumentPlatform authority:** `main`, fixture commit `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` as pinned in `EditorEngine/fixtures/upstream/PROVENANCE.json`.

---

## 1. Objective

Enable **simultaneous foreground colour and background highlighting on the same DJSON text run**, with the two properties independent in every direction.

| Required behaviour | Where it is decided |
|---|---|
| Apply foreground colour alone | already supported |
| Apply highlight alone | already supported |
| Apply both to one run | **blocked — this is the gap** |
| Replace either property without altering the other | supported once the pair is representable |
| Remove either property without altering the other | supported once the pair is representable |
| Preserve unrelated marks and document metadata | supported (`setMarks`/`clearMarks` address kinds, not whole sets) |
| Format partial and mixed-format selections | supported once the pair is representable |
| Canonical serialization and round-trip preservation | already supported — writer and reader are mark-type agnostic |

The gap is **not** a missing capability in the model, the schema, the serializer or the renderer. It is one validator **warning** that WebEditor has promoted into an authoring prohibition.

---

## 2. The current restriction and its source

### 2.1 What the normative specification says — no conflict is declared

`Docs/Document_JSON_Specification_v2_r0.4.md` §5.2 Marks (lines 193–221) lists the two marks as separate rows:

```
| `color`     | object | `value` | Text color |
| `highlight` | object | `value` | Marker color behind text |
```

and declares mutual exclusion for exactly one pair:

```
| `subscript`, `superscript` | string |  | Mutually exclusive |
```

The §5.2 prose (line 221) states the only cross-mark constraint as: *"resolved subscript and superscript cannot both be enabled."* **The specification never declares a colour/highlight conflict, and it never states a precedence rule between them.** That absence is the root of everything below.

The two specification copies are byte-identical (SHA-256 `E5094C27FBC9D59A04409E4A8C3F693CCCEA6F365C494B505328EC0428B3FC57`, 1 070 lines in both repositories), so there is no drift to reconcile at the specification level.

### 2.2 What the JSON schema says — no constraint

`schemas/djson-v2-r0.4.m1-flow.schema.json`, `$defs.mark` (lines 424–446): a mark is a bare string or an object with a `type` and optional attributes; `value` is `$ref: #/$defs/color`. There is **no** `not`, `oneOf` or other mutual-exclusion construct. A run carrying both marks is **already schema-valid**.

### 2.3 What the two canonical validators say — a warning, in both

| Repository | File | Lines | Code | Severity | Message |
|---|---|---|---|---|---|
| DocumentPlatform | `src/DocumentPlatform.Core/Validation/MarkRules.cs` | 77–81 (inside `AddConflicts`, 69–82) | `DocumentDiagnosticCodes.MarkConflict` | **Warning** | "color and highlight both set a colour; the renderer decides which wins." |
| WebEditor | `WebEditor/EditorEngine/src/validation/validator.ts` | 1429–1431 | `CODE.markConflict` (declared 783) | `SEVERITY_WARNING` | "color and highlight both set a colour; the renderer decides which wins." |

The subscript/superscript **error** sits immediately above in both files (`MarkRules.cs` 71–75, `validator.ts` 1425–1427) and is not in question.

DocumentPlatform has **no test** for the colour/highlight warning. `tests/DocumentPlatform.Core.Tests/BlockAndInlineTests.cs` `SubscriptAndSuperscriptCannotBothApply` (370–385) is the only `MarkConflict` case in the repository. The warning is therefore untested on the authority side.

### 2.4 How a warning becomes a functional blocker in WebEditor

Three layers, each of which must be addressed:

1. **Validator warning** — `validator.ts` 1429–1431.
2. **Protection barrier** — `EditorEngine/src/transactions/protection.ts` `markSetSemanticallySafe()` (105, colour/highlight clause 110–129) returns `false` for the pair, so `protectedTextRun()` (143–145) and the shared `protectedMutationRun()` (178–180) treat such a run as **protected**: it may not be modified, split, merged, removed, inherited into inserted text, or relocated. Consumers: `structuralMutation.ts` (210, 831), `textMutation.ts` (80, 928), `markMutation.ts` (178, 464, 880, 1064, 1207).
3. **Command refusal** — `EditorEngine/src/transactions/markMutation.ts` `resultingSetFault()` (463–486) calls `markSetSemanticallySafe()` on the mark set the command *would* leave, so any `setMarks`/`clearMarks` that would create the pair is refused before the engine is reached.

The run-merge path is affected through the same predicate: `textMutation.ts` `normalizeLocalRuns()` (356) with `runMetadataEqual` (380) and the protection barrier at 371.

Recorded normatively at `Docs/v2/milestones/WE-M1.4-P-InteractionContract.md` **§24.4** (1091–1097) and as a P.3 acceptance limitation at `Docs/v2/milestones/WE-M1.4-P.3-Acceptance.md` line 153.

### 2.5 The original architectural reason

The restriction is **inherited, then promoted** — and the promotion is what made it a product gap.

- **DocumentPlatform M1.2** introduced "mark set rules (duplicate is an error, subscript+superscript an error, **color+highlight a warning**…)" — `DocumentPlatform/Docs/migration-log-v2.md` line 515. r0.4 §5.2 gives the two marks separate rows but **never says what a run carrying both should look like**. Rather than invent a precedence rule the authority did not have, M1.2 encoded the *undefined decision* as a warning whose own message admits it: "the renderer decides which wins." The warning is a placeholder for an unmade normative decision, not a semantic rule.
- **WebEditor WE-M1.4.3-CP0 amendment C02 (AD-09)** — `Docs/v2/adr/ADR-011-TransactionsAndPositionMapping.md` line 332 — then required that a successful canonical mutation must not introduce a new canonical diagnostic. Applying that rule to an inherited warning turns the warning into a **hard authoring prohibition**: `markSetSemanticallySafe()` refuses to copy a warning-bearing set, and `resultingSetFault()` refuses to create one.

So: the specification defines no conflict; the authority flagged an undefined precedence as a warning; WebEditor's diagnostic-inheritance rule converted that warning into a capability gap. **The correct fix is at the specification level** — decide the precedence question — not a relaxation at either implementation level.

### 2.6 What already works, and must not be re-done

| Concern | Current state |
|---|---|
| Canonical model | `src/DocumentPlatform.Core/Content/Mark.cs` — one `ColorValue? Value` per mark (line 30, documented as the payload for `color`, `highlight` and underline colour); `Highlight` constant at 77; both marks in `IsKnown` (103–130) and `IsPayloadValidated` (132–148). **No change.** |
| Serialization | `DocumentJsonWriteContent.cs` `WriteMarks`/`WriteMark` (616/643) write every mark generically; the reader accepts the bare-string shorthand. **Round-trip of both marks already works.** |
| Browser projection | `EditorEngine/browser/src/renderer.ts` `applyMarks()` (1310): the `color` case (1355) and `highlight` case (1370) add **independent** CSS classes to the same element — `color:#…` and `background:#…`. **No rendering change is required for the core capability.** |
| Per-kind replace/remove | `setMarks` replaces one mark record; `clearMarks` removes by kind ignoring attributes (TD-56). **Already independent per kind.** |

---

## 3. Proposed normative contract amendment

**Amendment A4 to DJSON v2 r0.4** — *mark-set colour independence*. A4 is the next free identifier in the r0.4 amendment series (A1 = G4 line-spacing presence, A2 = G8 opaque numeric-token policy, A3 = the legacy-compatibility withdrawal). The identifier is assigned by DocumentPlatform at approval; the text below is the proposal.

The amendment is **additive prose plus mapping rows**. It adds no field, no mark, no shape and no schema construct.

### 3.1 §5.2 — mark table Notes and the §5.2 prose

Table rows become:

```
| `color`     | object | `value` | Text color; independent of `highlight` |
| `highlight` | object | `value` | Marker color behind text; independent of `color` |
```

One sentence is appended to the §5.2 prose, after the existing "resolved subscript and superscript cannot both be enabled" clause:

> `color` and `highlight` set different properties — the run's text colour and the marker colour behind it — and are **independent**. A run MAY carry both; neither cancels, overrides, modifies or shadows the other, and a renderer MUST apply both where it can display them. The pair is **not** a mark-set conflict and MUST NOT be reported as one. Where a renderer or converter cannot display or represent one of the two, it MUST report the limitation under section 14 rather than treat the document as ambiguous.

### 3.2 §13.2 DOCX and §13.3 ODT mapping rows

§13.2 already maps `w:color`, `w:highlight` to the `color`, `highlight` marks (line 664). One Notes clarification is added to that row:

> `w:highlight` carries a **named** value set, not an arbitrary colour; a canonical hex with no `w:highlight` name is exported as run-level `w:shd` `w:fill` and reported `docx.highlight.shd-fill` (`normalized`).

§13.3 has **no colour row at all**. One row is added:

```
| `fo:color`, `fo:background-color` (`style:text-properties`) | marks `color`, `highlight` | Both are independent; a run may carry both |
```

### 3.3 §14.3 — recommended report codes

No new **canonical validation** code is introduced. `validation.markConflict` keeps its existing meaning for subscript/superscript. The following are added to the §14.3 recommended-code table, following the `<format>.<category>.<detail>` convention (line 834) and the §14.2 severity guidance (line 838: `preserved`/`normalized` = `info`, `lossy`/`dropped` = `warning`):

| Code | Usual outcome | Meaning |
|---|---|---|
| `docx.highlight.shd-fill` | `normalized` | A highlight colour with no `w:highlight` name is written as run-level `w:shd` `w:fill` |
| `odt.highlight.unsupported` | `dropped` | A highlight could not be written into `style:text-properties` |
| `pdf.color.unsupported` | `dropped` | A text colour could not be applied in the text-first PDF renderer |
| `pdf.highlight.unsupported` | `dropped` | A background highlight could not be applied in the text-first PDF renderer |

Whether the PDF codes are needed at all is an implementation decision inside §5.11; the specification only requires that an inability be **reported**, never silently absorbed.

### 3.4 §18 revision history

| Specification revision | Date | Changes |
|---|---|---|
| r0.4.1 | at approval | Amendment A4: `color` and `highlight` declared independent; mark-set conflict scope narrowed to `subscript`/`superscript`; ODT colour mapping row added; DOCX named-highlight note added; four recommended report codes. |

The amendment is recorded as a companion amendment record in the established format (`Docs/DJSON_v2_M2_1_4_F1_Approved_Amendment.md` style). The historical r0.4 baseline is **not** rewritten.

---

## 4. Schema and semantic validation changes

| Layer | Change |
|---|---|
| **JSON Schema** (`djson-v2-r0.4.m1-flow.schema.json`) | **None.** No mutual-exclusion construct exists to remove, and no new constraint is added. The "no unnecessary schema expansion" constraint is satisfied by making no schema change at all. |
| **DocumentPlatform semantic validation** | `MarkRules.AddConflicts` (69–82): the colour/highlight branch (77–81) is **removed**. The subscript/superscript error and the duplicate, unknown, extension-name and payload rules are unchanged. |
| **WebEditor canonical validator** | `validator.ts` 1429–1431: the same branch disappears **only by re-pinning against the amended upstream**, never by an independent edit. This is the explicit "no independent WebEditor validator relaxation" constraint, and it is a sequencing requirement rather than a style preference: the two validators are one contract with two copies. |
| **Diagnostic vocabulary** | `validation.markConflict` is retained (subscript/superscript). No code is added, renamed or retired. |

Net effect on validation outcomes: documents carrying both marks move from **accepted with one warning** to **accepted with no diagnostic**. No document that was previously refused becomes accepted, and no document that was previously accepted becomes refused.

---

## 5. DocumentPlatform implementation scope

| # | Area | File | Change |
|---|---|---|---|
| 5.1 | Amendment record | `Docs/DJSON_v2_r0.4_Mark_Independence_Amendment.md` (new) | The amendment of record, in the established companion-amendment format. |
| 5.2 | Specification | `Docs/Document_JSON_Specification_v2_r0.4.md` and the copy under `DJSON_v2_Implementation_Proposal/` | §5.2 Notes and prose, §13.2 note, §13.3 row, §14.3 codes, §18 row. Both copies stay byte-identical. |
| 5.3 | Semantic validation | `src/DocumentPlatform.Core/Validation/MarkRules.cs` | Remove the colour/highlight branch from `AddConflicts`. |
| 5.4 | Canonical model | `src/DocumentPlatform.Core/Content/Mark.cs` | **No change** — verify only. |
| 5.5 | Core tests | `tests/DocumentPlatform.Core.Tests/BlockAndInlineTests.cs` | Add `ColorAndHighlightCanBothApply` (accepted, zero diagnostics) beside the existing `SubscriptAndSuperscriptCannotBothApply` (370–385), and a case proving the subscript/superscript error still fires **on a run that also carries both colour marks**. |
| 5.6 | Fixtures | `tests/fixtures/djson-v2-m2/` + `manifest.json` | New fixtures per §8, registered with `id`, `category`, `expect.accepted`, `expect.classification`, `expect.codes`, `expect.schemaValid`. |
| 5.7 | DOCX export | `src/DocumentPlatform.Conversion/DocumentJsonToDocxConverter.cs` `BuildRunProperties` (615–671) | `color` is handled at 650; `highlight` currently falls to `default:` (663). Emit `w:highlight` for a named value, otherwise run-level `w:shd w:fill`, with the report entry from §3.2. |
| 5.8 | ODT export | `src/DocumentPlatform.Conversion/DocumentJsonToOdtConverter.cs` `CharacterStyleName` (610–692) | Both marks currently fall to `default:` (640) with `MarkUnsupported`. Emit `fo:color` and `fo:background-color` in `style:text-properties`. |
| 5.9 | ODT property model | `src/DocumentPlatform.OpenDocument.Text/OdtStyleProperties.cs` `OdtCharacterProperties` (47–…) | `Color` (`fo:color`) exists at 50; **no background-colour field exists**. Add `BackgroundColor` with round-trip read/write. |
| 5.10 | ODT import | `OdtToDocumentJsonConverter` | `fo:color` is currently read into `OdtCharacterProperties.Color` but **never mapped to a mark**. Map it to `color`, and `fo:background-color` to `highlight`. |
| 5.11 | PDF export | `src/DocumentPlatform.Conversion/DocumentJsonToPdfConverter.cs` `CreateFont` (577) | Both marks currently fall to `default:` (621) with `PdfMarkUnsupported`. Either apply the fill colour and a background rectangle, or report `pdf.color.unsupported` / `pdf.highlight.unsupported` as `dropped`. **Silent drop is not acceptable either way.** |
| 5.12 | Governance | `Docs/DJSON_v2_Technical_Debt_Register.md`, `Docs/DJSON_v2_M3_4_Conversion_Support_Matrix.md` §3, `Docs/migration-log-v2.md` | Register any edge left partial as debt; update the converter `Notes` only if a documented limitation actually changes; append a migration-log entry. |

**Regression obligation:** the accepted M3 baseline is **1 219 passing tests** (`Docs/DJSON_v2_M4_Handoff.md`). No inherited case may be removed or weakened.

---

## 6. WebEditor implementation scope

Every change below is **downstream of** the DocumentPlatform change and is sequenced after it (§10).

| # | Area | File | Change |
|---|---|---|---|
| 6.1 | Canonical validator | `EditorEngine/src/validation/validator.ts` | Re-pin the upstream copy so 1429–1431 disappears with it. **No hand edit.** |
| 6.2 | Protection predicate | `EditorEngine/src/transactions/protection.ts` `markSetSemanticallySafe()` (105, 110–129) | Drop the `hasColor`/`hasHighlight` clause. The opaque-carrier, unknown-type, extension-name and payload clauses stay exactly as they are, so `protectedTextRun()` (143–145) and `protectedMutationRun()` (178–180) keep protecting opaque, unknown, extension and revision-family content. The predicate's doc comment (95–104) must be corrected, since it names the colour/highlight pair as one of the warning-bearing conditions. |
| 6.3 | Command refusal | `EditorEngine/src/transactions/markMutation.ts` `resultingSetFault()` (463–486) | No code change is needed once 6.2 lands — the `markSetSemanticallySafe` clause simply stops firing for the pair — but the doc comment (455–462) names the pair as "the only warning the pinned mark-set rules can raise for an otherwise clean set" and must be corrected. The subscript/superscript clause (468–483) and the diagnostic-inheritance argument (1216–1227) are unchanged. |
| 6.4 | Renderer | `EditorEngine/browser/src/renderer.ts` `applyMarks()` (1310, 1355, 1370) | **No change for the core capability** — the two cases already add independent classes. One latent hazard must be closed: `coverage.ts` `COLOR_TOKENS` (131) maps `'ffff00' → 'we-highlightYellow'`, and `renderer.ts` line 351 defines `.we-highlightYellow{background:#ffff00}`. A `color: ffff00` run would therefore render a yellow **background**, not yellow text. Add a distinct `we-colorYellow{color:#ffff00}` token and point `COLOR_TOKENS['ffff00']` at it. Today the overlap is unreachable — `COLOR_PALETTE` (196) omits `ffff00` and `formatting.ts` `color()` double-guards (643–645) — but it becomes reachable the moment both marks are authorable on one run. |
| 6.5 | Palettes | `EditorEngine/browser/src/coverage.ts` | `COLOR_PALETTE` (196, 8 values) and `HIGHLIGHT_PALETTE` (208, 5 values) are **unchanged**; `COLOR_TOKENS` (131) gains the corrected yellow entry. No palette widening is authorized by this proposal. |
| 6.6 | Formatting controller | `EditorEngine/browser/src/formatting.ts` `color()` (637–659) | Behaviour unchanged. Verify that applying `color` to a selection that already has `highlight` produces one `setMarks` naming `color` only, and that `clearFormatting()` (605–628) still clears both kinds by name. |
| 6.7 | Run merging | `EditorEngine/src/transactions/textMutation.ts` `normalizeLocalRuns()` (356), `runMetadataEqual` (380) | Verify adjacent runs with equal mark sets **including the pair** now merge, and that unequal sets still do not. |
| 6.8 | Unit tests | `EditorEngine/tests/` | Positive: apply both; replace one; remove one; mixed and partial selections; unrelated marks and `x`/`unknown` carriers preserved; round-trip. Negative: duplicate kind still refused; subscript+superscript still refused **on a run that also carries the pair**; opaque/unknown/extension/revision-family protection unchanged. |
| 6.9 | Browser tests | `EditorEngine/e2e/playground/formatting.spec.ts` | Extend the existing colour (case 15) and highlight (case 16) coverage with a combined case asserting **both** CSS classes on the same element and computed `color` ≠ `background-color`. |
| 6.10 | Fixture pin | `EditorEngine/fixtures/upstream/PROVENANCE.json` | Re-pin to the new upstream commit. `PROVENANCE.json` records per-file `bytes` and `sha256` taken from upstream **git blobs**, so CRLF-normalized working trees are expected to differ from the recorded digests; the pin test must be run, not eyeballed. |
| 6.11 | Governance | `Docs/v2/milestones/WE-M1.4-P-InteractionContract.md` §24.4, `Docs/v2/milestones/WE-M1.4-P.3-Acceptance.md` line 153, `Docs/v2/WE-FUNCTIONAL-PARITY.md`, `Docs/v2/WE-TECHNICAL-DEBT.md`, `Docs/v2/ROADMAP.md`, `Docs/v2/migration-log-v2.md` | §24.4 currently states the pair "is **not representable**"; it must be amended to point at this proposal and at the approved contract once approval is recorded. The parity matrix gains the row added by this CP0. |

---

## 7. Compatibility and versioning implications

1. **Wire format is unchanged.** No new field, no new mark type, no new shape, no schema change. A document carrying both marks was always schema-valid and always round-tripped; it was only warning-bearing.
2. **Diagnostic profile changes.** `validation.markConflict` stops being emitted for the pair. Any consumer that counted that warning sees a different profile. This is a **behaviour change in a validator**, so it must be recorded in both repositories' migration logs and in the amendment record.
3. **The two canonical validators must move together.** WebEditor's `validator.ts` is a pinned copy of the upstream contract. Relaxing it independently would create two divergent canonical implementations — prohibited by the directive and by ADR-011's canonical-preservation rule. The only authorized mechanism is the `PROVENANCE.json` re-pin.
4. **AD-8 / deployment is unaffected.** `Docs/DJSON_v2_M4_Handoff.md` records that "breaking canonical payload deployment remains prohibited while WebEditor consumes legacy DJSON". This change breaks no payload and retires no shape, so it does not interact with the open AD-8 deployment blocker.
5. **Previously accepted behaviour is preserved.** Duplicate-mark error, subscript/superscript error, unknown-mark warning, extension-name warning, payload validation, opaque/unknown/extension protection, and revision-family protection are all untouched. The change is a **narrowing of one warning's scope**, not a general relaxation.
6. **Conversion fidelity moves, and must be reported.** DOCX, ODT and PDF currently lose `highlight` entirely (and ODT loses `color` on import). Making the pair authorable in the editor increases the population of documents that reach those edges, so the conversion work in §5.7–5.11 is part of this contract, not an optional follow-up.
7. **Version identifier.** The amendment is recorded as **r0.4.1** with the amendment of record alongside it; the historical r0.4 text is not rewritten. The implemented profile stays `m1-flow` and the `schemaId` stays `urn:djson:schema:v2:r0.4:profile:m1-flow` unless DocumentPlatform decides otherwise at approval — that decision is an open item (§13).

---

## 8. Shared positive and negative fixtures

Authored **only** in `DocumentPlatform/tests/fixtures/djson-v2-m2/`, registered in `manifest.json`, then re-pinned into `WebEditor/EditorEngine/fixtures/upstream/`. Upstream expectations are never edited on the consumer side. Current corpus: 53 fixtures + `manifest.json` (54 files), 19 `accept-*` / 34 `refuse-*`.

| id | category | expect |
|---|---|---|
| `accept-mark-color-highlight-both` | accept | `accepted: true`, `codes: []`, `schemaValid: true` — one run, `color` and `highlight` both in object form with distinct hex values |
| `accept-mark-color-highlight-partial-selection` | accept | two adjacent runs, one carrying both, one carrying only `color`; proves the pair is per-run and does not contaminate neighbours |
| `accept-mark-color-highlight-with-unrelated-marks` | accept | the pair plus `bold`, `link`, `styleId`, and non-empty `x`/`unknown` carriers; proves unrelated marks and metadata survive |
| `accept-mark-color-highlight-roundtrip` | accept | canonical writer emits both marks in object form; a second read yields an identical `modelHash` |
| `refuse-mark-duplicate-color` | refuse | two `color` marks → `validation.markDuplicate`; negative control proving the pair removal did not loosen duplicate detection |
| `refuse-mark-color-highlight-plus-sub-sup` | refuse | the pair **plus** `subscript` and `superscript` → `validation.markConflict` still emitted as an error; negative control proving the error path survives on a run that also carries the pair |
| `refuse-mark-highlight-payload-invalid` | refuse | `highlight` with a non-colour `value` → `validation.markPayloadInvalid`; proves payload validation still applies to each mark independently |

The manifest entries carry `id`, `category`, `expect.accepted`, `expect.classification`, `expect.codes`, `expect.schemaValid` exactly as the existing 53 entries do.

---

## 9. Conversion and round-trip verification requirements

| Path | Requirement | Assertion |
|---|---|---|
| Canonical read → write → read | Both marks preserved in object form, byte-stable across repeated round trips, `modelHash` unchanged | DocumentPlatform Core test + `accept-mark-color-highlight-roundtrip` |
| DOCX export | `color` → `w:color`; `highlight` → `w:highlight` when named, else run-level `w:shd w:fill` with `docx.highlight.shd-fill` (`normalized`, `info`) | Conversion test asserts code, severity, outcome and the produced XML |
| DOCX import | `w:color` and `w:highlight` map back to the two marks independently | Existing importer row extended; no silent merge of the two |
| ODT export | `fo:color` and `fo:background-color` in `style:text-properties`; a run may carry both | Conversion test asserts both properties on one named character style |
| ODT import | `fo:color` → `color` (currently read but unmapped), `fo:background-color` → `highlight` | Import test asserts two separate marks on one run |
| PDF export | Either both are rendered, or each inability is reported (`pdf.color.unsupported` / `pdf.highlight.unsupported`, `dropped`, `warning`) | Conversion test asserts the report; **no silent drop** |
| Markdown | `djson → markdown` is **not** a registered edge (`Docs/DJSON_v2_M3_4_Conversion_Support_Matrix.md` §§1 and 4). Nothing to implement; recorded so the gap is not mistaken for an omission | Registry authority test unchanged |
| WebEditor projection | Both classes on the same element; computed `color` and `background-color` both non-default and different; an unmapped value still falls back to `we-mark-deferred` with its `data-we-*` affordance | Playwright case per §6.9 |
| Report conventions | Every new code follows `<format>.<category>.<detail>` and the §14.2 severity guidance | Diagnostic-consistency test in the established `DJSON_v2_M3_4_Diagnostic_Consistency_Report.md` style |

---

## 10. Recommended implementation sequence

The sequence is **contract first, authority second, consumer third**. No step may be reordered.

| Phase | Owner | Work | Gate before the next phase |
|---|---|---|---|
| **P0** | this record | Investigation, register reconciliation, this proposal | Architectural approval of Amendment A4 |
| **P1** | DocumentPlatform | Amendment record + specification text (§3), §18 revision row | Amendment approved and merged; both specification copies byte-identical |
| **P2** | DocumentPlatform | `MarkRules.cs` removal, Core tests, fixtures + `manifest.json` (§8) | Full DocumentPlatform suite green against the **1 219-test** M3 baseline with no inherited case removed; new fixtures hash-verified |
| **P3** | DocumentPlatform | Conversion work §5.7–5.11 and report codes | Conversion tests assert every §9 row; converter `Notes` and the support matrix reconciled |
| **P4** | WebEditor | `PROVENANCE.json` re-pin (validator and fixtures move together) | `npm run fixtures:verify` green; validator diff shows only the upstream change |
| **P5** | WebEditor | `protection.ts` predicate, `markMutation.ts` comments, `coverage.ts` token fix, unit + e2e tests (§6.2–6.10) | Engine unit, .NET, engine-browser, live-Blazor and Playground suites green with no inherited case removed; canonical engine artifact identity recorded |
| **P6** | Both | Governance: InteractionContract §24.4, the P.3 acceptance limitation, parity matrices, debt registers, roadmaps, migration logs | Documentation reconciliation verified against the delivered state |
| **P7** | Project Lead | Architectural acceptance of the coordinated delivery | Acceptance recorded in both repositories |

---

## 11. Acceptance criteria

The workstream is accepted when **all** of the following are demonstrable:

1. **Contract.** Amendment A4 text is approved, present in both specification copies byte-identically, and listed in §18.
2. **Independence, applied.** A run accepts `color` alone, `highlight` alone, and both together, with **zero** canonical diagnostics in both validators.
3. **Independence, replaced.** Replacing `color` leaves `highlight` byte-identical, and vice versa.
4. **Independence, removed.** Removing `color` leaves `highlight` present and unchanged, and vice versa; `clearFormatting` still clears both by kind.
5. **Unrelated content preserved.** Marks outside the pair, `styleId`, `x`/`unknown` carriers, block and document metadata are unchanged by any of the above.
6. **Partial and mixed selections.** A command over a selection spanning runs with different mark sets produces the expected per-run results and correct run splitting and merging.
7. **Round-trip.** Canonical write → read → write is byte-stable with both marks; `modelHash` stable.
8. **Schema unchanged.** The JSON schema file is byte-identical before and after.
9. **No divergence.** DocumentPlatform's validator and WebEditor's `validator.ts` differ only by the mechanical TypeScript translation, proved by the re-pin.
10. **Negative controls hold.** Duplicate kinds, subscript+superscript, unknown marks, malformed extension names and invalid payloads still produce exactly their existing diagnostics — including on a run that also carries the colour pair.
11. **Protection unchanged where it should be.** Opaque, unknown, extension and revision-family content remains protected by `protectedMutationRun()`.
12. **Conversion reported, not absorbed.** Every format that cannot represent one of the two marks emits the §3.3 code with the correct outcome and severity; none drops silently.
13. **Regression baseline.** DocumentPlatform at or above **1 219** tests and WebEditor at or above its inherited counts (**2 846** TypeScript unit tests across 113 files, **130** .NET tests, **53 + new** pinned upstream fixtures, **4** engine browser tests, **9** live Blazor tests, **214** Chromium Playground cases), with no inherited case removed or weakened.
14. **No IME or keyboard-navigation change.** No file under the composition or navigation surface is touched by this workstream.

---

## 12. Constraints compliance register

| Directive constraint | How this proposal satisfies it |
|---|---|
| No independent WebEditor validator relaxation | §4 and §6.1: the WebEditor validator changes **only** by re-pinning the upstream copy at P4. |
| No divergence between the two canonical implementations | §10 sequencing: DocumentPlatform's validator and fixtures land at P2, WebEditor re-pins at P4; §11 criterion 9 proves the residual difference is mechanical translation only. |
| No unnecessary schema expansion | §4: **zero** schema change. The amendment is prose plus mapping rows. |
| No changes to IME or keyboard navigation | §11 criterion 14; the IME workstream is separately deferred (TD-72) and this workstream does not touch it. |
| No changes to unrelated formatting semantics | §5.3 and §6.2–6.3: only the colour/highlight clause is removed; duplicate, subscript/superscript, unknown, extension, payload, opaque and revision-family rules are untouched. |
| Preserve previously accepted behaviour | §7 item 5 and §11 criteria 10 and 11; the §8 negative fixtures exist precisely to prove it. |

---

## 13. Open items for architectural approval

1. **Amendment identifier and specification revision.** Whether the change is recorded as **r0.4.1** with amendment A4, or folded into a future consolidated revision. DocumentPlatform owns this decision.
2. **PDF scope.** Whether M-current must *render* both marks, or may report them as `dropped`. The specification requires only that the inability be reported; the product decision is open.
3. **ODT property model change.** Adding `OdtCharacterProperties.BackgroundColor` is a public API addition in `DocumentPlatform.OpenDocument.Text`. Whether it is additive-compatible needs review.
4. **Palette policy.** This proposal deliberately does **not** widen `COLOR_PALETTE` or `HIGHLIGHT_PALETTE`. Arbitrary custom colour remains deferred; if the product owner wants it, that is a separate decision.
5. **Whether a companion proposal record is required in `DocumentPlatform/Docs/`.** This record carries the exact normative amendment text for DocumentPlatform to apply; a companion record in `DJSON_v2_Implementation_Proposal/` may be preferred for the authority-side trail.
6. **Fixture naming.** The §8 ids follow the existing `accept-*`/`refuse-*` convention; the final names are assigned when the fixtures are authored.

---

## 14. Investigation evidence

| Probe | Result |
|---|---|
| Specification copies | SHA-256 identical across both repositories (`E5094C27…3FC57`, 1 070 lines) |
| Schema `$defs.mark` | lines 424–446, no mutual-exclusion construct |
| `MarkRules.cs` | `AddConflicts` 69–82; colour/highlight warning 77–81; subscript/superscript error 71–75 |
| `validator.ts` | `CODE.markConflict` 783; subscript/superscript error 1425–1427; colour/highlight warning 1429–1431 |
| `markSetSemanticallySafe` | `protection.ts` 105; pair clause 110–129; `protectedTextRun` 143–145; `protectedMutationRun` 178–180 |
| `resultingSetFault` | `markMutation.ts` 463–486 |
| Renderer | `applyMarks` 1310; `color` 1355; `highlight` 1370; CSS block 342–358 |
| Token overlap | `COLOR_TOKENS['ffff00'] = 'we-highlightYellow'` while `.we-highlightYellow{background:#ffff00}` — unreachable today via `COLOR_PALETTE` + `formatting.ts` 643–645, reachable once the pair is authorable |
| Conversion | DOCX `BuildRunProperties` 615–671 (`Color` 650, `default:` 663); ODT `CharacterStyleName` 610–692 (`default:` 640); PDF `CreateFont` 577 (`default:` 621); `OdtCharacterProperties` 47 with `Color` at 50 and no background field |
| Fixtures | 53 fixtures + `manifest.json`; ids `accept-*`/`refuse-*`; `expect` fields `accepted`, `classification`, `codes`, `schemaValid`; no fixture exercises colour+highlight |
| Provenance | `PROVENANCE.json` pins 54 files by git-blob `bytes`/`sha256` at upstream `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; git blob hashes match across repositories, working-tree SHA-256 differences are CRLF normalization only |
| DocumentPlatform tests | no colour/highlight test; `BlockAndInlineTests.cs` 370–385 is the only `MarkConflict` case |
| Governance | `Docs/DJSON_v2_M4_Handoff.md`: five registered edges, 1 219-test M3 baseline, TD-1…TD-11, DC-1…DC-15, AD-8 deployment blocker |
