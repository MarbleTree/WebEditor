# WE-M1.4-P.1 — Playground Foundation: completion report

**Revision:** 1.2 | **Date:** 2026-12-09 | **Status:** **P.1 implementation complete and verified locally and on Linux CI;
conditionally accepted at the WE-M1.4-P.1-R1 review.** Implementation completion, architectural acceptance and verification
closure remain distinct: the Playground foundation exists and passes the full inherited and new verification set on this
machine and on `ubuntu-24.04` (§12), and the architect has now **conditionally** accepted it — the fundamental architecture,
development isolation, engine dependency injection, read-only rendering profile and verification strategy are approved, and
**WE-M1.4-P.1-R1** is authorized to address corrections F01–F06 only (§14). **WE-M1.4-P.2 through WE-M1.4-P.4 remain
proposed and not authorized** — P.2 remains unauthorized pending architectural review of R1 — and WE-M1.5 and WE-M1.6
remain unauthorized.

**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`.

## 1. Disposition and authority

The P.0 review accepted the planning deliverables and the fundamental architecture of ADR-012 with AD-P01 through AD-P08,
resolved Q-P01 through Q-P09, and authorized **WE-M1.4-P.1 — Playground Foundation**: development packaging and isolation
(WP1), a read-only browser-local editor session (WP2), the approved flow renderer (WP3), a development-only Blazor host
with document controls (WP4), and permanent unit plus real-browser plus .NET verification (WP5).

The review's corrections were folded into the existing planning documents as **amendments F01 through F08** before any
production code changed, as the directive requires. Those documents and ADR-012 were at revision 1.1 after that reconciliation
and are at **revision 1.2** now, each carrying an implementation record of what P.1 actually built.

P.1 is **read-only with respect to the document**. There is no interactive document mutation, no DOM-to-logical selection
bridge, no keyboard editing, no clipboard mutation, no formatting mutation, no paragraph split or merge interaction, and
no history. The seven accepted mutation commands remain reachable only through the engine, not through the Playground.

## 2. Repository entry gate — verified, with actual evidence

| Gate item | Requirement | Evidence |
|---|---|---|
| Baseline | `73a121d7223e23ffb89bff5fbeba8d3a25efd1af` | equal to `origin/master`; working tree clean; it is the P.0 documentation commit that this session pushed |
| P.0 architectural acceptance recorded | confirm | `Docs/v2/WE-M1.4-P.0-Completion.md` §13 addendum; the six planning documents and ADR-012 at revision 1.1 carrying F01–F08 |
| Accepted production engine unchanged | confirm | engine bundle regenerated, not committed: **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`; `WebEditor/EditorEngine/src/**` unmodified; the accepted engine rendering, layout and history stubs untouched |
| Pinned upstream contract unchanged | confirm | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; 53 pinned upstream fixtures with provenance verification still passing |
| Accepted verification baseline available | confirm | 2,181 TypeScript tests across 99 files; 123 .NET tests; 64 canonical byte-stability; 68 revision-family protection; 77 multi-command R1 and closure; 24 CP0-A counting-boundary; 4 Playwright engine tests; 9 live Blazor interop tests — all re-run green at this checkpoint |
| Repository architecture and governance preserved | confirm | no engine source, no engine test, no fixture, no canonical contract file modified; all new behaviour is additive and development-scoped |

**P.1 starting SHA: `73a121d7223e23ffb89bff5fbeba8d3a25efd1af`.**

## 3. Deliverables

| # | Work package | Status | Where |
|---|---|---|---|
| WP1 | Development packaging and isolation | delivered | `WebEditor/WebEditor.csproj` (`WebEditorDevTooling`, default `false`, one conditional `Content Remove`); `EditorEngine/vite.browser.config.ts`, `EditorEngine/vite.playground.config.ts`; `EditorEngine/tools/publish-playground-to-blazor.mjs`, `EditorEngine/tools/verify-production-isolation.mjs`; `.github/workflows/we-m1-toolchain.yml`; `WebEditor.Tests/WebEditor.Tests.csproj` (`RequireDevelopmentTooling`) |
| WP2 | Read-only editor session | delivered | `EditorEngine/browser/src/session.ts` (+ `engine.ts`, `limits.ts`, `codes.ts`, `diagnostics.ts`, `coverage.ts`, `uriPolicy.ts`, `index.ts`) |
| WP3 | Flow renderer | delivered | `EditorEngine/browser/src/renderer.ts` — public snapshot query surface only, safe DOM construction, fixed renderer-owned styling, inert link affordances, safe placeholders |
| WP4 | Playground host and document controls | delivered | `EditorEngine/playground/src/{samples,inspectorJson,host,index}.ts`; `WebEditor/Components/Pages/Playground.razor` (`/playground`); `WebEditor/Components/PlaygroundPanel.razor` |
| WP5 | P.1 verification | delivered | `EditorEngine/browser/tests/{session,renderer}.test.ts`; `EditorEngine/playground/tests/{host,samples}.test.ts`; `EditorEngine/e2e/playground/playground.spec.ts` (22 real-browser tests); `WebEditor.Tests/PlaygroundTests.cs` (6 tests); `EditorEngine/playwright.playground.config.ts`; `EditorEngine/tools/run-playground.mjs` |

