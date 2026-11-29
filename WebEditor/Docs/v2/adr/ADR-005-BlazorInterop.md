# ADR-005: BlazorInterop

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Browser-owned session with batched host API. See ARCHITECTURE.md for detailed constraints.

## Alternative
Per-keystroke interop. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Revision conflicts and disposal must be tested. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.
