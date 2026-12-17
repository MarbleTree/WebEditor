# WE-M1.4-P.4.2a-R1 — Priority 2

## Navigation Architecture Closure

**Revision:** 1.0
**Status:** Authorized for implementation
**Authority:** Project Lead / Architect
**Date:** 2026-12-16
**Baseline:** `0200a3f9c0ffde18e907ab641586db5b6f3c3247`
**Baseline CI:** Run 140 (`49964455804`), successful

---

## 1. Objective

Complete the remaining architectural corrections identified during the WE-M1.4-P.4.2a review.

Priority 1 has been technically accepted and manually verified by the product owner. The reported preferred horizontal caret position defect is resolved.

Priority 2 must preserve that correction while addressing the remaining navigation correctness, lifecycle, resource-accounting and selection-publication findings.

This is a corrective milestone, not a feature-development milestone.

Successful completion will make WE-M1.4-P.4.2a-R1 eligible for final architectural acceptance.

## 2. Finding disposition

| Finding | Description | Status |
|---|---|---|
| F-P42a-01 | Visual destination validation | Open |
| F-P42a-02 | Preferred horizontal position lifecycle | Accepted — protected baseline |
| F-P42a-03 | Geometry cache ownership and release | Open |
| F-P42a-04 | Resource accounting and exhaustion semantics | Open |
| F-P42a-05 | Native selection restoration and publication | Open |

Do not reopen F-P42a-02 unless implementation of another correction exposes a genuine regression or architectural conflict.

## 3. WP0 — Baseline and investigation

Before modifying source code:

1. Confirm the current repository head and its relationship to the accepted baseline.
2. Read the Priority 1 completion record.
3. Review the current navigation contract, interaction contract, verification plan and technical-debt register.
4. Inspect the current navigation, selection, session, coordinate bridge and intent-dispatch implementations.
5. Identify the exact source locations corresponding to each remaining finding.
6. Establish failing regression tests for each reproducible defect before implementing its correction.
7. Record any finding whose current implementation differs materially from the original architectural review.

Primary source areas:

- `browser/src/navigation.ts`
- `browser/src/selection.ts`
- `browser/src/session.ts`
- `browser/src/intents.ts`
- Coordinate bridge and projection lifecycle modules.
- Navigation unit and real-browser verification suites.

The architectural requirements in this directive take precedence over assumptions about specific implementation techniques.

If a correction requires changing the canonical engine, DJSON specification or an accepted ownership guarantee, stop and request architectural guidance.

## 4. WP1 — Visual destination validation

**Finding:** F-P42a-01
**Severity:** High

### 4.1 Problem

A bridge-valid canonical position is not necessarily a valid destination for the requested visual navigation operation.

A browser hit test may return a valid position belonging to:

- An adjacent visual line.
- An unintended paragraph.
- A neighboring block.
- An unsupported structural container.
- The original source line rather than the requested destination.

Canonical validity alone does not prove that the navigation intent was fulfilled.

Additionally, an unresolved source visual line must not be replaced arbitrarily with the first or last available line.

### 4.2 Required correction

Every successful visual navigation destination must satisfy both:

1. Canonical coordinate validity.
2. Membership in the intended target visual line and supported structural context.

Apply this requirement to:

- Up and Down.
- Shift+Up and Shift+Down.
- Visual Home and End.
- Shift+Home and Shift+End.
- Primary hit-test candidates.
- Alternative and fallback candidates.
- Shorter-line endpoint resolution.

Validate destination membership independently of the original hit-test result.

The validation must account for:

- Wrapped paragraphs.
- Explicit line breaks.
- Empty paragraphs.
- Multiple formatting runs.
- Variable font sizes and line heights.
- Inline atoms.
- Subpixel geometry.
- Existing soft-wrap boundary disambiguation.

Use the existing browser-local geometry and coordinate bridge architecture.

Do not introduce a second canonical coordinate model.

### 4.3 Unknown source line

If the current caret cannot be associated with a valid source visual line:

- Return an appropriate typed refusal.
- Preserve the existing selection only when independently valid.
- Do not select an arbitrary first or last visual line.
- Do not allow uncontrolled native navigation as a fallback for an owned editing intent.

### 4.4 Required regression coverage

Include deterministic tests for:

- A bridge-valid hit test returning the wrong visual line.
- A bridge-valid hit test returning the wrong block.
- An invalid primary candidate followed by a valid fallback.
- All candidates failing destination membership.
- Unknown source-line geometry.
- Home/End resolving to the wrong visual line.
- Empty and short target lines.
- Soft-wrap boundary positions.
- Unsupported structural destinations.

The accepted Priority 1 behavior must remain unchanged.

## 5. WP2 — Geometry cache ownership and lifecycle

**Finding:** F-P42a-03
**Severity:** High

### 5.1 Problem

Generation checks can prevent reuse of obsolete geometry without releasing the obsolete objects themselves.

The navigation geometry cache may retain references to projected DOM elements, line geometry and associated navigation state.

Preventing stale use is necessary but insufficient. Obsolete references must also be released.

### 5.2 Required correction

Establish explicit ownership and release responsibilities for navigation geometry.

Inspect the existing `releaseGeometry()` mechanism and integrate it into the appropriate lifecycle boundaries.

Release obsolete geometry when required by:

| Lifecycle event | Requirement |
|---|---|
| Document replacement | Release |
| Projection replacement | Release |
| Applied canonical mutation | Release obsolete geometry |
| Relevant layout invalidation | Invalidate and release |
| Projection integrity failure | Release invalid geometry |
| Selection ownership loss | Release navigation-owned geometry |
| Session disposal | Release all retained navigation geometry |
| Superseded session or attachment | Release obsolete references |

Preserve valid cache reuse during continuous navigation when all ownership, generation and layout conditions remain satisfied.

Do not clear valid geometry on every navigation key merely to simplify lifecycle handling.

### 5.3 Ownership requirements

The cache must not:

- Retain obsolete projected DOM subtrees.
- Keep previous snapshots alive unnecessarily.
- Reuse geometry from a superseded projection.
- Accumulate historical line records.
- Retain browser `Range` or native selection objects beyond their justified lifetime.
- Introduce unbounded cache growth.

Document the maximum retained cache state and its ownership boundary.

### 5.4 Required regression coverage

Populate the geometry cache before testing each release path.

Tests must demonstrate actual release of retained references, not merely that stale cache entries are rejected on subsequent lookup.

Include:

- Replacement after cache population.
- Mutation after cache population.
- Layout invalidation.
- Ownership loss.
- Disposal after cache population.
- Repeated document replacement.
- Valid warm-cache reuse.
- Repeated disposal or release.

Use deterministic state inspection rather than nondeterministic garbage-collection timing.

## 6. WP3 — Resource accounting and typed exhaustion

**Finding:** F-P42a-04
**Severity:** High

### 6.1 Problem

Navigation resource exhaustion must not be mistaken for:

- A legitimate document boundary.
- A successful no-change operation.
- Missing browser capabilities.
- Unavailable visual geometry.
- An ordinary unsupported destination.

The previous review also identified work that may occur before its allowance is checked or may not be included in the accounting.

### 6.2 Required correction

Review every bounded navigation operation, including:

- Structural traversal.
- Visual-line enumeration.
- Geometry queries.
- Visual-line grouping comparisons.
- Hit-test candidate evaluation.
- Word segmentation and traversal.
- Coordinate bridge conversions.
- Engine coordinate operations.
- Cache construction and validation.
- Scroll-related geometry queries.

Charge relevant work against the applicable allowance before performing the operation.

Do not perform one additional expensive operation and only then report that the allowance was exceeded.

### 6.3 Outcome semantics

Distinguish the following outcomes:

| Condition | Required classification |
|---|---|
| Genuine beginning or end of supported story | Boundary/no-change |
| Structural traversal allowance exhausted | Typed resource refusal |
| Geometry allowance exhausted | Typed resource refusal |
| Candidate allowance exhausted | Typed resource refusal |
| Word traversal allowance exhausted | Typed resource refusal |
| `Intl.Segmenter` unavailable | Capability refusal |
| Source visual line unavailable | Geometry/source-line refusal |
| No valid target after permitted search | Destination refusal |

Use existing refusal categories where their semantics are correct.

If a browser-local refusal category must be introduced, document its meaning and compatibility implications.

Do not change the canonical engine's refusal contract.

### 6.4 Specific corrections

Ensure that:

- Structural traversal exhaustion cannot become successful document-boundary navigation.
- Word traversal exhaustion cannot be reported as `Intl.Segmenter` unavailability.
- Candidate exhaustion cannot be disguised as ordinary line unavailability.
- Scroll-related queries respect their allowances before execution.
- Visual-line grouping work is accounted for.
- Refusal diagnostics identify the exhausted resource.
- Counters reflect actual performed work.

### 6.5 Allowance policy

Do not increase existing default or maximum allowances to conceal inefficient or incorrectly accounted operations.

Any newly required accounting dimension must have:

- A documented purpose.
- A bounded default and maximum.
- Deterministic exhaustion behavior.
- Tests at and immediately beyond its limit.

If satisfying the corrected accounting contract requires materially changing the accepted resource policy, request architectural guidance before proceeding.

### 6.6 Required regression coverage

Exercise every relevant exhaustion path using controlled test allowances.

Verify:

- Exact-limit behavior.
- Beyond-limit refusal.
- No work beyond the applicable allowance.
- No successful boundary result caused by exhaustion.
- No unintended selection publication.
- No document mutation.
- Correct diagnostic classification.
- Successful navigation under normal allowances.

## 7. WP4 — Native selection restoration and publication

**Finding:** F-P42a-05
**Severity:** Required correction

### 7.1 Problem

Validating proposed canonical endpoints before calling native `Selection.setBaseAndExtent()` does not prove that the browser successfully established those endpoints.

A native selection write may:

- Throw.
- Fail silently.
- Establish unexpected endpoints.
- Produce a selection that cannot be mapped back to the proposed canonical selection.

The editor must not publish an unverified proposed selection as its authoritative current selection.

### 7.2 Required correction

Extend the existing navigation publication path to verify the native result.

Required sequence:

1. Validate the proposed canonical anchor and focus.
2. Resolve both endpoints through the current coordinate bridge.
3. Confirm current ownership, projection integrity and generations.
4. Perform the native selection write.
5. Independently read the resulting native selection.
6. Validate both resulting endpoints.
7. Verify that the native result represents the intended selection.
8. Publish the authoritative canonical selection only after successful verification.

Reuse the accepted P.3 restoration architecture.

Do not introduce a separate native selection authority or a second active canonical selection.

### 7.3 Affinity and endpoint equivalence

Preserve the distinction established by Priority 1:

- Exact canonical endpoint comparison for request validation.
- Appropriate caret-identity comparison for navigation-state invalidation.

Native readback verification must account for legitimate equivalent DOM representations and bridge affinity behavior without accepting an incorrect logical destination.

Do not apply an unrestricted affinity-insensitive comparison to canonical request validation.

Do not treat a genuinely different visual-line position as equivalent merely because its logical offset matches.

Document the precise equivalence policy used for restoration verification.

### 7.4 Failure handling

When native restoration fails:

- Do not publish the unverified proposed selection.
- Preserve the previous selection only if it remains independently valid.
- Otherwise clear the authoritative selection.
- Release or invalidate navigation state as required.
- Return an appropriate typed failure.
- Preserve the canonical document and projection.
- Do not initiate a document transaction.

Avoid unbounded restoration retries.

### 7.5 Diagnostics

Distinguish between:

- Candidate resolution.
- Candidate validation.
- Native selection write.
- Native readback verification.
- Successful authoritative publication.
- Restoration failure.

A resolved candidate is not a successfully published navigation result.

### 7.6 Required regression coverage

Include deterministic tests for:

- Successful native restoration.
- Native selection write throwing.
- Native selection write silently doing nothing.
- Native selection write establishing incorrect endpoints.
- Incorrect selection direction.
- Valid equivalent DOM endpoint representations.
- Legitimate affinity differences.
- Previous selection remaining independently valid.
- Previous selection becoming unavailable.
- Projection replacement or ownership invalidation.
- Delayed self-generated selection events.
- Shift-selection anchor preservation.

Reverify typing, deletion and formatting immediately following successful navigation.

## 8. WP5 — Performance evidence and verification infrastructure

### 8.1 Correct previous performance reporting

The original P.4.2a review identified discrepancies between reported cache hits, structural traversal counts and bridge conversions.

Reconcile the performance tables with actual measured counters.

Do not report structural traversal counts as cache-hit counts.

Do not claim zero bridge conversions for warm navigation when conversions are performed.

### 8.2 Required workloads

Repeat the established navigation measurements for:

- Short wrapped paragraph.
- Approximately 5,000-character wrapped paragraph.
- Approximately 20,000-character wrapped paragraph.
- Cold vertical navigation.
- Repeated warm vertical navigation.
- Shift-modified vertical navigation.
- Word navigation.
- Layout invalidation followed by navigation.

Report at minimum:

| Metric |
|---|
| Geometry queries |
| Visual-line grouping work |
| Structural traversal steps |
| Candidate evaluations |
| Coordinate bridge conversions |
| Engine coordinate operations |
| Cache hits and misses |
| Native restoration and readback work |
| Applicable resource allowances |
| Synchronous elapsed time |

Distinguish actual measured work from theoretical complexity.

Do not claim paragraph-length independence when traversal work increases with paragraph length.

Do not introduce timing-dependent pass/fail assertions.

Performance optimization beyond correctness and bounded accounting remains assigned to P.4.3.

### 8.3 Verification infrastructure — TD-71

Address the verification-host reliability issue to the extent necessary for trustworthy milestone evidence.

The verification process must not unknowingly execute against an obsolete development host or stale browser artifacts.

Prefer:

- Explicit host ownership.
- An isolated verification port where practical.
- Reliable startup and shutdown.
- Served-artifact identity verification.
- Clear failure when the expected host cannot be established.

Do not terminate unrelated user processes.

If the complete TD-71 correction requires broader infrastructure work, retain the debt item with a precise remaining limitation.

### 8.4 Firefox coverage limitation

Priority 1 reported pre-existing failures in the full Firefox Playground suite, while all navigation tests passed.

For Priority 2:

- Run the complete navigation suite on Firefox.
- Attempt the full Firefox Playground suite.
- Distinguish inherited failures from new regressions.
- Record reproducible failure signatures and environment constraints.
- Do not weaken assertions or silently exclude failing cases.
- Record unresolved Firefox coverage limitations explicitly in the technical-debt register.

A green navigation subset must not be presented as a green full Firefox suite.

## 9. WP6 — Regression and architectural verification

### 9.1 Protected Priority 1 baseline

The following product-owner-verified scenario is mandatory.

Use the three-line fixture:

```text
ABCDEFGHIJK
ABCDEFGHI
ABCDEFGHIJKLMNO
```

| Action | Expected destination |
|---|---|
| Start | Line 3, offset 5 |
| Up | Line 2, offset 5 |
| Up | Line 1, offset 5 |
| Manually reposition | Line 1, offset 10 |
| Down | Line 2, offset 9 |
| Down | Line 3, offset 10 |
| Up | Line 2, offset 9 |
| Up | Line 1, offset 10 |

Preserve all 14 Priority 1 unit regression cases and nine real-browser regression cases.

The existing browser boundary tolerance must not be widened. Exact shorter-line endpoint assertions must remain exact.

### 9.2 Inherited verification baseline

| Suite | Minimum inherited baseline |
|---|---:|
| TypeScript unit tests | 2,732 |
| TypeScript test files | 112 |
| Navigation unit tests | 74 |
| .NET tests | 130 |
| Pinned upstream fixtures | 53 |
| Engine browser tests | 4 |
| Live Blazor integration tests | 9 |
| Playground browser tests | 194 |
| Navigation browser tests | 50 |

Additional regression tests are required for the remaining findings.

Do not remove or weaken inherited tests.

### 9.3 Navigation-only invariants

For successful, no-change and refused navigation operations, verify preservation of:

- Canonical serialized document bytes.
- Snapshot identity and generation.
- Projection identity and generation.
- Authored DOM content.
- Transaction invocation count.

Navigation must not become a document mutation operation.

### 9.4 Required execution environments

Execute:

1. TypeScript strict type checking.
2. Complete TypeScript unit suite.
3. Pinned upstream fixture verification.
4. Complete .NET test suite.
5. Engine browser verification.
6. Live Blazor integration verification.
7. Complete Chromium Playground suite.
8. Chromium navigation suite.
9. Firefox navigation suite.
10. Full Firefox Playground verification attempt.
11. Served-artifact identity verification.
12. Default-production isolation verification.
13. Linux CI on the delivered commit.

Disclose any environment-specific limitations.

## 10. Artifact and architectural boundaries

The canonical engine must remain byte-identical.