Governance updates required by the directive: `Docs/v2/ROADMAP.md` (1.18 → 1.19), `Docs/v2/migration-log-v2.md`
(1.33 → 1.34), `Docs/v2/WE-TECHNICAL-DEBT.md` TD-67 evidence, and this report.

## 4. Decisions as realized

| Decision | How P.1 realized it |
|---|---|
| AD-P01 | The session holds only the engine-owned snapshot; the DOM is rebuilt from it. No parallel document model exists anywhere in the new code. |
| AD-P02 | `EditorSession` owns snapshot, snapshot generation, projection generation, validated replacement, idempotent disposal and bounded diagnostics. No new public engine API was introduced. |
| AD-P03 | All document handling is TypeScript. Blazor holds no document text and makes **no per-keystroke round trip** — there is no keystroke handling at all in P.1, and even document opening crosses the boundary in one direction only (see D-P01-05). |
| AD-P04 | Not exercised: P.1 is read-only. No `beforeinput`/`keydown`/`paste` handling was added, and no `contenteditable` region exists in the panel. |
| AD-P05 | Not exercised: the selection bridge is P.2. `codes.ts` deliberately does not publish the P.2/P.3 position codes. |
| AD-P06 | `renderer.ts` implements the approved positive profile: paragraphs, headings, code blocks, text runs, line breaks, tabs, empty paragraphs; read-only structural projections for blockquotes, groups, lists, tables; safe placeholders for unsupported and opaque content. |
| AD-P07 | Only the current snapshot is retained. Diagnostics are bounded at 200 records with 512-character payloads; the inspector display is bounded at 64 KiB. No snapshot history, no inverse mapping. |
| AD-P08 | Development isolation is a build/publish switch, not navigation hiding (see §6). |
| Q-P01 | Controlled `contenteditable` policy is **not implemented in P.1** — the panel has no editable region. The decision is recorded, not exercised. |
| Q-P02 | Not exercised in P.1 (no DOM position resolution). |
| Q-P03 | Not exercised in P.1 (no clipboard integration). |
| Q-P04 | Implemented: explicit opt-in, default off, applied to the Playground **and** the existing verification harness consistently. |
| Q-P05 | Implemented: separate browser and Playground artifacts; the engine dependency is externalized by **injection**, and the shared-instance property is proven in both bUnit and a real browser. |
| Q-P06 | Deferred to P.3 as the review directed; no identity code exists in P.1. |
| Q-P07 | Not exercised in P.1 (no formatting controls rendered). |
| Q-P08 | Implemented as the approved profile; mutation authorization remains separately reconciled and no mutation control is offered. |
| Q-P09 | The browser artifact is published only under the development switch; no production-facing browser API is established. |

## 5. F01–F08 reconciliation status

| Amendment | P.1 disposition |
|---|---|
| F01 — applied result with unmappable selection | **Partially evidenced.** The rule "never retain an origin-owned selection as the active selection of a result snapshot" has no selection to carry in a read-only session, so it is structurally satisfied but not exercised. The related **presentation-refusal atomicity** case *is* exercised (see D-P01-07). |
| F02 — asynchronous event suppression | **Not yet evidenced.** No observer lifecycle or projection-generation event ownership exists; deferred to P.2/P.3 as the review directed. The projection-generation counter that F05 requires is implemented and tested. |
| F03 — DOM coordinate semantics | **Not yet exercised.** No DOM position resolution in P.1. |
| F04 — single intent dispatch | **Not yet exercised.** No mutation intent is dispatched in P.1. |
| F05 — generation separation | **Evidenced.** Snapshot generation and projection generation are distinct counters; a re-render of the same snapshot moves the projection generation and invalidates old DOM handles, and the atomic-refusal rollback test proves the projection is rebuilt after a refused open. |
| F06 — rendering security | **Evidenced.** Links render as inert visual affordances with **no `href`**, proven in a real browser scoped to `#we-playground-stage`; authored content is written only through `textContent`/safe attribute construction; the hostile sample's `<script>`/`<img onerror>`/`</p>` payloads appear as text only. |
| F07 — presentation resources and retention | **Evidenced.** Import bytes 2 MiB, projected nodes 20,000, projected text code units 1,000,000, label 64 characters, inspector display 64 KiB, diagnostics 200 records / 512 characters. Oversized import and oversized projection are both refused without truncating the canonical document; the inspector overflow path is proven in a real browser. |
| F08 — performance terminology | **Respected.** No latency claim is made anywhere in P.1. The interaction-processing interval is defined in the verification plan but not measured, because there is no interaction to measure. |

