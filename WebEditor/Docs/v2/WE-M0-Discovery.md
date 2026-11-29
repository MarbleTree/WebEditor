# WE-M0 discovery report

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval
Agent: Copilot (WE-M0 implementation agent) | Submilestones executed: M0.1–M0.5
Baseline commit: `499488f9de65c04aba8a9bebae4e6628741199f9` (branch `master`, working tree clean at baseline; after discovery the only working-tree changes are the documentation files listed below)

No production source, project file, or wire contract was changed by WE-M0. Files added by WE-M0 are documentation only: this report, `fixtures/v1-corpus-r0.json`, and the appended/updated sections in `CAPABILITY_MATRIX.md`, `migration-log-v2.md`, `adr/ADR-001…006`, and `milestones/WE-M1-Directive.md`.

---

## M0.1 — Repository inventory

### Solution and projects

| Path | Kind | Notes |
|---|---|---|
| `WebEditor.slnx` | solution | Exactly two projects. No DocumentPlatform project, no JS/TS project, no CI project. |
| `WebEditor/WebEditor.csproj` | app | `Microsoft.NET.Sdk.Web`, target `net10.0`, static assets, `Microsoft.Extensions.Http.Resilience` 10.11.0 |
| `WebEditor.Tests/WebEditor.Tests.csproj` | tests | bUnit 2.15.2, xUnit.Core 2.9.2, xUnit.Runner.VisualStudio 2.8.2, `Microsoft.NET.Test.Sdk` 18.0.0, `Microsoft.AspNetCore.Mvc.Testing` 10.0.0; `ProjectReference` → app |

Toolchain: `dotnet --version` = **11.0.100**; app/test target `net10.0`. Single branch `master`. No `.github/` or any other CI configuration is tracked (verified with `git ls-files '*.yml' '*.yaml'`).

### Source inventory (tracked, line counts)

- C#/Razor app: 21 files, 1,614 lines. Largest: `Services/DocumentHtmlRenderer.cs` 419, `Components/WebEditor.razor` 278, `Components/Pages/Home.razor` 194, `Program.cs` 101, `Models/DocumentModel.cs` 105.
- Editor JavaScript: 22 modules under `WebEditor/wwwroot/js/editor/`, 5,185 lines. Largest: `serialization.js` 643, `image-blocks.js` 597, `code-blocks.js` 566, `table-operations.js` 559, `table-cell-menu.js` 624, `quote-blocks.js` 459, `wysiwyg-editor.js` 323, `toolbar.js` 347, `resize.js` 344.
- Vendored third-party asset: `WebEditor/wwwroot/lib/bootstrap/dist/js/*` (Bootstrap 5, tracked; `bootstrap.bundle.js` 6,314 lines).
- Tests: 12 files, 1,130 lines, **54 `[Fact]` methods + 14 `[Theory]` methods carrying 65 `[InlineData]` cases = 119 discovered cases**.
- Docs: 3 v1 docs duplicated in two trees (`Docs/*.md` and `WebEditor/Docs/*.md` are byte-identical, SHA-256 verified) plus `WebEditor/Docs/Document_JSON_Specification_v2_r0.4.md` (1,070 lines, only in the `WebEditor/Docs/` tree), 6 shared specs in `WebEditor/DocumentPlatform_WebEditor_Specs/`, and the v2 planning package in `WebEditor/Docs/v2/` (5 planning docs, 6 ADRs, migration log, 10 milestone directives — all 19–33 line stubs).

### Inventory anomalies (documentation governance, not code)