| Artifact | Accepted baseline size |
|---|---:|
| Canonical engine | 389,556 bytes |
| Shared browser layer | 197,645 bytes |
| Playground | 51,936 bytes |
| Engine interop verification | 14,568 bytes |

Canonical engine SHA-256:

`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Shared browser baseline SHA-256:

`b2607755d370618ccd116283a57bc13b20c5521b6919c606eada9e1d839d1f89`

Playground baseline SHA-256:

`7bc5cb942b2acfb94b617bb8475baf5102933dcd2d1b177c289055c728f4528c`

Changes to the shared browser layer are authorized for the specified corrections.

Changes to Playground are authorized only where required for verification, diagnostics or existing sample maintenance.

Report all resulting artifact sizes, hashes and reasons for changes.

Preserve default-production isolation and TD-67 closure.

## 11. Recommended implementation sequence

Execute the work in controlled internal stages:

| Stage | Scope |
|---|---|
| A | Baseline investigation and failing regression tests |
| B | Visual destination validation |
| C | Geometry cache ownership and release |
| D | Resource accounting and exhaustion semantics |
| E | Native selection restoration verification |
| F | Performance evidence and verification infrastructure |
| G | Full regression, documentation and delivery |

Run focused regression tests after each stage.

Re-run the protected Priority 1 scenario after every stage affecting navigation or selection.

These are internal implementation stages, not independent milestones. Intermediate commits are permitted.

## 12. Explicit exclusions

Do not implement:

- IME composition.
- Korean, Japanese or Chinese composition-input support.
- DJSON color/highlight interoperability changes.
- Undo/redo or transaction history.
- Pending character formatting.
- Rich clipboard support.
- Extended inline or paragraph formatting.
- New block editing capabilities.
- Complex table or image navigation.
- PageUp/PageDown navigation.
- Full bidirectional or vertical-writing navigation.
- Pagination.
- Incremental projection architecture.
- Production editor integration.
- Changes to the production v1 editor.
- Unrelated performance optimization.
- Canonical engine or DJSON specification changes.

Do not proceed into P.4.2b, P.4.3, M1.5, M1.6 or M2.

## 13. Documentation and deliverables

Preserve this directive in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.4.2a-R1-Priority2-Directive.md`

Create the completion record:

`WebEditor/Docs/v2/WE-M1.4-P.4.2a-R1-Priority2-Completion.md`

Reconcile the existing:

- Navigation contract.
- Interaction contract.
- Verification plan.
- Functional parity document.
- Technical-debt register.
- Roadmap.
- Migration log.
- Applicable architectural decision records.

The completion record must include:

1. Baseline and delivered commit identities.
2. Root-cause analysis for each remaining finding.
3. Implementation summary by work package.
4. Finding-by-finding disposition.
5. Before-and-after regression evidence.
6. Geometry ownership and release evidence.
7. Resource accounting and exhaustion evidence.
8. Native restoration failure-handling evidence.
9. Corrected performance measurements.
10. Priority 1 regression confirmation.
11. Browser and environment coverage.
12. Artifact identities.
13. Linux CI evidence.
14. Remaining limitations and technical debt.
15. Deviations from the directive.
16. Manual product-owner verification instructions.

Record that Priority 1 was manually verified and formally accepted by the product owner and Project Lead on 2026-12-16.

## 14. Acceptance criteria

Priority 2 is eligible for architectural acceptance when:

- F-P42a-01 is resolved.
- F-P42a-03 is resolved.
- F-P42a-04 is resolved.
- F-P42a-05 is resolved.
- F-P42a-02 remains accepted without regression.
- Performance evidence is accurate and reconciled.
- All mandatory regression tests pass.
- The canonical engine remains byte-identical.
- Existing ownership and integrity guarantees remain intact.
- Production isolation remains verified.
- Linux CI is successful.
- Remaining environment limitations are explicitly disclosed.

The implementing agent must not declare architectural acceptance on behalf of the Project Lead.

## 15. Delivery and stop condition

Commit and push the completed implementation, tests and documentation.

Report the delivered commit identity and verification results.

Stop after delivery of Priority 2 and await architectural review.

WE-M1.4-P.4.2a-R1 remains open until the Project Lead formally accepts the completed corrective milestone.

**No subsequent milestone is authorized by this directive.**

---

**PL authorization:** WE-M1.4-P.4.2a-R1 Priority 2 is authorized for implementation.