## 6. Development isolation — the actual mechanism

The switch is `WebEditorDevTooling`, defaulting to **`false`**, and it removes one `Content` list:

```
Components\PlaygroundPanel.razor; Components\Pages\Playground.razor;
Components\EngineInterop.razor;    Components\Pages\EngineInteropSmoke.razor;
wwwroot\js\browser\**;             wwwroot\js\playground\**;  wwwroot\js\engine-interop\**
```

This single list covers both halves because the host enumerates **both its `.razor` pages and its `wwwroot/**` assets as
`Content` items** — established empirically with `dotnet msbuild WebEditor/WebEditor.csproj -getItem:Content`. A
`<None Remove="wwwroot\…">` does nothing for static web assets, which is why the earlier TD-67 concern recurred; the
`Content` removal is what actually excludes them.

`tools/verify-production-isolation.mjs` is the permanent check. It publishes with the property left at its default into
`dist-production-isolation/` (at the repository root, never inside `WebEditor/`, to avoid BLAZOR106), then serves that
publication and asserts: `/playground` → 404; `/js/browser/index.mjs`, `/js/playground/index.mjs` and
`/js/engine-interop/verification.mjs` → 404; the published engine asset present and byte-identical to the accepted
389,556-byte `ab2cf4e5…` bundle; `/engine-interop` → 404. It exits 0.

The development side opts in explicitly: CI builds and tests with `-p:WebEditorDevTooling=true`, `tools/run-blazor-interop.mjs`
and `tools/run-playground.mjs` pass `--property:WebEditorDevTooling=true`, and `WebEditor.Tests` raises a precise MSBuild
`Error` when the global property is absent rather than silently compiling against a host that lacks the surface.

The Playground browser suite is a CI step in the host job (`npm run test:playground`, with its own Chromium install),
placed after the .NET tests so it runs against the artifacts that job published and the host that job built. Without that
step the 22 Playground tests would be permanent in the repository but executed only locally, which would not satisfy the
directive's requirement that the real-browser integration tests be permanent verification.

## 7. Verification evidence actually obtained

| Suite | Command | Result |
|---|---|---|
| TypeScript unit | `npx vitest run` | **2,258 tests passed across 103 files** (baseline 2,181 / 99; +77 in 4 new files) |
| TypeScript typecheck | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **129 tests passed** (baseline 123; +6 in `PlaygroundTests.cs`) |
| Engine Playwright | `npm run test:e2e` | **4 passed** |
| Live Blazor interop | `npm run test:blazor` | **9 passed** |
| Playground Playwright | `npm run test:playground` | **22 passed** in 35.4 s, against a real `dotnet run` host with real button clicks; also a CI step (see §12) |
| Production isolation | `npm run test:production-isolation` | exit 0 |
| Fixture provenance | `npm run fixtures:verify` | 53 fixtures verified, unchanged |

New unit-test distribution: `browser/tests/session.test.ts` 28, `browser/tests/renderer.test.ts` 17, `playground/tests/host.test.ts`
23, `playground/tests/samples.test.ts` 9.

### Artifact identities

| Artifact | Bytes | SHA-256 | Note |
|---|---|---|---|
| Engine `wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged** from the accepted baseline |
| Browser layer `wwwroot/js/browser/index.mjs` | 25,560 | `3da5b226df113b86e1c852483cbcd3ac5a31c94c7d63c32a093ace29af00b5ee` | new; contains **no** engine import |
| Playground `wwwroot/js/playground/index.mjs` | 38,505 | `c742c09fd88e6de06528197eb840f3cba32a0ea91a023804865358cef4435264` | new; development-only |
| Verification harness `wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | unchanged content, now development-only |

