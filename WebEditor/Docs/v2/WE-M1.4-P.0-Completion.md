# WE-M1.4-P.0 — Architecture and plan: completion report

**Revision:** 1.1 | **Date:** 2026-12-08 | **Status:** **P.0 delivered, and architecturally accepted at the P.0 review**
(see §13). Implementation completion, architectural acceptance and verification closure remain distinct: P.0 is complete as a
documentation checkpoint and its architecture is accepted **subject to the amendments the review recorded**; verification
closure is not applicable to a documentation checkpoint. **WE-M1.4-P.1 is now authorized** and is reported separately in
`WE-M1.4-P.1-Completion.md`. WE-M1.4-P.2 through WE-M1.4-P.4 remain **proposed and not authorized**; WE-M1.5 and WE-M1.6
remain unauthorized.

**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`.

## 1. Disposition and authority

WE-M1.4-P is introduced as an **intermediate milestone between WE-M1.4 and WE-M1.5**. Its authorized purpose is a
genuinely interactive, development-only document editor built on the accepted WE-M1.4 transaction engine, which
establishes potentially reusable browser rendering and interaction components, preserves the canonical DJSON architecture,
and collects evidence relevant to future history and production editing integration — without implementing WE-M1.5 or
WE-M1.6 prematurely.

At this checkpoint the authorized scope was **architecture and planning only**. No production behaviour changed, no
packaging changed, no test changed, and no engine API was added.

## 2. Repository entry gate — verified, with actual evidence

| Gate item | Requirement | Evidence |
|---|---|---|
| Latest master head | inspect | `798422015df26cf2e85c176c18494de47a239fde`, equal to `origin/master`, working tree clean |
| WE-M1.4 final architectural acceptance recorded | confirm | `ab5dca7bc14d60c094b3071a94fe1c2f912bca2c` — "docs(WE-M1.4): record the final architectural acceptance and close the milestone", documentation-only, 7 files / 140 insertions; `ROADMAP.md` line 52; `WE-M1.4.6-Completion.md` §13 |
| Documentation-only milestone closure present | confirm | HEAD `7984220` is a further documentation-only CP0 status correction; the two most recent commits touch no executable file |
| Accepted production engine unchanged | confirm | engine bundle is regenerated, not committed; 389,556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`; `WebEditor/EditorEngine/src/**` unmodified at this checkpoint |
| Pinned upstream contract unchanged | confirm | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile `urn:djson:schema:v2:r0.4:profile:m1-flow`; 53 fixtures with provenance verification available |
| Accepted verification baseline available | confirm | 2,181 TypeScript tests across 99 files; 123 .NET tests; 53 pinned upstream fixtures; 64 canonical byte-stability tests; 68 revision-family protection tests; 77 multi-command R1 and closure tests; 24 CP0-A counting-boundary tests; 4 Playwright engine tests; 9 live Blazor interop tests |
| Existing repository architecture and project governance preserved | confirm | no source, project, config, workflow or asset file modified at this checkpoint |

**P.0 starting SHA: `798422015df26cf2e85c176c18494de47a239fde`.** The reviewed engine baseline named in the directive
(`19d57748427097e38201e904cc9bc881f655cb3f`) is **not** the latest head; the difference between them is documentation-only,
as the directive anticipates. The actual starting SHA is recorded here rather than the reviewed baseline.

## 3. Deliverables

| # | Deliverable | Path | Status |
|---|---|---|---|
| 1 | Architecture | `Docs/v2/milestones/WE-M1.4-P-Architecture.md` | delivered — AD-P01…AD-P08, session lifecycle, transaction lifecycle, module responsibilities, 9 open questions |
| 2 | Interaction contract | `Docs/v2/milestones/WE-M1.4-P-InteractionContract.md` | delivered — includes the required browser-event support and refusal matrix (§3.1–§3.9), intent→command table, 18 bridge rules, command-specific post-transaction selection policies, clipboard policy, `playground.*` refusal vocabulary |
| 3 | Rendering coverage | `Docs/v2/milestones/WE-M1.4-P-RenderingCoverage.md` | delivered — positive coverage matrices over all 11 block kinds and all 11 inline kinds plus `ext:`, mark rendering matrix over all 25 mark kinds, placeholder policy, link/resource policy, safe-DOM construction policy, 7 rendering invariants |
| 4 | Implementation plan | `Docs/v2/milestones/WE-M1.4-P-ImplementationPlan.md` | delivered — dependencies, 7 blocking decisions, exact proposed module boundaries (14 browser-layer files, 8 playground files, host and test roots), checkpoints P.0–P.4, 12 risks, 10 acceptance criteria, expected evidence |
| 5 | Verification plan | `Docs/v2/milestones/WE-M1.4-P-VerificationPlan.md` | delivered — baseline preservation table, 7 method requirements, 17 scenario groups covering every item in the directive's §10, performance protocol with the 7 stages, CI wiring, manual scenarios |
| 6 | This completion report | `Docs/v2/WE-M1.4-P.0-Completion.md` | delivered |
| 7 | ADR | `Docs/v2/adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` | delivered — **ADR-012**, selected from the actual repository sequence (existing ADRs are 001–011 with no gaps) |

