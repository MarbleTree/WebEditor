# WE-M1.4-P — Implementation plan

**Status:** proposed at WE-M1.4-P.0 (2026-12-08) and **submitted for architectural review**. This plan describes work that
has **not** begun. Only WE-M1.4-P.0 is authorized; **P.1 through P.4 are not authorized** and are recorded here as
proposed scope only, as are WE-M1.5 and WE-M1.6. No production behaviour changed at P.0.
**Date:** 2026-12-08
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. Contracts this plan implements: `milestones/WE-M1.4-P-Architecture.md`,
`milestones/WE-M1.4-P-InteractionContract.md`, `milestones/WE-M1.4-P-RenderingCoverage.md`; decisions:
`adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`.

## 1. Dependencies

### 1.1 Already satisfied

| Dependency | State |
|---|---|
| Accepted WE-M1.4 transaction engine | complete, accepted and verification closed at WE-M1.4.6; head `798422015df26cf2e85c176c18494de47a239fde` |
| Public engine surface | frozen at `v2/ENGINE_API.md` revision 1.19; the session needs no addition (Architecture §3.5) |
| Position/selection contract | accepted (`adr/ADR-010`, `milestones/WE-M1.4-PositionMappingContract.md`) |
| Mapping semantics | accepted, including `mapPosition` / `mapSelection` and the `unmappable` status |
| Blazor host and interop bootstrap | present (`src/interop/bootstrap.ts`: `ping`, `registerRoot`, `registeredRootCount`, `disposeRoot`) |
| Single-module-instance proof pattern | present (`EngineInterop.razor` + `verification.mjs`) |
| Canonical validation boundary | present (`loadDocument`, `validateDocument`) |
| Test toolchain | vitest (`tests/**/*.test.ts`, `maxWorkers: 8`), Playwright engine (`e2e/engine`), Playwright Blazor (`e2e/blazor` via `tools/run-blazor-interop.mjs`) |
| CI | `.github/workflows/we-m1-toolchain.yml` with `engine` and `host` jobs |

### 1.2 Blocking decisions that must be made at review before P.1 begins

| Blocker | Source | Effect if unresolved |
|---|---|---|
| `contenteditable` posture | Architecture Q-P01 | Determines the whole InputAdapter design and the mutation-recovery surface |
| Position normalization policy | Architecture Q-P02 | Determines whether the bridge has one failure mode or two |
| Plain-text clipboard wording | Architecture Q-P03 / InteractionContract §8 | Determines whether P.3 ships paste at all |
| Packaging isolation vs TD-67 | Architecture Q-P04 | Determines whether P.1 touches `WebEditor.csproj` and publish output |
| Playground artifact form | Architecture Q-P05 | Determines Vite wiring, `.gitignore` additions and the CI asset assertion |
| `splitBlock.newId` authorship | Architecture Q-P06 | P.3 cannot ship paragraph splitting without it |
| Read-only structural projection set | Architecture Q-P08 | Determines the P.1 rendering matrix |

### 1.3 Explicitly not depended upon

No new engine API. No upstream change. No history layer (`src/history/index.ts` stays `DEFERRED`). No rendering or layout
layer in the engine (`src/rendering/index.ts`, `src/layout/index.ts` stay `DEFERRED`). No new UI framework. No new
runtime dependency in `WebEditor/EditorEngine/package.json` (`dependencies` stays empty; `devDependencies` may gain
nothing either — Playwright and vitest are already present).

## 2. Proposed module boundaries

The directive's conceptual boundaries mapped onto concrete proposed paths. Final names are subject to review.

### 2.1 Reusable browser editing infrastructure — `WebEditor/EditorEngine/browser/src/`

Built as a **second** Vite lib (`webeditor-browser`) from `browser/src/index.ts`, importing the engine as an external
module. It is separate from the frozen engine bundle so the accepted 389,556-byte production figure is untouched.

