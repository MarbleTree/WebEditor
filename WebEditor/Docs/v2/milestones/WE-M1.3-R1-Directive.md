# WE-M1.3-R1 directive — Position and selection correctness hardening

**Directive revision:** 1.0
**Date:** 2026-12-03
**Status:** **approved corrective implementation.** This revision authorizes the corrective work package recorded below.
**Authorization:** authorized by this revision. WE-M1.3's architectural direction is approved; final milestone acceptance
requires the corrections in §2…§6.
**Predecessor:** WE-M1.3 (`198095d024212d27404ee6f2c83933432b2cc7df`; see
`WebEditor/Docs/v2/WE-M1.3-Completion.md`, `milestones/WE-M1.3-PositionAndSelectionContract.md`).
**Successor:** WE-M1.4 (proposed in `milestones/WE-M1.4-Directive.md`; **not authorized** by this revision).
**Scope:** WE-M1.3-R1 only. Corrective work against the delivered position and selection contracts.

This directive amends the accepted WE-M1.3 milestone. It does **not** redesign the position or selection model: the
eight architecture decisions AD-01…AD-08 in `adr/ADR-010-LogicalPositionsAndSelections.md`, the inherited work packages
A–G, the scope exclusions and the acceptance criteria of WE-M1.3 revision 2.0 remain in force. Where this revision
records a disposition, that disposition is the one implemented and reviewed.

---

## 1. Accepted baseline (re-verified before implementation)

| Item | Value |
|---|---|
| Repository baseline | `4438ceb6c7504d613d1ae6755930dcc3f9635549` (branch `master`) — the WE-M1.3 documentation head recording the CI evidence |
| WE-M1.3 implementation | `198095d024212d27404ee6f2c83933432b2cc7df` |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (re-verified before implementation: **no drift**) |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Engine bundle at the baseline | 270,667 bytes |
| TypeScript tests at the baseline | 563 (32 files) — 406 inherited plus 157 position/selection tests |
| .NET tests | 122 |
| Upstream fixtures | 53 (19 accept / 34 refuse) |
| Linux CI evidence for the baseline | `47021002237` and `47025910012` |

Drift report: the repository baseline and the pinned upstream contract were re-verified before implementation and matched
the accepted values; no drift reconciliation was required.

---

## 2. R1.1 — Numerical caret boundary ordering

**Finding:** M13-F01 | **Severity:** High | **Sources:** `src/selection/story.ts` (`caretOffsetsOf()`),
`src/traversal/types.ts`

Caret offsets were combined through a lexicographical sort of a numeric array. Replace that with correct numerical
ordering or an equivalent ordered merge. The resulting caret boundary array must be numerically ascending, duplicate-free,
inside the container's logical length, inclusive of the container's start and end, and consistent with grapheme and
atomic-inline boundaries.

Required regression coverage: ASCII paragraphs longer than 10, 100 and 1,000 logical units; mixed Unicode paragraphs
crossing those offsets; adjacent formatted runs; atomic inline occurrences and line breaks; forward and backward movement
through every expected caret boundary; explicit normalization and caret detection above offset 9; logical forward/backward
round-trip properties. Grapheme safety must not be weakened.

## 3. R1.2 — Structural address integrity

**Finding:** M13-F02 | **Severity:** High | **Sources:** `src/selection/story.ts`, `src/traversal/types.ts`

An ambiguous human-readable address rendering must not be the sole structural lookup identity. These paths must never
resolve to the same structural occurrence:

```typescript
[{ container: "sections", index: 0 }, { container: "blocks", index: 0 }]
[{ container: "sections[0].blocks", index: 0 }]
```

Use a collision-free internal key, exact structural path verification, or an equivalent solution. Audit every use of
`addressText()` as an identity key, including pre-existing indexes. `addressText()` stays a diagnostic display
representation. Container names, index values, path shape and snapshot identity are validated consistently with the
accepted structural resolver. No second structural addressing model may be introduced.

Required regression coverage: deliberately colliding malformed paths, unknown container names, invalid structural
containment, out-of-range indexes, non-safe-integer indexes, foreign-snapshot addresses, identical-content independent
snapshots, and position creation, resolution, comparison, normalization, movement and selection operations.