Governance updates required by the directive: `Docs/v2/ROADMAP.md` (1.17 → 1.18) and `Docs/v2/migration-log-v2.md`
(1.32 → 1.33). Both updated.

## 4. Decisions recorded

| Decision | Statement |
|---|---|
| AD-P01 | The engine-owned canonical DJSON snapshot remains the sole authoritative document state; the DOM is a presentation projection. Derived rendering indexes and transient interaction state are permitted; no parallel mutable model, DOM-derived canonical model or alternate engine. |
| AD-P02 | A browser-local editor session is the single interaction authority, with defined initialization, document replacement and disposal semantics. **No new public engine API is required or introduced.** |
| AD-P03 | Keystroke processing, DOM position resolution, selection updates and transaction execution stay in TypeScript. Blazor is the host. No per-keystroke .NET round trips. No React or another UI framework. |
| AD-P04 | Browser editing intents are translated into accepted engine commands under a controlled editing policy. Every event is classified supported / refused-with-typed-reason / ignored-with-recorded-reason. Composition fails safely without corrupting the document. |
| AD-P05 | A bidirectional DOM ↔ logical bridge with explicit failure, no competing grapheme segmentation, no silent snapping, and no stale coordinates. |
| AD-P06 | A limited flow-document rendering profile with a positive coverage matrix; unsupported and opaque content preserved in the snapshot behind safe placeholders; rendering support is not mutation authorization. |
| AD-P07 | Only the current owned snapshot and transient interaction state are retained. No undo/redo, inverse mapping, snapshot history or typing-grouping. Diagnostic summaries bounded. |
| AD-P08 | Development isolation at artifact, published-asset and route level; hiding navigation links is not sufficient; consistent with TD-67. |

Formalized as **ADR-012 — Browser editor session and canonical DOM projection**, status **proposed**, with six considered
alternatives recorded and rejected.

## 5. Deviations from the directive

| # | Deviation | Reason |
|---|---|---|
| D-01 | The directive's seven conceptual module boundaries are kept, but seven supporting modules are added (`coverage`, `offsetMap`, `intents`, `postSelection`, `clipboard`, `uriPolicy`, `codes`) so the reviewed matrices are data rather than embedded conditionals. | Makes the matrices directly unit-testable (VerificationPlan M-06). Recorded rather than assumed. |
| D-02 | The Playground browser infrastructure is proposed as a **second published artifact** (`webeditor-browser`) rather than an addition to the engine bundle. | The accepted 389,556-byte production bundle and the engine's DOM-free property must be preserved; `src/rendering/index.ts` and `src/layout/index.ts` are `DEFERRED` stubs pointing at WE-M1.6 and must stay stubs. |
| D-03 | The directive's "Limited plain-text clipboard support may be included after P.0 approval of its exact policy" is answered with a concrete proposed policy (InteractionContract §8, rules C-01…C-07) rather than left blank. | The policy is proposed **for approval**, not adopted; the multiline refusal follows from the canonical rule that text never contains a newline (fixture `refuse-text-newline.json`). |
| D-04 | The Playground refusal vocabulary is namespaced `playground.*` rather than reusing engine codes. | The engine's `TRANSACTION_CODE`, `MAPPING_STATUS` and selection-layer codes must not be redefined; a developer must be able to tell which layer declined an operation. |
| D-05 | The engine bundle byte length and digest are added as a **new CI assertion** rather than left as a recorded figure. | The Playground introduces a second artifact, so the accepted figure needs a guard. |

## 6. Observations

