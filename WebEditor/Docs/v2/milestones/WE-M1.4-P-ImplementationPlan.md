# WE-M1.4-P — Implementation plan

**Status:** **accepted** at WE-M1.4-P.0 architectural review (revision 1.1, 2026-12-08) with the amendment recorded in
§9. **WE-M1.4-P.1 is authorized** and is being implemented against this plan; **P.2 through P.4 remain unauthorized**, as are
WE-M1.5 and WE-M1.6. The plan is the reviewed authority for module boundaries and checkpoints; where the P.1 implementation
deviates, the deviation is recorded in §3 and in `WE-M1.4-P.1-Completion.md` rather than assumed.
**Date:** 2026-12-08
**Revision:** 1.5 (1.0 was the P.0 proposal; 1.1 records the accepted disposition and amendment; 1.2 records the P.1 implementation in §10; 1.3 records the WE-M1.4-P.1-R1 corrections in §11; 1.4 records the WE-M1.4-P.2-CP0 closure corrections and shared-module integration in §12; **1.5 records the formal acceptance of WE-M1.4-P.2c and WE-M1.4-P.2c-R1 and the four findings P.3 planning must carry in §13** — the §3 checkpoint statuses and the §12 closing status are the statuses as proposed at P.0 and at CP0 respectively, and §§10–13 supersede them in order)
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

Each implementation checkpoint remains subject to architectural review. **P.1 is authorized** by the P.0 architectural
disposition; **none below P.1 is authorized**. 

### P.0 — Architecture and plan — **authorized, delivered at this checkpoint**

Documentation only. Deliverables: the five milestone documents, the P.0 completion report, ADR-012, `ROADMAP.md` and
`migration-log-v2.md` updates. No production behaviour change, no packaging change, no test change.

Exit gate: the documents exist, cross-reference the accepted contracts accurately, record the starting SHA
`798422015df26cf2e85c176c18494de47a239fde`, and are submitted for architectural review.

### P.1 — Foundation — **authorized by the P.0 architectural disposition**

Scope: development host route; `EditorSession` lifecycle (initialize / replace / dispose); canonical loading and export;
`FlowRenderer` for the P.1 projection set; JSON inspector. **Initially read-only** — mutation intents are refused with
`playground.checkpointReadOnly`.

Deliverables: `session.ts`, `renderer.ts`, `coverage.ts`, `diagnostics.ts`, `inspectorJson.ts`, `host.ts`,
`Playground.razor`, the publish tool, the vitest/Playwright wiring, and the §5 isolation mechanism — which Q-P04 resolved to
option (a), so it **is** in P.1 scope.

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

## 5. Development isolation mechanism (resolved to option (a) by the P.0 disposition)

Three levels, all required:

1. **Artifact** — the browser and playground artifacts are separate from `dist/webeditor-engine.esm.js` and are referenced by
   no production page. A CI assertion keeps the engine bundle byte length at 389,556 and its SHA-256 at
   `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.
2. **Published assets** — `wwwroot/js/browser/`, `wwwroot/js/playground/` and `wwwroot/playground/samples/` are excluded from
   (or restricted in) the production publish output. The existing `dist-verification` publish check in the `host` job is
   extended to assert their absence (or restricted status) — this is the concrete consistency requirement with **TD-67**,
   which already records a deployment-readiness requirement for the verification harness.
3. **Route** — the playground route must be gated by more than absence from `NavMenu.razor`. Q-P04 resolved to **build-time
   conditional compilation**: the page is excluded from the `RazorComponent` item set unless an explicit opt-in property is set,
   so in a default production publication the page is not compiled, is not registered with the router, and returns the host's
   ordinary not-found response. A runtime guard is retained as defence in depth so a mis-set property cannot silently expose an
   editing surface.

P.0 changed none of these and did not amend the TD-67 register entry; it recorded the requirement so P.1 could not quietly
repeat the `/engine-interop` pattern. P.1 implements all three levels and reports the evidence against TD-67 without declaring
it resolved.

## 9. P.0 architectural disposition and normative amendment (accepted, 2026-12-08)

**F07 — presentation resources and retention.** Concrete conservative Playground allowances are fixed **before** the renderer is
written, so projection work is gated rather than measured after the fact. These are **Playground resource constraints, not new
canonical validation rules**, and they must not widen any engine limit.

| # | Allowance | Value | Enforcement point |
|---|---|---|---|
| F07.1 | **File import size before reading or parsing** | 2 MiB of encoded input | checked on the raw byte length before any decode or parse; over-limit is refused with `playground.oversizeImport` and no `Snapshot` is constructed |
| F07.2 | **Projected DOM nodes** | 20,000 nodes per projection | counted during construction; on exceed the renderer stops and the session shows a refusal affordance instead of a partial document |
| F07.3 | **Text and offset-index allocation** | 1,000,000 UTF-16 code units of projected text per projection | bounded by the same pre-projection budget pass as F07.2 |
| F07.4 | **Placeholder label size** | 64 characters, the accepted `nodeIdShape` upper bound for a kind or extension name | the label is truncated to a fixed suffix marker; the authored value is never shown in full (R-04) |
| F07.5 | **JSON inspector display** | 64 KiB of serialized text, with an explicit overflow state reported alongside it | the inspector refuses rather than truncating mid-document, so a developer cannot mistake a truncated view for the whole document. The value was reduced from the proposed 200 KiB at P.1: the display crosses the Blazor server interop boundary as JSON, where Razor escaping expands every `"` to `\u0022`, so a 200 KiB display costs roughly 360 KB of message on the wire. See §10 D-P01-06. |
| F07.6 | **Diagnostic record count** | 200 records, ring-buffered | `DiagnosticsCollector` capacity; oldest records are evicted, never accumulated |
| F07.7 | **Diagnostic payload size** | 512 characters per record payload | each record is scalar-bounded at insertion |

Oversized presentation work is **refused without silently truncating the canonical document**: the session keeps owning the
previous valid snapshot and the refusal is typed. Complete transaction results and mappings are released after their necessary
use; only bounded scalar summaries are retained. Application-level reference retention (a reachable object) is distinguished from
garbage-collection observations (an object the collector happens not to have reclaimed) — the tests assert the former through the
session's own reachable state, not through GC timing.

**F08 — performance terminology.** The interval previously described as "interaction latency" is renamed the **interaction-processing
interval**: event entry → selection restoration. It explicitly **excludes** browser paint, compositing and network, so it must never
be described as complete user-visible latency. Performance measurements are advisory evidence and are never timing-sensitive
correctness assertions. The stage breakdown in `WE-M1.4-P-VerificationPlan.md` §4 uses the renamed term.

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

## 10. P.1 implementation record (2026-12-08)

What P.1 actually built, and where it differs from this plan. Each item is a deviation offered for review, not a silent
amendment.