| Proposed file | Responsibility | Contract section |
|---|---|---|
| `browser/src/session.ts` | `EditorSession` — owns snapshot, generation, logical selection, dispatch path, lifecycle states | Architecture §3 |
| `browser/src/renderer.ts` | `FlowRenderer` — snapshot → DOM projection, coverage matrices, placeholders, safe construction | RenderingCoverage §2/§3/§4/§5/§7 |
| `browser/src/coverage.ts` | the coverage tables as data: block rows, inline rows, mark rows, caret-target flags | RenderingCoverage §2/§3/§4 |
| `browser/src/bridge.ts` | `DOMPositionBridge` — DOM ↔ logical position and selection, both directions | InteractionContract §5 |
| `browser/src/offsetMap.ts` | per-text-node UTF-16 ↔ code-point maps, DOM-free and unit-testable | InteractionContract B-02/B-03 |
| `browser/src/input.ts` | `InputAdapter` — browser events → intents, controlled-input policy, refusal classification | InteractionContract §3 |
| `browser/src/intents.ts` | the intent vocabulary and the intent→command table as data | InteractionContract §4 |
| `browser/src/selection.ts` | `SelectionController` — logical selection state, browser selection restoration, `selectionchange` suppression | InteractionContract §3.4, §6 |
| `browser/src/postSelection.ts` | command-specific post-transaction selection policy resolution over `mapSelection` output | InteractionContract §6 |
| `browser/src/diagnostics.ts` | `DiagnosticsCollector` — bounded ring buffer, typed refusal records, latency samples | Architecture §8 |
| `browser/src/clipboard.ts` | plain-text clipboard policy | InteractionContract §8 |
| `browser/src/uriPolicy.ts` | link scheme allow-list and anchor construction | RenderingCoverage §6 |
| `browser/src/codes.ts` | the `playground.*` refusal vocabulary | InteractionContract §10 |
| `browser/src/index.ts` | the published surface of the browser layer | — |

Hard constraints on this layer: it may import only the engine's published surface; it may not import Blazor or host code;
it may not reach around the engine's internal exports (`publishMapping`, `createIdentityMapping`, `applySteps`, record
constructors); and it must not add DOM dependencies to `WebEditor/EditorEngine/src/**`.

### 2.2 Playground presentation and inspection — `WebEditor/EditorEngine/playground/src/`

Development-only. Depends on the browser layer; nothing depends on it.

| Proposed file | Responsibility |
|---|---|
| `playground/src/host.ts` | attach the session to the page, toolbar wiring, sample loading, import/export controls |
| `playground/src/inspectorJson.ts` | canonical JSON inspector (bounded, escaped) |
| `playground/src/inspectorSelection.ts` | logical selection inspector (container, offset, affinity, direction) |
| `playground/src/inspectorTransaction.ts` | transaction result inspector (status, code, commandsApplied, budgets) |
| `playground/src/inspectorMapping.ts` | mapping summary inspector (step kinds, counts, mapping status) — summaries only, no retained history |
| `playground/src/inspectorDiagnostics.ts` | diagnostics and refusal display |
| `playground/src/perfPanel.ts` | the stage-timing panel (Architecture §12 measurement contract) |
| `playground/src/samples.ts` | built-in sample document sources |

### 2.3 Blazor host — `WebEditor/Components/`

| Proposed file | Responsibility |
|---|---|
| `Components/Pages/Playground.razor` | the dev-only route (proposed `@page "/playground"`), deliberately **not** in `NavMenu.razor` and additionally gated per §5 |
| `Components/Playground.razor` | the markup and control shell, mirroring the `EngineInterop.razor` pattern |
| `WebEditor/wwwroot/js/browser/` | published browser-layer artifact (generated, gitignored like `wwwroot/js/engine/`) |
| `WebEditor/wwwroot/js/playground/` | published playground artifact (generated, gitignored) |
| `WebEditor/wwwroot/playground/samples/` | sample documents, subject to the §5 production exclusion |
| `tools/publish-playground-to-blazor.mjs` | mirrors `tools/publish-to-blazor.mjs` for the two new artifacts |