| # | Observation |
|---|---|
| O-P01 | The engine already provides the exact primitive the interaction contract needs: `mapPosition` answers `unmappable` rather than snapping. AD-P05's "do not silently snap invalid positions" rule is therefore a requirement **not to undo** existing engine behaviour, not a new behaviour to build. |
| O-P02 | The accepted `no-change` result returns the **origin snapshot identity** with `commandsApplied: 0`. The transaction lifecycle's "preserve origin snapshot identity / avoid unnecessary document reconstruction" requirement is satisfiable without any new engine concept. |
| O-P03 | Canonical text never contains a newline, and `lineBreak` is a separate inline node. This is what makes the multiline-paste refusal (C-03) a structural necessity rather than a policy preference: a multiline paste has no single accepted command representation. |
| O-P04 | `splitBlock` requires a caller-authored `newId` validated against `nodeIdShape` (1–64 characters from `[A-Za-z0-9_-.:]`, `src/transactions/structuralMutation.ts` line 329) and unused. The engine does not mint ids, so the session must — this is the origin of open question Q-P06. |
| O-P05 | The existing `/engine-interop` route is absent from `Components/Layout/NavMenu.razor` yet still published and reachable. This is the concrete evidence that "hiding navigation links" is not isolation, and it is why AD-P08 requires three levels. |
| O-P06 | The engine's four coordinate spaces (`ENGINE_API.md` §9.5) mean a public `MappingStepRecord`'s offsets are not replayable positions. Any bridge that treats step offsets as positions would reintroduce a defect the engine deliberately closed. Recorded as bridge rule B-17. |
| O-P07 | `src/rendering/index.ts`, `src/layout/index.ts` and `src/history/index.ts` are explicit `DEFERRED` stubs. The Playground renderer is therefore required to live outside the engine, which is consistent with AD-P01 and AD-P07 rather than in tension with them. |

## 7. Blockers and unresolved questions

Nine items are recorded in `milestones/WE-M1.4-P-Architecture.md` §12 (Q-P01…Q-P09) and are **not** resolved at P.0. Six
of them block P.1 or P.3 and are listed as blocking decisions in the implementation plan §1.2:

| # | Question | Blocks |
|---|---|---|
| Q-P01 | `contenteditable` posture (intercept-everything / non-editable projection with synthetic caret / narrow allow-list) | P.1 design, P.3 behaviour |
| Q-P02 | Whether any browser-position normalization is acceptable at all, or refusal is the only response | P.2 |
| Q-P03 | Exact plain-text clipboard policy wording | P.3 |
| Q-P04 | Whether P.1 changes host packaging (beginning to resolve TD-67) or packaging isolation is deferred | P.1 |
| Q-P05 | Separate published bundle vs unbundled dev serving | P.1 wiring, P.4 CI |
| Q-P06 | `splitBlock.newId` authorship scheme | P.3 |
| Q-P07 | Collapsed-selection formatting presentation under the accepted engine limitation | P.3 |
| Q-P08 | Which read-only structural projections are in the P.1 rendering profile | P.1 |
| Q-P09 | Whether the reusable browser components are a product-visible surface when the Playground is excluded | governance |

No accepted WE-M1.4 contract was amended. Corrections in this milestone are **additions**, never deletions of accepted
material.

## 8. Checkpoint authorization table

| Checkpoint | Scope | Authorization |
|---|---|---|
| **WE-M1.4-P.0** | architecture, contracts, coverage matrix, implementation plan, verification strategy, ADR | **authorized and delivered** (this report) |
| **WE-M1.4-P.1** | development host, editor session, canonical loading/export, basic flow rendering, JSON inspector — initially read-only | **proposed, not authorized** |
| **WE-M1.4-P.2** | DOM position bridge, logical selection, Unicode boundaries, keyboard navigation, mouse selection, selection restoration | **proposed, not authorized** |
| **WE-M1.4-P.3** | all seven mutation commands connected to browser interactions and toolbar controls | **proposed, not authorized** |
| **WE-M1.4-P.4** | transaction/mapping/diagnostics/performance inspectors, permanent browser regressions, manual scenarios, WE-M1.5 evidence | **proposed, not authorized** |
| **WE-M1.5** | history, undo/redo, inverse mapping, typing grouping | **not authorized** |
| **WE-M1.6** | rendering and layout layers | **not authorized** |

A later milestone is never implicitly authorized. Each implementation checkpoint remains subject to architectural review.

## 9. Exit gate for P.0

| # | Criterion | Result |
|---|---|---|
| 1 | All seven P.0 deliverables prepared under existing documentation conventions | **met** — §3 |
| 2 | ADR number selected from the actual repository sequence | **met** — ADR-012 (existing 001–011, no gaps) |
| 3 | Interaction contract includes a browser-event support and refusal matrix | **met** — §3.1–§3.9 of the interaction contract |
| 4 | Implementation plan identifies dependencies, exact proposed module boundaries, checkpoints, risks, acceptance criteria and expected verification evidence | **met** — §1, §2, §3, §4, §6, §7 of the implementation plan |
| 5 | Ambiguities and architectural alternatives recorded for review | **met** — Architecture §12, ADR-012 considered alternatives, this report §7 |
| 6 | No accepted WE-M1.4 contract silently amended | **met** — no accepted document modified except the two governance updates the directive requires |
| 7 | No production behaviour change; no P.1–P.4 work begun | **met** — documentation-only change set |
| 8 | `ROADMAP.md` and `migration-log-v2.md` updated with the authorized P.0 scope | **met** — 1.17→1.18 and 1.32→1.33 |
| 9 | Later checkpoints not marked authorized | **met** — §8 |
| 10 | P.0 documentation committed and pushed | **met** — see §10 |

