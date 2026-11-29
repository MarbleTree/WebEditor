# WE-M1 directive — Editor foundation

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

Authorization: planning outline only; do not implement until separately approved.

## Scope
- WE-M1.1: DJSON model and loader
- WE-M1.2: Traversal, IDs and references
- WE-M1.3: Positions and selection
- WE-M1.4: Commands and transactions
- WE-M1.5: Undo/redo
- WE-M1.6: Basic renderer and Blazor integration

## Dependencies and acceptance
Dependency: DP-M1; DP-M2 for wire gate. Deliverables: Model, IDs, positions, transactions, history, renderer. Gate: Reversible edits; lossless supported round trip. Apply TEST_STRATEGY.md and project governance. Record actual approved DJSON revision, commit, tests, deviations and deferred work. No silent contract changes.

## Deferred
All later milestone features; no claim of full DJSON support. Before authorization expand this outline with actual repository paths, operation-level requirements, fixture IDs, exact test commands and approved dependencies.