### 2.4 Test roots

| Root | Runner | Requires config change |
|---|---|---|
| `browser/tests/**/*.test.ts` | vitest | **yes** — `vitest.config.ts` include must widen to `['tests/**/*.test.ts', 'browser/tests/**/*.test.ts']`; the `maxWorkers: 8` cap (O03) is preserved |
| `e2e/playground/**` | Playwright | **yes** — a new `playwright.playground.config.ts` with `testDir: './e2e/playground'` plus a runner mirroring `tools/run-blazor-interop.mjs` |
| `e2e/engine/**`, `e2e/blazor/**` | unchanged | no |

The existing counts must not move: 2,181 TypeScript tests across 99 files, 123 .NET tests, 53 pinned upstream fixtures,
64 canonical byte-stability tests, 68 revision-family protection tests, 77 multi-command R1 and closure tests, 24 CP0-A
counting-boundary tests, 4 Playwright engine tests, 9 live Blazor interop tests. New tests are **additive** and must be
reported as new counts, not folded into the accepted baseline figures.

## 3. Checkpoints

Each implementation checkpoint remains subject to architectural review, and **none below P.0 is authorized**.

### P.0 — Architecture and plan — **authorized, delivered at this checkpoint**

Documentation only. Deliverables: the five milestone documents, the P.0 completion report, ADR-012, `ROADMAP.md` and
`migration-log-v2.md` updates. No production behaviour change, no packaging change, no test change.

Exit gate: the documents exist, cross-reference the accepted contracts accurately, record the starting SHA
`798422015df26cf2e85c176c18494de47a239fde`, and are submitted for architectural review.

### P.1 — Foundation — **proposed, not authorized**

Scope: development host route; `EditorSession` lifecycle (initialize / replace / dispose); canonical loading and export;
`FlowRenderer` for the P.1 projection set; JSON inspector. **Initially read-only** — mutation intents are refused with
`playground.checkpointReadOnly`.

Deliverables: `session.ts`, `renderer.ts`, `coverage.ts`, `diagnostics.ts`, `inspectorJson.ts`, `host.ts`,
`Playground.razor`, the publish tool, the vitest/Playwright wiring, and the §5 isolation mechanism (if Q-P04 resolves to
include it here).

Acceptance criteria: opening any built-in sample renders without console errors; export of an unedited sample is byte-identical
to input; a refused import leaves the session document unchanged; disposal is idempotent and leaves no live listener;
the accepted engine bundle byte length is still exactly 389,556; the accepted test counts are unchanged.

Expected evidence: vitest unit tests over `coverage.ts` and the loading/replacement/disposal state machine; Playwright
assertions on the real host for load, render, export byte-stability, refused import, and disposal.

### P.2 — Selection and interaction — **proposed, not authorized**

Scope: `DOMPositionBridge`, logical selection, Unicode boundary handling, keyboard navigation, mouse selection, selection
restoration. **No mutation integration** until this boundary is reviewed.

Deliverables: `bridge.ts`, `offsetMap.ts`, `selection.ts`, `input.ts` (navigation subset), `codes.ts`.

Acceptance criteria: every caret position the projection exposes resolves to a distinct logical position and back; UTF-16
and code-point conversions round-trip exactly including surrogate pairs; grapheme-safe navigation delegates to `moveCursor`
with no bridge segmentation; empty paragraphs and zero-length runs resolve per B-05/B-06; forward, backward and collapsed
selections preserve anchor/focus; stale node, stale snapshot and stale generation are refused with the §10 codes; no
silent snapping occurs anywhere.

Expected evidence: real-browser Playwright tests that set and read the DOM selection through actual user interaction
(`page.mouse`, keyboard, drag) and assert independently specified expected logical coordinates — not calls into bridge
functions.