## 4. R1.3 — Selection enumeration resource bounds

**Finding:** M13-F03 | **Severity:** Medium

`selectRange()` budgeted only text-bearing container fragments. `maxFragments` does not independently bound occurrence
spans or structural boundary records. Introduce explicit bounded enumeration semantics or an equivalent documented
guarantee: account for fragments, occurrence spans and structural boundary records; define defaults, supported ceilings
and refusal behavior; validate options before consumption; avoid allocating an oversized result before budget exhaustion
is detected; preserve deterministic reading order; preserve the existing all-or-nothing range enumeration unless an
alternative is explicitly proposed and approved; report truncation and diagnostic semantics accurately.

Measure wide documents, many inline runs inside one paragraph, and ranges containing many non-text-bearing blocks.

## 5. R1.4 — Snapshot mismatch and runtime validation audit

**Finding:** M13-F04 | **Severity:** Medium, verification required

Audit all nine public position and selection APIs. Foreign-snapshot positions and selections must consistently return the
existing `snapshot-mismatch` status; the exported `moveCursor()` wrapper and its internal implementation are called out
specifically. Correct any confirmed discrepancy. Verify malformed data-only runtime inputs without relying solely on
TypeScript compile-time restrictions. This work does not expand into hostile JavaScript sandboxing.

## 6. R1.5 — Unicode compatibility and documentation

**Finding:** M13-F05 | **Classification:** technical debt and verification

Retain the native `Intl.Segmenter` implementation unless a correctness defect requires replacement. Document the tested
Unicode and ICU versions, the supported runtime compatibility policy, the runtime-dependent segmentation limitations,
the refusal behavior when segmentation is unavailable, Unicode grapheme-break conformance evidence, and the future
criteria for adopting version-pinned segmentation. Do not claim cross-runtime deterministic segmentation without evidence.

## 7. Additional implementation guidance

Preserve container-relative logical positions, code-point offsets, grapheme-safe caret movement, snapshot-specific
identity, upstream/downstream affinity, directed anchor/focus selections, ordered selection ranges, private snapshot-bound
story caches, and canonical serialization stability. Unnecessary story sorting and linear occurrence lookup may be recorded
as optimization opportunities; they are not mandatory R1 changes unless they prevent a required resource guarantee.

## 8. Verification

Execute the complete existing verification suite: TypeScript strict type checking, all 563 existing TypeScript tests, the
new corrective regression tests, all 53 pinned upstream fixtures, the canonical byte-stability tests for the 19 accepted
fixtures, the production engine build, Playwright, live Blazor integration, the .NET build and publish, all 122 existing
.NET tests, Linux CI, and the relevant performance measurements. No existing test may be removed or weakened. Include
compiled-JavaScript runtime regression coverage for the confirmed defects.

## 9. Documentation

Create `milestones/WE-M1.3-R1-Directive.md` (this document) and `WE-M1.3-R1-Completion.md`. Update as applicable:
`ENGINE_API.md`, `adr/ADR-010-LogicalPositionsAndSelections.md`, `milestones/WE-M1.3-PositionAndSelectionContract.md`,
`milestones/WE-M1.3-Performance-Baseline.md`, `WE-SECURITY-REGISTER.md`, `WE-TECHNICAL-DEBT.md`, `migration-log-v2.md`.
Record a finding-by-finding disposition, the actual implementation SHA, test counts, CI evidence, performance observations
and remaining limitations. Review the proposed WE-M1.4 directive for compatibility with the corrected contracts.

## 10. Out of scope

Mutation primitives, editing commands, transactions, position rebasing, undo/redo, history, DOM synchronization, IME
session implementation, rendering changes, upstream contract changes, DocumentPlatform modifications.

## 11. Exit gate

WE-M1.3-R1 is ready for architectural acceptance when:

1. M13-F01 and M13-F02 are resolved.
2. M13-F03 has a tested resource-bound guarantee.
3. M13-F04 has been verified and any confirmed discrepancy corrected.
4. M13-F05 is documented with appropriate conformance evidence and technical debt.
5. All existing and new verification suites pass.
6. Canonical DJSON output remains unchanged.
7. The completion report reflects the actual implementation.

Do not begin WE-M1.4 before architectural acceptance.