1. **Duplicate documentation trees.** `Docs/document-json-spec.md`, `Docs/editor-architecture.md`, `Docs/webeditor-component-spec.md` and `README.md` references exist under both `Docs/` (repo root) and `WebEditor/Docs/`. The pairs are byte-identical and both are tracked, so there is no single canonical v1 doc location. The v2 package and the r0.4 draft exist only under `WebEditor/Docs/`. Owner decision required: pick one canonical tree and delete/redirect the other.
2. **`PROJECT_GOVERNANCE.md` does not exist.** Searched the full git index and all branches: no such file, and no governance document anywhere in the repository. The nearest governance text is `WebEditor/DocumentPlatform_WebEditor_Specs/06-Local-LLM-Implementation-Instructions.md`. WE-M0 did not invent a governance file.
3. **`session-state/` is untracked but not ignored.** `.gitignore` is the stock Visual Studio template; it ignores `TestResults` and `*.coverage` but not the session workspace, so session artifacts can be committed by accident.
4. **No v1 fixtures or corpus exist.** `git ls-files` matched only `appsettings*.json` and `launchSettings.json`. The v1 corpus had to be synthesised (see M0.4).
5. **A stale coverage artifact is present but ignored:** `TestResults/sylee_SANG-LG-2024_2026-11-10.09_42_39.coverage`. It predates this baseline and was not used as evidence.

---

## M0.2 — Contract and dependency reconciliation

### Approved contract revision: NOT ESTABLISHED

| Contract | Location | Status recorded in file | Consequence for WE-M0 |
|---|---|---|---|
| DJSON v2 draft r0.4 | `WebEditor/Docs/Document_JSON_Specification_v2_r0.4.md` §0 | "Draft r0.4 · 21 Nov 2026", "proposed successor to historical v0.3; owner approval required" | Cannot be cited as approved |
| Shared DJSON 2.0 spec | `DocumentPlatform_WebEditor_Specs/03-DJSON-2.0-Specification.md` | "Status: Proposed" | Not approved |
| Shared DJSON v1 migration spec | `DocumentPlatform_WebEditor_Specs/04-DJSON-v1-Migration-Specification.md` | "Status: Proposed"; §5 mapping table is "To be inventoried" | Not approved; table still empty |
| ADR-001…ADR-006 | `WebEditor/Docs/v2/adr/` | all "proposed for owner approval", template-only | No decision recorded |
| WE-M0…WE-M9 directives | `WebEditor/Docs/v2/milestones/` | "proposed for owner approval" | Not approved |

Therefore the report compares v1 against **r0.4 as a draft**, and every mismatch below is a *proposed* finding, not a contract violation against an approved specification. WE-M0 recorded the revision actually used: **r0.4 (2026-11-21 draft)**.

### DocumentPlatform dependency status: BLOCKER (no local access)

`WebEditor/DocumentPlatform_WebEditor_Specs/` contains specifications only — no sources, no projects, no build artifacts, no milestone evidence for DP-M0…DP-M9. The ROADMAP gates WE-M1 on DP-M1 and WE-M2 on DP-M2. Per the directive ("report missing access rather than guessing"), DP capability existence is recorded as **unverifiable from this repository**, not as present or absent.

---

## M0.3 — Baseline build and test evidence

Environment: Windows, `dotnet` SDK 11.0.100, no CI harness, no `-p`/`--reporters` support in this runner (the `--reporters=summary` argument is rejected with `MSB1001`, so default output was used).

| Command | Exit code | Result |
|---|---|---|
| `dotnet build WebEditor.slnx` | 0 | `Build succeeded. 0 Warning(s) 0 Error(s)`; 13.25 s cold, 1.45 s incremental |
| `dotnet test WebEditor.slnx` | 0 | `Passed! - Failed: 0, Passed: 119, Skipped: 0, Total: 119, Duration: 27 s - WebEditor.Tests.dll (net10.0)` |
| `dotnet test WebEditor.Tests/WebEditor.Tests.csproj --list-tests` | 0 | 119 case names enumerated (Test Explorer `get_tests` filtered by `Project=WebEditor.Tests` returned nothing; `--list-tests` used instead) |

Raw output retained in `session-state/m0-build.txt` and `session-state/m0-test.txt` (session artifact, not committed). The JSON-contract probe cited in mismatch row 13 is retained at `session-state/files/scratch/json-contract-probe.cs` as a reproducible session artifact (`dotnet run json-contract-probe.cs`, exit 0); it is not part of the repository and is not compiled into either project.

