# WE-M1.4.2 directive — Text mutation primitives

**Directive revision:** 1.0
**Date:** 2026-12-05
**Status:** **Authorized for implementation.** This revision authorizes the text mutation primitives `insertText`,
`deleteSelection` and `replaceSelection` against the accepted WE-M1.4.1-R1 transaction architecture.
**Authorization:** authorized by this revision. WE-M1.4's architectural direction is approved; WE-M1.4.3 remains
**not authorized** until architectural acceptance of this checkpoint.
**Predecessor:** WE-M1.4.1 and WE-M1.4.1-R1 — architecturally accepted (implementation `15f64bddc301d1bb5f44615954aeaafd81a9b40a`,
documentation head `1dffd793773b1079f3bf355ef01e39a50f81ae63`; see
`WebEditor/Docs/v2/WE-M1.4-Completion.md`, `WE-M1.4.1-R1-Completion.md`,
`milestones/WE-M1.4-TransactionContract.md`, `milestones/WE-M1.4-PositionMappingContract.md`,
`adr/ADR-011-TransactionsAndPositionMapping.md`).
**Successor:** WE-M1.4.3 (planned; **not authorized** by this revision).
**Scope:** WE-M1.4.2 only.

This directive amends the accepted WE-M1.4.1-R1 checkpoint by activating the three text mutation primitives. It does
**not** redesign the transaction layer, introduce block splitting or merging, apply marks, execute atomic multi-command
transactions, change DJSON or change the pinned upstream contract. All WE-M1.4 directive revision 2.0 decisions
(ADR-011 AD-01…AD-12) remain in force.

---

## 1. Accepted baseline (re-verify before implementation)

| Item | Value |
|---|---|
| Repository baseline | `8d3f2f96cac7be6bff5bfb8a5036459e4ad3a1a7` (branch `master`) |
| Corrective implementation | `15f64bddc301d1bb5f44615954aeaafd81a9b40a` |
| Migration log revision | 1.12 |
| Engine tests | 1,001 across 48 files |
| .NET tests | 122 |
| Engine bundle | 311,711 bytes |
| Upstream fixtures | 53 (19 accept / 34 refuse) |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Documentation-head CI run | 47420651557 |

Re-verify the baseline before implementation. Report any discrepancies.

---

## 2. Authoritative references

Read and follow:

- `Docs/v2/ROADMAP.md`
- `Docs/v2/milestones/WE-M1.4-Directive.md`, revision 2.0
- `Docs/v2/milestones/WE-M1.4-TransactionContract.md`
- `Docs/v2/milestones/WE-M1.4-CommandCoverage.md`
- `Docs/v2/milestones/WE-M1.4-PositionMappingContract.md`
- `Docs/v2/milestones/WE-M1.4-Performance-Baseline.md`
- `Docs/v2/milestones/WE-M1.3-PositionAndSelectionContract.md`
- `Docs/v2/adr/ADR-011-TransactionsAndPositionMapping.md`
- `Docs/v2/WE-M1.4.1-R1-Completion.md`
- Current engine API, security register and technical debt register.

Existing approved contracts take precedence over implementation convenience. Report unresolved contract ambiguities to
the architect before introducing new semantics.

---

## 3. Objective

Implement text mutation primitives for:

- `insertText`
- `deleteSelection`
- `replaceSelection`

Deliver actual validated changed snapshots and transaction-owned forward mappings for supported single-command
transactions. Preserve the accepted transaction architecture and all existing public signatures.

---

## 4. Architectural constraints

1. DJSON v2 remains the sole canonical document model.
2. Origin snapshots remain immutable.
3. Use only the authorized private canonical working-copy acquisition path.
4. No parallel editable document tree.
5. No intermediate working copy or partially validated result may escape.
6. Every changed result must pass the accepted canonical validation and snapshot construction path.
7. Transaction and mapping state must not be serialized into DJSON.
8. Preserve the single-capture caller-data normalization policy.
9. Preserve the closed command vocabulary.
10. Preserve existing identity, traversal, position, selection and ownership contracts.
11. No dependency on DOM, browser input, rendering or Blazor.
12. Do not modify DocumentPlatform or the pinned upstream contract.

---

## 5. Implementation work packages

### WP1 — Internal text mutation infrastructure

