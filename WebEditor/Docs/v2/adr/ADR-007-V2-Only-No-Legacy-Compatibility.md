# ADR-007: WebEditor v2 and DJSON v2 only — no legacy compatibility obligations

- Status: Accepted (owner decision recorded 2026-11-29; implemented in WE-M1.0)
- Supersedes: ADR-001 §3 "Compatibility and migration strategy"; the mandatory v1-compatibility requirements
  in ROADMAP, ARCHITECTURE, MIGRATION_STRATEGY, CAPABILITY_MATRIX and TEST_STRATEGY; WE-M1-Directive §4
  items 1-3 and §5 items 1-2
- Superseded by: nothing at WE-M1.0
- Related: ADR-001, ADR-002, ADR-003, ADR-004, ADR-005, ADR-006

## 1. Owner decision (verbatim intent)

1. WebEditor v1 and DJSON v1 were experimental and never released.
2. WebEditor v2 is the first official editor.
3. DJSON v2 is the first official document format.
4. No backward compatibility, legacy migration, downgrade, dual-engine support or v1 feature parity is required.
5. Existing experimental code may be reused, refactored, replaced or removed based on usefulness to v2.
6. Obsolete implementations are not maintained for compatibility.

This decision supersedes conflicting requirements in previous WebEditor planning documents.

## 2. Consistency with upstream governance

The decision matches upstream DocumentPlatform governance and the owner-approved adoption direction:

- `PROJECT_GOVERNANCE.md` §4.1: "DJSON v1 is an experimental development format with no compatibility
  commitment. DJSON v2 (wire major 2) is the first officially supported canonical format ... M3 is
  'Canonical DJSON v2 Adoption', not a legacy migration project ... No dedicated migration engine,
  downgrade framework or legacy corpus is required."
- `DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md` (2026-11-25): withdraws mandatory v1 readability,
  removes the M3 legacy-migration prerequisite from §16 core-flow, and replaces mandatory real-v1 corpus
  verification (§21 / Appendix B) with canonical-adoption and native-operation regression evidence.

WebEditor therefore inherits the same v2-only obligation and must not re-introduce v1 requirements.

## 3. Consequences for WebEditor

### Removed from active planning

- Mandatory v1 readability / v1 acceptance in the editor engine.
- Mandatory v1 → v2 migration, downgrade, and dual-engine support.
- v1 feature-parity obligations and the v1 corpus as a conformance fixture source.
- The "compatibility and migration" milestone as a prerequisite for any later milestone.

### Retained

- All v2 security and functionality requirements (WE-M0 findings remain open and must not be weakened).
- Historical evidence: WE-M0 discovery findings, ADR decision contexts, migration-log entries and obsolete
  code inventories remain as records, annotated as superseded where they no longer describe active planning.
- Upstream canonical fixtures only: `djson-v2-m2` corpus (see `EditorEngine/fixtures/upstream/PROVENANCE.json`).

### Explicitly not decided here

- Whether individual obsolete v1 modules are deleted now. Temporary retention during incremental replacement
  is acceptable and creates no compatibility obligation (WE-M1.0 keeps the v1 prototype running as the
  reference UI; deletion is decided per module in later milestones with a dependency inventory).

## 4. Implementation status at WE-M1.0

| Item | Status |
|---|---|
| Active planning documents purged of mandatory v1 requirements | Done (ROADMAP, ARCHITECTURE, MIGRATION_STRATEGY, CAPABILITY_MATRIX, TEST_STRATEGY, WE-M1-Directive) |
| Historical documents annotated as superseded | Done (ADR-001 §3, WE-M0-Discovery addendum, migration-log entry) |
| Canonical documentation location adopted (`WebEditor/Docs/`) | Done (root `Docs/` duplicates removed) |
| Governance mirror established | Done (`WebEditor/Docs/GOVERNANCE.md`) |
| v1 fixtures retired from active test planning | Done (`fixtures/v1-corpus-r0.json` marked historical-only) |
| Obsolete v1 code removed | Deferred (inventory recorded in `WE-M1.0-Repository-Inventory.md`) |

## 5. Verification

- No active planning document may state a mandatory v1 compatibility, migration or downgrade requirement.
- Any v1 mention in active documents must be either (a) a superseded/historical annotation, or (b) an
  explicit refusal requirement ("unsupported inputs may be explicitly refused"), which is a v2 behavior.
- Fixture provenance must reference only the approved upstream corpus and revision.
