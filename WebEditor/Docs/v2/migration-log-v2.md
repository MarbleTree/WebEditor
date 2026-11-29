# WebEditor v2 migration log

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Initial planning entry
Architecture package prepared; no implementation or repository verification performed in this entry. WE-M0 awaits owner authorization. Approved contract revision and baseline commit: pending discovery (resolved by the WE-M0 entry below: no approved revision exists; baseline commit `499488f9de65c04aba8a9bebae4e6628741199f9`).

## Entry template
- Date / milestone / submilestone / agent:
- Approved directive and contract revision:
- Baseline and resulting commit:
- Changes and affected paths:
- Build/test commands, exit codes, counts:
- Fixtures and manual evidence:
- Compatibility/security findings:
- Deviations, blockers and deferred items:
- Architecture review recommendation:
- Owner acceptance and date:

## WE-M0 entry
- Date / milestone / submilestone / agent: 2026-11-28 / WE-M0 / M0.1–M0.5 / Copilot WE-M0 implementation agent
- Approved directive and contract revision: WE-M0 directive revision 1.0 (authorization "proposed immediate assignment, discovery only", accepted as the active assignment by the operator). Contract revision used for comparison: **DJSON v2 draft r0.4 (2026-11-21)** — recorded as **not approved**; `03-DJSON-2.0-Specification.md` and `04-DJSON-v1-Migration-Specification.md` are both "Status: Proposed". No approved revision exists, so no contract claim is made anywhere in this milestone.
- Baseline and resulting commit: baseline `499488f9de65c04aba8a9bebae4e6628741199f9` (branch `master`, working tree clean). Resulting commit: none — WE-M0 changed no tracked source and no commit was created; documentation additions are staged for owner review only.
- Changes and affected paths: added `WebEditor/Docs/v2/WE-M0-Discovery.md`, `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json`; updated `WebEditor/Docs/v2/CAPABILITY_MATRIX.md` (v1 evidence section), `WebEditor/Docs/v2/migration-log-v2.md` (this entry), `WebEditor/Docs/v2/adr/ADR-001…ADR-006.md` (M0 evidence subsections), `WebEditor/Docs/v2/milestones/WE-M1-Directive.md` (revision 1.1). No production code, project file, or wire contract touched.
- Build/test commands, exit codes, counts: `dotnet build WebEditor.slnx` → exit 0, `Build succeeded. 0 Warning(s) 0 Error(s)` (13.25 s cold, 1.45 s incremental). `dotnet test WebEditor.slnx` → exit 0, `Failed: 0, Passed: 119, Skipped: 0, Total: 119, Duration: 27 s`. `dotnet test WebEditor.Tests/WebEditor.Tests.csproj --list-tests` → exit 0, 119 cases (54 `[Fact]` methods + 14 `[Theory]` methods carrying 65 `[InlineData]` cases). Environment `dotnet` SDK 11.0.100, target `net10.0`. `--reporters=summary` rejected with `MSB1001`; Test Explorer project filter returned nothing, so `--list-tests` was used. No unrelated failures were fixed (there were none).
- Fixtures and manual evidence: fixture set `we-v1-corpus` revision 0.1, 14 fixtures `FX-V1-001-empty-document` … `FX-V1-014-document-width` (valid 001–009, 014; unknown-content 010; invalid/negative 011–013). Synthesized because `git ls-files` shows no v1 fixture or corpus file in the repository. Manual evidence: engine trace of `commands.js`, `toolbar.js`, `selection.js`, `clipboard.js`, `serialization.js`, `WebEditor.razor`, `Program.cs`, `DocumentHtmlRenderer.cs`, `HtmlSafety.cs`; JSON-contract probe at `session-state/files/scratch/json-contract-probe.cs` (exit 0, all three probes reported ACCEPTED). No browser evidence exists (no harness).
- Compatibility/security findings: 18-row v1↔r0.4 mismatch register in `WE-M0-Discovery.md`. Highest-risk items: unknown fields and unknown block types are silently dropped by v1 (no `x`, no `opaque`, no diagnostic); block IDs are regenerated on every save (`serialization.js:637-642`) so v1 cannot satisfy the r0.4 stable-identity rule; `System.Text.Json` accepts duplicate member names and unpaired surrogates, which §15.4 requires rejecting; `HtmlSafety.SanitizeLinkUrl` passes protocol-relative and backslash URLs, which §15.1 forbids. Security verified: unauthenticated `/storage/images/{id:guid}` proxy (`Program.cs:58-91`), orphan StorageService objects, `InitialHtml` injected as raw HTML (`WebEditor.razor:211`), `data:` URIs persisted in `src`, `"AllowedHosts": "*"` in tracked `appsettings.json`. Unverified: StorageService-side authorization, SignalR 512 KiB vs `DotNetSyncMaxBytes` 256 KiB desync in practice, real browser behaviour of `document.execCommand("undo")`.
- Deviations, blockers and deferred items: deviation — `PROJECT_GOVERNANCE.md` does not exist anywhere in the repository (searched the git index and all branches); `WebEditor/DocumentPlatform_WebEditor_Specs/06-Local-LLM-Implementation-Instructions.md` was used as the governance substitute and the substitution was recorded rather than resolved. Blockers — no approved DJSON revision; DocumentPlatform sources/evidence absent so DP-M0…DP-M9 gates are unverifiable; no `package.json`/Vitest/Playwright tooling; no CI configuration; no browser harness; no real v1 corpus for WE-M3. Deferred — promoting fixtures into `WebEditor.Tests`, adopting TypeScript/Vitest/Playwright, introducing `x`/`opaque`/`importReport`, changing the `execCommand` boundary, and any v1 validation hardening; all require owner approval.
- Architecture review recommendation: review before WE-M1. Priority order recommended: (1) governance source and contract approval, (2) ADR-001 engine strategy and the unstable-ID finding (which may invalidate ADR-003/ADR-004 as written), (3) whether v1 becomes rejecting or stays permissive with reporting, (4) whether WE-M1 may modify the shipping `wwwroot/js/editor` modules and `WebEditor.Tests` or must build a parallel v2 surface, (5) canonical documentation tree (`Docs/` vs `WebEditor/Docs/`) and whether `session-state/` should be gitignored.
- Owner acceptance and date: not yet accepted.