Baseline coverage was **not** re-measured; the only coverage artifact on disk predates this baseline and is gitignored.

---

## M0.4 — v1 capability and corpus inventory

### Corpus

`WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` (fixture set `we-v1-corpus`, revision 0.1) holds 14 synthetic fixtures: `FX-V1-001-empty-document` … `FX-V1-014-document-width`. Valid: 001–009, 014. Unknown-content: 010. Invalid/negative: 011, 012, 013. Fixture IDs are referenced by the capability matrix and the revised M1 directive. They are **not yet wired into any test**; adding them to `WebEditor.Tests` requires owner approval because WE-M0 out-of-scope forbids test-harness changes.

### Engine shape (verified by reading source, not inferred)

- **DOM-first.** The editing surface is a `contenteditable` element mutated through `document.execCommand`. `WebEditor/wwwroot/js/editor/commands.js` (15 lines) is the single boundary: `execCommand(name, value)` → `document.execCommand`, guarded by `canExecCommand`/`queryCommandSupported`. Its own header comment states that replacing the engine means re-implementing this module plus "the editing-model methods that read the DOM back".
- **Undo/redo is browser-native, not editor-owned.** `WebEditor.razor:20` renders `<button data-command="undo">`; `toolbar.js:40/43/118/124` dispatch `button.dataset.command` → `execCommand(command)` → `document.execCommand("undo")`. A case-insensitive search for `undo` across all 22 editor modules returns **zero** matches, so there is no history stack, no command log, and no reversible command representation anywhere in v1.
- **Model is produced at save time from the DOM.** `serialization.js:39 buildDocumentModel()` walks `editorElement.childNodes` and emits the envelope; block IDs are regenerated on every serialization by `nextBlockId()` (`serialization.js:637-642`, `b1`, `b2`, …). Consequence: **block IDs are not stable across edits** — inserting or deleting a block renumbers every later block.
- **Selection is DOM-range based.** `selection.js` uses `window.getSelection()`, `Range` objects, `focusNode`, `rememberSelection`, `restoreSelection`, `createEditorEndRange`; `image-blocks.js` and `table-selection.js` do the same. There are no code-point offsets and no grapheme handling.
- **Clipboard is `execCommand` based.** `clipboard.js:5-31` reads `event.clipboardData`, sanitizes, then `execCommand("insertHTML", safeHtml)` or `execCommand("insertText", plain)`. Drag-drop is handled at `clipboard.js:37`.
- **Marks:** `bold`, `italic`, `underline` (string form) and `{type:"link", href}` only (`serialization.js:570-605`). No strike, color, fontSize, font, code, sub/super, comment or revision marks exist.
- **Block types emitted:** `paragraph`, `heading`, `blockquote`, `code`, `list`, `table`, `attachment` (`serialization.js:119-255`). No `image`, `horizontalRule`, `pageBreak`, `toc`, `group`, `frame`, `contentControl`, `opaque`.
- **Units are pixels throughout** (`blockWidth`, `codeWidth`, `codeHeight`, `tableWidth`, `columnWidths`, `rowHeights`, `cellPadding`, `cellBorderWidth`, `documentWidthPx`), plus percentage variants (`imageWidthPercent`, `documentWidthPercent`). README line 10 confirms a "75-DPI top ruler", which is the only px↔pt coupling in v1 and needs separate investigation per `MIGRATION_STRATEGY.md`.

---

## M0.5 — v1 ↔ r0.4 mismatch register

Every row is a *proposed* finding against the r0.4 draft; the migration owner is DocumentPlatform DP-M3 per `ROADMAP.md` and `MIGRATION_STRATEGY.md`.