| # | Deviation | Reason | Effect on the plan |
|---|---|---|---|
| D-P01-01 | **The engine is injected, never imported.** `browser/src/engine.ts` declares only the `EngineModule` shape; `EditorSession` takes the engine module as a constructor argument, and the page holds its own `import` of the fingerprinted engine URL and passes that same URL to the Playground module. | The accepted verification harness already takes the engine URL as an argument (`wwwroot/js/engine-interop/verification.mjs` does `await import(engineUrl)`), so injection is the established pattern here. It also makes "do not bundle a second engine instance" true by construction: neither published artifact contains an engine import or the `@marbletree/webeditor-engine` specifier. | §2's boundaries are unchanged; the `paths` / `resolve.alias` configuration the plan assumed for a bare-specifier import was removed as dead config. |
| D-P01-02 | **The Playground artifact bundles the browser layer.** `js/playground/index.mjs` (38,505 bytes) carries its own copy of the session and renderer classes rather than importing `js/browser/index.mjs`. | Q-P05 constrains the **engine**, which is shared by injection. Duplicating the Playground's own presentation code would buy nothing. The separately published `js/browser/index.mjs` (25,560 bytes) exists and is exercised standalone by the e2e suite, so separability is still demonstrated. | A-08 is evidenced by the standalone browser artifact rather than by the Playground artifact importing it. Revisit at P.2 if the browser layer grows enough that duplication matters. |
| D-P01-03 | **Sample documents are embedded in `playground/src/samples.ts`**, not shipped as `wwwroot/playground/samples/*.json`. | The samples are development-only and already inside a development-only artifact; separate assets would add a fetch path and a second place for a sample to be wrong. | §4's "development-only sample documents" is satisfied by embedding. |
| D-P01-04 | **The route page and the panel are separate components**: `Components/Pages/Playground.razor` renders `<PlaygroundPanel />`. | A component `Components/Playground.razor` alongside the same-named page compiles both into namespace `WebEditor.Components`, and `<Playground />` then binds to the *page* class — the panel's markup silently disappears with no compile error and no runtime error. | No plan change; a naming constraint worth carrying into P.2/P.3. |
| D-P01-05 | **No `@bind` on the open-document textarea.** The browser layer reads the element (`OPEN_INPUT_ID`) itself. | The Razor compiler emits no `data-bind` for this textarea (proven by byte-scanning the built `WebEditor.dll`: the string is absent while `PlaygroundPanel` and the field name are present), and a bind would put a server round trip in front of every paste, which AD-P03 argues against anyway. | No plan change. The underlying Razor behaviour is unexplained and is listed as a remaining risk. |
| D-P01-06 | **Export is a bounded envelope plus a browser-side download.** `wePlaygroundCommand(..., "export", ...)` returns `{kind:'export', ok, bytes, chars, preview, previewChars, previewTruncated, name, downloadUrl, findings}`; the canonical text is handed to the page as a `Blob` object URL and the panel renders a download anchor. | A JS→C# return value of about 640 KB kills the Blazor server-mode WebSocket (`Server returned an error on close: Connection closed with an error.`), after which the page stops responding to commands; about 360 KB survives. The exact threshold is unknown and is deliberately not tuned against. | F07.5's allowance was reduced to 64 KiB for the same reason. New normative rule: **nothing unbounded may be returned from JS to C#.** |
| D-P01-07 | **A presentation refusal is atomic.** When the renderer cannot project a document that passed canonical validation, `session.open()` rolls the adoption back: the previous snapshot and generation are restored, the previous document is re-projected, and the refusal is published. | Showing a partial document would violate "refuse oversized presentation work without silently truncating the canonical document"; keeping the newly adopted document while refusing to display it would leave the session in a state the developer cannot see. | Refines F07.2/F07.3's enforcement point. **Superseded at WE-M1.4-P.1-R1** — the rollback mechanism is replaced by prepare-then-commit, recorded in §11. |
| D-P01-08 | **The development-environment gate is evaluated while rendering**, not only in `OnAfterRenderAsync`. | A gate that only sets a field after the first render lets the controls appear and then disappear; the render-time gate means a non-development host never receives the controls at all. The runtime check remains as the second half of the gate, because it is what stops the module imports. | Strengthens Q-P04 defence in depth. |
| D-P01-09 | **The test command must opt the development tooling in explicitly**: `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`, with an MSBuild `Error` target in the test project when the property is absent. | A `SetGlobals` on the `ProjectReference` is ignored at solution level, and defaulting the property on in Debug would defeat the isolation evidence Q-P04 asks for. The cost is that a developer running a bare `dotnet test` gets a precise build error rather than a passing run. | Recorded as the one ergonomic cost of the isolation mechanism, for review. **Accepted at the WE-M1.4-P.1-R1 review**, which is what closes TD-67. |

## 11. WE-M1.4-P.1-R1 record (2026-12-09)

The R1 review **conditionally accepted P.1** and authorized exactly six corrections. Each is a change to **how P.1 enforces
the plan**, not a change to the plan's module boundaries: no module was added, removed or renamed, and no new engine API,
command or allowance was introduced.

