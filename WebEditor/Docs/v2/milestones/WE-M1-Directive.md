# WE-M1 directive — Editor foundation

Revision: 1.1 | Date: 2026-11-28 | Status: proposed for owner approval

Authorization: planning outline only; do not implement until separately approved. WE-M0 produced this revision and did **not** authorize WE-M1. Revision 1.1 expands the outline with actual repository paths, operation-level requirements, fixture IDs, exact commands and dependency status, as required by revision 1.0 line 19. Every item below is conditional on the owner decisions listed in "Open questions"; those must be answered first.

## Scope
- WE-M1.1: DJSON model and loader
- WE-M1.2: Traversal, IDs and references
- WE-M1.3: Positions and selection
- WE-M1.4: Commands and transactions
- WE-M1.5: Undo/redo
- WE-M1.6: Basic renderer and Blazor integration

## Baseline established by WE-M0
- Commit `499488f9de65c04aba8a9bebae4e6628741199f9`, branch `master`, working tree clean.
- `dotnet build WebEditor.slnx` → exit 0, 0 warnings / 0 errors. `dotnet test WebEditor.slnx` → exit 0, Failed 0 / Passed 119 / Skipped 0. `dotnet test WebEditor.Tests/WebEditor.Tests.csproj --list-tests` → 119 cases (54 `[Fact]` + 14 `[Theory]` carrying 65 `[InlineData]`).
- Toolchain: `dotnet` SDK 11.0.100, target `net10.0`. `--reporters=summary` is rejected (`MSB1001`); Test Explorer project filters return nothing, so use `--list-tests` for discovery.
- Fixture corpus: `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json`, set `we-v1-corpus` revision 0.1, fixtures `FX-V1-001-empty-document` … `FX-V1-014-document-width`. These are **synthetic** — the repository contains no v1 fixture files.

## Operation-level requirements (derived from actual repository findings)
- **WE-M1.1 model and loader.** Replace the closed v1 model in `WebEditor/Models/DocumentModel.cs` (105 lines: `we-content` schema/version `5-7`, meta `14-23`, flat `DocumentBlock` with 25 optional fields `25-82`, `DocumentRun` `84-89`, table cell types `91-105`) with the approved DJSON subset. Loader must live alongside `WebEditor/Services/DocumentJson.cs` (currently `PropertyNameCaseInsensitive = true` at line 9, `Deserialize` at 14, `PrettyPrint` via `JsonDocument.Parse` at 18-33). Required behaviour: preserve unknown members (v1 drops them — capability-matrix row "Unknown fields"), reject duplicate JSON member names and unpaired surrogates (System.Text.Json accepts both, proven by the M0 probe), and keep unknown block types instead of the paragraph fallback at `DocumentHtmlRenderer.cs:78`.
- **WE-M1.2 traversal, IDs and references.** Stable block identity is mandatory: v1 mints `b${seq}` at save time in `serialization.js:637-642 nextBlockId()`, which breaks the r0.4 stable-identity rule. Traversal must cover `blocks`, list `items`/`blocks`, table `rows`/`cells`, and the resource table (absent in v1).
- **WE-M1.3 positions and selection.** Replace DOM `Range` handling in `wwwroot/js/editor/selection.js` with code-point offsets per r0.4 §21; grapheme-safe boundaries. DOM↔model mapping must be exercised against `FX-V1-002` (marks) and `FX-V1-004` (lists).
- **WE-M1.4 commands and transactions.** Introduce a command layer in place of the single `document.execCommand` boundary at `commands.js:7` and `toolbar.js:124`; the 22 tracked editor modules (5,185 lines) are the current surface.
- **WE-M1.5 undo/redo.** v1 has no history at all — undo is `execCommand("undo")` reached from `WebEditor.razor:20 data-command="undo"` through `toolbar.js:40/43/118/124`. Undo must restore previous identities per §21. History depth and memory policy must be fixed here, not deferred.
- **WE-M1.6 renderer and Blazor integration.** Extend `WebEditor/Services/DocumentHtmlRenderer.cs` (unknown-type fallback `78`, heading clamp `87`, image proxy path `226`) and keep the existing interop surface in `WebEditor/Components/WebEditor.razor` (`init` `224`, `getDocument`/`DocumentSnapshot` `160`/`163-174`, `dispose` `244-266`, `UploadImage` `176-201`, `HandleDocumentChanged` `229`). Sanitization stays in `WebEditor/Services/HtmlSafety.cs` (link schemes `11`, image schemes `12`, `SanitizeLinkUrl` `30`, `SanitizeImageUrl` `32`, scheme-less early return `43-48`, `SchemePattern` `69`).

