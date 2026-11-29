# WE-M1 directive — Editor foundation

Revision: 1.2 | Date: 2026-11-29 | Status: superseded for planning purposes by WE-M1.0-Completion.md and WE-M1.1-Directive.md (v2-only reconciliation applied)

Authorization: planning outline only; do not implement until separately approved. WE-M0 produced this revision and did **not** authorize WE-M1. Revision 1.1 expands the outline with actual repository paths, operation-level requirements, fixture IDs, exact commands and dependency status, as required by revision 1.0 line 19. Every item below is conditional on the owner decisions listed in "Open questions"; those must be answered first.

Revision 1.2 (2026-11-29) records that WE-M1.0 (tooling and infrastructure foundation) was separately authorized,
implemented and verified, and resolves every open question from revision 1.1 as F01-F08 below. Items in this
directive that mandate v1 readability, a v1 fixture corpus or v1 migration are **withdrawn** by ADR-007.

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
- Fixture corpus: `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json`, set `we-v1-corpus` revision 0.1, fixtures `FX-V1-001-empty-document` … `FX-V1-014-document-width`. These are **synthetic** — the repository contains no v1 fixture files. **Superseded (ADR-007):** this corpus is historical evidence only and is not a conformance source. The approved corpus is `WebEditor/EditorEngine/fixtures/upstream/**` (upstream `djson-v2-m2`, 54 files, pinned by `PROVENANCE.json`).

## Operation-level requirements (derived from actual repository findings)
- **WE-M1.1 model and loader.** Replace the closed v1 model in `WebEditor/Models/DocumentModel.cs` (105 lines: `we-content` schema/version `5-7`, meta `14-23`, flat `DocumentBlock` with 25 optional fields `25-82`, `DocumentRun` `84-89`, table cell types `91-105`) with the approved DJSON subset. Loader must live alongside `WebEditor/Services/DocumentJson.cs` (currently `PropertyNameCaseInsensitive = true` at line 9, `Deserialize` at 14, `PrettyPrint` via `JsonDocument.Parse` at 18-33). Required behaviour: preserve unknown members (v1 drops them — capability-matrix row "Unknown fields"), reject duplicate JSON member names and unpaired surrogates (System.Text.Json accepts both, proven by the M0 probe), and keep unknown block types instead of the paragraph fallback at `DocumentHtmlRenderer.cs:78`.
- **WE-M1.2 traversal, IDs and references.** Stable block identity is mandatory: v1 mints `b${seq}` at save time in `serialization.js:637-642 nextBlockId()`, which breaks the r0.4 stable-identity rule. Traversal must cover `blocks`, list `items`/`blocks`, table `rows`/`cells`, and the resource table (absent in v1).
- **WE-M1.3 positions and selection.** Replace DOM `Range` handling in `wwwroot/js/editor/selection.js` with code-point offsets per r0.4 §21; grapheme-safe boundaries. DOM↔model mapping must be exercised against `FX-V1-002` (marks) and `FX-V1-004` (lists).
- **WE-M1.4 commands and transactions.** Introduce a command layer in place of the single `document.execCommand` boundary at `commands.js:7` and `toolbar.js:124`; the 22 tracked editor modules (5,185 lines) are the current surface.
- **WE-M1.5 undo/redo.** v1 has no history at all — undo is `execCommand("undo")` reached from `WebEditor.razor:20 data-command="undo"` through `toolbar.js:40/43/118/124`. Undo must restore previous identities per §21. History depth and memory policy must be fixed here, not deferred.
- **WE-M1.6 renderer and Blazor integration.** Extend `WebEditor/Services/DocumentHtmlRenderer.cs` (unknown-type fallback `78`, heading clamp `87`, image proxy path `226`) and keep the existing interop surface in `WebEditor/Components/WebEditor.razor` (`init` `224`, `getDocument`/`DocumentSnapshot` `160`/`163-174`, `dispose` `244-266`, `UploadImage` `176-201`, `HandleDocumentChanged` `229`). Sanitization stays in `WebEditor/Services/HtmlSafety.cs` (link schemes `11`, image schemes `12`, `SanitizeLinkUrl` `30`, `SanitizeImageUrl` `32`, scheme-less early return `43-48`, `SchemePattern` `69`).

## Fixtures to use