| Correction | What changed in the implementation | Where |
|---|---|---|
| F01 presentation allowance ownership | `limits.ts` now owns one **frozen** default record, an explicit ceiling per allowance, and a resolver that returns an **owned immutable** effective record; a caller override may narrow a value but cannot exceed its ceiling, and an already-resolved record is returned by identity so the session, renderer and diagnostic collector provably share one record. `session.presentationAllowances()`, `renderer.allowancesEnforced()` and `diagnostics.allowancesEnforced()` expose the effective record read-only. | `browser/src/limits.ts`, `diagnostics.ts`, `session.ts`; `browser/tests/limits.test.ts` (19 tests) |
| F02 bounded projection accounting | The renderer no longer materializes an unbounded walk before applying its structural bound: it takes a `structuralNodeCount()` pre-check, probes with `walk({ maxNodes: allowance + 1 })`, and refuses an incomplete or truncated traversal rather than presenting partial content as complete. Allocation is **reserved before it happens** — the build loop only predicts a node's cost, and `tag()`/`textNode()` make the real reservation — and the renderer keeps a **closed node ledger** across categories (structural elements, inline wrappers, text nodes, empty-paragraph caret affordances, table auxiliary elements, placeholders and placeholder text) that it verifies against its own output on every build. Four accounting domains are reported separately: structural occurrences, generated DOM nodes, projected text units, derived index entries. | `browser/src/renderer.ts`; `browser/tests/renderer.test.ts` (+10, exact-boundary and boundary-plus-one per projection kind) |
| F03 atomic document replacement | `session.open()` is prepare-then-commit: the candidate snapshot is validated and its candidate projection is built **detached**, with the active snapshot, projection root and DOM handles untouched. Success adopts both together; refusal preserves snapshot identity, snapshot generation, projection generation and every live handle, publishes only bounded refusal diagnostics, and releases the candidate. An explicit refresh of the same snapshot still advances the projection generation. | `browser/src/session.ts`, `renderer.ts`; `browser/tests/session.test.ts` (+6) |
| F04 browser-local file import | A real `<input type="file">` is bound by the browser layer; `openFile` checks `File.size` **before** reading contents, enforces the effective import allowance, and guards the asynchronous read against disposal, sequence supersession, selection supersession and generation supersession so a stale read can never replace a newer document or revive a disposed session. The textarea import and the sample controls are preserved. | `playground/src/host.ts`, `index.ts`, `WebEditor/Components/PlaygroundPanel.razor`; `playground/tests/host.test.ts`, `e2e/playground/playground.spec.ts` |
| F05 host lifecycle | `PlaygroundPanel` implements `IAsyncDisposable` and disposes the browser host through the module, best-effort, without depending on a live server circuit; `wePlaygroundAttach` refuses a superseded attach and disposes the host it is replacing before swapping the module reference; `detach()` releases the selection listener, bumps the command sequence and revokes object URLs; a `MutationObserver` guard stops a disposed host's container from being repopulated. | `playground/src/{host,index}.ts`, `PlaygroundPanel.razor`, `WebEditor.Tests/PlaygroundTests.cs` (+1), `e2e/playground/playground.spec.ts` |
| F06 aggregate interop response bounds | A conservative aggregate budget (`maxInteropResponseBytes`, default 64 KiB, ceiling 128 KiB) is measured in **serialized bytes** — the interop encoder's own escaping rules, six bytes per markup or non-ASCII code unit — and applied to every variable-length browser→Blazor response: diagnostic records are trimmed newest-first with an explicit omission count, the inspector text is cut on escaped-byte boundaries that never split a surrogate pair with `charsOmitted` reported, and export findings are trimmed by the same rule. Counter fields are reserved before measurement so the reported `responseBytes` is a provable upper bound. Canonical export text is never trimmed. | `browser/src/limits.ts`, `diagnostics.ts`, `session.ts`, `playground/src/{host,index}.ts`; `playground/tests/host.test.ts` (+7 in the byte-envelope block) |

**Deviation dispositions at the R1 review.** D-P01-01, D-P01-03, D-P01-04, D-P01-05, D-P01-08 and D-P01-09 are **accepted**.
D-P01-06 is **accepted subject to F06** — the bounded envelope stays, and the aggregate budget is what makes its size a contract
rather than an empirical observation. D-P01-07 is **superseded by F03**. D-P01-02 (browser-layer duplication) is **temporarily
accepted**: shared browser-module integration is a **mandatory WE-M1.4-P.2 entry requirement**, not R1 scope, and no selection
or editing infrastructure was introduced merely to remove the duplication.

