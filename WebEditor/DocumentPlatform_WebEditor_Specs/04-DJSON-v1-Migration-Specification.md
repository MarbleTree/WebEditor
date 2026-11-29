# DJSON v1 → Canonical Model / DJSON 2.0 Migration Specification

**Status:** Superseded (2026-11-29). Kept as historical planning evidence only.

**Superseded by:** ADR-007 (owner decision, 2026-11-29) and upstream DocumentPlatform governance §4.1 plus the
approved `DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md`. DJSON v1 and WebEditor v1 were experimental and
never released; no mandatory v1 migration, downgrade, dual-engine support or v1 feature parity is required.
Nothing in this document is an active requirement, a conformance obligation, or a test plan. Do not implement
from this document.

## 1. Objective
Safe compatibility from WebEditor DJSON v1 to canonical model and optional DJSON 2.0.

## 2. Rules
Inspect actual source and fixtures first; never guess semantics; preserve original input; deterministic migration; report conversions/warnings/unsupported features; no silent content loss; migration testable without UI.

## 3. Pipeline
1. Detect format/version.
2. Parse safely.
3. Validate v1 structure.
4. Map nodes/properties.
5. Resolve or retain resource refs.
6. Normalize only documented values.
7. Validate canonical model.
8. Produce diagnostics.
9. Optionally serialize DJSON 2.0.

## 4. Conceptual API result
Return canonical document (if successful), source version, target model/version, diagnostics, and migration summary. Exact API follows existing project conventions and approval.

## 5. Mapping inventory
Create a source-grounded table for every v1 node/property:
| v1 construct | Canonical construct | Conversion | Loss/notes |
|---|---|---|---|
| To be inventoried | To be decided | To be decided | To be decided |

## 6. Diagnostics
Code, severity, message, source path/location, feature, suggested action, optional target format. Categories include unknown node/property, invalid resource ref, normalized value, preserved extension, and unrepresentable content.

## 7. Unknown content
Preserve raw extension payload where possible. Otherwise fail or emit a clear warning/error according to approved policy. Never silently discard.

## 8. Tests
Every mapping; representative full documents; minimal/empty; malformed JSON; unknown nodes/properties; resources; formatting; tables/lists/nesting; determinism; migration + v2 round-trip; regression fixtures.

## 9. Acceptance
Complete inventory, approved mapping, migration coverage, diagnostic policy, preserved fixtures, no destructive migration without explicit approval.