### P.3 — Editing integration — **proposed, not authorized**

Scope: connect all seven accepted mutation commands to supported browser interactions and toolbar controls, with the
command-specific post-transaction selection policies of InteractionContract §6. Preserve refusal behaviour and canonical
authority.

Deliverables: `intents.ts`, `postSelection.ts`, `clipboard.ts`, `uriPolicy.ts`, toolbar wiring, `splitBlock.newId` authorship.

Acceptance criteria: each of the seven commands is reachable through a real browser interaction; the adopted caret matches
§6 for each; `no-change` preserves origin snapshot identity and avoids re-projection; refusals preserve the origin snapshot
and publish the typed code with no partial edit; no coordinate from generation *g* is ever dispatched at generation > *g*;
repeated typing, deletion and re-selection keeps caret and document correct; the reentrancy guard suppresses the session's
own `selectionchange`.

Expected evidence: Playwright typing/deleting/formatting/splitting/merging scenarios with independently specified expected
canonical output, plus byte-stability assertions on export.

### P.4 — Inspection and evaluation — **proposed, not authorized**

Scope: complete transaction, mapping, diagnostics and performance inspectors; permanent browser integration regressions;
manual editing scenarios; evidence collection for WE-M1.5 **without implementing history**.

Deliverables: `inspectorTransaction.ts`, `inspectorMapping.ts`, `inspectorDiagnostics.ts`, `perfPanel.ts`, the regression
suite, the manual scenario checklist.

Acceptance criteria: inspector retention is bounded and provably so (a long editing session does not grow retained
snapshots, mappings or diagnostic payloads); the performance panel distinguishes the seven stages of Architecture §12
measurement contract; engine transaction latency is never presented as complete user-visible editing latency; measurements
record document size, shape, iteration count, environment and methodology.

Expected evidence: bounded-retention tests, Playwright-measured latency tables recorded as evidence artifacts, and the
manual scenario log.

## 4. Risks

| # | Risk | Mitigation |
|---|---|---|
| R-01 | The DOM becomes an accidental source of truth (a read-back path appears during debugging). | No DOM-reading API is exposed at all; recovery is re-projection only; a test asserts the browser layer has no function returning document content derived from the DOM. |
| R-02 | UTF-16/code-point confusion produces off-by-one carets only on surrogate-pair content, so it passes simple tests. | `offsetMap.ts` is DOM-free and unit-tested against explicit code-point tables; Playwright scenarios include astratic-plane content with independently specified coordinates. |
| R-03 | Re-render-and-restore loses the caret on every command and the developer works around it by weakening canonical authority. | Selection restoration is part of P.2 and is verified before any mutation exists in P.3; the ordering in Architecture §11 is normative. |
| R-04 | The Playground grows into a second editor engine. | The browser layer may not implement any document mutation itself; every change goes through one `applyTransaction` dispatch. A test asserts exactly one dispatch per applied intent. |
| R-05 | Playground code lands inside the accepted engine bundle and changes the 389,556-byte figure. | Separate Vite lib; CI asserts the engine bundle byte length and SHA-256 are unchanged. |
| R-06 | Widening the vitest include destabilizes the O03 memory-capped run. | `maxWorkers: 8` preserved; new tests are added incrementally per checkpoint and the run is re-measured at each. |
| R-07 | Development-only surface ships to production. | §5 isolation at artifact, asset and route level; a CI deployment check asserts the playground route and assets are absent or restricted in the publish output. |
| R-08 | Refusal-heavy behaviour makes the Playground look broken and invites unreviewed "just allow it" changes. | Every refusal carries a visible `playground.*` code; the matrix in InteractionContract §3 is the reviewed authority for what may be added. |
| R-09 | Accidental history retention through inspector closures. | Bounded ring buffers, current-only snapshot/mapping retention, and P.4 bounded-retention tests; Architecture §8 retention table is normative. |
| R-10 | `splitBlock.newId` collides with an id in a loaded document. | Session-local counter validated against the current snapshot before dispatch; tests load a document whose ids collide with the naive counter. |
| R-11 | Composition silently corrupts the projection. | Composition flag suppresses text intents; `compositionend` re-projects; a Playwright scenario drives real composition and asserts the document is unchanged. |
| R-12 | Playground work drifts into WE-M1.5 history or WE-M1.6 layout. | Scope exclusions in Architecture §13; any undo, inverse mapping or pagination code is a review violation, not an optimization. |

