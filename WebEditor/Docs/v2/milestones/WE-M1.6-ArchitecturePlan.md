# WE-M1.6 — Architecture Plan

**Status:** **accepted — architecture only, revision 1.4.** Every decision in §9 — **AD-C16-01 … AD-C16-15** — was
**accepted** by the Project Lead at the **WE-M1.6-A directive** review, together with **ADR-014** and the revision 1.2
planning documents, subject to the **mandatory implementation clarifications of that directive's §7** (recorded in
**§9.4**). Acceptance is of the architecture: it is **not** acceptance of any implementation, and **WE-M1.6-A is submitted
for review, not accepted**, and **corrected by WE-M1.6-A-R1**, which changes **no decision in §9** and only records that the
implementation now honours the accepted contract, with the newly pinned implementation positions in
`WE-M1.6-HostIntegrationContract.md` **§12** and **ADR-014 amendment 14**. Revised at **WE-M1.6-CP0-R1** under review findings **F-C16-01** through **F-C16-07**, again at
the **WE-M1.6-CP0-R1 targeted closure** under conditions **C01**–**C05**, and again at **WE-M1.6-A** for the acceptance
record; the superseded CP0 positions are preserved in **§9.2** and the superseded CP0-R1 positions in **§9.3**, so each
correction is traceable rather than silent. The per-decision rows below keep their **Proposed — awaiting Project Lead
approval** wording as the state at which they were written; **§9.4** is the authoritative disposition that supersedes it.
**Date:** 2026-12-31
**Revision:** 1.3
**Owns (authoritative location):** the WE-M1.6 system architecture, the repository inventory and classification
(**WP1**), the production component architecture and packaging comparison (**WP2**), the production asset and
isolation architecture (**WP5**), the production UI and article-page integration architecture (**WP6**), and the
proposed architectural decision register.
**Does not own:** the typed host API, interop surface and lifecycle contract (`WE-M1.6-HostIntegrationContract.md`),
the checkpoint sequence (`WE-M1.6-ImplementationPlan.md`), or the verification matrix
(`WE-M1.6-VerificationPlan.md`).

---

## 1. WP1 — Repository inventory, as it actually is

Every row below was read from the repository at the entry head `8353044338343894b96da670485291078444d636`. The
inventory is the evidence base for §9; no row is inferred from a document's description of the code.

**Classification legend:** *Reuse unchanged* · *Reuse through a production adapter* · *Narrow integration change
required* · *Development-only* · *Out of scope* · *Superseded / legacy*.