Introduce focused internal text mutation helpers under `src/transactions/`.

Suggested organization:

```text
src/transactions/
  capture.ts
  execution.ts
  index.ts
  limits.ts
  mapping.ts
  types.ts
  validation.ts
  textMutation.ts
```

The additional filename is a suggestion, not a mandatory design requirement.

Reuse existing canonical model types and traversal infrastructure. Do not duplicate the canonical model, grapheme
segmentation or validation logic.

Separate mutation planning, resource accounting and mutation execution sufficiently to ensure that predictable budget
failures are detected before expensive allocations.

### WP2 — Text insertion

Implement `insertText` for supported text-bearing containers.

Requirements:

- Paragraph, heading and code containers follow the authorized coverage matrix.
- Positions are container-relative Unicode code-point offsets.
- Validate endpoints against existing grapheme-boundary rules.
- Refuse interior-grapheme insertion.
- Preserve text before and after the insertion.
- Support empty text-bearing containers.
- Support insertion at container start and end.
- Support insertion inside text runs.
- Support insertion at adjacent text-run boundaries.
- Resolve formatting inheritance using the accepted affinity and insertion-context contract.
- Do not introduce pending typing marks.
- Preserve unrelated metadata, references and opaque content.
- Empty inserted text produces a no-change result after applicable validation.
- Do not invent new inline kinds or authored identities.
- Do not normalize Unicode.
- Record insertion mapping using actual executed logical length.

If formatting inheritance for an empty container or a boundary involving an atomic occurrence is not completely
specified by the accepted contracts, report the ambiguity rather than inventing a policy.

### WP3 — Text deletion

Implement `deleteSelection` for supported single-container selections.

Requirements:

- Support forward and backward selections.
- Resolve the ordered range using the accepted selection contract.
- Refuse cross-container selections.
- Refuse interior-grapheme endpoints.
- Delete the half-open interval `[start, end)`.
- A valid collapsed selection produces no-change.
- Support partial text-run deletion.
- Support deletion spanning multiple text runs.
- Support deletion of all text in a container.
- Preserve the container and its authored identity.
- Do not implicitly merge, split or remove blocks.
- Delete supported atomic inline occurrences only when fully selected and canonically valid.
- Refuse mutation of opaque content.
- Preserve reference integrity.
- Preserve unrelated inline and block metadata.
- Produce the documented deletion mapping.

Follow the pinned inline coverage rules. Do not assume that every non-text inline kind is removable.

### WP4 — Text replacement

Implement `replaceSelection` as one atomic mutation.

Requirements:

- Reuse internal text mutation logic where appropriate.
- Do not implement replacement as two separately published transactions.
- Resolve formatting inheritance according to the accepted replacement and insertion-context rules.
- Empty replacement text follows deletion semantics.
- A collapsed replacement range follows insertion semantics.
- Preserve metadata and authored identities.
- Produce one atomic replacement mapping.
- Publish no intermediate deletion state.
- Refuse the complete operation if the final result cannot be validated.

If the accepted replacement contract does not determine the formatting inheritance source or endpoint affinity for a
specific case, request an architectural clarification.

### WP5 — Local text-run normalization

Implement only the local normalization needed by the text mutation primitives.

- Split text runs where necessary.
- Merge adjacent text runs only when their complete formatting and semantic metadata are equivalent.
- Preserve mark attributes, style references, extension data and other supported metadata.
- Do not discard unknown or opaque payloads.
- Do not globally normalize unrelated document content.
- Follow canonical rules for empty text runs and empty containers.
- Avoid manufacturing a changed result for an operation that produces no canonical change.

### WP6 — Transaction integration

Integrate the three supported text commands into the existing `applyTransaction` lifecycle.

For this checkpoint:

- Empty command lists retain existing no-change behavior.
- Supported single-command transactions may execute.
- Structural and mark commands remain unavailable.
- Multi-command execution remains deferred to WE-M1.4.5.
- An unsupported command list must refuse as a whole.
- Never execute a supported prefix of an unsupported list.
- Preserve origin-coordinate validation.
- Preserve typed refusal outcomes.
- Preserve the origin snapshot on every outcome.
- Publish a new snapshot only after successful canonical validation.
- Preserve the original snapshot identity for no-change results.
- Preserve the accepted revision option semantics.
- Document `commandsApplied` behavior for each no-change case.