## 5. Development isolation mechanism (proposed, pending Q-P04)

Three levels, all required:

1. **Artifact** — the browser and playground artifacts are separate from `dist/webeditor-engine.esm.js` and are referenced by
   no production page. A CI assertion keeps the engine bundle byte length at 389,556 and its SHA-256 at
   `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.
2. **Published assets** — `wwwroot/js/browser/`, `wwwroot/js/playground/` and `wwwroot/playground/samples/` are excluded from
   (or restricted in) the production publish output. The existing `dist-verification` publish check in the `host` job is
   extended to assert their absence (or restricted status) — this is the concrete consistency requirement with **TD-67**,
   which already records a deployment-readiness requirement for the verification harness.
3. **Route** — the playground route must be gated by more than absence from `NavMenu.razor`. Candidate mechanisms (choice
   pending review): a build-time conditional-compilation symbol around the page; a separate development-only Razor library;
   or a runtime gate on an explicit development configuration that returns a refusal page otherwise.

P.0 changes none of these and does not amend the TD-67 register entry; it records the requirement so P.1 cannot quietly
repeat the `/engine-interop` pattern.

## 6. Acceptance criteria for WE-M1.4-P as a whole

| # | Criterion |
|---|---|
| A-01 | A developer can open a canonical DJSON document, see it rendered, select, type, delete, replace, split, merge, mark and unmark, and export a canonical document. |
| A-02 | The canonical snapshot remains the sole authoritative state at every point, provable by the absence of any DOM-read path. |
| A-03 | All seven accepted commands are reachable through real browser interactions with the §6 post-transaction selection policies. |
| A-04 | Every refusal is typed, visible, and attributable to either the Playground layer or the engine. |
| A-05 | No history, no undo/redo, no inverse mapping, no pending typing marks exist anywhere in the milestone. |
| A-06 | The accepted WE-M1.4 baseline is preserved exactly: engine bundle 389,556 bytes, and all accepted test counts unchanged. |
| A-07 | The Playground is isolated at artifact, asset and route level, consistently with TD-67. |
| A-08 | Reusable browser editing infrastructure is separable from Playground presentation, so WE-M1.5 can build on it without inheriting Playground UI. |
| A-09 | Performance evidence distinguishes the seven stages and never reports engine transaction latency as user-visible editing latency. |
| A-10 | Each checkpoint P.1–P.4 passes its own architectural review before the next is authorized. |

## 7. Expected verification evidence

Detailed in `milestones/WE-M1.4-P-VerificationPlan.md`. Summary of the evidence classes: real-browser Playwright scenarios
with independently specified expected outcomes; canonical byte-stability captures; refusal-atomicity captures; bounded-retention
measurements; deployment-isolation assertions on the publish output; and recorded latency tables with methodology.

## 8. Deviations from the directive's suggested naming

The directive lists `EditorSession`, `FlowRenderer`, `DOMPositionBridge`, `InputAdapter`, `SelectionController`,
`DiagnosticsCollector`, `PlaygroundHost` as conceptual boundaries. This plan keeps all seven and adds seven supporting
modules (`coverage`, `offsetMap`, `intents`, `postSelection`, `clipboard`, `uriPolicy`, `codes`) so the reviewed tables
are data rather than embedded conditionals, which makes them directly testable. This addition is a deviation and is recorded
here for review rather than assumed.