## Fixtures to use
Valid: `FX-V1-001` empty document, `FX-V1-002` marks, `FX-V1-003` heading, `FX-V1-004` list, `FX-V1-005` table, `FX-V1-006` code block, `FX-V1-007` blockquote, `FX-V1-008` storage image, `FX-V1-009` inline `data:` image, `FX-V1-014` document width. Unknown-content: `FX-V1-010`. Invalid/negative: `FX-V1-011` duplicate IDs, `FX-V1-012` malformed JSON, `FX-V1-013` unsafe URLs. Report outcomes with the §14 vocabulary (exact / normalized / preserved / lossy / dropped), not a blanket compatibility claim.

## Exact commands
- Build: `dotnet build WebEditor.slnx`
- Full suite: `dotnet test WebEditor.slnx`
- Discovery: `dotnet test WebEditor.Tests/WebEditor.Tests.csproj --list-tests`
- Targeted: `dotnet test WebEditor.slnx --filter` on the affected test file's class (e.g. `DocumentModelTests`, `DocumentHtmlRendererTests`, `HtmlSafetyTests`).
- No browser/JS test command exists; adding one requires owner approval (see dependencies).

## Dependencies and acceptance
Dependency: DP-M1; DP-M2 for the wire gate. **Status recorded by M0: DocumentPlatform has no sources, tests, or evidence in this repository, so DP-M1 and DP-M2 gates are currently unverifiable.** Contract dependency: no approved DJSON revision exists — `Document_JSON_Specification_v2_r0.4.md` is a draft dated 2026-11-21, and `DocumentPlatform_WebEditor_Specs/03-DJSON-2.0-Specification.md` and `04-DJSON-v1-Migration-Specification.md` are both "Status: Proposed" with an empty mapping table. Deliverables: model, IDs, positions, transactions, history, renderer. Gate: reversible edits; lossless round trip over the supported subset. Record the actual approved DJSON revision, commit, tests, deviations and deferred work. No silent contract changes.

## Open questions requiring owner decision before WE-M1 starts
1. Which DJSON revision is approved, and is r0.4 the approved text? (blocks WE-M1.1 and the wire gate)
2. `PROJECT_GOVERNANCE.md` does not exist in the repository; confirm the governance source of truth.
3. ADR-001: rewrite the existing `wwwroot/js/editor` modules in place, or replace them with a new module set?
4. May WE-M1 modify the shipping `WebEditor/wwwroot/js/editor/**` and `WebEditor.Tests/**`, or must it build a parallel v2 surface?
5. Are the six ADRs approved as amended by the M0 evidence sections, or does any decision change?
6. Should v1 become rejecting (duplicate IDs, duplicate members, `//` and `\` URLs) or stay permissive with reporting?
7. Which documentation tree is canonical — `Docs/` at the repository root or `WebEditor/Docs/` (currently byte-identical duplicates, both tracked)?
8. Should `session-state/` be added to `.gitignore` (currently untracked but not ignored)?

## Deferred
All later milestone features; no claim of full DJSON support. Additional items M0 found but deliberately did not decide: promoting fixtures into `WebEditor.Tests`, adopting TypeScript/Vitest/Playwright, introducing `x`/`opaque`/`importReport`, stabilizing v1 block IDs, reconciling the 256 KiB / 512 KiB transport mismatch, and any change to the unauthenticated `/storage/images/{id:guid}` proxy in `Program.cs:58-91`.
