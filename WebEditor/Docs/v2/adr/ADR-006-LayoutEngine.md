# ADR-006: LayoutEngine

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Separate flow, paged and fixed projections. See ARCHITECTURE.md for detailed constraints.

## Alternative
One DOM layout for all modes. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Shared commands but distinct geometry and pagination. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: v1 has exactly one layout — flow. Geometry is expressed in CSS pixels through preview styles plus a 75-DPI px ruler; the only layout inputs are `documentWidthPercent` and `documentWidthPx` (`DocumentModel.cs:14-23`). There is no pagination, no sections, no headers/footers, and no positioned-object concept, so paged and fixed projections have no v1 counterpart at all. r0.4 §6.1 line 266 states `layout` replaces v1 `blockAlign`/`blockWidth`, and §7.1 line 378 states v1 `align` meant text alignment and moves into `format` — the split must be implemented, not assumed.
- Alternatives actually available: (a) build flow layout only in WE-M1 and defer paged/fixed to ROADMAP M6/M8; (b) introduce `layoutMode` early.
- Compatibility impact: (a) keeps v1 rendering byte-compatible and defers the risk, but leaves `layoutMode` unexercised until later milestones; (b) forces geometry decisions (px→pt basis, ruler coupling) before the model is stable.
- Owner decision required: approve (a), and confirm the px→pt basis against the existing 75-DPI ruler, plus whether the ruler is treated as a separate concern from document geometry.

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a): flow layout only in the M-series, paged and fixed deferred to M6/M8. The px→pt basis and the
75-DPI ruler coupling are withdrawn as **mandatory v1** obligations (ADR-007); geometry units for v2 come from
the approved upstream contract and profile. WE-M1.0 implements no layout engine.