Do not weaken previous tests merely because `transaction.primitiveUnavailable` is no longer the expected outcome for a
supported text command. Update only assertions that intentionally represented the previous implementation boundary, and
explain each such update.

### WP7 — Position and selection mapping

Implement the authorized insertion, deletion and replacement step replay.

Follow sections 3–5 of `WE-M1.4-PositionMappingContract.md`.

Requirements:

- Mapping is derived from executed mutations, never inferred by comparing snapshots.
- Preserve origin/result snapshot ownership.
- Rebind mapped addresses to the result snapshot.
- Preserve unaffected logical positions.
- Preserve affinity unless explicitly overridden.
- Handle positions before, inside and after the edited range.
- Handle both affinities at insertion and replacement boundaries.
- Map collapsed selections as one caret.
- Preserve anchor/focus roles for non-collapsed selections.
- Recompute result grapheme boundaries.
- Apply caret normalization only when explicitly requested.
- Preserve full-position change metadata semantics.
- Preserve typed mismatch and unmappable outcomes.
- Preserve deep ownership of all published mapping records.

Do not implement split, merge or multi-command mapping composition beyond what is necessary for the current checkpoint.

The replacement mapping contract must explicitly account for both affinities at both endpoints. If any combination is
underspecified, request clarification before choosing its behavior.

### WP8 — Resource budgets

Activate the resource allowances relevant to text mutation:

- `maxResultNodes`
- `maxAffectedOccurrences`
- `maxStructuralChanges`
- `maxMappingSteps`
- `maxAddressCorrections`

Preserve enforcement of:

- `maxCommands`
- `maxInsertedCodePoints`
- `maxWorkingCopyNodes`
- Diagnostic and selection-enumeration limits.

Document the unit and charging rule for each newly enforced allowance.

In particular, define how text-run creation, splitting, merging and removal are accounted for under the affected-occurrence
and structural-change allowances. Do not silently redefine an existing budget.

Reject predictable over-budget mutations before allocating oversized result structures.

A budget refusal must publish no snapshot or mapping.

Preserve TD-44 and TD-46.

Record the residual exceptional Proxy and structural path length limitations identified during the WE-M1.4.1-R1 final
architecture review. Do not expand this checkpoint into arbitrary JavaScript sandboxing or a general runtime-validation
redesign.

---

## 6. Required regression coverage

### Text insertion

- Empty paragraph.
- Container start and end.
- Interior text-run insertion.
- Adjacent runs with equivalent metadata.
- Adjacent runs with different formatting.
- Upstream and downstream affinity.
- Heading and code container.
- Supported nested paragraph containers.
- Empty inserted text.
- Invalid and foreign addresses.
- Unsupported container.
- Atomic and opaque inline boundaries.

### Text deletion

- Forward and backward selection.
- Collapsed selection.
- Single-character deletion.
- Partial run deletion.
- Multiple-run deletion.
- Complete container text deletion.
- Full supported atomic occurrence deletion.
- Refusal of opaque mutation.
- Cross-container refusal.
- Reference integrity and metadata preservation.

### Text replacement

- Shorter, equal-length and longer replacement.
- Empty replacement.
- Collapsed replacement range.
- Replacement across formatting boundaries.
- Atomic replacement mapping.
- Canonically invalid replacement refusal.
- Canonically unchanged replacement behavior.

### Unicode

- ASCII.
- Korean and other BMP characters.
- Supplementary-plane characters.
- Combining marks.
- Emoji modifiers.
- Regional-indicator sequences.
- ZWJ sequences.
- Interior-grapheme endpoint refusal.
- Grapheme boundaries changed by insertion or deletion.
- Unpaired-surrogate refusal.
- No implicit Unicode normalization.

### Position mapping

- Positions before, inside and after mutations.
- All insertion and replacement boundary affinities.
- Deletion boundaries.
- Unaffected containers.
- Forward, backward and collapsed selections.
- Explicit caret normalization.
- Result snapshot ownership.
- Foreign-snapshot refusal.
- Immutable mapping records.
- Full-position change metadata.

### Atomicity and canonical preservation