**Three inherited assertions changed**, each justified: two `session.test.ts` cases that expected a projection rebuild after a
refused replacement now expect the projection generation and root preserved, because F03 replaces rollback with non-mutation;
one `renderer.test.ts` case's expected accounting figures changed because F02 distinguishes structural occurrences from
generated DOM nodes. No other inherited assertion was touched, and the accepted engine artifact is byte-identical.

**P.2 remains unauthorized pending review of R1.** See `WE-M1.4-P.1-R1-Completion.md` for the verification tables, artifact
identities and the recorded limitations. The one limitation this plan should carry forward is that the inline projection still
materializes before its node cost is known: the accepted public query surface cannot express a narrower bound than a whole inline
subtree, and no private engine dependency or new engine API was introduced to work around that.

## 12. WE-M1.4-P.2-CP0 record (2026-12-09)

The R1 review **conditionally accepted R1**: F02, F03 and F04 were accepted on the submitted evidence, and F01, F05 and F06
required localized closure corrections. **WE-M1.4-P.2-CP0** is authorized to make those corrections (C01–C03), to complete the
mandatory shared browser-module integration (WP2), and to prepare the P.2 plan (WP3). It adds **no** selection or editing
infrastructure, and no separate R2 milestone was required.

| Closure | What changed | Where |
|---|---|---|
| C01 effective allowance provenance | The identity fast path no longer trusts `Object.isFrozen`. A private `WeakSet` of resolver-created records is the only thing that qualifies; an externally supplied frozen record is rebuilt from values captured **exactly once**, so an accessor that returns a different number per read cannot smuggle a wider value through, and a faulting accessor or key list becomes a configuration fault the session surfaces as a `TypeError`. The approved defaults and ceilings are unchanged, and one effective record is still shared by the session, renderer and diagnostics collector. | `browser/src/limits.ts`; `browser/tests/limits.test.ts` (+6) |
| C02 pending attachment lifecycle | Attachment ownership is an explicit **token the page issues**, not engine-URL or container-id equality. `wePlaygroundAttach(engineModuleUrl, containerId, attachment)` rechecks the lifecycle counter, the container's connectivity and the container's **element identity** after the engine import; `wePlaygroundCommand(..., attachment)` answers `detach` before the attached and engine-URL guards, so a disposal during engine import invalidates the pending attempt, an obsolete component cannot release a newer host, and a replacement container carrying the same id is not mistaken for the original. | `playground/src/index.ts`, `WebEditor/Components/PlaygroundPanel.razor`; `playground/tests/attachment.test.ts` (11 tests), `e2e/playground/playground.spec.ts` (+3) |
| C03 complete response budget and export closure | The budget now covers the **whole published envelope**: each shape's discriminator and wrapper fields are measured (`wrapperBytes`), every variable-length refusal field is bounded, `diagnosticsPublished` accounts for the host's wrapper overhead, and Blob creation is gated on a **complete** canonical serialization with the previous object URL revoked first. A supported **minimum** of 4 KiB is enforced, so a configuration whose fixed envelope cannot fit is rejected rather than answered with an oversized response. | `browser/src/limits.ts`, `browser/src/session.ts`, `playground/src/{host,index}.ts`; `playground/tests/response-budget.test.ts` (14 tests) |
| WP2 shared browser-module integration | The Playground artifact no longer embeds the browser layer. `playground/src/{index,host,inspectorJson}.ts` import one shared specifier, the Vite build keeps it external (`resolveId`, `enforce: 'pre'` → `../browser/index.mjs`), and Blazor's existing fingerprinted import map resolves that relative specifier to the same URL the page already imports — so the page has **one** browser infrastructure instance and one engine instance. The standalone browser artifact remains the same file the Playground depends on. | `vite.playground.config.ts`, `browser/src/index.ts`, `playground/src/*`; `e2e/playground/playground.spec.ts` (+1 identity probe) |