Both new artifacts are asserted not to contain the string `js/engine/index.mjs` nor an engine specifier, which is the
mechanical form of "do not bundle a second engine instance".

## 8. Deviations from the plan

| # | Deviation | Rationale |
|---|---|---|
| D-P01-01 | The engine is **injected**, not imported. `EditorSession` and `PlaygroundHost` take the engine module (or its URL) as an argument. | The accepted verification harness already takes the engine's fingerprinted URL as an argument and does `await import(engineUrl)`. Injection makes "no second engine instance" true by construction and removes the need for `rollupOptions.external` or specifier rewriting. |
| D-P01-02 | The Playground artifact **bundles** the browser layer (38,505 bytes vs 25,560), so two `EditorSession` classes exist in the app. | Q-P05 constrains the **engine**, which is shared by injection. The separately published `js/browser/index.mjs` exists so the e2e suite can prove the browser layer works standalone. A shared-runtime build would be a P.2 concern. |
| D-P01-03 | Sample documents are **embedded in `samples.ts`**, not separate `wwwroot/playground/samples/*.json` assets. | They are code-shaped fixtures, they must pass the canonical boundary at build-reasonable cost, and shipping them as static assets would widen the development asset surface for no verification benefit. |
| D-P01-04 | The panel component is `PlaygroundPanel.razor`, not `Playground.razor`. | A component and a page in the same namespace `WebEditor.Components` collide: `<Playground />` bound to the *page* class, silently removing the panel markup with **no compile error and no runtime error**. |
| D-P01-05 | No Blazor `@bind` on the open-document textarea; the browser host reads the textarea itself through `OPEN_INPUT_ID`. | The Razor compiler emits no `data-bind` for that textarea in this project — proven in served HTML and by byte-scanning `WebEditor.dll`, while `PlaygroundPanel` and `_openText` were both present. The underlying cause is still unexplained. The browser-side read is also better for AD-P03, since it removes a per-paste server round trip. |
| D-P01-06 | `export` returns a **bounded envelope** (`ok`, `bytes`, `chars`, 512-character `preview`, `name`, `downloadUrl`) and the canonical text is handed over as a Blob object URL rendered into a `data-role="playground-download"` anchor. | Blazor server-mode JS interop has a **message-size cliff**: a ~360 KB return survives, ~640 KB kills the WebSocket and the page then silently stops responding. Measured with a 633,909-byte document. The adopted rule is **nothing unbounded may be returned from JavaScript to C#**. `maxInspectorChars` was reduced from 200 KiB to 64 KiB for the same reason (Blazor JSON escaping turns `"` into `\u0022`, six times the wire cost). |
| D-P01-07 | A presentation refusal is **atomic**: `session.open()` rolls back adoption and re-projects the previous snapshot when the renderer refuses. | The plan allowed a document to be adopted and displayed as an error. Adopting a document the session cannot display is a worse state than refusing; the engine's own `maxNodes` (1,000,000) is far above the renderer's 20,000-node gate, so the renderer gate is the one that refuses, and it now refuses cleanly. |
| D-P01-08 | The development-environment check is evaluated **while rendering** (`RefusalText`), not only in `OnAfterRenderAsync`. | A gate that only sets a field in `OnAfterRenderAsync` without `StateHasChanged()` is not a gate: in a non-development host the controls rendered and were never replaced. The runtime check remains as the half that stops the module imports. This was a real defect found by the .NET test layer. |
| D-P01-09 | The development opt-in is **explicit** for the test project (an MSBuild `Error` target) rather than implicitly defaulted in Debug. | The directive prefers an explicit opt-in, and a local default would let the tests compile against a host that does not contain the surface. The trade-off is that `dotnet test WebEditor.slnx` without the property fails with a message instead of running; recorded for review. |

## 9. Remaining limitations and risks