- Origin snapshot remains byte-identical after every outcome.
- Failed commands publish no snapshot or mapping.
- Unsupported multi-command lists cannot partially execute.
- No-change preserves original snapshot identity.
- Changed results are canonically valid.
- Unrelated content and metadata remain unchanged.
- Repeated identical inputs produce byte-identical canonical output.
- No caller-owned object is modified or frozen.

### Resource budgets

- Boundary and over-budget inserted text.
- Affected-occurrence allowance.
- Structural-change allowance.
- Result-node allowance.
- Mapping allowance.
- Diagnostic truncation.
- Failure atomicity under budget refusal.

Preserve all 1,001 inherited engine tests except explicitly justified updates to assertions representing the former
primitive-unavailable implementation boundary.

---

## 7. Performance measurements

Record actual measurements for representative document shapes defined in the existing performance baseline.

Measure separately where practical:

- Command normalization and validation.
- Working-copy construction.
- Mutation planning.
- Mutation execution.
- Final canonical validation.
- Result snapshot construction.
- Mapping construction.
- Repeated position mapping.
- Total transaction latency.

Distinguish cold and warm measurements.

Report methodology, runtime versions, document sizes, run counts and observed memory usage.

Do not introduce incremental validation, structural sharing or alternative snapshot architectures in this checkpoint.

If full-copy transaction latency is unsuitable for interactive editing at some document sizes, document the limitation
rather than changing the architecture without review.

---

## 8. Verification

Execute and report:

- TypeScript strict type checking.
- Complete engine test suite.
- All 53 pinned upstream fixtures and provenance verification.
- Byte-stable canonical round trips for all 19 accepted fixtures.
- Production engine build.
- Published engine asset verification.
- Playwright tests.
- Live Blazor interoperability tests.
- .NET solution build.
- .NET publish.
- Complete .NET test suite.
- Linux CI.

Report actual results, exit codes, test counts, bundle sizes, CI run IDs and implementation commit SHA.

Do not report an unexecuted verification step as passed.

---

## 9. Documentation deliverables

Create:

- `Docs/v2/milestones/WE-M1.4.2-Directive.md`
- `Docs/v2/WE-M1.4.2-Completion.md`

Update as applicable:

- `migration-log-v2.md`
- `ENGINE_API.md`
- `WE-M1.4-CommandCoverage.md`
- `WE-M1.4-TransactionContract.md`
- `WE-M1.4-PositionMappingContract.md`
- `WE-M1.4-Performance-Baseline.md`
- `WE-SECURITY-REGISTER.md`
- `WE-TECHNICAL-DEBT.md`
- ADR-011 implementation status.

The completion report must identify:

- Delivered commands and supported scope.
- Changed files.
- Mapping behavior.
- Resource-budget accounting.
- Regression coverage.
- Actual verification evidence.
- Performance measurements.
- Remaining limitations.
- Deviations from the directive.
- Architectural questions requiring review.

Do not silently amend an approved architectural decision.

---

## 10. Explicitly out of scope

- Block splitting and merging — WE-M1.4.3.
- Mark application and removal — WE-M1.4.4.
- Atomic multi-command execution — WE-M1.4.5.
- Full public integration and milestone closure — WE-M1.4.6.
- Undo/redo and history — WE-M1.5.
- Clipboard and paste.
- IME sessions.
- Browser editing events.
- DOM synchronization.
- Rendering and layout changes.
- Production Blazor editing UI.
- Cross-container deletion or replacement.
- Table, list or section structural editing.
- Collaboration, CRDT and OT.
- New document-model features.
- DocumentPlatform modifications.

---

## 11. Exit gate

WE-M1.4.2 is ready for architectural review when:

1. All three text mutation commands execute within their authorized scope.
2. Every changed result passes canonical validation.
3. Failed operations publish no partial result.
4. No-change operations preserve original snapshot identity.
5. Text formatting and semantic metadata are preserved.
6. Unicode and grapheme-boundary behavior conforms to the accepted contract.
7. Forward mappings satisfy the insertion, deletion and replacement rules.
8. Applicable resource budgets are enforced.
9. Existing and new regression suites pass.
10. Upstream fixtures and provenance remain unchanged.
11. Build, publish, interoperability and CI verification succeed.
12. Performance and remaining limitations are documented.
13. No future checkpoint functionality is introduced.

Commit and push the implementation and completion documentation.

Stop after WE-M1.4.2 and submit it for architectural review. Do not begin WE-M1.4.3.
