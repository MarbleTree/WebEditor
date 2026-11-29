# Test and acceptance strategy

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Layers
- Pure model tests: atomic operations, inverse operations, IDs, typed references, nested ownership, selection mapping, unknown preservation, table spans, style cycles and deterministic diagnostics.
- Contract fixtures: approved DJSON revision and profile, positive/negative cases, expected normalized output and diagnostics; share with DP. M1 model invariants, M2 wire/schema parity, M3 real migration corpus. Reject duplicate keys at bounded parse boundary.
- Browser tests: typing, selection, clipboard, keyboard, undo/redo, composition, nested tables, focus, read-only, multiple instances, disposal and reconnect. Playwright proposed; real IME/manual assistive technology checks supplement automation.
- .NET tests: component lifecycle, serialization, host callbacks, stale revision conflicts, resource authorization and save failure handling. Existing xUnit retained.
- Integration: actual DP migration/conversion and host storage, resource resolution, failure/retry, fidelity reports; mocks cannot establish integration conformance.

## Required regression cases
No-op and unrelated edit preserve unknown fields/opaque nodes; failed transaction leaves model/history unchanged; undo/redo restores identities and selection; copy remaps IDs; move retains IDs; split/merge and deletion reconcile references; grapheme-safe edits for combining accents, emoji ZWJ, CJK supplementary characters, RTL and IME; invalid spans and dangling references rejected; malicious HTML/URLs inert; read-only cannot mutate; stale host revision cannot overwrite dirty state; save failure retains edits. Apply cases when capability is in scope.

## Evidence
Record commit, environment, contract revision, exact commands, exit codes, passed/failed/skipped counts, fixture IDs, manual checks, known failures and deviations. Never invent results. M0 measures current build/test baseline and representative document performance; M9 budgets are to be approved based on measurements, not guessed. Every milestone requires build/test evidence, no unresolved unaccepted blockers, compatibility/security review and owner acceptance. Accessibility claims require specific tested scope.
