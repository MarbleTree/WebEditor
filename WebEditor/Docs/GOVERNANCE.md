# WebEditor governance reference (local mirror)

Revision: 1.0 | Date: 2026-11-29 | Status: synchronized mirror — the upstream document is authoritative

## 1. Authority

This file is a **local reference copy**, not a competing governance document. The single authoritative
governance document for this project family is:

- Upstream repository: `MarbleTree/DocumentPlatform`, branch `main`
- Upstream revision observed: `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (fetched 2026-11-29T17:51:17Z UTC)
- Document: `Docs/PROJECT_GOVERNANCE.md` — Revision 1.1, dated 2026-11-25, status "Agreed project direction",
  scope: DocumentPlatform, WebEditor, ArticleService, StorageService

If this mirror and the upstream document ever disagree, the upstream document wins and this mirror must be
updated in the same change that resolves the disagreement. Do not fork governance into a second version.

## 2. Responsibilities (as recorded upstream)

| Role | Responsibility |
|---|---|
| Product owner (human) | Requirements, priorities, final approvals, release decisions |
| Architecture/specification lead (ChatGPT) | DJSON maintenance, architecture, ADR proposals, roadmaps, directives, reviews |
| Primary implementation agent (GitHub Copilot) | Complex C#/.NET work, cross-project refactoring, debugging, integration |
| Local implementation agent (Qwen3.8) | Scoped implementation, routine refactoring, unit tests, documentation, migration logs |

Implementation agents must not silently change normative contracts. Material contract changes are escalated
to the owner and the specification lead for review, and approved decisions are recorded in the specification
changelog or an ADR **before** implementation.

## 3. Repository boundaries

- DocumentPlatform: canonical document model, processing, conversion, rendering.
- WebEditor: reusable Blazor/JavaScript editing and presentation components.
- ArticleService: document lifecycle and application-level management.
- StorageService: persistent storage and resource management.

DJSON is the shared format contract consumed by DocumentPlatform and WebEditor. The canonical model stays
independent of UI, persistence and individual external file formats.

## 4. Rules this repository must obey

1. One authoritative DJSON specification lives in DocumentPlatform. WebEditor never creates a competing
   schema, wire shape, or normative document; it consumes the approved contract, schema and fixtures.
2. Draft revision numbers, wire-format versions and implementation milestones stay separate axes.
3. Implementation is scoped to the approved milestone even when the specification describes later capability.
4. Each milestone directive names the approved specification revision, in-scope and deferred capabilities,
   deliverables, required tests and acceptance criteria. Completion requires build/test evidence, documented
   deviations, and review of applicable compatibility and security risks.
5. Historical revisions, discovery evidence and migration logs are preserved; corrections are recorded as
   addenda or supersession references rather than by deleting the historical record.
6. Technical debt and intentionally deferred capabilities are separate record types and are never merged.

## 5. Owner-approved direction relevant to WebEditor (upstream governance §4.1, 2026-11-25)

- DJSON v1 is an experimental development format with **no compatibility commitment**.
- DJSON v2 (wire major 2) is the first officially supported canonical format; it is not renumbered.
- DocumentPlatform M3 is "Canonical DJSON v2 Adoption", not a legacy migration project. The approved adoption
  decision and the r0.4 compatibility amendment supersede earlier mandatory v1 migration plans. No dedicated
  migration engine, downgrade framework or legacy corpus is required.
- Native PDF operations work on native PDF representations; DJSON is a canonical content contract, not a
  compulsory intermediate representation.
- Existing service routes and non-DJSON contracts remain protected unless separately approved.

## 6. Authoritative record set (upstream §9.1, added 2026-11-30 at M3.5)

One document per concern upstream; WebEditor keeps its own per-concern documents under `WebEditor/Docs/` and
references the upstream documents rather than duplicating them.

| Concern | Authoritative upstream document |
|---|---|
| Canonical specification | `Docs/Document_JSON_Specification_v2_r0.4.md` (with approved amendments A1 and A2) |
| Specification amendment | `DJSON_v2_Implementation_Proposal/DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md` |
| Adoption decision | `DJSON_v2_Implementation_Proposal/DJSON_v2_ADR_Canonical_Adoption.md` |
| Roadmap | `Docs/DJSON_v2_SPECIFICATION_ROADMAP.md` |
| Migration history | `Docs/migration-log-v2.md` |
| Technical debt (TD-1 … TD-11) | `Docs/DJSON_v2_Technical_Debt_Register.md` |
| Deferred capabilities (DC-1 … DC-15) | `Docs/DJSON_v2_Deferred_Capability_Register.md` |

## 7. Development cycle (upstream §5)

Directive → owner approval → implementation agent records results/deviations in the migration log → owner
provides evidence for review → architecture/contract/security review identifies blockers → owner approves
milestone completion and authorizes the next milestone. A later milestone is never implicitly authorized.