| # | Limitation |
|---|---|
| L-01 | P.1 is read-only. No document can be edited in a browser in this repository yet; the Playground opens, renders, inspects and exports only. |
| L-02 | F02 (asynchronous event suppression), F03 (DOM coordinate semantics) and F04 (single intent dispatch) are **documented but not evidenced** — they require P.2/P.3 interaction. No claim is made about them. |
| L-03 | The cause of the Razor compiler ignoring `@bind` on the Playground textarea is **unexplained**. The workaround is complete and tested, but an unexplained compiler behaviour in this project is a standing risk for future two-way bindings. |
| L-04 | The exact Blazor/ASP.NET WebSocket message-size threshold is **unknown** (between ~360 KB and ~640 KB observed). The design response is to bound everything rather than tune against the cliff; a future change to Blazor transport could move it. |
| L-05 | `dotnet test WebEditor.slnx` without `-p:WebEditorDevTooling=true` fails with a deliberate MSBuild error. This is intended isolation ergonomics, but it is a new command-shape requirement for contributors and for any editor test adapter. |
| L-06 | The Playground artifact bundles the browser layer (D-P01-02). If P.2 promotes the browser layer to a shared runtime artifact, the duplication must be resolved then; it is not resolved now. |
| L-07 | No performance measurement exists. The verification plan's seven-stage interaction-processing protocol is specified but unexecuted, because there is no interaction. |
| L-08 | **The Playground browser suite was developed and observed on Windows first.** | It is now a CI step (`npm run test:playground` in the host job, with its own Chromium install) and run 79 reports **22 passed** on `ubuntu-24.04` in 26.3 s, so its Linux behaviour is established rather than assumed. |
| L-09 | The `beforeinput` matrix in the interaction contract remains a point-in-time enumeration (P.0 limitation L-06 stands unchanged). |

## 10. Exit gate — assessed against the directive's §9