**D-P01-02 is resolved by WP2.** The Playground artifact fell from 51,326 bytes to 22,723 bytes and now contains exactly one
import of the shared module and none of the browser layer's payload; the browser artifact is 33,073 bytes. The identity claim is
evidenced at runtime — patching `EditorSession.prototype.render` on the fingerprinted browser URL changes what the Playground's
own `refresh` control projects — not by artifact size or by searching for a specifier string.

**Two inherited assertions changed at CP0**, each justified: one `limits.test.ts` case that narrowed *every* gate now excludes
`maxInteropResponseBytes`, because C03 makes values below the 4 KiB minimum a configuration fault rather than a legal narrowing;
one `host.test.ts` pair that asserted a fitted payload exactly at the old budget now expects the smaller fitted size, because C03
adds the envelope wrapper to the measurement those tests share. No other inherited assertion was touched, and the accepted engine
artifact is byte-identical (389,556 bytes, `ab2cf4e5…`).

**P.2 implementation remains unauthorized pending review of `WE-M1.4-P.2-ImplementationPlan.md`**, which is where the bridge,
selection and interaction modules of §2 are now specified in detail, including the eight unresolved questions that must be
settled before implementation. *(Superseded: that plan was reviewed, P.2, P.2a, P.2b, P.2b-R1, P.2c-CP0, P.2c and P.2c-R1 have
all since been delivered and accepted, and §13 records the current status.)*

## 13. P.2c and P.2c-R1 acceptance, and the P.3 planning inputs (2026-12-15)

The architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, with Linux CI run 105 (`49079847505`) independently confirmed successful, all
six R1 corrections accepted, **TD-68 resolved** and **no additional P.2 correction milestone required**. The instruction is
preserved verbatim at `milestones/WE-M1.4-P.2c-R1-Acceptance.md`. Read against §3, that means the **P.2 checkpoint is closed**
— its module boundaries in §2.1 (`bridge.ts`, `offsetMap.ts`, `limits.ts`, `session.ts`, `renderer.ts`, `engine.ts`) and its
Playground inspector in §2.2 are implemented and accepted — while **P.3 and P.4 remain as proposed here for implementation**.

The acceptance carries **four findings into P.3 planning**. They are planning inputs, not amendments to this plan and not defects
in accepted code, and each maps onto the P.3 scope of §3 above:

| # | Finding | Where it lands in P.3 |
|---|---|---|
| **F-P3-01** | Validate **current native selection ownership** before intercepting editing or navigation events; a retained canonical selection of the current generation is not evidence of where the browser caret is now. | The `intents.ts` interception gate of §3's P.3 deliverables must test the **native** endpoints, not the canonical selection, before cancelling or dispatching anything — otherwise a stale canonical selection can suppress native behaviour the editor does not own. Detail: `milestones/WE-M1.4-P-InteractionContract.md` §21. |
| **F-P3-02** | Reconcile **deferred-navigation event cancellation** with the approved interaction contract. | P.3 must state the cancellation policy **per key group** for the keys it intercepts, including the accepted P.2c exception where Left/Right cancel before navigating, and either narrow InteractionContract S-17 or record that exception normatively. Detail: `milestones/WE-M1.4-P-InteractionContract.md` §21. |
| **F-P3-03** | Clarify **preparation resource accounting** so documentation matches the implementation. | P.3's §7 verification evidence must report preparation charges (projected-text and index-entry allowances) separately from per-operation conversion work and delegated engine calls. Detail: `WE-M1.4-P.2c-R1-Completion.md` §§2 and 15. |
| **F-P3-04** | Avoid claiming **constant total navigation complexity**. | P.3's caret-policy work (`postSelection.ts`) must distinguish generation-proof reuse, offset-map search work growing with surrogate-pair count, ancestor-walk work growing with DOM depth, and delegated calls counted apart from steps. Detail: `WE-M1.4-P.2c-R1-Completion.md` §§8, 9 and 15; `milestones/WE-M1.4-P-VerificationPlan.md` §16.4. |

**Governance.** P.3 **planning** is authorized by this acceptance; **P.3 implementation is not**, and no detailed P.3 implementation
directive has been issued. **P.4, WE-M1.5 and WE-M1.6 remain unauthorized**, and the canonical engine artifact is unchanged at
389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`.
