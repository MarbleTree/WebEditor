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