| # | v1 (evidence) | r0.4 requirement (anchor) | Impact | Proposed handling / owner decision |
|---|---|---|---|---|
| 1 | `schema: "we-content"`, `version: 1` (`DocumentModel.cs:5-7`, `serialization.js:44-45`) | envelope with `schema: "djson"`, `version: 2`, `layoutMode`, `minor` (§3, lines 66–143) | Wire identity differs | Migration writer must emit v2 envelope; v1 reader must key on `schema`+`version` (`document-json-spec.md` §6 line 313) |
| 2 | One flat `DocumentBlock` with 25 optional fields (`DocumentModel.cs:25-82`) | Blocks carry `id`, `type`, `styleId`, `format`, `layout`, `revision`, `commentIds`, `x` (§6.1, lines 256–270) | No grouping of formatting into `format`/`layout` | Migration must map `align`→`format.align` (§7.1 line 378), `blockAlign`/`blockWidth`→`layout.align`/`layout.width` (§6.1 line 266) |
| 3 | `px` integers everywhere | `layout.width`/`height` in pt or percentage strings (§6.1 line 266, §13.1) | Unit change | `MIGRATION_STRATEGY.md` rule ×0.75; **owner must confirm the 75-DPI ruler is the intended basis** |
| 4 | `list.items` = `array<array<run>>`, no item IDs (`DocumentModel.cs:39`, `serialization.js:196`) | `list.items` = `listItem` objects with `id`, `blocks`, optional `checked` (§6.4 lines 281–294) | Structural loss of identity | Migration must synthesise item IDs; nesting is unsupported in v1 so depth-0 only |
| 5 | `table.rows` = `array<array<array<run>>>` with parallel `cellMeta`/`cellStyles` arrays (`DocumentModel.cs:41-57`) | `table.rows[]` with `cells[]` carrying `content`, spans, semantic `header`, `headerScope` (§6.7 lines 304–326, §19 lines 1004) | Parallel-array coupling is positional and fragile | Migration must re-key cells; `isHeader` is a *visual* hint in v1, semantic `cells[].header` in r0.4 — **do not silently promote** |
| 6 | `attachment` block with `attachmentId` + `src` (`DocumentModel.cs:59-67`) | `image` block referencing `resources[id]` with `kind`/`mediaType`/`sha256`/`source.kind` (§6.1 line 271 "v1 `attachment` is read as `image`", §10.1 lines 520–538) | No resource table in v1 | Migration must build `resources` from `attachmentId`s; §10.1 line 537 says the article-level `attachments` array is derived from `resources` |
| 7 | `meta` has only `title`, `language`, `documentWidthPercent`, `documentWidthPx` (`DocumentModel.cs:14-23`) | envelope `meta` + `settings` + `styles` + `numbering` + `resources` (§3, §7.2, §7.4, §10.1) | v1 has no styles/numbering model at all | Preserve as flow defaults; **do not invent named styles** (capability matrix line 11 "do not flatten" is the inverse risk) |
| 8 | Marks limited to bold/italic/underline/link (`serialization.js:570-605`) | 20+ mark types incl. `strike`, `color`, `fontSize`, `font`, `code`, `comment`, `insertion` (§5.2 lines 193–221) | v1 is a subset — safe direction | v2→v1 downgrade is lossy and must be reported (§14 outcomes) |
| 9 | `\n` inside run text for line breaks (`document-json-spec.md` line 253) | `lineBreak` inline node replaces `\n` in text (§5.3 line 227) | Text semantics change | Migration must split runs at `\n`; **owner decision: is `\n` a soft break or a paragraph split in v1 semantics?** |
| 10 | No `x` field anywhere; unknown top-level/block/run fields are dropped by the fixed C# model | "Parsers MUST preserve unknown properties during load/save" (§15.4 line 935), `x` passthrough (§12.1 lines 606–616) | **Data loss on v1 load→save today** | v2 model must carry `x`; v1 compatibility path must round-trip unknowns |
| 11 | Unknown block type silently renders as paragraph (`DocumentHtmlRenderer.cs:78`) | unknown/`ext:` types must be preserved as `opaque` with fallback and reported (§12.3 lines 624–630, §14.1/§14.2) | Silent loss, no diagnostic | v2 must emit `opaque` + `importReport` entry |
| 12 | Duplicate block IDs accepted and rendered (`DocumentModel.cs:27`, no validation) | §15.3 line 923: keep first, re-ID later nodes, report `validation.duplicate-id` | v1 has no validation stage at all | v2 must add validation; **owner decision: does v1 repair or reject?** |
| 13 | `System.Text.Json` accepts duplicate JSON member names and unpaired surrogate escapes (probe `session-state/files/scratch/json-contract-probe.cs`, exit 0, all three probes "ACCEPTED") | "Before schema validation, parsers MUST reject duplicate JSON member names and invalid Unicode" (§15.4 line 935) | v1 parser is more permissive than the contract | v2 must use a rejecting parser configuration or an explicit pre-validation pass |
| 14 | Block IDs regenerated per save (`serialization.js:637-642`) | "Stable, unique (section 1)" (§6.1 line 262), §21 "Move and format preserve IDs… Undo restores previous identities" | **v1 IDs are unstable**, so v1 cannot satisfy the r0.4 identity contract | Migration cannot rely on v1 IDs for cross-version anchoring; **owner decision required** |
| 15 | `data:` image URLs persist in `src` (`HtmlSafety.cs:72`, `html-sanitizer.js:61`) | `data:` allowed only as a v1/HTML *import* exception that MUST be converted immediately to an `inline` resource; never in links or `source.kind: "url"` (§15.1 line 890) | v1 stores `data:` in the document | v2 importer must convert; exporter must not re-emit `data:` |
| 16 | `HtmlSafety.SanitizeLinkUrl` returns scheme-less values unchanged (`HtmlSafety.cs:43-48`), so `//evil.example.com` and `\evil.example.com` pass | §15.1 line 884: relative references MUST NOT start with `//` or `\` | **Verified gap in v1** | v2 validator must implement the §15.1 rule; v1 should be patched only under owner approval |
| 17 | `DotNetSyncMaxBytes` default 256 KiB (`WebEditor.razor:155`), SignalR receive limit 512 KiB (`Program.cs:12`) | §15.2 max encoded JSON 64 MiB, nesting depth 256, nodes 1,000,000 | v1 limits are far stricter and host-configurable | Keep v1 limits as host settings; **owner decision: raise, or keep 256 KiB as a product limit?** |
| 18 | No `importReport`/`exportReport` concept exists | §14.2 lines 803–841 shape and §14.3 required codes | No fidelity reporting today | v2 must add the report type; M1 should introduce it as a model type, not a wire feature |

---

## Traced behaviours and host coupling (M0.2/M0.4)

- **Load:** the editor never deserializes `Value`. `WebEditor.razor:211-224` initializes once from `InitialHtml` (raw HTML) via `module.invoke("init", root, dotNetRef, initialHtml)`; `_editorInitialized` guards later disposal. So v1 has **no JSON→DOM load path**, which is the exact capability WE-M1.1 must build.
- **Edit:** `execCommand` mutations on the DOM (see engine shape above).
- **Save:** `serialization.js:2-36 updateOutputs()` rebuilds the model from the DOM, stringifies with 2-space indent, measures UTF-8 bytes, refuses above `dotNetSyncMaxBytes`, then `dotNetRef.invokeMethodAsync("HandleDocumentChanged", json)` → `WebEditor.razor:229 HandleDocumentChanged(string)` sets `Value` and fires `ValueChanged`/`OnDocumentChanged`.
- **Host interop surface today:** `init(root, dotNetRef, initialHtml)`, `getDocument(root) → DocumentSnapshot{Json,Error}` (`WebEditor.razor:160/163-174`), `dispose(root)` (`WebEditor.razor:244-266`), `UploadImage(IJSStreamReference, fileName, contentType) → UploadResult{Id,Error}` (`WebEditor.razor:176-201`), `HandleDocumentChanged(string)` `[JSInvokable]`. This is already batched (one JSON document per change), which is what ADR-005 proposes.
- **Host coupling that ARCHITECTURE.md forbids and v1 already violates:** `WebEditor.razor` imports `StorageServiceOptions`, `StorageServiceClient`, `Logger`; `Program.cs:58-91` maps the image proxy route; `Home.razor`/`AddArticle.razor` wire the article workflow directly to the component. The boundary "editor must not depend on ArticleService/StorageService clients" is a **proposed** change requiring owner approval, not something WE-M0 can perform.
- **Upload path:** `image-blocks.js:114` builds `storage/images/${result.id}` from the upload result; `DocumentHtmlRenderer.cs:226` resolves `attachmentId` to the same path server-side. Two independent resolutions of the same path — a compatibility risk to reconcile in M1.
- **Authorization:** none. `Program.cs:58-91` proxies any GUID with no authentication or per-article authorization; mitigations present are content-type validation (`StorageServiceClient.IsSupportedImageType`), `X-Content-Type-Options: nosniff` (line 88) and `Content-Security-Policy: sandbox` (line 89).
- **HTML safety (client):** `html-sanitizer.js` sanitizes pasted HTML before `insertHTML`; `HtmlSafety.cs` validates server-side generated HTML. They are two independent allow-lists that must stay in sync — a divergence risk to record.

---

## Security findings (M0.2) — verified vs unverified

Verified by reading code at the baseline commit:

1. **Unauthenticated/unordered image proxy route.** `Program.cs:58-91` serves any GUID from StorageService. Any client that can reach the app can fetch any object whose GUID it knows. Documented by the project itself in `README.md:66` and `webeditor-component-spec.md:179`. Severity: high for a public host; the route is currently sample-app only.
2. **Orphan storage objects.** Removing an image removes only the document reference; objects are never deleted (`README.md:66`, `webeditor-component-spec.md:179`). §10.1 line 536 says StorageService alone controls physical deletion — so this is contract-compatible, but it is a resource-leak risk that must be owned by DP, not WebEditor.
3. **`InitialHtml` is injected as raw HTML** (`WebEditor.razor:211`, `webeditor-component-spec.md:131`). Any host passing untrusted HTML gets an XSS vector that bypasses `HtmlSafety` entirely.
4. **Protocol-relative and backslash URLs pass `HtmlSafety.SanitizeLinkUrl`** (row 16 above). Verified by the pattern at `HtmlSafety.cs:69` plus the early return at lines 43–48.
5. **`data:` image URIs are stored in the document** rather than converted (row 15). `data:image/svg+xml` is rejected by both allow-lists (`HtmlSafetyTests.cs:79` asserts rejection), so SVG injection is currently blocked — but r0.4 §15.1 line 892 *permits* SVG resources with sanitization, so v2 must not inherit the v1 blanket rejection silently.
6. **`appsettings.json` ships `"AllowedHosts": "*"`** with `http://localhost:32772` for ArticleService. Sample configuration, but it is the tracked default.