**Superseded (ADR-007).** Revision 1.1 listed the synthetic `FX-V1-*` corpus as the fixture set to use. The
active fixture set is the approved upstream canonical corpus: `WebEditor/EditorEngine/fixtures/upstream/`
corpus `djson-v2-m2`, spec `djson-r0.4`, profile `m1-flow`, schemaId `urn:djson:schema:v2:r0.4:profile:m1-flow`,
19 `accept-*` and 34 `refuse-*` fixtures, pinned to upstream commit `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.
Outcomes are recorded as accept / refuse with the upstream expected outcome; the §14 fidelity vocabulary
(exact / normalized / preserved / lossy / dropped) still applies to supported v2 capabilities and is defined
upstream, not restated here.

## Exact commands
- Build: `dotnet build WebEditor.slnx`
- Full suite: `dotnet test WebEditor.slnx`
- Discovery: `dotnet test WebEditor.Tests/WebEditor.Tests.csproj --list-tests`
- Targeted: `dotnet test WebEditor.slnx --filter` on the affected test file's class (e.g. `DocumentModelTests`, `DocumentHtmlRendererTests`, `HtmlSafetyTests`).
- No browser/JS test command exists; adding one requires owner approval (see dependencies).

## Dependencies and acceptance

Dependency: DP-M1; DP-M2 for the wire gate. **Contract authority resolved (F01):** the approved shared
contract is DocumentPlatform `Docs/Document_JSON_Specification_v2_r0.4.md` as published at upstream commit
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (branch `main`, fetched 2026-11-29), together with the approved
amendments `DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md` and the adoption decision `DJSON_v2_ADR_Canonical_Adoption.md`
(A1-A8). The **full normative specification** is that document plus amendments; the **currently implemented
profile** is the canonical flow profile `m1-flow` (`schemas/djson-v2-r0.4.m1-flow.schema.json`). DocumentPlatform
M3 is architecturally accepted. WebEditor consumes this authority and does not modify DJSON wire semantics.
Deliverables: model, IDs, positions, transactions, history, renderer. Gate: reversible edits; lossless round
trip over the supported subset. Record the actual approved revision, commit, tests, deviations and deferred work.
No silent contract changes.

## WE-M0 review findings F01-F08 — resolved dispositions

The WE-M0 architecture review surfaced the eight items below (numbered here F01-F08; the review recommendation
in the WE-M0 migration-log entry ordered them by priority). Each is resolved using the owner's 2026-11-29
decision, which supersedes the earlier architecture review where they conflict.

| ID | Finding | Disposition at WE-M1.0 |
|---|---|---|
| F01 | Which DJSON revision is approved, and is r0.4 the approved text? | **Resolved.** Approved authority is upstream `Document_JSON_Specification_v2_r0.4.md` at commit `78975aab…` plus the approved legacy-compatibility amendment and adoption decision A1-A8; implemented profile is `m1-flow`. Recorded in `GOVERNANCE.md` and the completion report. |
| F02 | `PROJECT_GOVERNANCE.md` does not exist in the repository; confirm the governance source of truth. | **Resolved.** The authoritative document lives in DocumentPlatform (Revision 1.1, 2026-11-25). A synchronized local mirror `WebEditor/Docs/GOVERNANCE.md` is now committed; the earlier substitute (`06-Local-LLM-Implementation-Instructions.md`) is no longer the governance source. |
| F03 | ADR-001: rewrite the existing `wwwroot/js/editor` modules in place, or replace them with a new module set? | **Resolved: replace.** A new engine (`WebEditor/EditorEngine/`, TypeScript ES modules) is established; the v1 modules are reference code, not a compatibility obligation. Per-module removal is decided with a dependency inventory (inventory recorded). |
| F04 | May WE-M1 modify shipping `WebEditor/wwwroot/js/editor/**` and `WebEditor.Tests/**`, or must it build a parallel v2 surface? | **Resolved: parallel v2 surface.** WE-M1.0 adds `WebEditor/EditorEngine/**` and three new .NET tests; no v1 module and no existing .NET test was modified or deleted. |
| F05 | Are the six ADRs approved as amended by the M0 evidence sections, or does any decision change? | **Resolved.** ADR-002-ADR-006 stand as amended. ADR-001 §3 (compatibility and migration strategy) is superseded by ADR-007 and annotated as such. |
| F06 | Should v1 become rejecting (duplicate IDs, duplicate members, `//` and `\` URLs) or stay permissive with reporting? | **Resolved: the question is withdrawn.** v1 is not a product requirement, so it is neither hardened nor kept permissive. The v2 engine must reject duplicate members, invalid Unicode and unsafe URLs per the approved upstream contract (SEC-03/SEC-04/SEC-05). |
| F07 | Which documentation tree is canonical — root `Docs/` or `WebEditor/Docs/`? | **Resolved: `WebEditor/Docs/`.** The three root `Docs/*.md` files were byte-identical duplicates (SHA-256 verified) and are deleted. |
| F08 | Should `session-state/` be added to `.gitignore`? | **Resolved: yes**, together with Node/generated artifacts (`node_modules`, `dist`, the generated `wwwroot/js/engine/` bundle). |

## Previously open questions (revision 1.1 text, kept for reference)
1. Which DJSON revision is approved, and is r0.4 the approved text? (blocks WE-M1.1 and the wire gate)
2. `PROJECT_GOVERNANCE.md` does not exist in the repository; confirm the governance source of truth.
3. ADR-001: rewrite the existing `wwwroot/js/editor` modules in place, or replace them with a new module set?
4. May WE-M1 modify the shipping `WebEditor/wwwroot/js/editor/**` and `WebEditor.Tests/**`, or must it build a parallel v2 surface?
5. Are the six ADRs approved as amended by the M0 evidence sections, or does any decision change?
6. Should v1 become rejecting (duplicate IDs, duplicate members, `//` and `\` URLs) or stay permissive with reporting?
7. Which documentation tree is canonical — `Docs/` at the repository root or `WebEditor/Docs/` (currently byte-identical duplicates, both tracked)?
8. Should `session-state/` be added to `.gitignore` (currently untracked but not ignored)?

## Deferred
All later milestone features; no claim of full DJSON support. Additional items M0 found but deliberately did not decide: promoting fixtures into `WebEditor.Tests`, adopting TypeScript/Vitest/Playwright (now done at WE-M1.0), introducing `x`/`opaque`/`importReport` (WE-M1.1), stabilizing v1 block IDs (withdrawn by ADR-007; the v2 identity requirement remains, TD-09), reconciling the 256 KiB / 512 KiB transport mismatch (SEC-08, WE-M1.2), and any change to the unauthenticated `/storage/images/{id:guid}` proxy in `Program.cs:58-91` (SEC-01, WE-M1.2).
