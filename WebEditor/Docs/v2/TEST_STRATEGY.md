# Test and acceptance strategy

Revision: 1.1 | Date: 2026-11-29 | Status: reconciled with ADR-007 (v2-only; no migration corpus requirement)

## Layers
- Pure model tests: atomic operations, inverse operations, IDs, typed references, nested ownership, selection mapping, unknown preservation, table spans, style cycles and deterministic diagnostics.
- Contract fixtures: approved DJSON revision and profile, positive/negative cases, expected normalized output and diagnostics; share with DP. M1 model invariants, M2 wire/schema parity, M3 canonical-adoption and native-operation regression evidence (the mandatory real-v1 migration corpus is withdrawn by ADR-007). Reject duplicate keys at bounded parse boundary.
- Browser tests: typing, selection, clipboard, keyboard, undo/redo, composition, nested tables, focus, read-only, multiple instances, disposal and reconnect. Playwright proposed; real IME/manual assistive technology checks supplement automation.
- .NET tests: component lifecycle, serialization, host callbacks, stale revision conflicts, resource authorization and save failure handling. Existing xUnit retained.
- Integration: actual DP canonical adoption/conversion and host storage, resource resolution, failure/retry, fidelity reports; mocks cannot establish integration conformance.

## Tooling layers established by WE-M1.0

- Engine unit layer: Vitest over `WebEditor/EditorEngine/tests/**` (`npm run test:unit`).
- Browser layer: Playwright over `WebEditor/EditorEngine/e2e/**` (`npm run test:e2e`).
- Blazor-to-TypeScript interop layer: `npm run test:blazor` (Blazor host + Playwright) and `WebEditor.Tests/EngineInteropTests.cs` (bUnit).
- Type layer: `npm run typecheck` (TypeScript strict).
- Contract fixture layer: `WebEditor/EditorEngine/fixtures/upstream/**` pinned by `PROVENANCE.json`; `npm run fixtures:verify` must pass.
- No v1 fixture corpus is used by any active test plan; `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` is historical evidence only.

## Required regression cases
No-op and unrelated edit preserve unknown fields/opaque nodes; failed transaction leaves model/history unchanged; undo/redo restores identities and selection; copy remaps IDs; move retains IDs; split/merge and deletion reconcile references; grapheme-safe edits for combining accents, emoji ZWJ, CJK supplementary characters, RTL and IME; invalid spans and dangling references rejected; malicious HTML/URLs inert; read-only cannot mutate; stale host revision cannot overwrite dirty state; save failure retains edits. Apply cases when capability is in scope.

## Evidence
Record commit, environment, contract revision, exact commands, exit codes, passed/failed/skipped counts, fixture IDs, manual checks, known failures and deviations. Never invent results. M0 measures current build/test baseline and representative document performance; M9 budgets are to be approved based on measurements, not guessed. Every milestone requires build/test evidence, no unresolved unaccepted blockers, compatibility/security review and owner acceptance. Accessibility claims require specific tested scope.
