# ADR-001: EditorArchitecture

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Model-first browser session; incremental migration. See ARCHITECTURE.md for detailed constraints.

## Alternative
DOM-first or rewrite. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Avoid dual source of truth; migration complexity. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.