Unverified (requires runtime or external access; recorded, not asserted):

7. Whether StorageService itself authorizes per-object access (no StorageService source in this repository).
8. Whether SignalR 512 KiB vs `DotNetSyncMaxBytes` 256 KiB can desynchronize for documents between the two limits in practice (component default vs host setting).
9. Whether `document.execCommand("undo")` has any real effect in the target browsers — the API is deprecated and behavior varies; no browser test harness exists to check it. This is why "Undo/Redo" in `README.md:10` cannot be claimed as a v1 capability without browser evidence.

---

## ADR reconciliation (M0.5)

Each ADR now carries an "M0 evidence" subsection (appended, original text preserved). Summary of the decision each ADR needs from the owner:

| ADR | Proposed decision | Concrete v1 evidence | Alternatives actually available | Owner decision required |
|---|---|---|---|---|
| ADR-001 EditorArchitecture | Model-first browser session | v1 is DOM-first with a single `execCommand` boundary and DOM→JSON serialization at save time; `Docs/editor-architecture.md:44-50` already describes a 3-step engine replacement | (a) keep DOM as transient projection and add a model (proposed); (b) keep DOM-first and bolt a model layer onto it; (c) replace the engine with Lexical/Tiptap/ProseMirror (named in `commands.js:3-5`) | Approve (a), and confirm whether the existing 22 JS modules are rewritten in place or replaced by a new module set |
| ADR-002 CanonicalModel | Approved DJSON with unknown preservation | v1 has no `x`, no resource table, no styles; unknown fields are dropped today (row 10) | (a) adopt r0.4 subset with `x` preservation; (b) keep a v1-shaped model and convert at the boundary | Approve (a) **only after** the r0.4 approval gate is resolved; otherwise WE-M1 has no approved contract |
| ADR-003 TransactionEngine | Atomic reversible commands and history | v1 has **no** history at all; undo is `document.execCommand("undo")` (zero `undo` matches in 22 modules) | (a) new command/history layer; (b) accept browser-native undo and drop reversibility (contradicts §21) | Approve (a); also decide history depth/memory policy (the ADR's "needs measurement" claim cannot be measured in v1 because nothing exists) |
| ADR-004 SelectionModel | Stable IDs + code-point positions, grapheme-safe | v1 selection is `window.getSelection()` DOM ranges; IDs are regenerated per save (row 14) | (a) model-position selection with DOM mapping; (b) DOM offsets only (rejected by ADR); (c) hybrid: DOM ranges + model anchors | Approve (a) and accept the DOM↔model mapping cost; **the unstable-ID finding may invalidate "stable IDs" for v1 documents** |
| ADR-005 BlazorInterop | Browser-owned session with batched host API | v1 already matches: one `HandleDocumentChanged(json)` per change, `getDocument` snapshot, `dispose`, `UploadImage` stream | (a) keep the current surface; (b) extend with explicit command/transaction transport | Approve (a) as the baseline surface; decide whether v2 adds a transaction transport or keeps whole-document sync |
| ADR-006 LayoutEngine | Separate flow/paged/fixed projections | v1 has exactly one flow layout: preview CSS + a 75-DPI px ruler; no pagination, sections, or fixed pages exist | (a) build flow only in M1 and defer paged/fixed (ROADMAP M6/M8); (b) introduce `layoutMode` early | Approve (a); confirm the px→pt basis and the ruler's separate treatment |

---

## Missing dependencies and blockers (M0.2)

1. **`PROJECT_GOVERNANCE.md` is absent** — the directive and the user's instructions both reference it. Blocker for "apply project governance"; WE-M0 followed `06-Local-LLM-Implementation-Instructions.md` instead and recorded the substitution.
2. **No approved DJSON revision.** WE-M1's "Dependency: DP-M1" and "DP-M2 for wire gate" cannot be evaluated; no DP sources, evidence, or repository access exists here.
3. **No JavaScript/TypeScript tooling.** No `package.json`, no `node_modules` (gitignored but absent), no Vitest/Playwright config. `ARCHITECTURE.md` proposes TypeScript/Vitest/Playwright; adoption would be a new dependency and is out of WE-M0 scope ("no dependency installation into repository").
4. **No CI harness** to satisfy "CI compatibility" in `ARCHITECTURE.md`.
5. **No browser test harness**, so every DOM/`execCommand`/clipboard/undo claim is source-evidence only and cannot be verified end-to-end today.
6. **DocumentPlatform sources are not in this repository**, so shared fixture sharing (§14/§16 conformance classes) cannot be exercised.

---

## Re-estimated milestones (M0.5)

`ROADMAP.md` says "Re-estimate after M0". Evidence-based re-estimation:

- WE-M0 is **complete** (this report) but its gate ("owner approves M1 directive") is blocked by the missing governance doc and the unapproved contract.
- WE-M1 as currently scoped (model + IDs + positions + transactions + history + renderer) is **larger than the repository can absorb in one step** because three of its submilestones have no v1 analogue at all (transactions, history, positions) and one (renderer) must coexist with the existing DOM engine. Proposed split for owner review: M1.1 model/loader and M1.2 traversal/IDs are low-risk additions; M1.3 positions/selection and M1.4 transactions and M1.5 undo/redo require replacing the `execCommand` boundary, which is a breaking change to the shipping editor and should be gated separately.
- WE-M2 (schema/serializer/fixtures) is feasible once r0.4 is approved; the 14 fixtures here are the seed corpus.
- WE-M3 (migration against a real v1 corpus) is **blocked**: no real v1 corpus exists in the repository. Owner must supply exported ArticleService documents or authorize a corpus drop.
- WE-M4…M9 estimates are unchanged in kind but inherit the DP blockers.

---

## Acceptance checklist (WE-M0-Directive.md §Acceptance checklist)

- [x] Source inventory and baseline commit recorded — commit `499488f9de65c04aba8a9bebae4e6628741199f9`, full path inventory above.
- [x] Build/test results and failures recorded — both commands, exit code 0, 0 warnings/0 errors, 119/0/0; no failures to fix; no access blocker for build/test.
- [x] v1 corpus and capability evidence recorded — `fixtures/v1-corpus-r0.json` (14 fixtures) plus engine-shape evidence with file:line citations.
- [x] Shared contract revision and DP dependency status verified or blockers listed — r0.4 draft recorded as **not approved**; DP status recorded as **unverifiable / blocker**.
- [x] ADR alternatives and migration/security risks documented — six ADR evidence sections, 18-row mismatch register, 6 verified + 3 unverified security findings.
- [x] M1 directive ready for architecture review and owner approval — `milestones/WE-M1-Directive.md` revised to 1.1 with file-level scope, fixture IDs, exact commands, acceptance criteria, and explicit open questions.

## Review request

WE-M0 stops here. Owner decisions needed before WE-M1 may start:

1. Approve or amend the governance source (no `PROJECT_GOVERNANCE.md` exists).
2. Approve a DJSON revision (r0.4 draft, or an approved successor) and the DP-M1/DP-M2 gates.
3. Decide the ADR-001 engine strategy (rewrite in place vs replace module set) and the ADR-004/ADR-003 consequence of unstable v1 IDs.
4. Decide whether v1 validation becomes rejecting (duplicate keys, duplicate IDs, `//` URLs) or stays permissive with reporting.
5. Decide whether WE-M1 may modify the shipping `wwwroot/js/editor` modules and `WebEditor.Tests`, or must build a parallel v2 surface.
6. Confirm the canonical documentation tree (`Docs/` vs `WebEditor/Docs/`) and whether `session-state/` should be gitignored.

## WE-M1.0 addendum (2026-11-29) — decisions recorded

This discovery record is **historical evidence** and is not edited above its own date. The six review requests
above are resolved in `milestones/WE-M1-Directive.md` revision 1.2 as findings F01-F08, and the governing
owner decision is recorded in `adr/ADR-007-V2-Only-No-Legacy-Compatibility.md`:

- Governance source: upstream `PROJECT_GOVERNANCE.md` (Revision 1.1, 2026-11-25) in DocumentPlatform; local
  mirror `WebEditor/Docs/GOVERNANCE.md` committed at WE-M1.0.
- Contract: approved upstream r0.4 plus approved amendments, profile `m1-flow`, upstream commit
  `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.
- Engine strategy: replace with a new module set at `WebEditor/EditorEngine/`; parallel v2 surface; no v1 module
  and no existing .NET test modified or deleted at WE-M1.0.
- v1 rejecting-vs-permissive: **withdrawn** — v1 is not a product requirement; the v2 engine carries the
  rejection requirements instead.
- Documentation tree: `WebEditor/Docs/` is canonical; the three root `Docs/*.md` duplicates are deleted.
- `session-state/`: added to `.gitignore`, along with Node and generated artifacts.
