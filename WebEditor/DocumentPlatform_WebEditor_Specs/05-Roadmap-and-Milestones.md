# DocumentPlatform + WebEditor Integration Roadmap

**Status:** Proposed; estimates are planning ranges.

## Strategy
Avoid disrupting current ODT Stage 6. Reach a stable checkpoint, then discovery-only shared-model work. Review findings before implementation.

## M0 — Discovery and decisions (3–5 working days; no code)
Inspect DocumentPlatform solution/dependencies and WebEditor DJSON v1 types, serializer, fixtures/tests. Inventory blocks/inlines, formatting, resources, editor-only fields, conversion paths. Produce compatibility inventory, mapping, risks, decisions, updated plan.
**Exit:** user approves; no implementation yet.

## M1 — Canonical Core model (1–2 weeks)
Implement types, IDs, invariants, validation, diagnostics; tests.
**Exit:** model review approved.

## M2 — DJSON 2.0 and schema (~1 week)
Envelope/version, serializer, schema, validation modes as approved, fixtures/round-trip.
**Exit:** schema and implementation agree.

## M3 — v1 compatibility (1–2 weeks)
v1 reader, mapping, diagnostics, migration and fixture tests.
**Exit:** no silent loss in supported cases.

## M4 — DocumentPlatform integration (1–2 weeks)
Bridge/replace duplicated types; update conversion/adapters; preserve PDF and ODF foundations; integration tests.
**Exit:** all existing/new tests pass; API impact reviewed.

## M5 — OpenDocument.Text integration (2–4+ weeks)
ODT structures, canonical mapping, supported read/write, capability diagnostics, interop fixtures. Coordinate with Stage 6; do not rewrite package foundation.

## M6 — WebEditor integration (2–4+ weeks)
Consume shared model; load v2 and migrated v1; save v2; resource provider; decouple persistence; preserve editor interactions; browser tests.

## M7 — Interoperability/regression (2–4 weeks)
WebEditor↔DJSON; DJSON↔ODT; DJSON↔PDF; fixture matrix; unsupported-feature diagnostics; security/resource limits.

## M8 — Advanced features (scope after M7)
Styles/inheritance, numbering, headers/footers, page layout/pagination, fields, comments/tracked changes (design first), accessibility.

## M9 — Future feasibility
DOCX fidelity, EPUB, Markdown/HTML, collaboration, comparison, PDF annotations/forms, indexing/search.

## Recommended sequence
1. Finish ODT package foundation and stable Stage 6 checkpoint.
2. M0 discovery-only.
3. Review inventory/model proposal.
4. Approve canonical model and DJSON v2.
5. M1–M3.
6. DocumentPlatform integration.
7. WebEditor integration.
8. M7 interop.
9. Prioritize advanced features.

## Definition of Done
Conventions followed; public API changes reviewed; tests for success/failure/malformed/regressions; no silent loss; dependency graph remains acyclic; migration log and docs updated; build/test results recorded; review checkpoint completed.
