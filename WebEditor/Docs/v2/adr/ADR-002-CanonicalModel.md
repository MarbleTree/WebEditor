# ADR-002: CanonicalModel

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Approved DJSON with unknown preservation. See ARCHITECTURE.md for detailed constraints.

## Alternative
Independent editor wire schema. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Shared fixtures and contract approval required. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: `WebEditor/Models/DocumentModel.cs` (105 lines) declares `we-content` schema/version (`5-7`), document meta `title`/`language`/`documentWidthPercent`/`documentWidthPx` (`14-23`), a flat `DocumentBlock` with 25 optional fields (`25-82`), `DocumentRun` (`84-89`) and table cell types (`91-105`). There is **no** `x` field, no resource table, no styles, no numbering, no sections. Consequence: unknown members are dropped on load and on save — `DocumentJson.cs:14` deserializes into that closed model and re-serializes, so preservation is impossible today. `DocumentHtmlRenderer.cs:78` maps an unknown block `type` to a paragraph silently, with no diagnostic.
- Alternatives actually available: (a) adopt the r0.4 subset including `x` preservation and a resource table; (b) keep a v1-shaped model and convert at the boundary.
- Compatibility impact: (a) is the only option that satisfies §15.4 (preserve unknowns) and §10 (resources), but it depends on an approved contract that does not exist — `03-DJSON-2.0-Specification.md` and `04-DJSON-v1-Migration-Specification.md` are both "Status: Proposed", and `Document_JSON_Specification_v2_r0.4.md` is a draft dated 2026-11-21. (b) keeps v1 working but cannot round-trip v2 documents and contradicts the shared-DJSON requirement.
- Owner decision required: approve (a) **only after** the contract-approval gate is resolved; until then WE-M1 has no approved contract to implement against and must not claim any wire-contract compliance.

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a). The contract-approval gate is resolved: approved authority is upstream
`Document_JSON_Specification_v2_r0.4.md` at DocumentPlatform commit `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
plus the approved legacy-compatibility amendment and adoption decision A1-A8; the implemented profile is
`m1-flow`. The `04-DJSON-v1-Migration-Specification.md` dependency named in the evidence above is withdrawn
by ADR-007. WE-M1.0 establishes fixture provenance only; the model itself is WE-M1.1 (not yet authorized).
