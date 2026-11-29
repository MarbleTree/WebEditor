# ADR-003: TransactionEngine

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility.

## Proposed decision
Atomic reversible commands and history. See ARCHITECTURE.md for detailed constraints.

## Alternative
Direct DOM mutation. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Memory and coalescing strategy need measurement. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.