| # | Gate item | Status |
|---|---|---|
| 1 | P.0 architectural amendments recorded | **met** — F01–F08 in all six planning documents and ADR-012 (rev 1.1), implementation records added at rev 1.2 |
| 2 | Development packaging and production isolation verified | **met locally** — `verify-production-isolation.mjs` exit 0 at compilation, publication and routing levels |
| 3 | Accepted engine unchanged | **met** — 389,556 bytes / `ab2cf4e5…`, engine source and stubs untouched |
| 4 | Browser-local read-only session implemented | **met** — 28 session unit tests including idempotent disposal and generation separation |
| 5 | Supported documents render through safe DOM projection | **met** — 17 renderer unit tests plus real-browser rendering of all five samples |
| 6 | New, Open, Samples and Export function correctly | **met** — proven by real button clicks in the 22-test e2e suite, including a downloaded export compared byte-for-byte to the inspected canonical text |
| 7 | Unsupported content remains canonically preserved | **met** — placeholders are presentation-only; canonical import/export byte stability is asserted in a real browser |
| 8 | Presentation resource allowances enforced | **met** — oversize import, oversize projection (21,000 paragraphs, inside the engine's 1,000,000-node allowance) and inspector overflow all refused in a real browser |
| 9 | Session replacement and disposal verified | **met** — replacement, projection-generation invalidation, idempotent disposal, and a post-detach status strip |
| 10 | All inherited and new verification passes | **met locally** — 2,258 / 103, 129 .NET, 4 + 9 + 22 Playwright |
| 11 | Linux CI passes | **met** — run 78 (`48370042998`) and run 79 (`48374807096`) both concluded `success` on `ubuntu-24.04`, the latter also running the 22 Playground browser tests (§12) |
| 12 | Completion report and implementation committed and pushed | **met** — `3778c49a8c7bf9a5c286b410b0fe1ce13911182b` and the CI follow-up commit `b0b33c8f9dbbcc57150dd762c1b5940f51344071` are both on `origin/master`; this revision's transcription commit is documentation-only |

## 11. TD-67 evidence

TD-67 (the verification-harness packaging concern) now has **actual isolation evidence** rather than a reference: the
`wwwroot/js/engine-interop/**` tree and the `/engine-interop` page are removed by the same `Content Remove` list as the
Playground, and `verify-production-isolation.mjs` asserts in a served default publication that
`/js/engine-interop/verification.mjs` and `/engine-interop` both return 404 while the engine asset is published byte for
byte unchanged. The development verification host and its 9 live interop tests are preserved and still pass.

At the time this section was written, TD-67 was **not declared resolved**: resolution required architectural review of
this isolation approach, and the `RequireDevelopmentTooling` opt-in (D-P01-09) is a governance choice the architect could
reasonably have reconsidered. **That is no longer the current state.** The WE-M1.4-P.1-R1 review approved TD-67 for closure
within its original development-harness packaging scope and accepted the opt-in mechanism, so TD-67 is now **closed** on the
evidence above. See §14 and `WE-M1.4-P.1-R1-Completion.md` §8 for the closure record.

## 12. CI observation

| Run | Head | Conclusion |
|---|---|---|
| 78 (`48370042998`) | `3778c49a8c7bf9a5c286b410b0fe1ce13911182b` | `success` — `engine` job: strict type check, engine build, fixture provenance, Vitest unit tests, Playwright smoke tests, live Blazor host interop; `host` job: engine publish, Playground publish, host build with the development tooling, host publish with the engine asset present, .NET tests, default-production isolation |
| 79 (`48374807096`) | `b0b33c8f9dbbcc57150dd762c1b5940f51344071` | `success` — the same steps plus, in the `host` job, "Install Chromium for Playwright" and "Playground browser integration tests" |

Run 78 is the exit-gate item 11 evidence for the P.1 implementation head. It did **not** include the Playground browser
suite, which was wired into the host job afterwards. Run 79 verifies the head that contains that step, and its job log
is the Playground suite's own CI evidence (verbatim, with the SHA-256 values elided):

```
[playground] /js/browser/index.mjs served (25558 chars), sha256 3da5b226… — identical to the artifact on disk
[playground] /js/playground/index.mjs served (38475 chars), sha256 c742c09f… — identical to the artifact on disk
Running 22 tests using 1 worker
  22 passed (26.3s)
```

The same run's isolation step reports `ok` for every exclusion — `/playground`, `/engine-interop`, the browser artifact,
the Playground artifact and the verification harness are neither published nor served, while the engine asset is published
unchanged at 389,556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. So the 22 Playground
browser tests and the production-isolation contract are both established on `ubuntu-24.04`, not only on Windows.

The commit that adds this transcription is documentation-only and, by the convention recorded in the migration log, does
not transcribe its own CI run.

## 13. Architectural checkpoint

WE-M1.4-P.1 is **submitted for architectural review**. The review is expected to confirm the module boundaries as built,
decide on D-P01-02 (browser-layer duplication) and D-P01-09 (explicit test opt-in), judge whether the bounded-export and
Blob-download design is the right response to the interop message-size cliff, and either authorize WE-M1.4-P.2 or record a
correction. **P.2 has not been started.**

The governance record must keep visible: implementation completion is met for P.1; architectural acceptance was **pending**
when this section was written and is now **conditional** (§14); verification closure is **met locally and on CI** and is the
evidence base the conditional acceptance rests on. The Playground exists and works, and it is development-only by
construction rather than by concealment.

## 14. WE-M1.4-P.1-R1 addendum (2026-12-09)

The architect reviewed this submission and recorded a **conditional acceptance**. The fundamental architecture, development
isolation, engine dependency injection, read-only rendering profile and verification strategy are **approved**; the accepted
engine artifact is unchanged at 389,556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. Six
corrections were authorized as **WE-M1.4-P.1-R1**, and P.2 remains unauthorized pending review of R1:

| Correction | Substance |
|---|---|
| F01 | Presentation allowance ownership: frozen default record, owned immutable effective records, explicit ceilings, no mutable effective reference handed to callers |
| F02 | Bounded projection accounting: bounded traversal, charge-before-allocate, four distinct accounting domains and a closed node ledger |
| F03 | Atomic document replacement: prepare-then-commit instead of adopt-render-rollback, with the active snapshot, projection root and DOM handles preserved on refusal |
| F04 | Browser-local file import: a real file input, `File.size` checked before reading, no document-sized interop payload |
| F05 | Host lifecycle: component and browser-host disposal, superseded hosts released, obsolete Blob URLs revoked, resurrection prevented |
| F06 | Aggregate interop response bounds: a serialized-byte budget for diagnostic, inspection and export responses, with canonical export text never trimmed |

The nine implementation deviations are dispositioned as follows, and the record is in `WE-M1.4-P.1-R1-Completion.md` §7: D-P01-01,
D-P01-03, D-P01-04, D-P01-05, D-P01-08 and D-P01-09 are **accepted**; D-P01-06 is **accepted subject to F06**; D-P01-07 is
**superseded by F03**; D-P01-02 (browser-layer code duplication) is **temporarily accepted**, with shared browser-module
integration promoted to a mandatory WE-M1.4-P.2 entry requirement rather than an R1 item. TD-67 is **closed** on the §11
evidence, within its original development-harness packaging scope.

R1 is implemented at `e42c07654a6ccc667120605e85d517261a43be87` from the `54af742e02fbfa31967dc2088b997ecc74ea810f` baseline
and is green on Linux CI run 81 (`48426105504`), including the Playground browser suite at 32 tests and the default-production
isolation step. **P.2 has not been started and is not authorized.**
