# WE-M1.4.2-R1 directive — Text mutation corrective hardening

**Directive revision:** 1.0
**Date:** 2026-12-05
**Status:** **authorized corrective implementation.** This revision authorizes the corrective hardening recorded
below against the accepted WE-M1.4.2 text mutation architecture.
**Authorization:** authorized by this revision. WE-M1.4.2's architecture is **approved**; WE-M1.4.3 remains
**not authorized** until architectural acceptance of this corrective patch.
**Predecessor:** WE-M1.4.2 (`9a62bdb5216d4c87d4f50d48186ce8e1c1923577`; see
`WebEditor/Docs/v2/WE-M1.4.2-Completion.md`, `milestones/WE-M1.4-TransactionContract.md`,
`milestones/WE-M1.4-PositionMappingContract.md`, `milestones/WE-M1.4-CommandCoverage.md`,
`adr/ADR-011-TransactionsAndPositionMapping.md`).
**Successor:** WE-M1.4.3 (planned subject to acceptance of this corrective patch; **not authorized** by this revision).
**Scope:** WE-M1.4.2-R1 only. Corrective work against the delivered text mutation, mapping and budget contracts.

This directive amends the accepted WE-M1.4.2 checkpoint. It does **not** redesign the transaction layer, introduce
block splitting or merging, mark mutation, multi-command execution, cross-container editing, undo/redo, history,
Developer Playground, production UI integration, `DocumentPlatform` modifications or DJSON specification changes.
All WE-M1.4 directive revision 2.0 decisions (ADR-011 AD-01…AD-12) remain in force.

---

## 1. Accepted baseline (re-verified before implementation)

| Item | Value |
|---|---|
| Repository baseline | `02311e49593c367846cd31ec023a8f888ab05159` (branch `master`) — the WE-M1.4.2 migration-log entry commit |
| Accepted implementation under review | `9a62bdb5216d4c87d4f50d48186ce8e1c1923577` |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (re-verified before implementation: **no drift**) |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Engine bundle at the baseline | 322,910 bytes |
| TypeScript tests at the baseline | 1,163 (55 files) |
| .NET tests | 122 |
| Upstream fixtures | 53 (19 accept / 34 refuse) |

---

## 2. Architectural answers A–H

The review answers the points WE-M1.4.2 reported. Each answer must be reflected in the authoritative contracts.

* **A — Replacement mapping.** The proposed endpoint mapping is **formally approved**: for a nonempty range `[A, B)`
  with nonempty replacement text of logical length `L`, `offset < A` unchanged, `offset > B` shifted by `L − (B − A)`,
  and every `A ≤ offset ≤ B` collapsing to the side its own affinity selects (`upstream` → `A`, `downstream` → `A + L`).
  Empty replacement text follows deletion semantics; an empty replacement range follows insertion semantics. Affinity is
  preserved unless explicitly overridden. The reported-gap annotations are removed from `WE-M1.4-PositionMappingContract.md`
  §5 and recorded as approved in ADR-011. General position mapping stays distinct from future UI post-edit caret placement.
* **B — Interior-grapheme refusal.** Reuse `selection.cursorNotCaret`; no new diagnostic code is required.
* **C — Formatting inheritance.** An empty inline-mark set is approved when the affinity-selected neighbour is absent,
  atomic or otherwise not a supported text run. An empty container inherits no inline marks. Paragraph properties and
  document-level styles are preserved. The engine does not search across atomic occurrences for formatting and introduces
  no pending typing marks.
* **D — Replacement inheritance.** For noncollapsed selections use the original ordered start and its affinity. For
  logically collapsed selections use the original **focus** position and its affinity. Resolve inheritance before deleting
  or modifying content. Add tests for collapsed selections whose anchor and focus affinities differ.
* **E — Affected-occurrence allowance.** Approve the corrected default of **1024**; retain the configurable ceiling of
  65536.
* **F — Atomic occurrences.** Approve deletion of a completely selected, supported, nonopaque atomic occurrence; its
  logical length is one. An occurrence beginning at the deletion end is not selected. Preserve canonical validation and
  reference safety. Retain refusal of unsupported inline link occurrences pending explicit semantic coverage review.
* **G — Empty code content.** Respect the pinned canonical validation policy: deleting all code content answers
  `validation.blockPayloadInvalid` and refuses atomically. Do not convert the block, remove it or insert placeholder content.
* **H — Technical debt.** Retain TD-44 and TD-46. TD-47 and TD-48 may remain deferred with accurate documentation.
  Do not expand this checkpoint into JavaScript sandboxing. Distinguish arbitrary caller-executed JavaScript from
  engine-controlled resource consumption.

---

## 3. M14.2-F01 — Preserve semantic metadata