## 10. Change set

Documentation only. No `.ts`, `.cs`, `.razor`, `.csproj`, `.json`, `.yml`, `.mjs`, `.html` or asset file was created or
modified.

| File | Change |
|---|---|
| `Docs/v2/milestones/WE-M1.4-P-Architecture.md` | new |
| `Docs/v2/milestones/WE-M1.4-P-InteractionContract.md` | new |
| `Docs/v2/milestones/WE-M1.4-P-RenderingCoverage.md` | new |
| `Docs/v2/milestones/WE-M1.4-P-ImplementationPlan.md` | new |
| `Docs/v2/milestones/WE-M1.4-P-VerificationPlan.md` | new |
| `Docs/v2/WE-M1.4-P.0-Completion.md` | new |
| `Docs/v2/adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` | new |
| `Docs/v2/ROADMAP.md` | revised 1.17 → 1.18 |
| `Docs/v2/migration-log-v2.md` | revised 1.32 → 1.33 (P.0 entry appended using the register's 9-field template) |

## 11. Remaining limitations

| # | Limitation |
|---|---|
| L-01 | Nothing in this milestone is implemented. The Playground does not exist; no browser can edit a document in this repository yet. |
| L-02 | The proposed module paths, artifact names and route are **proposals**. Review may rename or restructure them without changing the decisions. |
| L-03 | The isolation mechanism (Q-P04/Q-P05) is unspecified, so TD-67 is referenced but not resolved. |
| L-04 | The performance protocol is specified but no measurement exists; no latency claim is made anywhere in this milestone. |
| L-05 | The rendering coverage matrix is written against the accepted vocabularies but has not been exercised against real documents; sample documents do not yet exist. |
| L-06 | The interaction matrix enumerates `beforeinput` `inputType` values as of this writing; a future browser may add values. The `playground.inputTypeUnknown` refusal is the designed response, and the matrix will need a reviewed amendment rather than an ad-hoc allowance. |

## 12. Architectural checkpoint

WE-M1.4-P.0 is **submitted for architectural review**. The review is expected to decide Q-P01…Q-P09 (or at least the six
blocking ones), confirm or revise the module boundaries, and either authorize P.1 or record a correction. Until that
happens, WE-M1.4-P remains a documented direction with no implementation.

The distinction the governance record must keep visible: **implementation completion**, **architectural acceptance** and
**verification closure** are three separate states. P.0 has none of them for the Playground as a whole — it has only
delivered the plan that makes them reviewable.

## 13. Addendum — P.0 architectural acceptance (2026-12-08)

The architectural review has since taken place. The architect **accepted** the P.0 planning deliverables and the fundamental
architecture of ADR-012 with AD-P01 through AD-P08, resolved Q-P01 through Q-P09, and **authorized WE-M1.4-P.1**. No additional
standalone P.0 corrective milestone was required: the review's corrections were applied as **amendments F01 through F08** folded
into the existing planning documents, which is why those documents are now at revision 1.1 rather than superseded.

| Disposition | Outcome |
|---|---|
| Q-P01 | controlled `contenteditable` with an explicit supported-intent allow-list (option (c)); P.1 remains read-only |
| Q-P02 | normalization only between equivalent DOM representations of the same logical position; invalid positions rejected |
| Q-P03 | limited plain-text clipboard approved **for P.3**; no clipboard mutation integration at P.1 |
| Q-P04 | development-tooling isolation implemented **at P.1**, build/publish opt-in disabled by default; hidden navigation rejected as isolation |
| Q-P05 | separate browser-layer and Playground artifacts with the engine dependency externalized; shared engine module instance must be proven |
| Q-P06 | session-local deterministic candidate generation with collision checking through the public query surface; **deferred to P.3** |
| Q-P07 | formatting controls disabled where the engine does not authorize the selection; typed refusal as backstop; no pending typing marks |
| Q-P08 | the limited flow rendering profile approved, with mutation authorization reconciled separately per command family and container type |
| Q-P09 | browser infrastructure potentially reusable but development-only for this milestone; no permanent production-facing browser API |

The §11 limitations L-03 (unspecified isolation mechanism) and L-05 (unexercised rendering matrix) are addressed by P.1. L-02
is partially addressed: the review approved the proposed paths and names rather than renaming them. L-06 stands unchanged — the
`beforeinput` matrix remains a point-in-time enumeration requiring a reviewed amendment if browsers change. The §12 statement that
"P.0 has none of" the three governance states remains true of P.0 itself; the acceptance above is a record **about** P.0's
deliverables, made at the review that authorized P.1.