### 1.1 Canonical engine and its published artifact

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| Engine source | `WebEditor/EditorEngine/src/**` | **Reuse unchanged** | `ENGINE_API.md` (revision 1.21) freezes the public surface; the WE-M1.5 closure re-hashes the bundle to **424 678 B** `fcf8b97c…` and states it is byte-for-byte the accepted WE-M1.5-C-R1 artifact |
| Engine bundle | `WebEditor/EditorEngine/dist/webeditor-engine.esm.js` → `WebEditor/wwwroot/js/engine/index.mjs` | **Reuse unchanged** | `tools/publish-to-blazor.mjs` copies `dist/` to `wwwroot/js/engine/index.mjs`; re-hashed at entry to **424 678 B** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e`; already production-published today — `verify-production-isolation.mjs` asserts it as a required URL |
| Engine build scripts | `WebEditor/EditorEngine/package.json` | **Reuse unchanged** | `.github/workflows/we-m1-toolchain.yml` invokes `build`, `typecheck`, `test:unit`, `test:e2e`, `test:blazor`, `test:playground`, `test:production-isolation`, `publish:playground`, `fixtures:verify` by name in both jobs |
| Engine interop shim | `WebEditor/EditorEngine/src/interop` | **Out of scope for the component** | SEC-08's engine half is recorded as resolved and repeatedly strengthened through WE-M1.4.6 CP0; the component consumes the published module, not the shim |

### 1.2 Shared browser editor session

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| Browser layer entry | `WebEditor/EditorEngine/browser/src/index.ts` | **Reuse through a production adapter** | Line 12 states verbatim: *"The layer is development-only for this milestone (Q-P09). It is not a production-facing editor API and nothing here is offered as one."* — the statement WE-M1.6 must supersede **by proposal** |
| Session implementation | `WebEditor/EditorEngine/browser/src/session.ts` | **Reuse unchanged** | `EditorSession` already publishes the whole lifecycle the production component needs: `initialize`, `open`, `newEmpty`, `render`, `exportCanonical`, `setEditing`, `isEditing`, `isEditingSuspended`, `suspendEditing`, `attachSelection`, `attachEditing`, `detachEditing`, `attachClipboard`, `detachClipboard`, `setProjectionPainter`, `setHistoryObserver`, `toolbarState`, `captureCommandTarget`, `releaseCommandTarget`, `undo`, `redo`, `historySummary`, `historyAvailability`, `dispose`, `presentationAllowances`, `currentSelection`, `establishCaret`, `selectionCapture`, `selectionRestore`, `selectionNavigate`, `elementOf`, `nodeOwnershipOf` |
| Browser bundle | `WebEditor/EditorEngine/dist-browser/webeditor-browser.esm.js` → `WebEditor/wwwroot/js/browser/index.mjs` | **Narrow integration change required** | **260 723 B** `3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1`; currently **excluded from production** by `WebEditor.csproj` (`Content Remove="…;wwwroot\js\browser\**"`) — the boundary §6 moves |
| Engine injection | `WebEditor/EditorEngine/browser/src/engine.ts` | **Reuse unchanged, one narrow change** | The engine is **injected by URL**, never imported (`import type` only, erased at build); `missingEngineCapability` refuses a module that is not the engine this layer was written against, naming the entry point it lacks; `export const PLAYGROUND_ROOT = 'we-playground'` is a **single fixed root name** — the multi-instance problem **AD-C16-04** addresses |
| Renderer, bridge, selection, editing host, formatting, clipboard, navigation, performance, diagnostics | `browser/src/{renderer,bridge,selection,editing,formatting,clipboard,navigation,performance,diagnostics,offsetMap,limits,intents}.ts` | **Reuse unchanged** | `vite.browser.config.ts` builds `browser/src/index.ts` as one ES-module bundle with **no `rollupOptions.external`** because the layer never imports the engine — "one engine instance" holds by construction, not by a build-time rewrite |
| Presentation allowances | `browser/src/limits.ts` | **Reuse unchanged; one new reviewed allowance proposed** | `maxImportBytes` 2 MiB default / 8 MiB ceiling; `maxInteropResponseBytes` **64 KiB** default / **128 KiB** ceiling with `MIN_INTEROP_RESPONSE_BYTES` **4 KiB** floor; hosts may tighten, never loosen; out-of-range is refused, not clamped |

### 1.3 Existing Blazor editor component and article-page integration

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| **v1 production editor component** | `WebEditor/Components/WebEditor.razor` (278 lines) | **Superseded / legacy — retained, not removed** | Its toolbar advertises `insertUnorderedList`, `insert-table`, `H1/H2/H3`, `insert-quote`, `PRE`, `justifyLeft/Center/Right/Full`, block-align and image controls — most of which `WE-FUNCTIONAL-PARITY.md` records as **M2** for v2 |
| v1 host-facing pattern | same file, lines 117–278 | **Reuse as the precedent for shape, not for content** | `[Parameter]` configuration (`InitialHtml`, `Value`, `ValueChanged`, `OnDocumentChanged`, `DotNetSyncMaxBytes = 256 * 1024`); `GetCurrentDocumentAsync()`; `[JSInvokable] HandleDocumentChanged(string)`; `OnAfterRenderAsync(firstRender)` resolving `Assets[EditorModulePath]` to an absolute URL, importing it, then a **`if (_disposed)` race guard** that disposes the freshly imported module; `DisposeAsync()` swallowing `JSDisconnectedException` |
| **Article-page workflow** | `WebEditor/Components/Pages/AddArticle.razor` (106 lines) | **Reuse through a production adapter (reference integration)** | `<WebEditor @ref="_editor" @bind-Value="_capturedDocumentJson" OnDocumentChanged="HandleDocumentChanged" EnableStorageUploads="true" />`, then a Save button calling `GetCurrentDocumentAsync()` and handing the JSON to `IArticleService`. This is the realistic context §8 plans against |
| Application shell | `WebEditor/Components/{App,Routes,_Imports}.razor`, `Components/Layout/{MainLayout,NavMenu,ReconnectModal}.razor`, `Components/Pages/{Home,Error,NotFound}.razor` | **Reuse unchanged** | `Routes.razor` is the seam a new reference route uses; `ReconnectModal.razor` is the existing circuit-loss surface |
| Host services | `WebEditor/Services/*` (`StorageServiceClient`, `ArticleServiceClient`, options) | **Out of scope** | Mandatory principle 10 — no runtime dependency on DocumentPlatform, ArticleService or StorageService from the component |
| v1 JS and interop infrastructure | `WebEditor/wwwroot/js/editor/**` (21 files, incl. `dotnet-sync.js`) | **Superseded / legacy — retained** | `dotnet-sync.js` holds the v1 bounded-transport precedent: `getDotNetSyncMaxBytes` reads a host-configured limit from a `data-*` attribute, `reportDotNetSyncLimitExceeded` and `handleDotNetSyncError` refuse with a visible message and stay quiet when `this.disposed` |
| v1 document model | `WebEditor/Models/DocumentModel.cs` (`Schema="we-content"`, `Version=1`) | **Superseded / legacy** | Production v2 output must use `schema: "djson"`, `version: 2`; the `we-content` envelope must not be emitted |

### 1.4 Playground UI and development-only adapters

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| Playground route | `WebEditor/Components/Pages/Playground.razor` | **Development-only** | `@page "/playground"`, `<PageTitle>WebEditor v2 Playground (development only)</PageTitle>`; removed from compilation unless `WebEditorDevTooling=true` |
| Playground panel | `WebEditor/Components/PlaygroundPanel.razor` (1 308 lines) | **Development-only** | `@implements IAsyncDisposable`, `@rendermode InteractiveServer`, and its own `<style>` block **inside** the component so it can never reach a default publication; controls enumerated at lines 397–725: `new`, `export`, Undo/Redo, mark buttons, colour, highlight, link, clear-format, **`playground-devtools-toggle`**, `openSupplied`, `inspect`, `probe`, `selection`, `captureTarget`, `diagnostics`, `performance`, `performance-clear`, `toolbar`, `editing`, `history-state`, **`editOn` / `editOff`**, `clipboard`, `refresh`, `detach`, `open-file`, `sample-select` |
| Playground driver | `WebEditor/EditorEngine/playground/src/{index,host,samples,inspectorJson,perfPanel}.ts` | **Development-only** | `wePlaygroundAttach` / `wePlaygroundCommand`; fixed DOM ids (`we-playground-open`, `we-playground-file`, `we-playground-sample`, `we-playground-probe`, …); sample documents; inspector JSON projection; performance panel carrying `PERFORMANCE_DISCLAIMER` |
| Playground transport fitting | `playground/src/host.ts` | **Development-only, but the machinery to reuse** | `wrapperBytes(kind, key)`, `fitFindingsList`, `fitTextResponse`, `fitProbeReport`, `fitSelectionReport`, `fitEditingReport`, `HOST_ALLOWANCES = DEFAULT_ALLOWANCES` — the existing bounded-response fitting, currently entangled with the Playground driver |
| Playground bundle | `dist-playground/webeditor-playground.esm.js` → `wwwroot/js/playground/index.mjs` | **Development-only — must not be promoted** | **58 921 B** `1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60`; `publish-playground-to-blazor.mjs` publishes browser and Playground as two separate artifacts, both under development-only roots |

### 1.5 Blazor interop verification harness

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| Harness component | `WebEditor/Components/EngineInterop.razor` (92 lines) + `Components/Pages/EngineInteropSmoke.razor` | **Development-only** | `VerificationCases = ["load","text","mark","structural","mixed","refusal","ownership"]`; the file's own comment states it is *"a verification asset, not an editor API"* and that no engine-owned object (snapshot, mapping) is round-tripped through interop as data |
| Harness asset | `WebEditor/wwwroot/js/engine-interop/verification.mjs` | **Development-only** | **14 568 B** `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153`; in the `Content Remove` list and in the isolation gate's excluded URLs |
| Live interop tests | `WebEditor/EditorEngine/e2e/blazor/interop.spec.ts`, `WebEditor.Tests/EngineInteropTests.cs` | **Reuse unchanged** | CI runs `npm run test:blazor` (engine job) and `dotnet test` (host job) |

### 1.6 Build, publication and isolation pipeline

| Subsystem | Path | Classification | Evidence |
|---|---|---|---|
| Dev-tooling switch | `WebEditor/WebEditor.csproj` | **Narrow integration change required** | `<WebEditorDevTooling Condition="'$(WebEditorDevTooling)' == ''">false</WebEditorDevTooling>`; when not `true`: `<Content Remove="Components\PlaygroundPanel.razor;Components\Pages\Playground.razor;Components\EngineInterop.razor;Components\Pages\EngineInteropSmoke.razor;wwwroot\js\browser\**;wwwroot\js\playground\**;wwwroot\js\engine-interop\**" />` |
| Asset publication | `EditorEngine/tools/publish-to-blazor.mjs`, `tools/publish-playground-to-blazor.mjs` | **Reuse through a production adapter** | The first publishes the engine only (run by `npm run build`); the second publishes browser + Playground (run by `npm run publish:playground`). **There is no production path that publishes the browser artifact** — the gap §6 closes |
| Isolation gate | `EditorEngine/tools/verify-production-isolation.mjs` | **Reuse through a revised gate** | Publishes to `dist-production-isolation` **at the repository root** (never inside `WebEditor/`, because a nested copy triggers `BLAZOR106` from a second `ReconnectModal.razor.js`); asserts the three excluded assets are absent, asserts the engine asset equals the pinned **424 678 B** `fcf8b97c…`, then starts the published app in Production and asserts `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs`, `/js/engine-interop/verification.mjs` are **not** served while `/js/engine/index.mjs` **is** |
| CI | `.github/workflows/we-m1-toolchain.yml` | **Reuse unchanged at CP0; revised at WE-M1.6-A** | Two jobs (`engine`, `host`) on `ubuntu-24.04`, Node pinned to the `26` line; the host job builds with `-p:WebEditorDevTooling=true` for tests and publishes **without** the property for the isolation check; publish output goes to `dist-verification` at the checkout root |
| Toolchain record | `Docs/v2/TOOLCHAIN.md` | **Reuse; reconcile at WE-M1.6-A** | Records the local Node/npm versions and the build/publish commands CI mirrors |

### 1.7 Verification suites

| Suite | Command | Baseline | Classification |
|---|---|---|---|
| Strict type check | `npm run typecheck` | clean | Reuse unchanged |
| TypeScript unit | `npm run test:unit` (Vitest) | **3 207 tests / 131 files** | Reuse unchanged — regression gate |
| Playwright engine smoke | `npm run test:e2e` | green | Reuse unchanged |
| Live Blazor interop | `npm run test:blazor` | green | Reuse unchanged |
| Chromium Playground | `npm run test:playground` | **254** | Reuse unchanged — must stay green when the browser artifact moves to production |
| .NET host | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130** | Reuse unchanged |
| Production isolation | `npm run test:production-isolation` | exit 0 | **Reuse through a revised gate** (§6, and `WE-M1.6-VerificationPlan.md` §7) |
| Fixture provenance | `npm run fixtures:verify` | green | Reuse unchanged |

### 1.8 What the inventory establishes

Two editor stacks coexist in this repository today, and the inventory is explicit about which is which:

* **Production** is the **v1** C#/JS article editor (`wwwroot/js/editor/**`, `WebEditor.razor`, `we-content` v1).
* **v2** ships to production as a pinned asset — the canonical engine — but is today driven **only** through
  development-only surfaces (`/playground`, `/engine-interop`).

The WE-M1.6 task is therefore **not** "write a v2 editor". It is: **give the already-accepted v2 stack a production
host**, without promoting the development driver into production and without writing a second editor. The existing
editor does not need rewriting; the existing v2 stack needs a host and an asset boundary.

---


## 2. WP2 — Production component architecture

### 2.1 Boundaries

```text
Host application (RiverAtrium, the WebEditor article page, any independent host)
	| owns: which document is open, opening, saving, authorization, tenant, storage
	| sees: typed component parameters, typed async methods, bounded change notifications
	v
WebEditor production component (Razor)                                  NEW
	| owns: instance identity, lifecycle state, change token, disposal, parameter reconciliation
	| never owns: document content, selection, history, DOM
	v
Production browser adapter (TypeScript, inside the shared browser layer)  NEW, one module
	| owns: engine-module import by fingerprinted URL, per-instance engine root claim,
	|       the projection painter seam, response-budget fitting, the supported control surface
	| never owns: document authority, a dispatcher, a renderer, a navigation engine, a history
	v
EditorSession (accepted, unchanged)
	| owns: interaction, selection, navigation, editing host, clipboard, formatting, history
	v
FlowRenderer + CoordinateBridge (accepted, unchanged)  ->  the DOM, a disposable projection
	v
Canonical engine (accepted, unchanged)  ->  the sole authoritative document state
```

Dependency direction is strictly downward. Nothing below the component reaches upward except through the component's
own bounded notification, and nothing above the `EditorSession` may call the engine directly.

### 2.2 What is new, and why each piece is necessary

| New piece | Why it is necessary |
|---|---|
| **Production component (Razor)** | No production host for v2 exists today; `WebEditor.razor` is v1 and advertises capability v2 does not have |
| **Production browser adapter** | The only existing driver is `playground/src/index.ts`, whose surface is Playground-specific (fixed DOM ids, samples, inspector, performance panel, devtools toggle, Edit On/Off). The engine-injection and response-budget machinery the component needs (`missingEngineCapability`, `wrapperBytes`, `fitTextResponse`) currently lives inside that development driver, so a production entry point is required in order to avoid either importing the Playground or duplicating that machinery |
| **Revised asset boundary** | The shared browser artifact is excluded from production today; the component cannot work without it |
| **Revised isolation gate** | The current gate asserts the browser artifact is *absent*; a gate that asserts the wrong thing is not a gate |

Nothing else is new. There is **no** new dispatcher, renderer, navigation engine, history, selection model, coordinate
bridge, transaction vocabulary or document model.

### 2.3 Packaging comparison

| Option | Shape | Cost measured against this repository |
|---|---|---|
| **(a) Component stays inside `WebEditor.csproj`** | One application project; component in `WebEditor/Components/` | Cheapest today. Reuse by RiverAtrium then requires a reference to an **application** project, and the isolation gate, `_Imports.razor`, `MainLayout` and the `WebEditorDevTooling` switch all stay entangled with the consuming host. The directive requires suitability for *independent* hosts |
| **(b) Razor Class Library holding the component and its interop glue** | `WebEditor.Component` referenced by `WebEditor.csproj` and by future hosts; the `.razor` and glue live there; the engine and browser artifacts remain npm-published generated assets | One additional project and one additional static-web-assets root. The CI comment already records the hazard: a nested `wwwroot` copy triggers **`BLAZOR106`** from a second `ReconnectModal.razor.js`, so the publish-output rule (publish **outside** `WebEditor/`) must be respected by the new project too |
| **(c) Ship only the browser artifacts as the reusable unit; each host writes its own thin component** | No new .NET project | Reuse is real at the browser layer but every host re-implements lifecycle, disposal races and notification bounding, which are the exact things that must be identical across hosts. Rejected: it multiplies the failure modes WE-M1.5 spent three corrective rounds closing |

**Recommendation: (b)**, introduced at **WE-M1.6-B**, with `WebEditor.csproj` as its first consumer (the article-page
reference integration), as recorded in **AD-C16-01**. The reason is reuse, not appearance: lifecycle, disposal and
notification semantics must be identical for RiverAtrium and for this repository's own reference page, and (a) makes
that identity a convention rather than a shared artifact. If the Project Lead prefers (a), no other decision in §9
changes; only AD-C16-01 and the isolation gate's project list do.

---

## 3. Reconciliation with the accepted records

| Accepted record | What WE-M1.6 must preserve | Where WE-M1.6 touches it |
|---|---|---|
| **ADR-005** (revision 1.0, approved baseline (a)) | Whole-document transport, batched, no transaction transport; the **256 KiB / 512 KiB** mismatch was deliberately **not** reconciled at WE-M1.0 and is recorded as **SEC-08** | Proposed amendment: one reviewed **production transport allowance** enforced in both directions with a typed refusal, see **AD-C16-06** |
| **ADR-012** (revision 1.12, accepted) | AD-P01 canonical authority unchanged by the browser; AD-P02 one browser-local session is the single interaction authority; AD-P03 editing in TypeScript, Blazor is host only; AD-P04 controlled input with refusal first-class; AD-P05 bidirectional bridge, no silent snapping, no stale coordinates; AD-P06 limited flow rendering profile; AD-P07 bounded retention; **AD-P08 development isolation enforced at artifact, asset-set and route level** ("hiding a navigation link is not sufficient isolation", TD-67) | Proposed supersession of **Q-P09** ("development-only … not a production-facing editor API") for the shared browser module's *availability*, with AD-P08 **strengthened**, not relaxed, see **AD-C16-02** |
| **ADR-013** (adopted at 1.3) | One owned `History` per session; document **replacement retires the history and starts a new one**; export records nothing; disposal is terminal and idempotent; sessions fully independent (AD-H12); allowances `maxHistoryUndoGroups` 50 / 200, `maxHistoryRetainedNodes` 32 768 / 131 072, `maxHistoryRetainedPayloadBytes` 8 MiB / 32 MiB, hosts may tighten, never loosen | The host contract exposes history **availability** only; it never configures, reads or replays history, see **AD-C16-10** |
| **ENGINE_API.md** (revision 1.21) | Snapshots, mappings and histories are unforgeable (`WeakSet` plus a module-private construction token); `snapshotId` is opaque and never derived from revision or content | The component's **change token** is likewise opaque and component-owned; no engine-owned object crosses the interop boundary as data, see **AD-C16-05** |
| **ARCHITECTURE.md** (revision 1.2) | Conceptual Host API `Load / GetSnapshot / Execute / SetReadOnly / Dispose`, events `changed(revision, dirty)`, `selectionChanged`, `diagnostics`, `resourceRequested`; "Do not expose raw DOM as public document API" | `Execute(command)` is **not** adopted, because editing is browser-owned (AD-P03, principle 8). `selectionChanged` and `resourceRequested` are **not** adopted at WE-M1.6. See `WE-M1.6-HostIntegrationContract.md` §3 |
| **WE-FUNCTIONAL-PARITY.md** (revision 1.11) | "The working v1 editor is not removed by any milestone in this matrix. Parity is a precondition for retirement, not a licence to retire early." | The reference integration is **additive**, see **AD-C16-09** |

---

## 4. Proposed component hierarchy

```text
WebEditor.Component (proposed Razor Class Library)
+-- Editor.razor                 the public component; @rendermode InteractiveServer; @implements IAsyncDisposable
+-- EditorStates.razor           loading / empty / read-only / error presentation states
+-- EditorToolbar.razor          the supported control surface, driven by toolbarState()
+-- Editor.razor.css             component-owned presentation only; css/editor.css is not modified
+-- EditorOptions.cs             configuration record passed to the adapter
+-- EditorDocumentChange.cs      bounded change notification record
+-- EditorLoadResult.cs          typed load / validation outcome
+-- EditorExportResult.cs        typed export outcome, including transport refusal
+-- EditorFault.cs               recoverable versus terminal fault classification
+-- EditorLifecycleState.cs      the lifecycle states named by the contract
+-- _Imports.razor
```

The host supplies the identity of the container element it wants edited; the component supplies the identity of the
projection container. **The component's markup never contains the document.**

---

## 5. Dependency rules, normative for WE-M1.6

1. One `EditorSession` per component instance; one `History` per session (ADR-013, AD-H12).
2. The component resolves the engine asset's fingerprinted URL through `Assets[...]` and passes that URL to the
   adapter; the adapter imports it once. The browser module carries no engine import, so one module object serves host,
   adapter and session (Q-P05, D-P01-02).
3. The component places the projection root through the session's painter seam and nowhere else. A Blazor rerender
   re-emits the component's own markup, never the document.
4. The engine, the browser layer and the session are never subclassed, patched or wrapped by .NET code.
5. No .NET type may hold a canonical document as its working state. The host may hold the bytes it loaded and the
   bytes it exported, and must say which.
6. Selection, keyboard handling, event listeners, observers and transient command targets stay instance-scoped. The
   accepted session already satisfies this: `attachSelection`, `attachEditing` and `attachClipboard` take the owner
   `Document`, and `dispose()` releases the selection controller, editing host, formatting controller, clipboard
   controller, command target, composition record, navigator geometry, bridge, renderer, diagnostics, performance
   samples and history.

---

## 6. WP5 — Production assets and development isolation

### 6.1 The boundary as it stands

| Mechanism | Evidence |
|---|---|
| `WebEditorDevTooling` defaults to `false` in `WebEditor/WebEditor.csproj`, and the `Content Remove` list excludes `Components/Playground.razor`, `Components/Pages/Playground.razor`, `Components/PlaygroundPanel.razor`, `Components/EngineInterop.razor`, `wwwroot\js\browser\**`, `wwwroot\js\playground\**` and `wwwroot\js\engine-interop\**` | `WebEditor/WebEditor.csproj` |
| The engine is published to production unconditionally: `publish-to-blazor.mjs` writes `WebEditor/wwwroot/js/engine/index.mjs` | `WebEditor/EditorEngine/tools/publish-to-blazor.mjs` |
| The browser layer, the Playground bundle and the interop harness are published only through `publish-playground-to-blazor.mjs`, whose outputs sit under the excluded prefixes | `WebEditor/EditorEngine/tools/publish-playground-to-blazor.mjs` |
| The gate asserts absence: `EXCLUDED_ASSETS` contains `wwwroot/js/browser/index.mjs`, `wwwroot/js/playground/index.mjs`, `wwwroot/js/engine-interop/verification.mjs`; `EXCLUDED_URLS` contains `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs`, `/js/engine-interop/verification.mjs`; `REQUIRED_URLS` pins `['/js/engine/index.mjs', 200]`; the engine is pinned at `ENGINE_BYTES = 424_678` / `ENGINE_SHA256 = fcf8b97c…` | `WebEditor/EditorEngine/tools/verify-production-isolation.mjs` lines 39–60 |
| The gate's own success message states the intent: *"the default production publication excludes the Playground, the browser layer and the verification harness, and preserves the pinned engine asset byte for byte"* | same file, line 198 |

So today the canonical engine **is** in production and **nothing that can drive it** is. The v2 stack is reachable only
through development-only surfaces. WE-M1.6 must change exactly that one fact.

### 6.2 Proposed production packaging architecture

1. **The canonical engine artifact is untouched.** Same build, same bytes, same digest, same `REQUIRED_URLS` pin. Any
   change to `424_678` / `fcf8b97c…` at WE-M1.6 is a regression signal, not a packaging detail.
2. **The shared browser module becomes production-available.** It is one module, consumed by both the development driver and
   the production adapter, and it is digest-pinned as **present** — but at its **acquired** identity, not at the CP0 baseline
   digest (**F-C16-01**, see **AD-C16-02**). Three identities are distinguished: the **CP0 baseline artifact** (260 723 bytes
   `3b329933…`, a historical record of what CP0 verified), the **canonical engine artifact** (byte-identical, pinned), and the
   **future authorized shared browser artifact**, whose identity is measured and recorded at **WE-M1.6-A** and then re-verified
   at B, C and D.
3. **A production browser adapter is added inside the browser layer**, not as a new bundle family: it is an entry point
   of the shared browser module (see **AD-C16-03**). Its output is the same `wwwroot/js/browser/index.mjs`, and adding it —
   together with the relocated response-budget machinery — is what changes that file's digest.
4. **The Playground bundle, the verification harness asset and the four development `.razor` files stay excluded**, and
   `WebEditorDevTooling` must not be required for ordinary editor operation.
5. **Deterministic generation and identity verification are preserved**: every published production asset is digest-pinned
   in the gate, so "production contains the browser layer" cannot quietly mean "production contains *some* browser layer".
   The pin is established by **measurement at the checkpoint that changes the artifact**, not by carrying a stale digest forward.

**Deferred refinement (do not do it at WE-M1.6-A):** a variant that strips development-only exports from the browser
bundle to produce a smaller production artifact. It is rejected for this milestone because it creates a **second
artifact identity** for the same module at one point in time and risks the accepted shared-module rule (D-P01-02 / Q-P05):
host, adapter and Playground must resolve one engine module object. Size is not a WE-M1.6 objective.

### 6.3 Proposed revised production isolation gate

This is a **proposed amendment** to the gate, to be implemented at **WE-M1.6-A**. Every current assertion is kept;
two rows change polarity and new rows are added.

| Row | Today | Proposed |
|---|---|---|
| `wwwroot/js/browser/index.mjs` | asserted **absent** (`EXCLUDED_ASSETS`) | asserted **present and digest-pinned at the identity acquired at A** — the byte length and SHA-256 measured from the generated file in the same change, **not** the CP0 baseline digest |
| `/js/browser/index.mjs` | asserted **not served** (`EXCLUDED_URLS`) | asserted **served, HTTP 200** (`REQUIRED_URLS`) |
| `wwwroot/js/playground/index.mjs`, `wwwroot/js/engine-interop/verification.mjs` | asserted absent | **unchanged** |
| `/playground`, `/engine-interop`, `/js/playground/index.mjs`, `/js/engine-interop/verification.mjs` | asserted not served | **unchanged** |
| `/js/engine/index.mjs` 200 and the engine byte pin at `424_678` / `fcf8b97c…` | asserted | **unchanged, and re-asserted unchanged** — this is the gate's proof that WE-M1.6 did not fork the engine |
| **new** | — | the production component's route and its own assets are **served**, and the component **initialises** with `WebEditorDevTooling` at its default |
| **new** | — | the published production HTML contains **none** of the development control identities: `we-playground-toolbar`, `we-playground-history`, `we-playground-color`, `we-playground-highlight`, `we-playground-link`, `we-playground-probe`, `we-playground-selection`, `we-playground-open-file`, `we-playground-sample-select`, `we-playground-stage`, and none of the development control labels — "Toggle developer tools", "Enable editing", "Disable editing", "Inspect canonical JSON", "Probe a coordinate", "Inspect the selection", "Show diagnostics", "Show interaction performance", "Clear interaction performance samples", "Show toolbar state", "Show editing state", "Show history state", "Show clipboard state", "Re-project", "Detach playground", "Open pasted DJSON" |
| **new** | — | a browser-console assertion that a default-publication page loads the browser module and reaches a document state without any development-only symbol being reachable from the published page |
| **new (F-C16-06)** | — | the same assertions run against an **independent consumer** that references only the component library: both artifacts served at the acquired digests, no development asset present, no development control identity present, and the component initialising — so the library cannot become an alternative route for leaking development assets |
| **new (F-C16-06)** | — | the component library contributes **exactly one** copy of each artifact to the consumer's static web asset set, and no publish output is nested inside the consuming application (the `BLAZOR106` condition) |

The gate's success message must be revised in the same change, because the current wording would otherwise assert
something the publication no longer does.

**Which stage owns which assertion (C05).** The rows above are not all satisfiable at one checkpoint, and an A-stage exit
condition must not require a component that does not yet exist:

| Stage | What is verified | What is **not** required |
|---|---|---|
| **A — shared browser adapter and asset identity** | The browser artifact present and digest-pinned at the identity **acquired in the same change**; the engine artifact unchanged at 424 678 bytes / `fcf8b97c…`; the Playground and interop-harness assets and routes still absent from a default publication; the revised gate's success message | The Razor component, its route, its CSS or any consumer application |
| **B — reusable component library** | An **independent consumer** that references only `WebEditor.Component`: both artifacts served at their reviewed digests, exactly one copy of each, no nested publish output, no development asset or development control identity present, and the component initialising | The production article route or the repository's application project |
| **C — production UI and reference route** | The component's own route and assets served at the application's default configuration, the development control identities and labels absent from the published HTML, and the console assertion that no development-only symbol is reachable | — |
| **D — complete production integration** | The above together, on the reference article page, with the v1 editor still present and unchanged | Retirement of the v1 editor |

The two **new (F-C16-06)** rows are therefore **B-stage** assertions, and the component-route and HTML-content rows are
**C-stage**. A-stage proves only the adapter and the artifacts.

---

## 7. WP6 — Production editor UI

### 7.1 Controls exposed, and where their availability comes from

| Control | Backing session call | Availability source |
|---|---|---|
| Undo | `undo()` | `historyAvailability()` / `toolbarState()` |
| Redo | `redo()` | `historyAvailability()` / `toolbarState()` |
| Bold, Italic, Underline, Strikethrough, Superscript, Subscript | `toggleMark(kind)` | `toolbarState()` |
| Text colour | `setColor('color', hex)` | `toolbarState()` |
| Highlight | `setColor('highlight', hex)` | `toolbarState()` |
| Hyperlink | `setLink()` | `toolbarState()` |
| Clear formatting | `clearFormatting()` | `toolbarState()` |
| Selection affordance | `attachSelection()`, `currentSelection()`, `establishCaret()` | mode |

`toolbarState()` is the single authority for enabled/disabled presentation; the component must not compute its own
guess. Colour and highlight remain the accepted independent controls, so the combined foreground-plus-highlight case
stays covered by the existing suite rather than being re-invented.

### 7.2 Controls deliberately absent

| Excluded | Why |
|---|---|
| "Toggle developer tools" | development-only diagnostic surface |
| "Enable editing" / "Disable editing" (the Edit On/Off toggle) | mode is a **host** decision surfaced as a component parameter, never an in-page toggle |
| "Inspect canonical JSON", "Open pasted DJSON", "Probe a coordinate", "Inspect the selection", "Capture command target" | transaction/geometry diagnostics and raw-JSON controls |
| "Show diagnostics", "Show interaction performance", "Clear interaction performance samples", "Show toolbar state", "Show editing state", "Show history state", "Show clipboard state", "Re-project", "Detach playground" | projection, geometry, performance and lifecycle diagnostics |
| Sample selector, "New empty document", file `<input type="file">` | opening, saving and choosing documents are host responsibilities |
| Anything for paragraph alignment, images, tables, pagination, rich-text clipboard, word-level undo | not implemented; a button would advertise capability the engine does not have |

The v1 toolbar is **not** reused: it advertises M2-era capability that the v2 engine does not provide.

### 7.3 UI states

| State | Presentation |
|---|---|
| Loading | the surface is present and inert; no control is enabled; no partial document is shown |
| Empty document | explicit "empty" presentation distinct from "loading" and from "error"; the accepted `initialize()`-without-document semantics mean this state is real, not hypothetical |
| Editable | controls enabled per `toolbarState()` |
| Read-only | the surface renders, selection remains visible and navigable, every mutation control is disabled and refused at the session layer, and the mode is stated in the UI |
| Error | the failure is named and bounded; recoverable faults keep the surface, terminal faults retire the instance |

### 7.4 Keyboard and focus

Focus stays on the editing surface; the toolbar is reachable by keyboard and its controls are labelled; shortcuts
follow the accepted editing host (Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo, Command variants on macOS) rather than
inventing new ones. Read-only must not trap focus or hide the caret. The accepted `suspendEditing()` state is the
safe non-editable presentation entered on projection failure, so a projection problem never leaves a live
`contenteditable` surface that the session is not observing.

---

## 8. Article-page reference integration

The reference integration is **additive**. Evidence for the additive rule: `WE-FUNCTIONAL-PARITY.md` §6 states that
the working v1 editor is not removed by any milestone in the matrix, and that parity is a precondition for retirement,
not a licence to retire early.

| Element | Approach |
|---|---|
| Route | a new reference route (proposed `/v2-editor`) hosting the production component against the existing article workflow |
| Existing workflow | `/add-article` and the v1 `WebEditor.razor` are left running and unchanged |
| Document source | the host page loads the article's canonical DJSON v2 bytes and passes them to the component; the component never fetches |
| Save path | the host calls the component's export, then persists through the existing article service; the component has no persistence role |
| Output contract | pinned canonical DJSON v2 — `schema: "djson"`, `version: 2`. The legacy `we-content` envelope must not be emitted |
| v1 retirement | explicitly **out of scope** for WE-M1.6; recorded as a later decision, see **AD-C16-09** |

---

## 9. Proposed architectural decisions

Every decision below is **Proposed — awaiting Project Lead approval**. Nothing here is adopted.

### AD-C16-01 — The reusable component lives in a Razor Class Library

- **Repository evidence.** `WebEditor/WebEditor.csproj` is an application project that owns the isolation switch,
  `_Imports.razor`, `MainLayout` and the four development `.razor` exclusions. `WebEditor/Components/WebEditor.razor`
  is v1 and is consumed by `WebEditor/Components/Pages/AddArticle.razor`. CI already documents the nested-`wwwroot`
  hazard: `verify-production-isolation.mjs` lines 23–24 state that publish output goes at the repository root because
  "a nested publish output is enumerated as a second copy of the static web assets and the host build fails with
  `BLAZOR106`".
- **Alternatives.** (a) keep the component inside `WebEditor.csproj`; (b) a Razor Class Library referenced by the app
  and by future hosts; (c) ship only browser artifacts and let each host write its own component.
- **Recommendation.** (b), introduced at **WE-M1.6-B**, with `WebEditor.csproj` as first consumer. The new project's
  static assets must follow the same publish-outside-`WebEditor/` rule the gate already encodes.
- **Benefits.** One lifecycle, one disposal contract, one notification bound for RiverAtrium and for this repository's
  own reference page; the app cannot fork the component without the fork being visible.
- **Risks / trade-offs.** One extra project, one extra static-web-assets root, and a real `BLAZOR106` hazard if the
  asset roots are handled carelessly. This is the only decision that adds a project, and it is justified by reuse, not
  appearance.
- **Affected contracts.** `WebEditor.csproj` (reference only), the isolation gate's asset list, WE-M1.6-B exit criteria.
- **Required verification.** A default-`WebEditorDevTooling` build of the app resolves the component from the library,
  publishes once, and the gate's asset assertions still hold.
- **Status.** Proposed — awaiting Project Lead approval. If the Project Lead prefers (a), no other decision changes.

### AD-C16-02 — The shared browser module becomes production-available at an acquired identity

*(revised at CP0-R1 for **F-C16-01**; the superseded wording is preserved in **§9.2**)*

- **Repository evidence.** `WebEditor.csproj` excludes `wwwroot\js\browser\**`; `verify-production-isolation.mjs`
  lines 44 and 53 assert `wwwroot/js/browser/index.mjs` absent and `/js/browser/index.mjs` not served; the engine is
  nevertheless published to production by `publish-to-blazor.mjs`. `browser/src/index.ts` records the Q-P09 position
  that the browser layer is development-only and not a production-facing editor API.
- **The correction.** The CP0 wording "published to production unchanged" at `260_723` bytes / `3b329933…` was
  **self-contradictory**: AD-C16-03 adds an entry point to the same module and moves the response-budget machinery into
  it, which necessarily changes its bytes. A module cannot gain an adapter and keep the digest of the module without one.
- **Three identities, now distinguished.** (1) the **CP0 baseline browser artifact** — 260 723 bytes / `3b329933…` —
  a historical record of what CP0 verified, which no later checkpoint is required to reproduce; (2) the **canonical
  engine artifact** — 424 678 bytes / `fcf8b97c…` — which must remain **byte-identical** and is re-pinned unchanged;
  (3) the **future authorized shared browser artifact**, whose identity is **acquired** at **WE-M1.6-A** by measurement
  in the same change that adds the adapter, and is then re-verified unchanged at B, C and D **unless** a later checkpoint's
  own authorized browser-layer change requires it to move again — in which case that checkpoint re-acquires it the same
  way, records the previous identity as historical, and leaves the engine pin untouched (C05).
- **Alternatives.** (i) publish the module at its acquired identity, pinned as present; (ii) build a stripped production
  variant so the published bytes stay close to today's; (iii) inline the browser layer into the Playground bundle and
  promote that bundle.
- **Recommendation.** (i). The identity is **measured, recorded and pinned at A**, never carried forward as a stale
  expectation. (ii) is rejected — it creates a second artifact identity for one module at one time and risks the accepted
  shared-module rule (D-P01-02 / Q-P05). (iii) is rejected — promoting the Playground bundle would put diagnostics into
  production. A later checkpoint may re-acquire the identity when its own authorized browser-layer change requires it;
  the engine artifact is not in that class.
- **Benefits.** One browser module identity for development and production at every point in time; the production
  component cannot drift from the behaviour the accepted suites exercise; the engine pin proves the engine was not forked.
- **Risks / trade-offs.** Production gains roughly a quarter of a megabyte of module it did not have. The isolation gate
  must be revised **in the same change** that changes the artifact, or it asserts a falsehood; and an acquired digest must
  be recorded honestly as measured rather than presented as a pre-existing accepted constant. Development isolation is
  **strengthened** by the new negative HTML assertions, not relaxed.
- **Affected contracts.** ADR-012 **Q-P09** (proposed supersession for *availability* only), `verify-production-isolation.mjs`,
  `publish-playground-to-blazor.mjs` or a new production publish step, WE-M1.6-A exit criteria.
- **Required verification.** Digest-pinned presence at the acquired identity in the published output; the component
  initialises with `WebEditorDevTooling` at its default; the engine digest is unchanged; Playground and harness assets and
  routes remain absent.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-03 — One production browser adapter inside the browser layer

*(revised at CP0-R1 for **F-C16-01**: the consequence for artifact identity is now stated here rather than hidden in
AD-C16-02)*

- **Repository evidence.** The only existing driver is `playground/src/index.ts`. The engine-injection refusal
  (`missingEngineCapability`) and the response-budget fitting helpers (`wrapperBytes`, `fitTextResponse`,
  `fitFindingsList`) live in `playground/src/host.ts`, i.e. inside the development driver.
- **Alternatives.** (i) a production entry point in the shared browser module; (ii) .NET calling `EditorSession`
  directly; (iii) reuse `playground/src/host.ts` from production.
- **Recommendation.** (i). (ii) is rejected: it would duplicate the engine-injection and budget-fitting logic and put
  interaction policy in .NET, against AD-P03 and principle 8. (iii) is rejected: it drags the Playground surface into
  production.
- **Stated consequence.** Adding this entry point, and relocating the response-budget machinery out of the development
  driver and into the browser layer, is precisely **what changes the shared browser artifact's digest**. AD-C16-02 and
  AD-C16-03 are therefore one coupled change: the adapter lands, the module is rebuilt, the new digest is measured, and
  the gate is updated in the same step. Neither decision can be made while claiming the other's artifact is unchanged.
- **Benefits.** Engine wiring and response bounding exist once, in the layer that owns them; the Playground and the
  production component share them without sharing UI.
- **Risks / trade-offs.** The browser module gains a second entry point; the isolation gate must prove the *development*
  entry point is still absent, which AD-C16-02's new rows do.
- **Affected contracts.** `browser/src/index.ts` export surface, ADR-012 Q-P09, WE-M1.6-A.
- **Required verification.** The production page reaches a document state without importing anything under `playground/`;
  the accepted browser suites still pass unchanged; the acquired digest is the one the gate pins.

### AD-C16-04 — Per-instance engine root claim

- **Repository evidence.** `browser/src/engine.ts` defines `PLAYGROUND_ROOT = 'we-playground'`, a single fixed root
  name, and the accepted single-engine-instance proof rests on that claim being taken once.
- **Alternatives.** (i) keep one fixed root, so two production editors cannot coexist; (ii) derive a per-instance root
  name from a host-supplied instance token and release it on dispose.
- **Recommendation.** (ii). The token is minted by the component, passed to the adapter, and released in `dispose()`.
- **Benefits.** Multiple simultaneous editor instances become a verifiable property rather than an aspiration, which
  is what ADR-013 AD-H12 session independence requires of *sessions*.
- **Risks / trade-offs.** Root-name lifecycle bugs (leaked claim after dispose, double release) are exactly the class
  WE-M1.5 spent corrective rounds on; the verification plan must test acquire/release explicitly.
- **Affected contracts.** `browser/src/engine.ts`, the adapter, WE-M1.6-B multiple-instance verification.
- **Required verification.** Two instances initialise, edit independently and dispose independently; a disposed instance
  releases its root; a third instance can then claim it.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-05 — Host API shape: whole-document transport, no `Execute`, bounded notifications

- **Repository evidence.** `ARCHITECTURE.md` (revision 1.2) proposes the conceptual host API `Load / GetSnapshot /
  Execute / SetReadOnly / Dispose` with events `changed(revision, dirty)`, `selectionChanged`, `diagnostics`,
  `resourceRequested`. ADR-005 approved baseline (a) is whole-document batched transport. `ENGINE_API.md` (revision
  1.21) makes snapshots, mappings and histories unforgeable and `snapshotId` opaque.
- **Alternatives.** (i) adopt `Execute(command)` in .NET; (ii) keep editing browser-owned and transport only whole
  documents on explicit Load/Export plus bounded scalar notifications.
- **Recommendation.** (ii). `Execute` is **not** adopted — it would create a second dispatcher and a per-keystroke
  round trip (principles 3, 6, 8; AD-P03). `selectionChanged` and `resourceRequested` are **not** adopted at WE-M1.6:
  selection is browser-owned and no resource loading is in scope. The notification payload is bounded scalars only:
  `{changeToken, revision, dirty, mode, historyAvailability}`.
- **Benefits.** One dispatcher; no per-keystroke .NET or SignalR traffic; the document crosses the boundary only when
  the host explicitly asks; no engine-owned object is serialised.
- **Risks / trade-offs.** Hosts cannot drive individual commands from .NET — that is the point, but it must be stated
  so a future host does not try. Hosts get no selection events, so any selection-aware UI must be built in the browser
  layer.
- **Affected contracts.** `ARCHITECTURE.md` Host API section (proposed amendment), ADR-005, the new component API.
- **Required verification.** A keystroke burst produces no .NET round trip; notifications carry only the bounded fields;
  a document crosses only on Load/Export.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-06 — Bounded chunked document transfer, reconciled with the accepted import allowance

*(revised at CP0-R1 for **F-C16-02**; the superseded raw-size ceiling is preserved in **§9.2**)*

- **Repository evidence.** ADR-005 records the **256 KiB `DotNetSyncMaxBytes` vs 512 KiB SignalR frame** mismatch as
  deliberately unreconciled at WE-M1.0; `WE-SECURITY-REGISTER.md` line 42 carries **SEC-08** as 🔴 HIGH, Open,
  resolution milestone **WE-M5.3**, "no document-size limit enforced end-to-end". The v1 interop already has the
  pattern: `dotnet-sync.js` `getDotNetSyncMaxBytes`, `reportDotNetSyncLimitExceeded`, `handleDotNetSyncError` (silent
  when `this.disposed`). `browser/src/limits.ts` sets `maxImportBytes` at 2 MiB with an 8 MiB ceiling and
  `maxInteropResponseBytes` at 64 KiB with a 128 KiB ceiling and a **supported minimum of 4 KiB** (`MIN_INTEROP_RESPONSE_BYTES`,
  `browser/src/limits.ts:209`), below which the configuration is reported and the budget raised to that minimum.
- **The correction.** A raw-document ceiling is **not** a message ceiling. A 512 KiB document cannot fit inside a 512 KiB
  message once the protocol envelope, JSON encoding and escaping are counted, and the serialized size is larger than the
  document's UTF-8 bytes. Any ceiling expressed only in raw document bytes is therefore unsound.
- **Alternatives.** (i) raise the SignalR limit; (ii) widen `maxImportBytes`; (iii) one whole-document message under a
  raw-size ceiling; (iv) **bounded chunked transfer** of one immutable document, with **three distinct boundaries** —
  ordinary import, ordinary export and recovery export — rather than one allowance borrowed across all three.
- **Recommendation.** (iv), as specified in `WE-M1.6-HostIntegrationContract.md` **§6.2**, **§6.4** and **§6.5**. In outline:
  the **ordinary import** boundary stays the accepted `maxImportBytes` gate, applied to encoded bytes before decode, and is
  **not** treated as a bound on the serialized size of an edited document; the **ordinary export** boundary (`maxDocumentExportBytes`)
  is derived from the transport's effective per-message allowance in force; and the **recovery export** boundary is the engine's
  own canonical serialization bound, `WireLimits.maxEncodedBytes` = 67 108 864 bytes (`src/validation/limits.ts:24`). (i) is
  explicitly rejected. (ii) is rejected. (iii) is rejected as unsound.
- **Chunk size is derived, never fixed.** A default of 48 KiB of encoded payload is **not** accepted as inherently safe: under
  the accepted `serializedBytes` / `escapeBytes` model (`browser/src/limits.ts:372`) the host encoder can expand markup and
  non-ASCII text six times, so 48 KiB of payload may reach roughly 288 KiB on the wire — over the 64 KiB default response
  allowance. The chunker accumulates canonical text until the **measured** encoded cost, including the declared response
  overhead (`publish()` / `responseOverheadBytes`, `browser/src/diagnostics.ts:162`), would exceed the allowance in force.
  A conservative default for review is **8 KiB of canonical text**; at the 4 KiB supported minimum the derived bound falls to
  roughly 600 bytes, which is small but valid — the reason the bound is computed rather than fixed.
- **Growth is handled, not deferred.** Because the ordinary message limit is no longer the document limit, a document that
  grows through valid editing past an ordinary message limit still exports: an ordinary `ExportAsync()` above the export
  boundary is a named `documentExportLimitExceeded` refusal, and the bounded **recovery export** path serializes the current
  committed state up to the engine's canonical bound, returning `RecoveryOnly = true` and whether the result can be re-imported.
  The accepted 30 000-character sparse and 60 000-character formatted workloads must load, edit and export successfully in
  **both** ordinary and recovery form. A successful edit must never strand the user with an unsavable document; if the
  document exceeds even the engine's serialization bound, `documentNotSerializable` names that case, no partial JSON exists
  (`src/serialization/writer.ts` refuses `OUTPUT_OVERSIZED` and `serializeDocument` returns empty text), and the save is **not**
  acknowledged. The exact remaining boundary is stated in the contract rather than papered over by widening an allowance.
- **Integrity and atomicity.** Each transfer carries an identity, a sequence and an aggregate byte count; the whole payload
  digest is verified before publication; publication goes through the accepted prepare-then-commit path so a partial
  transfer can never become the active document; an interrupted transfer is cancelled and cleaned up; at most one transfer
  is in flight per instance. The expected change token is re-checked at the browser-local commit point **after** the last
  chunk (C02).
- **No per-keystroke serialization check.** Transport bounding is enforced at the explicit transfer boundary. Adding a
  whole-document serialization check to every keystroke to police message size would reintroduce the cost principle 6
  forbids.
- **Benefits.** Documents of realistic size round-trip regardless of message size; failure is a named refusal with a
  bounded recovery path; the accepted import allowance keeps its accepted meaning and is neither widened nor borrowed.
- **Risks / trade-offs.** A chunked transfer mechanism is new machinery, and its effective message ceiling is a
  **measured** property of the supported transports rather than a constant I can assert from documentation — and it must be
  measured **in a live Blazor host**, since a browser-only test does not exercise the SignalR boundary (C05). SEC-08 stays
  **Open** at WE-M5.3; this decision narrows the component's exposure and must not be reported as closing it.
- **Affected contracts.** ADR-005 (proposed amendment), SEC-08 row wording, `browser/src/limits.ts`, the component
  load/export API, WE-M1.6-A (mechanism) and WE-M1.6-B (component use).
- **Required verification.** Load, edit and export of the 30 000 and 60 000-character workloads in ordinary form; a document
  grown past the ordinary export boundary exports through the recovery path with `RecoveryOnly` reported and dirty state
  preserved; a truncated or digest-mismatched transfer refuses without publishing or acknowledging; the accepted
  `oversizeImport` behaviour is unchanged; the per-message bound is measured against the 64 KiB default **and** the 4 KiB
  supported minimum in the live interop host.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-07 — Lifecycle: rerender is inert; disconnection is browser-detected and instance-preserving

*(revised at CP0-R1 for **F-C16-05**; the superseded wording is preserved in **§9.2**)*

- **Repository evidence.** `session.ts` `dispose()` **declines** (returns `false`) while an update is in flight and
  otherwise releases selection, editing host, formatting, clipboard, command target, composition record, navigator
  geometry, bridge, renderer, diagnostics, performance samples and history; `open()` refuses reentrantly while
  `sessionUpdating`; `setEditing(true)` re-projects so `contenteditable` is never an unexpected native change;
  `suspendEditing()` is the safe non-editable state entered on projection failure; `initialize()` deliberately creates
  no document. `Components/Layout/ReconnectModal.razor.js` detects state browser-side through
  `components-reconnect-state-changed` (`show` / `hide` / `failed` / `rejected`), calls `Blazor.reconnect()` which
  returns a boolean and can throw, can call `Blazor.resumeCircuit()`, and can `location.reload()`; its retry path
  `retryWhenDocumentBecomesVisible()` is **unbounded**. `Components/WebEditor.razor` `DisposeAsync` swallows
  `JSDisconnectedException` and proceeds to release the root claim anyway.
- **The correction.** A `JSDisconnectedException` is not a lifecycle notification: it arrives only when a call is already
  being attempted, and **a successful `Blazor.reconnect()` keeps the same component instances running** — it only closes
  the modal. CP0's assumption that a reconnected circuit is a new component instance is therefore wrong, and a disposal
  that releases the engine root claim after swallowing a disconnect reports cleanup that did not happen.
- **Alternatives.** (i) re-attach the session on circuit reconnection; (ii) treat a disconnected circuit as terminal for
  that component instance, with `ReconnectModal.razor` remaining the existing circuit-loss surface; (iii) detect
  disconnection **browser-side** through the reconnect-state events, keep the instance and its session intact, and
  re-synchronise on reconnection.
- **Recommendation.** (iii) for detection and instance preservation, with (i)'s full session re-attachment **deferred**.
  States: `Attached` (no document) → `ReadyEmpty` / `ReadyLoaded` → `Disconnected` → `Detached` → `Disposing` →
  `Disposed` / `DisposeFailed`. Rerender is a **no-op** against the browser surface — the projection is placed only through
  `setProjectionPainter()`. Host document replacement is refused while `sessionUpdating` is true, and the session's own
  `reentrant` refusal is surfaced rather than retried. **Editing is suspended while host communication is unavailable**
  (C04): committed document state, history and dirty state are retained, nothing is authored into a disconnected instance,
  and editing resumes **only** to the host's current editing authorization — a previously read-only instance stays read-only
  unless explicitly reauthorized. Retry is bounded and driven by the browser's update-completion event, never by a timer or
  a document-visibility loop, and the component does not depend on the application's `ReconnectModal.razor.js`: it listens
  for an interactive host's reconnect-state events itself and accepts the explicit `noteHostConnectionState` bridge
  (`WE-M1.6-HostIntegrationContract.md` §7.6). Where the host reloads the page on definitive loss, the component makes unsaved
  canonical data visible and exportable **before** that reload and claims nothing afterwards.
- **Benefits.** No second session per page after a reconnect; no rerender can clobber active interaction state; disposal
  races resolve in the session's own terms; a declined disposal is reported as declined rather than as completed cleanup.
- **Risks / trade-offs.** Browser-side detection depends on Blazor's reconnect-state events, whose behaviour is
  host-configuration dependent; the exact definitive-circuit-loss signal must be verified at WE-M1.6-B rather than assumed.
- **Affected contracts.** `Components/Layout/ReconnectModal.razor.js` (read-only reference), the component lifecycle,
  ADR-013 disposal terminality, WE-M1.6-B.
- **Required verification.** A disconnected instance keeps its document, edits and history and refuses to lose them;
  reconnection to the same circuit re-synchronises without a second attachment; a declined disposal reports
  `DisposeFailed` and keeps ownership; the root claim is released exactly once.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-08 — The production toolbar is component-owned and capability-exact

- **Repository evidence.** `PlaygroundPanel.razor` lines 398–726 enumerate the development surface, including
  "Toggle developer tools", "Enable editing", "Disable editing", "Inspect canonical JSON", "Probe a coordinate",
  "Show interaction performance" and "Detach playground". The v1 toolbar in `WebEditor.razor` advertises M2-era
  capability.
- **Alternatives.** (i) reuse the v1 toolbar; (ii) reuse the Playground toolbar minus hidden controls; (iii) a new
  component-owned toolbar driven by `toolbarState()`.
- **Recommendation.** (iii), with the exact control set in §7.1 and the exclusions in §7.2.
- **Benefits.** The UI cannot advertise capability the engine lacks; availability comes from the session, not from a
  .NET guess.
- **Risks / trade-offs.** A new toolbar to test; no shortcut to reuse.
- **Affected contracts.** the component, WE-M1.6-C, the isolation gate's negative HTML assertions.
- **Required verification.** Published production HTML contains none of the development control identities or labels.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-09 — Article integration is additive; v1 retirement is out of scope

- **Repository evidence.** `WE-FUNCTIONAL-PARITY.md` §6: "The working v1 editor is not removed by any milestone in
  this matrix. Parity is a precondition for retirement, not a licence to retire early." `/add-article` and
  `WebEditor.razor` are the working v1 path.
- **Alternatives.** (i) replace the v1 editor on `/add-article`; (ii) add a reference route hosting the production
  component.
- **Recommendation.** (ii), with v1 untouched and retirement deferred to a later milestone.
- **Benefits.** The product owner can exercise the production component in a realistic context without a flag-day
  risk; regression evidence for v1 is preserved.
- **Risks / trade-offs.** Two editors coexist in the product for a period, which is a UX decision the Project Lead
  must accept knowingly.
- **Affected contracts.** `Components/Pages/`, ROADMAP, parity matrix.
- **Required verification.** v1 `/add-article` behaviour is unchanged; the reference route initialises in a default
  production publication.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-10 — Document ownership and the component-owned change token

*(revised at CP0-R1 for **F-C16-04**)*

- **Repository evidence.** ADR-013: document **replacement retires the history and starts a new one**; export records
  nothing; `snapshotId` is opaque and never derived from revision or content (`ENGINE_API.md` revision 1.21).
- **Ownership split.** The **host** owns the bytes it loaded and the bytes it exported, and is authoritative for
  persistence **success**. The **session** owns the live canonical state and the **dirty** fact. The **component** owns an
  opaque **change token** that is never derived from content or from `snapshotId`.
- **Rules.** The token is minted **synchronously at the commit point in the browser**, not by an asynchronous .NET
  callback (see **AD-C16-12**). The host must call export before saving; a save is **never** acknowledged from a change
  notification, and acknowledging a save requires the token that was exported — saving an older export cannot mark a newer
  state clean. Stale asynchronous callbacks are rejected by instance token; unexported committed edits survive until
  export or an explicitly authorised replacement.
- **Alternatives.** (i) reuse the engine's `snapshotId` as the host's revision identity; (ii) a component-minted opaque
  token minted in .NET; (iii) a component-minted opaque token minted in the browser at the commit point.
- **Recommendation.** (iii). (i) would leak an engine-internal identity into host persistence logic and invite
  content-derived revision assumptions. (ii) would make the browser depend on a round trip to learn its own current
  state, against principle 6.
- **Benefits.** Feedback loops are structurally impossible: notifications carry no document, and saves require an
  explicit export qualified by the token that produced the exported bytes.
- **Risks / trade-offs.** Hosts must remember to export; the contract must make that impossible to miss, which is
  why the export method is the only path to saved bytes.
- **Affected contracts.** the component API, ADR-013, WE-M1.6-B.
- **Required verification.** Committed edits made after a notification and before an export are present in the exported
  document; a callback from a retired instance is rejected; exporting an older state and confirming it does not clear
  dirty for a newer state.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-11 — One totally ordered operation sequence per instance

*(new at CP0-R1 for **F-C16-03**)*

- **Repository evidence.** `session.ts` `open()` refuses reentrantly while `sessionUpdating` is true, and `transact()`
  returns a `TransactionOutcome` with `status`, `canonicalAdvanced`, `snapshotGeneration` and `projectionGeneration` —
  the session already distinguishes what happened from what was attempted.
- **Policy.** Load, export, mode change and disposal form **one** sequence per instance, each operation with a named
  **linearization point**. The result of an operation that reached its linearization point is **always delivered**, even
  if a later operation was issued and refused. **Four** outcomes are distinguishable (C03): **refused before commit**,
  **cancelled before commit**, **committed and acknowledged**, and **commit outcome unknown because communication was
  interrupted** — reported as `Outcome = Unknown`, never as `Committed = true`, because the caller holds no evidence
  establishing the commit.
- **Operation receipts.** Each issued operation retains a bounded per-instance **receipt** — `{operationId, expectedToken,
  resultingToken, sequence, outcome}` — so an unknown outcome can be reconciled by `SyncStateAsync()` while the browser
  instance survives. If the instance is gone, the outcome stays **Unknown**; the contract does not manufacture an answer.
- **Replacement authorization.** A replacement must carry the `expectedChangeToken` it is replacing (mismatch →
  `changeTokenMismatch`) and must explicitly declare `discardUnexportedEdits` (unset while edits are unexported →
  `unexportedEditsExist`). The token is validated at the **browser-local commit point**, after the final chunk of a
  multi-chunk transfer, and the same protection applies to `NewDocumentAsync()` (C02). A refused replacement leaves the
  prior document and its accepted session state untouched.
- **Cancellation.** Cancellation **before** the linearization point cancels the operation; cancellation **after** it is
  refused as a rollback rather than silently reversing a committed change. Recovery from an unknown outcome is an
  idempotent re-export compared by token.
- **Benefits.** The host can always answer "did my change take effect?" without a second document authority, and a
  badly-timed call cannot destroy a committed result.
- **Risks / trade-offs.** Requires a per-instance operation queue and receipt store in the adapter, and the host must handle
  the unknown-outcome case by reconciling against the retained receipt rather than assuming a refusal meant failure.
- **Affected contracts.** the component API, ADR-014 **AD-E12**, WE-M1.6-A (browser side) and WE-M1.6-B (component side).
- **Required verification.** A load issued during an in-flight export is ordered, not lost; a refused replacement preserves
  document, selection and history; an interrupted acknowledgement leaves `Outcome = Unknown` and a receipt that reconciles
  on the next state sync; a cancelled-before-commit operation leaves the prior document in force.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-12 — A browser-local commit observer, distinct from history availability

*(new at CP0-R1 for **F-C16-04**)*

- **Repository evidence.** `session.ts` `setHistoryObserver` delivers only a `HistoryAvailability` value, and
  `notifyHistory()` has eleven call sites including `transact()`, which fires on **every** outcome — including no-change
  refusals. `TransactionOutcome` already carries `status` (`applied` / `no-change` / `refused` / `invalid` /
  `snapshot-mismatch`), `canonicalAdvanced`, `snapshotGeneration` and `projectionGeneration`.
- **The correction.** The accepted history availability observer is **not** a document-commit observer. Deriving "the
  document changed" from it would fire on refusals and miss nothing about selection, projection or mode changes.
- **Proposal.** A narrow additional browser-local observer with kinds `commit`, `restored`, `replaced`, `noChange`,
  `refused`, `selection`, `projection`, `mode` and `historyAvailability`, **derived from the existing outcome fields**
  rather than by inventing an engine-level identity. **Document change identity is separated from non-document state**
  (C03): only `commit`, `restored` and `replaced` reach the host's document-change callback; `mode`, `historyAvailability`
  and saved-state acknowledgements travel on a separate state callback or in the operation result. Notification delivery is
  **coalesced to the latest state** in one pending slot per instance, driven by the observer and **not** by undo-group
  closure or history-recording success.
- **Bounded delivery schedule.** One delivery per animation-frame window, one callback in flight, at most three attempts,
  then a `DeliveryFailed` classification with a single fault and reconciliation through `SyncStateAsync()` — an explicit
  schedule, not an unconditional "eventual delivery" claim and not an unbounded retry loop (C03, contract §4.7).
- **Dirty and saved.** Dirty is owned by the browser (`dirty = currentToken != persistedToken`); persisted is owned by the
  host through a token-qualified `ConfirmSavedAsync(token)` that refuses `staleSavedToken`. A host callback that throws is
  reported once as `hostCallbackFailed` and does **not** roll back the committed document; a failed acknowledgement neither
  invalidates a successful backend persistence nor clears the dirty state of a newer document (C02).
- **Benefits.** The host learns what actually happened to the document; the browser never waits on .NET to describe its
  own state; a slow host cannot build an unbounded queue of intermediate states.
- **Risks / trade-offs.** A second observer is new surface in the browser layer, and the kind taxonomy must be tested
  against every existing `notifyHistory()` call site so classification cannot drift.
- **Affected contracts.** `browser/src/session.ts` observer surface, the component API, ADR-014 **AD-E13**, WE-M1.6-A.
- **Required verification.** A no-change keystroke produces `noChange` and not `commit`; undo and redo produce
  `restored`; a replacement produces `replaced`; a refused operation produces `refused` and preserves state; a slow host
  receives one coalesced notification carrying the latest token.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-13 — Exactly-once resource release, with declined disposal reported honestly

*(new at CP0-R1 for **F-C16-05**)*

- **Repository evidence.** `session.ts` `dispose()` returns `false` while an update is in flight; `Components/WebEditor.razor`
  `DisposeAsync` (lines 244–277) swallows `JSDisconnectedException` and releases the root claim regardless; the engine
  root claim is a single fixed name today (**AD-C16-04**).
- **Proposal.** A browser-layer **release latch** per instance: each resource — session, listeners, observers, retained
  state, root claim — is released **exactly once**, and the root claim is released in the same commit as an **accepted**
  `dispose()`. A declined disposal returns a typed result (`Disposing` → `DisposeFailed`) and keeps ownership explicit
  rather than reporting completed cleanup. When .NET interop is unavailable, browser-side cleanup still runs, because it
  cannot depend on a call that is the very thing that failed. The API shape is fixed at the closure (C04): `DisposeAsync()`
  is the `IAsyncDisposable` member returning a bare `ValueTask`, and a separately named `CloseAsync()` returns
  `Task<EditorDisposeResult>` so a declined close is reportable.
- **Benefits.** No leaked root claim after a failed dispose; no double release; no false "cleaned up" report; the v1
  anti-pattern is not repeated in the new component.
- **Risks / trade-offs.** Retry policy must be bounded: a deterministic single retry driven by the browser's update-completion
  event, then a named failure state. An unbounded retry loop is prohibited.
- **Affected contracts.** the component API, ADR-013 disposal terminality, ADR-014 **AD-E11**, WE-M1.6-B.
- **Required verification.** Dispose during an in-flight update reports declined and keeps ownership; a later accepted
  dispose releases each resource once; a dispose with interop unavailable still releases browser-side resources; a
  second dispose is a no-op.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-14 — The component library owns its static web assets

*(new at CP0-R1 for **F-C16-06**)*

- **Repository evidence.** `publish-to-blazor.mjs` writes the engine to `../../wwwroot/js/engine/index.mjs`, i.e. the
  **application** currently owns asset placement; `WebEditor.csproj` gates development assets with a `Content Remove` list;
  `WebEditor.slnx` contains only two projects; the isolation gate already guards against nested publish output
  (`BLAZOR106`, lines 23–24).
- **Proposal.** `WebEditor.Component` distributes the canonical engine artifact, the shared browser artifact, the
  component interop adapter surface and component CSS as **its own static web assets**. An independent Blazor host
  consumes the component by project reference alone — no reference to `WebEditor.csproj`, no manual JavaScript copying —
  and resolves fingerprinted URLs from its own static web asset manifest. The one-engine-module identity rule is
  preserved: exactly one copy of each artifact reaches the consumer's asset set.
- **Hosting requirements.** The component requires an **interactive** render mode (`@rendermode InteractiveServer`, or a
  Blazor Web equivalent); static SSR alone is insufficient, because callbacks need a live circuit. Notifications are received
  by invoking methods on the component's own .NET object through a `DotNetObjectReference` passed to the browser adapter —
  the mechanism the v1 editor already uses — not through a page-level global. Disconnection is handled through a **hosting
  lifecycle bridge** (`noteHostConnectionState`), so the library carries **no** dependency on the application's
  `Components/Layout/ReconnectModal.razor.js` (C04, contract §7.6 and §8.1).
- **Benefits.** Reuse by RiverAtrium and other hosts becomes a project reference rather than a build-orchestration
  arrangement; asset identity travels with the library that produced it.
- **Risks / trade-offs.** The library must not become an alternative route for leaking development assets, so the
  isolation assertions are re-run against an **independent consumer**, and the `BLAZOR106` nesting hazard is asserted
  rather than assumed away.
- **Affected contracts.** `WebEditor.Component` project file, `WebEditor.csproj` (reference only), the isolation gate,
  ADR-014 **AD-E14**, WE-M1.6-B.
- **Required verification.** An independent consumer project builds at default `WebEditorDevTooling`, serves both artifacts
  at the acquired digests, contains no development asset or control identity, and initialises the component.
- **Status.** Proposed — awaiting Project Lead approval.

### AD-C16-15 — Four document states, acknowledged mode transitions, independent Undo and Redo

*(new at CP0-R1 for **F-C16-07**)*

- **Repository evidence.** `session.ts` `initialize()` deliberately creates **no** document while `newEmpty()` is
  `open(EMPTY_DOCUMENT_TEXT)` — one section containing one empty paragraph — so the accepted session already provides
  the distinction CP0 blurred. `historyAvailability()` returns **separate `undo` and `redo` booleans** alongside
  `historyAvailable`, `authorized`, `undoGroups`, `redoGroups`, `disposed` and `reason`.
- **States.** `Attached` (session live, no document) → `ReadyEmpty` (valid empty canonical document) → `ReadyLoaded`
  (loaded canonical document) → and a **refused initial load** that stays `Attached` with the failure reported. A failed
  initial load must **never** be silently substituted with an empty document.
- **Host start path.** `NewDocumentAsync()` maps to the accepted `newEmpty()`; supplying no initial document leaves the
  component `Attached` and visibly not-ready-to-edit rather than inventing a document.
- **Mode precedence.** Initial parameter mode is a **request**; the browser acknowledges application. A later parameter
  change and an explicit transition are ordered by **AD-C16-11**. No claim is made that a host parameter applied synchronously
  before browser acknowledgement.
- **Toolbar.** Razor may render the toolbar, but selection-dependent command handling stays browser-local, preserving the
  accepted transient command-target capture, authorization, stale-target refusal and release behaviour. Undo and Redo
  availability are derived **independently** from `historyAvailability().undo` and `.redo`; a single `HistoryAvailable`
  boolean is **not** sufficient for both controls.
- **Configuration removed.** `InitialDocumentName` is dropped from the component: the host owns document names and
  metadata presentation outside the canonical document contract.
- **Affected contracts.** the component API, ADR-014 **AD-E15**, WE-M1.6-B and -C.
- **Required verification.** Each of the four states is reachable and distinguishable; focus transfer into the editor
  works; keyboard-only toolbar use produces the accepted commands; two instances edit independently; formatting targets
  belong to the focused instance.
- **Status.** Proposed — awaiting Project Lead approval.

### 9.1 ADR amendments — proposed at CP0 and CP0-R1, applied at the CP0 final acceptance

The dispositions in the table are as they stood at CP0-R1. **At the CP0 final acceptance the ADR-005, ADR-012 and ADR-013
amendments below became applied dispositions and are recorded in those ADR files** (§9.4); ADR-014 itself is accepted at
revision 1.3. The rows are not rewritten so the CP0-R1 state remains readable.

| ADR | Amendment | Disposition |
|---|---|---|
| **ADR-005-BlazorInterop** | Replace the CP0 raw-size transport ceiling with **bounded chunked document transfer** under three distinct boundaries — ordinary import (`maxImportBytes`), ordinary export (derived from the transport allowance) and recovery export (the engine's `maxEncodedBytes`) — per **AD-C16-06** | **Proposed amendment**, recorded here and in ADR-014; the ADR-005 file is **not edited** at CP0-R1 |
| **ADR-012-BrowserEditorSessionAndDOMProjection** | **Q-P09**'s "development-only … not a production-facing editor API" is superseded for the shared browser module's *availability*; **AD-P08** isolation is strengthened rather than relaxed | **Proposed amendment**, recorded here and in ADR-014; the ADR-012 file is **not edited** at CP0-R1 |
| **ADR-012** | The accepted history availability observer remains **unchanged**; a **narrow additional commit observer** is added alongside it, per **AD-C16-12** | **Proposed addition**, recorded here and in ADR-014; the accepted observer and the accepted history grouping architecture are **not** modified |
| **ADR-013-EditorHistoryAndUndo** | Disposal terminality is expressed as **exactly-once release with a typed declined-disposal result**, per **AD-C16-13** | **Proposed clarification**, recorded here and in ADR-014; the ADR-013 file is **not edited** at CP0-R1 |
| **ADR-014-ProductionEditorComponentAndHostIntegration** | New ADR capturing the production component, host integration and asset boundary as one decision, revised to **1.1** at CP0-R1 | **Delivered as a proposed ADR** at CP0, **revised** at CP0-R1, following the WE-M1.5-CP0 precedent of delivering ADR-013 as a proposed document |
| **ADR-005 / SEC-08 milestone discrepancy** | ADR-005 line 29 states SEC-08's resolution milestone is **WE-M1.2**; `WE-SECURITY-REGISTER.md` line 42 states **WE-M5.3** | **Recorded, not resolved.** This plan follows the register (WE-M5.3) and submits the discrepancy for Project Lead reconciliation |

### 9.2 Superseded CP0 positions

CP0 was **conditionally accepted**: its architecture direction is approved, and seven findings required correction. The
positions below were CP0's (revision 1.0) and are **superseded** by the decisions above. They are preserved here so the
review trail remains readable; the corresponding CP0 text is not rewritten elsewhere in the historical record.

| CP0 position | Superseded by | Finding |
|---|---|---|
| "The accepted shared browser artifact is published to production **unchanged**" at `260_723` bytes / `3b329933…` | **AD-C16-02** three-identity model with an identity **acquired** at WE-M1.6-A | **F-C16-01** |
| A single `maxDocumentTransportBytes` raw-size ceiling of 256 KiB default / 512 KiB ceiling, strictly below the SignalR frame | **AD-C16-06** bounded chunked transfer, aggregate allowance equal to `maxImportBytes` | **F-C16-02** |
| "Host document replacement is refused while `sessionUpdating` is true" as the whole ordering policy | **AD-C16-11** one totally ordered operation sequence with named linearization points and three distinguishable outcomes | **F-C16-03** |
| A notification payload of `{changeToken, revision, dirty, mode, historyAvailability}` driven by the accepted history observer | **AD-C16-12** browser-local commit observer with kind taxonomy, latest-state coalescing and token-qualified saved-state acknowledgement | **F-C16-04** |
| "Circuit loss is terminal for the instance"; states `Created → Attached → Ready(document \| empty) → Mode → Detached / Disposed` | **AD-C16-07** browser-detected disconnection that preserves the instance, plus **AD-C16-13** exactly-once release | **F-C16-05** |
| Asset publication owned by the application project, with gate stages assuming a component exists at A | **AD-C16-14** library-owned static web assets and the corrected A/B/C/D staging | **F-C16-06** |
| A single `Ready(document \| empty)` state, `InitialDocumentName` as component configuration, and one `HistoryAvailable` boolean for both Undo and Redo | **AD-C16-15** four document states, acknowledged mode transitions, independent Undo and Redo availability, name removed | **F-C16-07** |

### 9.3 Superseded CP0-R1 positions

CP0-R1 was **approved in direction**; the targeted closure refined five of its positions. The rows below record what the
CP0-R1 text said and where the closure replaced it, so the second correction is also traceable.

| CP0-R1 position | Superseded by | Condition |
|---|---|---|
| An aggregate transfer allowance "equal to the accepted import allowance", with a default 48 KiB chunk and a 32 KiB response floor | **AD-C16-06** three distinct boundaries; chunk size derived from the measured wire encoding against the response allowance in force (64 KiB default, 128 KiB ceiling, **4 KiB** supported minimum); recovery export up to `maxEncodedBytes` | **C01** |
| Replacement protection stated for `LoadAsync()` with "unexported" as the protected condition | **AD-C16-10** / **AD-C16-11** committed / exported / persisted distinguished, dirty measured against the persisted token, identical protection for `NewDocumentAsync()`, token validated at the browser-local commit point | **C02** |
| `Committed = true` with `acknowledgementLost = true`, and an "eventual delivery" claim for the latest state | **AD-C16-11** four outcomes with `Outcome = Unknown` and retained operation receipts; **AD-C16-12** separated document-change and state channels with an explicit bounded delivery schedule | **C03** |
| "Editing remains authorised while disconnected", and `DisposeAsync()` returning `ValueTask<EditorDisposeResult>` | **AD-C16-07** editing suspended while host communication is unavailable, resumed to the host's current authorization, through a hosting lifecycle bridge; **AD-C16-13** `DisposeAsync(): ValueTask` plus `CloseAsync(): Task<EditorDisposeResult>` | **C04** |
| A browser-only protocol-boundary measurement, `Options.Mode` naming, and gate rows that assumed a component existed at A | **§6.3** A/B/C/D stage ownership; measurement in a **live Blazor host**; `Mode` as the public parameter | **C05** |

### 9.4 Dispositions applied at the CP0 final acceptance

The Project Lead **accepted WE-M1.6-CP0, WE-M1.6-CP0-R1 and the targeted closure**, closing them architecturally:

| Item | Value |
|---|---|
| Accepted closure revision | `5d178d985b3e07e0f5bbade5698e38fc126e92f9` |
| Reviewed HEAD | `f118173f20e8fd644a3a4a67f2cb7b75c2a6e92d` |
| Independently verified Linux CI | run **215**, `53211928043`, successful |
| Accepted documents | `WE-M1.6-ArchitecturePlan.md`, `WE-M1.6-HostIntegrationContract.md`, `WE-M1.6-ImplementationPlan.md`, `WE-M1.6-VerificationPlan.md` at revision 1.2, and **ADR-014** at revision 1.2 |
| Condition of acceptance | The **mandatory implementation clarifications** of the WE-M1.6-A directive §7 — bounded latest-state notification delivery with a maximum healthy delay, notification identity distinct from commit identity, browser-local recovery reachable without a host connection, and `DisposeAsync()` / `CloseAsync()` separation — recorded in **§4.7**, **§6.4** and **§7.6** of the host contract and in **ADR-014 amendment 13** |

Consequences of that acceptance, stated so no later checkpoint can quietly extend or weaken them:

1. **AD-C16-01 … AD-C16-15 are accepted decisions**, and the ADR amendments in **§9.1** are **applied** rather than proposed.
   The per-decision rows keep their original wording as the state at which they were written; this section is the disposition
   that supersedes it.
2. Acceptance is **architecture only**. No implementation checkpoint is accepted by it. **WE-M1.6-A is authorized** by the
   same directive and is **submitted for review**; **WE-M1.6-B, C and D remain unauthorized**.
3. **No further planning checkpoint is opened.** CP0-R2 and any other general planning round stay closed; later corrections
   land as amendments inside the authorized implementation checkpoints, each traceable in the relevant superseded-position
   table.
4. **SEC-08 remains open** at WE-M5.3, and **TD-72, TD-73 and TD-74 remain unchanged**.

### 9.5 Superseded positions at the CP0 final acceptance

| Position at revision 1.2 | Superseded by | Where |
|---|---|---|
| "Every decision in §9 carries Status: Proposed — awaiting Project Lead approval" | **§9.4**: all sixteen decisions accepted, architecture only | This plan's header and §9.4 |
| "Proposed ADR amendments (not applied)" for ADR-005, ADR-012 and ADR-013 | **§9.1** applied dispositions, with the amendments recorded in the ADR files themselves | §9.1; `adr/ADR-005-BlazorInterop.md`; `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` |
| A chunk bound derived from the browser-side `serializedBytes` cost model | A bound derived from the **encoder that carries the message**: the live host's JSON encoder expands a double quote to six bytes where the browser's expands it to two, so the transfer layer plans against `hostSerializedBytes` | `WE-M1.6-HostIntegrationContract.md` §6.4; ADR-014 amendment 13; `browser/src/limits.ts` |

---

## 10. What this plan does not do

- It does not modify any C#, Razor, TypeScript, JavaScript, test, project, build, CI or generated artifact file.
- It does not authorise WE-M1.6-A, -B, -C or -D, or any other implementation checkpoint.
- It does not claim any proposed verification has executed.
- It does not restart native IME investigation (TD-72), re-open WE-M1.5, or implement new formatting commands, rich-text
  clipboard, paragraph alignment, image insertion, table editing, pagination, word-level undo or advanced history
  architectures.
- It does not weaken any accepted resource allowance, protection predicate or refusal behaviour, and it does not raise
  a SignalR limit.
- It does not remove the v1 editor or change `/add-article`.
- It does not record architectural acceptance on the Project Lead's behalf.