Separate construction of newly inserted runs from reconstruction of existing runs. Audit every use of `blankTextRun()`.
Existing text-run slices must preserve all applicable semantic metadata; merging equivalent runs must preserve their
equivalent metadata. Do not discard `x`, unknown or other applicable canonical fields, and do not blindly duplicate
unknown or opaque metadata whose partitioning semantics are undefined. Refuse edits requiring unsafe interpretation,
duplication or removal of opaque metadata. Required coverage: insertion inside, partial deletion of and partial
replacement of a metadata-bearing run; metadata-equivalent and metadata-incompatible merging; unknown and opaque
metadata refusal; preservation of unrelated extension data; origin snapshot unchanged after success and refusal.

## 4. M14.2-F02 — Bound local normalization

Define the normalization window explicitly. Normalization must not propagate through an unlimited chain merely because a
previously merged run is marked as created. Preserve unrelated pre-existing run boundaries; immediate neighbours may
participate when authorized and charged; any further expansion requires an explicit bounded policy. Charge all
participating origin and newly created occurrences before allocating the corresponding result structures, so the
affected-occurrence allowance cannot be bypassed through normalization. Avoid repeated array splicing and string
concatenation over large collections. Required coverage: a long chain of equivalent runs with insertion, deletion and
replacement in the middle run; preservation of unrelated boundaries; the exact normalization-window budget and one
occurrence beyond it; deterministic canonical output.

## 5. M14.2-F03 — Empty edit behavior

Recognize logically empty edits after validating ownership, command shape, target and required endpoint preconditions,
and return no-change before reconstructing or normalizing text runs. Cover empty insertion at start, middle and end,
inside a formatted run and inside a metadata-bearing run; collapsed deletion and collapsed replacement with empty text;
equivalent adjacent runs; valid restrictive affected-occurrence allowances; foreign or malformed endpoints; interior-grapheme
endpoint refusal. Successful no-change results must preserve the exact original snapshot identity and publish an identity
mapping. Do not acquire a working copy for a command already established to be a valid no-change where this can be done
without bypassing required validation.

## 6. M14.2-F04 — Repeated prefix offsets

Audit planning and execution when the accepted snapshot contains tolerated zero-length text runs. Cover leading, trailing
and consecutive empty runs, empty runs between differently formatted runs, and empty runs at insertion, deletion and
inside a nonempty selected range. Preserve tolerated zero-length occurrences unless removal is explicitly authorized;
do not introduce new empty text runs; do not silently repair unrelated canonical warnings; report and refuse an exact
conflict rather than inventing a policy.

## 7. M14.2-F05 — Warning preservation and inherited constraints

Audit the complete final canonical validation and snapshot-construction path. Demonstrate that successful mutations do
not introduce or worsen tolerated canonical violations; keep warning handling consistent with the accepted transaction
contract; do not discard meaningful validation diagnostics without a documented policy; verify the effective result
snapshot limits against the origin snapshot's applicable limits and preserve inherited constraints unless an authorized
transaction option explicitly changes them; do not silently widen unrelated limits. Required evidence: an origin document
with tolerated warnings, a mutation preserving them, a mutation that would introduce a new warning, a mutation that would
worsen a tolerated condition, custom origin depth and node limits, result limit enforcement, failure atomicity. Where
source inspection shows a concern is already prevented, provide the exact source path and permanent regression evidence.

## 8. Documentation corrections

Update `WE-M1.4-PositionMappingContract.md`, `WE-M1.4-TransactionContract.md`, `WE-M1.4-CommandCoverage.md`, ADR-011,
`ENGINE_API.md`, the security register, the technical debt register, the migration log and the performance baseline where
affected. Record the formal answers A–H and correct any inconsistency between documented and implemented full-position
change metadata, including snapshot identity. Create `WE-M1.4.2-R1-Completion.md` with, for each finding, the confirmed
behavior, root cause, correction or source-level justification, regression coverage and remaining limitations.

## 9. Verification

Preserve all 1,163 existing TypeScript tests and all 122 .NET tests. Add permanent regression coverage for the corrective
findings. Any inherited assertion change must be individually justified as correcting an obsolete contract expectation,
not weakening regression coverage. Execute strict TypeScript checking, the complete TypeScript suite, all 53 upstream
fixtures, fixture provenance verification, canonical byte-stability verification, production build and asset publication,
Playwright tests, live Blazor integration tests, the .NET build/publish/tests chain, Linux CI, and targeted normalization
and no-change performance measurements. Record actual counts, the implementation SHA, the upstream SHA, CI identifiers and
the bundle size.

## 10. Exit gate

WE-M1.4.2-R1 is ready for architectural review when (1) answers A–H are reflected in the authoritative contracts,
(2) collapsed replacement uses the approved focus-affinity rule, (3) existing semantic metadata is preserved or unsafe
mutation refuses, (4) normalization remains explicitly local and budgeted, (5) empty edits cannot alter canonical content,
(6) repeated-prefix behavior is verified, (7) warning and inherited-limit guarantees are established, and (8) all required
verification passes. WE-M1.4.3 remains unauthorized pending architectural acceptance.
