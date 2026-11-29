# WE-M1.0 Repository Inventory — obsolete v1 components and classification

Revision: 1.0 | Date: 2026-11-29 | Baseline: `fd47d43e28362b8a9b6501e58b786adc5242d8b6`
Owner decision (ADR-007): obsolete v1 code may be reused, refactored, replaced or removed. Temporary retention
during incremental replacement is acceptable and creates **no** compatibility obligation.

Classification key: **R** reusable · **X** replaceable · **D** removable now · **T** temporarily required.

## 1. Prototype JavaScript (`WebEditor/wwwroot/js/editor/`, 23 modules, 6,547 lines)

| Module | Lines | Class | Rationale |
|---|---:|---|---|
| `index.js` | 46 | T | Instantiates the v1 prototype UI; still the running reference app |
| `wysiwyg-editor.js` | 323 | T | Composition host for the prototype; replaced in WE-M2.0 when the v2 UI exists |
| `commands.js` | 15 | X | Sole `document.execCommand` gateway (TD-10); v2 replaces it with model transactions |
| `blocks.js` | 83 | X | v1 block insertion; superseded by WE-M1.1 model + WE-M2.0 transactions |
| `text-blocks.js` | 236 | X | v1 text-block behaviour |
| `code-blocks.js` | 566 | X | v1 code-block behaviour |
| `quote-blocks.js` | 459 | X | v1 quote-block behaviour |
| `image-blocks.js` | 597 | X | v1 image-block behaviour; also carries SEC-02/SEC-03 exposure |
| `table-picker.js` | 177 | X | v1 table insertion |
| `table-selection.js` | 314 | X | v1 DOM table selection (DC-11: model selection is deferred) |
| `table-cell-menu.js` | 624 | X | v1 cell context menus |
| `table-operations.js` | 559 | X | v1 table operations |
| `selection.js` | 105 | X | DOM-range selection; superseded by model selection (WE-M2.0) |
| `serialization.js` | 643 | X | v1 serializer; violates stable-identity rule (TD-09); replaced by WE-M1.1 canonical serialization |
| `html-sanitizer.js` | 191 | R | Tag allow-list logic is a starting point for the v2 sanitizer boundary (SEC-02/SEC-03) |
| `events.js` | 178 | X | v1 mouse/keyboard event wiring |
| `resize.js` | 344 | X | v1 resize gestures |
| `toolbar.js` | 347 | X | v1 toolbar |
| `context-menus.js` | 76 | X | v1 context menus |
| `dialogs.js` | 176 | R | Native `<dialog>` helpers are UI-only and reusable in the v2 UI |
| `document-width.js` | 312 | X | v1 document-width menu |
| `clipboard.js` | 82 | X | v1 clipboard path (depends on `execCommand`) |
| `dotnet-sync.js` | 94 | X | v1 SignalR bridge; superseded by `EditorEngine/src/interop` + SEC-08 limits |

**No module is deleted at WE-M1.0.** The prototype remains the running reference UI; deletion is decided
per module in WE-M2.0 with a dependency inventory (upstream rule: "Do not delete prototype data or code
without dependency inventory").

## 2. .NET application (`WebEditor/`)

| Component | Class | Rationale |
|---|---|---|
| `Program.cs` | T | Host, routes and upload/proxy wiring; SEC-01/SEC-07/SEC-08 live here and are fixed in place, not by deletion |
| `Models/ArticleCreateModel.cs`, `ArticleModel.cs`, `DocumentAttachments.cs`, `DocumentMark.cs`, `DocumentModel.cs` | X | v1 document model; superseded by the v2 model in `EditorEngine/src/model` (WE-M1.1) |
| `Services/DocumentJson.cs` | X | v1 JSON handling; violates §15.4 (TD-03, SEC-04, SEC-05, SEC-06) |
| `Services/DocumentHtmlRenderer.cs` | T | Still used by the reference UI; SEC-02 must be fixed before it is relied on by v2 |
| `Services/HtmlSafety.cs` | R | Sanitization boundary; SEC-03 fixed in place |
| `Services/ArticleServiceClient.cs`, `IArticleService.cs`, `ArticleServiceOptions.cs`, `ServiceCallGuard.cs`, `ServiceOptionsExtensions.cs`, `ServiceOptionsValidators.cs` | T | Service transport contracts are protected unless separately approved (upstream boundary) |
| `Services/StorageServiceClient.cs`, `StorageServiceOptions.cs` | T | Resource lifecycle (SEC-07) fixed in place |
| `Components/EngineInterop.razor`, `Components/Pages/EngineInteropSmoke.razor` | new | WE-M1.0 Blazor↔TypeScript interop smoke surface |
| `wwwroot/js/engine/` | generated | Produced by `npm run build`; **not committed** (gitignored) |

## 3. .NET tests (`WebEditor.Tests/`, 13 files, 1,213 lines)

| Test file | Class | Rationale |
|---|---|---|
| `EngineInteropTests.cs` | new | 3 WE-M1.0 interop tests |
| `HtmlSafetyTests.cs` | R | Assertions remain relevant to v2 (SEC-03) |
| `DocumentModelTests.cs`, `DocumentMarkTests.cs`, `DocumentAttachments*` assertions | R | Retained while assertions describe v2-relevant behavior; retired per-assertion in WE-M1.1 with justification |
| `DocumentHtmlRendererTests.cs` | R | Retained; SEC-02 tests added in WE-M1.1 |
| `ArticleServiceClientTests.cs`, `ServiceClientErrorHandlingTests.cs`, `ServiceOptionsValidationTests.cs`, `StorageServiceTests.cs` | T | Service contracts protected; assertions remain relevant |
| `SmokeTests.cs`, `WebEditorComponentTests.cs`, `WebEditorLifecycleTests.cs`, `GlobalUsings.cs` | T | App-level smoke coverage retained |

No .NET test was deleted or weakened at WE-M1.0. Suite grew 119 → 122 passing tests.

## 4. Documentation and fixtures

| Item | Class | Action at WE-M1.0 |
|---|---|---|
| Root `Docs/document-json-spec.md`, `Docs/editor-architecture.md`, `Docs/webeditor-component-spec.md` | D | **Deleted** — byte-identical duplicates of `WebEditor/Docs/v2/` counterparts (SHA-256 verified) |
| `WebEditor/Docs/v2/**` | canonical | Updated in place; historical evidence annotated superseded |
| `WebEditor/Docs/GOVERNANCE.md` | new | Local governance mirror pinned to upstream revision |
| `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` | R (evidence) | Retired from active test planning (TD-04); kept as historical record |
| `WebEditor/EditorEngine/fixtures/upstream/**` (54 files + `PROVENANCE.json`) | new | Approved upstream canonical corpus, pinned to `78975aab…` |

## 5. Removed at WE-M1.0

| Path | Reason |
|---|---|
| `Docs/document-json-spec.md` | Duplicate of canonical document |
| `Docs/editor-architecture.md` | Duplicate of canonical document |
| `Docs/webeditor-component-spec.md` | Duplicate of canonical document |
| `WebEditor/Tests/EngineInteropTests.cs` | Empty stray file created during interop wiring (0 bytes) |
