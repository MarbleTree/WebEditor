# Migration strategy

Revision: 1.1 | Date: 2026-11-29 | Status: reconciled with ADR-007 (v2-only adoption; mandatory v1 migration withdrawn)

## 1. What changed (supersession note)

Revision 1.0 described a v1-to-v2 migration project: capture v1 behavior, keep the v1 path until migration
gates pass, use DocumentPlatform migration or shared verified fixtures, keep v1 readable, verify against a
real v1 corpus, and downgrade through explicit conversion. **That strategy is withdrawn.** The owner decision
of 2026-11-29 (ADR-007) and upstream governance 4.1 plus the approved r0.4 legacy-compatibility amendment
establish that DJSON v1 and WebEditor v1 were experimental and never released, and that WebEditor v2 / DJSON
v2 are the first official editor and format. Revision 1.0 text is preserved here as historical record; it is
not an active requirement.

## 2. Active strategy (v2-only adoption)

1. Establish tooling and infrastructure first (WE-M1.0): strict TypeScript, Vite, Vitest, Playwright, Blazor
   interop, CI, and pinned upstream fixture provenance. No document semantics are implemented in this step.
2. Implement the canonical DJSON v2 model, strict loader and canonical serialization against the approved
   upstream contract and profile (WE-M1.1). Never create a competing schema or wire shape.
3. Refuse unsupported inputs explicitly with diagnostics; never interpret v1 or transitional shapes as
   canonical v2. Version recognition and refusal tests remain useful.
4. Preserve unknown content inside canonical v2 (`x`, opaque payloads) so no-op saves and unrelated edits are
   lossless. This is a v2 preservation requirement, not a v1 compatibility requirement.
5. Verify with the approved upstream canonical fixtures (accept/refuse inventories) and with native-operation
   regression evidence. A real v1 corpus is not required and must not be introduced as a conformance source.
6. Replace the v1 prototype incrementally: keep it running as a reference UI until the v2 UI exists, then
   remove modules per the dependency inventory in WE-M1.0-Repository-Inventory.md. Temporary retention creates
   no compatibility obligation.
7. Roll out per milestone with directive, evidence, architecture review and owner acceptance. A later milestone
   is never implicitly authorized.

## 3. Withdrawn requirements (kept for reference only)

- "Preserve existing editor path until v2 parity and migration gates pass" — no migration gate exists.
- "v1 remains readable" — withdrawn; unsupported inputs may be refused.
- "Convert legacy CSS px to pt x 0.75" and the v1 ruler investigation — withdrawn as a mandatory rule; unit
  handling for v2 is defined by the approved upstream contract.
- "Verify against real corpus" / "no implicit v2-to-v1 save" / "keep versioned backups of originals" — withdrawn;
  no v1 documents exist in the product line.
- "DP-M3 integration is required before Release A" as a migration prerequisite — replaced by the canonical
  adoption gate.
