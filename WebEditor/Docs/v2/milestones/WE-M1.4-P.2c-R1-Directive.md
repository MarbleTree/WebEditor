# WE-M1.4-P.2c-R1 — Interaction Foundation Correction

*Preserved verbatim at the directive's own request ("Preserve this directive in the repository so that its requirements are
directly available to subsequent implementation agents"). Received 2026-12-15 against baseline
`7b4727d0167ae9746b7681db4b69aacc299a314d`. This file is the authority for the R1-01…R1-06 requirements and supersedes the
inferred A01–A06 dispositions recorded in `WE-M1.4-P.2c-ImplementationPlan.md` §14.2.*

---

# WE-M1.4-P.2c-R1 — Interaction Foundation Correction

**Revision:** 1.0  
**Baseline:** `7b4727d0167ae9746b7681db4b69aacc299a314d`  
**Status:** Authorized for implementation

## 1. Objective

Correct the discrepancies between the delivered P.2c implementation and the architectural authorization.

Preserve the working selection and navigation functionality. Do not redesign the canonical engine or expand the milestone into document editing.

This directive is authoritative and supersedes the inferred A01–A06 dispositions recorded in the P.2c implementation plan.

## 2. Required corrections

### R1-01 — Generation-wide projection integrity

Replace the single-slot text-verification memo with generation-wide deterministic integrity verification.

- Perform initial text and structural integrity verification during candidate projection preparation.
- Charge preparation work against existing applicable resource allowances.
- Report preparation verification separately from per-operation conversion work.
- Reuse the established integrity proof while the projection remains valid and unchanged.
- Do not retain duplicate authored text.
- Do not increase `maxConversionSteps` or introduce another configurable allowance.
- Support addressable text runs exceeding 4,096 UTF-16 units, within existing projection allowances.

Required tests:

- A 5,000-unit text run.
- A 20,000-unit text run.
- Repeated navigation within a long run.
- Alternating navigation between two long runs.
- Same-length unexpected text mutation.
- Unicode-changing mutation.
- No repeated full-run comparison during unchanged navigation.

### R1-02 — Projection observer lifecycle

- Keep the active projection protected throughout candidate preparation.
- Establish candidate observation without an unobserved integrity-proof publication window.
- Preserve the active snapshot, projection, observer and valid selection when replacement is refused.
- Release unsuccessful candidate resources.
- Observe child-list, character-data and attribute changes.
- Drain pending mutation records before coordinate-sensitive operations and successful publication.
- Treat unexpected mutation as sticky generation invalidation.
- Do not enumerate or retain mutation records merely to establish that mutation occurred.
- Validate projection-root ownership relative to its expected host.
- Recover from the accepted canonical snapshot, never from mutated DOM.

### R1-03 — Canonical selection ownership

Maintain at most one active canonical selection qualified by the current snapshot and projection generation.

Clear active selection when native selection is absent, outside the projection, straddles its boundary, becomes unmappable or is invalidated.

A refused navigation or document replacement may preserve the previous selection only when its native representation and generation remain valid.

For same-snapshot recovery, revalidate the previous logical selection before restoration. Otherwise clear it.

Do not retain an obsolete-generation selection as active state.

### R1-04 — Selection event ownership and restoration

Maintain one bounded, content-compared expected-selection token.

- A matching current-generation token may suppress redundant reconciliation.
- A stale token must be discarded, followed by evaluation of the current native selection.
- A mismatching token must be cleared before external reconciliation.
- Delayed, duplicated and coalesced events must remain harmless.
- Release obsolete DOM references.
- Preserve canonical affinities when reconciling equivalent restored selections.

Continue using `setBaseAndExtent` after validating both endpoints.

Do not unconditionally call `removeAllRanges`.

If restoration fails or throws, verify the resulting native selection before publishing canonical state. Retain the previous selection only when it remains valid; otherwise publish selection unavailable with a typed diagnostic.

### R1-05 — Affinity and keyboard behavior

Native capture defaults:

- Interior position: downstream.
- Container start: downstream.
- Empty container: downstream.
- Nonempty container end: upstream.

Equivalent native representations must produce the same canonical position and affinity.

Do not derive affinity from selection direction.

Preserve engine-produced and restored affinities.

Do not use `normalizePosition` as a fallback or silently relocate an invalid position.

For noncollapsed selections:

- Left collapses to ordered start.
- Right collapses to ordered end.
- Do not move an additional grapheme after collapse.

Shift+Left and Shift+Right extend or reduce the focus endpoint using canonical engine navigation.

Deferred navigation remains explicitly unsupported. Verify editor ownership before intercepting keyboard events.

Reconcile the browser engine-capability declaration with the APIs actually used.

### R1-06 — Empty paragraph usability

Resolve TD-68.

An empty paragraph must have a presentation-only caret affordance that a real user can click.

- Do not introduce authored placeholder text.
- Do not modify canonical document content.
- Preserve coordinate mapping and resource accounting.
- Verify with an actual browser mouse click, not only synthetic selection assignment.

## 3. Decisions

Accepted:

- Separate `playground.navigationUnsupported` diagnostic.
- Existing `projectionStale` code with reason-level distinctions.
- Bounded scalar selection inspector.
- Retention of the low-level coordinate probe.
- Deferral of renderer segmentation.
- Existing browser-local interaction architecture.

Deferred to P.3:

- Formatting-toolbar selection preservation.
- Actual text mutation.
- Clipboard operations.
- Editing-specific selection restoration.

Horizontal scrolling and visual wrapping limitations should remain documented unless a minimal correction is necessary for the required verification.

## 4. Verification

Preserve the delivered baseline:

- 2,590 TypeScript tests.
- 130 .NET tests.
- 53 upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 70 Playground browser tests.

Add focused regression coverage for R1-01 through R1-06.

Correct inherited assertions where they encode behavior explicitly superseded by this directive. Document each changed assertion and its reason.

Canonical engine artifact must remain exactly 389,556 bytes with SHA-256:

`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Verify shared browser runtime identity and default-production isolation.

Run the complete local verification suite and Linux CI.

## 5. Documentation

Create `WE-M1.4-P.2c-R1-Completion.md`.

Record:

- Disposition of R1-01 through R1-06.
- Implementation and verification evidence.
- Changed inherited assertions.
- Resource and retained-state accounting.
- Long-run interaction measurements.
- Remaining limitations.
- Commit identities and CI results.

Reconcile the implementation plan, interaction contract, rendering coverage, verification plan, ADR-012, roadmap, migration log and technical-debt register.

Preserve this directive in the repository so that its requirements are directly available to subsequent implementation agents.

## 6. Scope restrictions

No canonical engine changes.

No DJSON specification changes.

No contenteditable activation, document mutation, formatting, clipboard editing, IME editing, history or production integration.

No unrelated refactoring or optimization.

Submit R1 for architectural review. Do not automatically proceed to P.3.
