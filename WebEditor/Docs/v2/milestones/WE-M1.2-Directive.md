# WE-M1.2 directive — Traversal, stable identity and reference resolution

**Directive revision:** 3.0
**Date:** 2026-12-14
**Status:** Authorized for implementation
**Predecessor:** WE-M1.1 and WE-M1.1-R1 — Accepted and closed
**Scope:** WE-M1.2 only. Implementation stops after WE-M1.2; WE-M1.3 is proposed, not implemented.

This directive supersedes conflicting architectural proposals in revision 2.0. Nonconflicting requirements from
revision 2.0 remain applicable. §20 records the reconciliation explicitly.

---

## 1. Accepted baseline

WebEditor repository revision:

`ae6211478f53a8e0e2d67711faf4c97fbf19cdaf`

Independently verified successful GitHub Actions workflow:

https://github.com/MarbleTree/WebEditor/actions/runs/46728648994

Pinned DocumentPlatform contract revision:

`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`

Accepted baseline evidence:

- TypeScript unit and conformance tests: 140 passed.
- .NET tests: 122 passed.
- Upstream fixture conformance: 53/53.
- Accepted fixture round trips: 19/19.
- Fixture provenance: 54/54 hashes.
- Live Blazor browser tests: 2/2.
- Published engine bundle: 193,876 bytes.
- Linux CI: successful.

Reconcile the existing `WE-M1.2-Directive.md` revision 2.0 with this directive before implementation.

## 2. Governing principles

- Canonical DJSON v2 is the only supported document format.
- WebEditor v2 is the first official editor.
- DocumentPlatform remains authoritative for shared DJSON semantics.
- The existing canonical model remains the single source of document content.
- Do not introduce a parallel document or node-wrapper model.
- Do not introduce a second mutation mechanism.
- Derived indexes are never persisted into DJSON.
- Preserve authored content IDs, unknown properties, extension carriers and opaque numeric lexemes.
- No silent data loss.
- No DJSON v1 compatibility.
- No new wire semantics without separate architecture approval.

## 3. Work package A — Canonical boundary refinements

Address the remaining findings from the WE-M1.1-R1 architecture review.

### A.1 R1-F01 — Malformed runtime models

This is an entry gate for snapshot implementation.

Strengthen the public model-validation boundary.

The existing `rejectMalformedModel()` guard permits some malformed shapes to reach validation code that assumes
fully initialized model objects.

Review the entire supported canonical model, including nested structures.

Requirements:

- Reject null or invalid root objects before accessing their properties.
- Stop processing when the canonical envelope is invalid.
- Distinguish required properties, nullable properties and omitted properties according to the internal model contract.
- Do not accept undefined where later processing requires an object or explicit null.
- Validate nested arrays, maps, registry entries, block containers and opaque payload structures.
- Detect unsupported cyclic object graphs.
- Refuse malformed runtime values predictably.
- Do not expose unexpected TypeError or RangeError exceptions for malformed model input.
- Do not silently normalize malformed runtime objects into valid documents.
- Apply bounded processing before snapshot copying or indexing.

Do not implement a blanket exception handler as a substitute for proper shape validation.

Add focused regression tests for malformed root, section, block, inline, registry and extension structures.

### A.2 R1-F02 — Diagnostic budget consistency

Complete the diagnostic budget contract across loading, validation and serialization.

Requirements:

- Charge malformed-model findings directly to a bounded diagnostic collector.
- Do not construct an unbounded intermediate diagnostic array.
- Include `truncated` in the public serialization result.
- Ensure writer refusal diagnostics respect the configured diagnostic budget.
- Propagate truncation from early duplicate-member refusal.
- Preserve the fact that validation failed even when a diagnostic cannot be retained.
- Keep invalid configuration distinct from invalid document content.
- Do not invent new upstream diagnostic codes.

A diagnostic budget must never permit invalid content to be accepted.

### A.3 R1-F03 — Source-to-output preservation

Strengthen the fixture conformance runner.

The existing structural equality helper is accepted. However, preservation assertions derived only from an already-loaded
model cannot detect information lost during initial binding.

Use the original lossless JSON representation as the source of preservation expectations.

Compare preserved content at its actual structural location.

Cover:

- Unknown property names and values.
- Explicit extension carriers.
- Nested opaque objects and arrays.
- Exact numeric lexemes.
- Explicit false and null values where preservation is required.
- Authored content IDs.
- Significant collection ordering.
- Absent versus authored values where semantically distinct.

Allow only canonical normalization authorized by the upstream contract.

Do not require byte equality between the original noncanonical input and canonical output.

Add negative tests demonstrating that the preservation checker detects a deliberately removed or relocated unknown
property.

### A.4 R1-F04 — Writer allocation limits

Carry this finding into WE-M1.7.

The remaining full-string escaping allocation and writer early-termination refinements are deferred.

Record the finding in the technical debt register with its planned resolution and verification criteria.

Do not undertake a general writer rewrite during WE-M1.2.

### A.5 R1-F05 — Documentation reconciliation

Correct:

- Published bundle size: 193,876 bytes at the accepted baseline.
- Snapshot ownership terminology.
- WE-M1.1 and WE-M1.1-R1 acceptance status.
- Verified CI evidence.
- Remaining finding dispositions.

Complete A.1 before implementing the public snapshot factory.

## 4. Work package B — Document snapshot ownership

### B.1 Approved ownership architecture

A document snapshot owns an independent canonical model instance.

It is not a non-owning view of a caller-owned mutable model.

The initial implementation shall use:

1. Bounded validation of the supplied model.
2. Independent structural copying of the supported canonical model.
3. Private ownership of the copied model.
4. Full validation of the owned representation before publication.
5. Construction of snapshot-specific derived indexes.
6. Publication through a read-only query surface.

No partially constructed snapshot may escape when validation or index construction fails.

The copy operation must preserve all supported canonical information.

Do not use:

- JSON.stringify/JSON.parse cloning.
- A shallow spread operation as a deep copy.
- TypeScript readonly declarations as the sole immutability mechanism.
- Object.freeze(Map) as proof that map contents are immutable.
- Structural equality checks on every index access.
- Caller promises not to mutate their input.

### B.2 Ownership isolation

After successful snapshot creation, mutating the original model must not change the snapshot.

This applies to:

- Document metadata and settings.
- Sections and blocks.
- Inline content and marks.
- Lists and table structures.
- Registry maps.
- Unknown property bags.
- Extension carriers.
- Nested opaque payloads.
- Numeric lexeme representations.

The snapshot must not expose private mutable arrays, maps or objects through its public API.

Use private storage, immutable projections or defensive copies where appropriate.

Avoid exposing raw references that can be cast back to mutable types.

### B.3 Bounded copying

The copy operation must respect the approved model and wire-related resource constraints applicable to its input.

Requirements:

- No unbounded recursion.
- Detect cycles.
- Account for copied nodes and opaque payloads.
- Do not allocate an unrestricted copy before checking limits.
- Preserve ordered maps and arrays.
- Reject unsupported runtime object types.
- Avoid copying derived indexes as document content.

Do not introduce persistent data structures or structural sharing optimization at this stage.

### B.4 Snapshot identity

Each snapshot has:

- An opaque, unique snapshot identity.
- A revision meaningful within its document session or lineage.

Revision numbers alone must not establish snapshot identity.

Two independent snapshots may both have revision 1 and still be different snapshots.

Every index must be associated with its exact originating snapshot.

An older snapshot remains valid with its own indexes. It must not be rejected merely because a newer snapshot exists.

Reject an index when used against a different snapshot.

Do not serialize snapshot identities or revisions into DJSON as editor infrastructure metadata.

Do not confuse the editor's snapshot revision with authored document metadata revision.

### B.5 Snapshot lifecycle

Define and document:

- Snapshot creation.
- Ownership transfer or copying rules.
- Read-only access.
- Index construction.
- Failure behavior.
- Snapshot identity and revision semantics.
- Snapshot lifetime and garbage collection.

Do not implement a document editing session manager or history engine during this milestone.

Record the ownership decision in a new architecture decision record.

## 5. Work package C — Deterministic traversal

Implement traversal directly over the canonical model.

### C.1 Structural traversal

Provide deterministic document-order traversal of every supported flow-profile structure.

Include, where applicable:

- Document root.
- Sections.
- Blocks.
- Paragraph inline content.
- Marks.
- Nested lists and list items.
- Tables, rows and cells.
- Nested block containers.
- Other supported content structures.

Traversal must follow the approved model structure rather than assumptions derived from the old WebEditor.

Registry traversal is a separate typed operation.

Unknown content and extension payloads may be exposed as opaque leaves or preservation metadata. Do not interpret their
internal properties as canonical document nodes.

### C.2 Traversal semantics

Document the traversal order explicitly.

Provide sufficient structural context for later selection and transaction development:

- Node kind.
- Structural address.
- Parent address.
- Ancestor relationships.
- Sibling order.
- Child order.
- Authored content ID, where applicable.

Do not introduce text offsets, cursor positions or selection ranges.

### C.3 Safety

Traversal must:

- Be iterative where depth could otherwise exhaust the JavaScript stack.
- Respect approved model limits.
- Terminate on invalid or cyclic structures.
- Avoid following reference edges as structural children.
- Avoid visiting the same structural occurrence multiple times.
- Preserve canonical collection ordering.

Do not traverse external resources or fetch network content.

## 6. Work package D — Stable identity and structural addressing

### D.1 Identity categories

Distinguish:

1. Authored content IDs.
2. Snapshot-specific structural addresses.
3. Typed registry keys.
4. Internal snapshot identity.

These concepts must not be interchangeable.

### D.2 Content ID index

Index every identity-bearing canonical content object required by the supported profile.

Requirements:

- Preserve authored IDs exactly.
- Never generate replacement IDs during indexing.
- Never renumber existing IDs.
- Reject duplicate or malformed IDs through existing validation semantics.
- Provide deterministic lookup.
- Associate every result with its originating snapshot.

Do not assume every inline object, mark or traversable structure has an authored content ID.

### D.3 Structural addressing

Provide a read-only addressing mechanism for structures that do not have authored IDs.

A structural address identifies an occurrence within one snapshot.

Requirements:

- Unambiguous path representation.
- Explicit container and collection relationships.
- Deterministic address generation.
- Address-to-node resolution.
- Parent and ancestor lookup.
- Appropriate sibling and child lookup.
- Rejection of malformed or foreign-snapshot addresses.

Do not persist structural addresses into DJSON.

Do not promise that an index-based structural address remains stable across future edits.

### D.4 Lookup results

Distinguish:

- Found.
- Not found.
- Invalid address.
- Snapshot mismatch.
- Refused operation.

Use explicit typed results where appropriate.

Do not return a mutable internal node reference.

## 7. Work package E — Typed registry indexing

Index the supported canonical registries.

Include:

- Styles and their approved kinds.
- Numbering definitions.
- Numbering instances.
- Resources.
- Other registries only if already supported by the pinned flow profile.

Registry identity consists of namespace and key.

The same key appearing in different registries must remain distinct.

Do not collapse registry keys into the global content ID namespace.

Do not introduce unsupported registries or future-profile capabilities.

Verify the upstream `accept-cross-registry-same-key` fixture explicitly.

Preserve registry ordering wherever significant to canonical serialization.

## 8. Work package F — Reference resolution

### F.1 Structural edges versus reference edges

Structural traversal describes ownership and containment.

Reference resolution describes relationships between canonical objects.

Keep these operations separate.

A paragraph referring to a style does not structurally contain that style.

A resource reference does not structurally contain the resource descriptor or resource bytes.

### F.2 Supported reference types

Resolve references already supported by the approved flow profile, including:

- Style references.
- Style inheritance references where applicable.
- Resource references.
- Numbering definition references.
- Numbering instance references.
- Other existing supported references.

Derive the exact reference inventory from the canonical model and authoritative contract.

Do not add speculative reference types.

### F.3 Resolution behavior

Provide:

- Source structural address.
- Reference kind.
- Referenced namespace and key.
- Resolved target address or registry identity.
- Explicit unresolved or incompatible result.

Reuse existing validation codes and classifications for dangling references, kind mismatches and invalid reference
relationships.

Do not invent competing DJSON diagnostics.

### F.4 Cycle handling

Reference graphs may require different traversal rules from the structural document tree.

Use appropriate visited-state tracking.

Do not recursively expand reference targets during ordinary structural traversal.

Do not confuse a repeated reference to a shared target with a structural ownership cycle.

### F.5 Resource resolution boundary

Resolve resource references to their canonical descriptors only.

Do not:

- Download resource bytes.
- Fetch external URLs.
- Access StorageService.
- Introduce authentication or authorization workflows.
- Decode embedded resources unnecessarily.

Actual resource acquisition remains a host integration responsibility.

## 9. Index architecture

The initial implementation uses full, snapshot-specific index construction.

Approved decisions:

- Build indexes from the owned canonical model.
- Keep indexes private or effectively immutable.
- Bind indexes to opaque snapshot identity.
- Reuse an existing index only for its originating snapshot.
- Rebuild indexes when a new snapshot is created.
- Prefer full validation initially.
- Defer incremental indexing until actual editing workloads justify it.

Do not introduce index mutation APIs.

Do not perform complete model comparison on every lookup.

Record construction complexity and memory considerations.

Prefer predictable correctness over premature optimization.

## 10. Public API direction

The following surface is conceptual, not a mandatory naming contract:

```typescript
createSnapshot(model, options): SnapshotResult

walk(snapshot, options): TraversalResult

findById(snapshot, id): LookupResult

resolveAddress(snapshot, address): LookupResult

getParent(snapshot, address): LookupResult

getAncestors(snapshot, address): AncestorResult

findRegistryEntry(snapshot, namespace, key): RegistryResult

resolveReferences(snapshot, options): ReferenceResult
```

The implementation may expose indexes through a snapshot-owned query interface instead of passing them separately.

Document the chosen public surface.

Requirements:

- Strong TypeScript typing.
- Explicit ownership.
- Predictable refusal behavior.
- No mutable model leakage.
- No DOM dependencies.
- No Blazor dependencies.
- No host-service dependencies.
- No serialization of derived editor state.

The exact names and file organization may be adjusted with documented justification.

## 11. Suggested source organization

```text
EditorEngine/src/
  model/
  serialization/
  validation/
  snapshot/
	snapshot.ts
	ownership.ts
	types.ts
  traversal/
	walker.ts
	address.ts
	types.ts
  identity/
	content-index.ts
	registry-index.ts
	types.ts
  references/
	resolver.ts
	reference-index.ts
	types.ts
  api.ts
```

This is a suggested organization, not a requirement to create unnecessary files.

Avoid circular dependencies.

The canonical model and boundary layer must not depend on editor-specific traversal consumers.

## 12. Required regression tests

### Snapshot ownership

- Mutating the original model after snapshot creation.
- Mutating original nested arrays.
- Mutating original registry maps.
- Mutating original opaque payloads.
- Attempting mutation through public query results.
- Preservation of numeric lexemes.
- Invalid and cyclic model refusal.
- Snapshot creation at configured resource boundaries.
- Failure without partial snapshot publication.

### Snapshot identity

- Two independent snapshots with the same revision.
- Foreign-index rejection.
- Foreign-address rejection.
- Older snapshot remains valid with its own indexes.
- Snapshot infrastructure does not change canonical output.

### Traversal

- Deterministic document order.
- Every supported content kind.
- Multiple sections.
- Nested lists.
- Nested tables and cells.
- Inline content and marks.
- Empty containers.
- Opaque unknown content.
- Parent and ancestor relationships.
- No structural traversal through reference edges.

### Identity and addressing

- Authored ID lookup.
- Missing ID.
- Duplicate ID refusal.
- Malformed ID refusal.
- Objects without authored IDs.
- Address generation and resolution.
- Invalid address refusal.
- Sibling and child ordering.
- No generated or modified persistent IDs.

### Registries and references

- Same key in different namespaces.
- Valid reference resolution.
- Missing reference.
- Incompatible target kind.
- Multiple references to one target.
- Reference cycles where applicable.
- No external resource fetching.

### Canonical conformance

For all 53 pinned upstream fixtures:

- Preserve the expected acceptance or refusal outcome.
- Preserve approved diagnostic behavior.

For all 19 accepted fixtures:

- Create a valid snapshot.
- Verify deterministic traversal.
- Verify identity and reference behavior.
- Verify source-content preservation.
- Verify canonical serialization remains unchanged by indexing.
- Verify complete structural equivalence after round trip.
- Verify repeated canonical serialization is deterministic.

## 13. Performance evidence

Record representative measurements for:

- Snapshot creation.
- Validation.
- Structural copying.
- Index construction.
- Content ID lookup.
- Structural address resolution.
- Reference resolution.
- Memory growth where practical.

Use synthetic documents at several representative sizes, including nested structures.

These measurements establish a baseline.

Do not introduce arbitrary latency targets or fail the milestone solely because an unoptimized initial implementation
does not meet a speculative target.

Identify pathological behavior, unbounded allocation or unexpectedly nonlinear processing.

## 14. Out of scope

- DJSON v1 support.
- New wire-level document capabilities.
- Document mutation commands.
- `replaceNode`, `insertNode`, `removeNode`.
- Selection and cursor positions.
- Text offsets and grapheme navigation.
- Transactions.
- Undo/redo.
- Incremental indexing.
- Persistent data structures.
- Production rendering.
- DOM synchronization.
- Paged or fixed layout.
- Resource downloading.
- Collaboration.
- External repository changes.
- Production deployment.

Selection belongs to WE-M1.3.

Mutation belongs to WE-M1.4.

History belongs to WE-M1.5.

## 15. Required verification

Execute the applicable existing verification commands:

- Fixture provenance verification.
- TypeScript type checking.
- Vitest unit and conformance tests.
- Engine build.
- Playwright engine tests.
- Live Blazor interop tests.
- .NET build.
- .NET tests.
- .NET publish verification.

Retain the normal-startup and delayed-module-import browser regressions.

Keep publish verification output outside the Blazor project tree.

Verify the resulting GitHub Actions workflow after committing and pushing.

Do not modify the pinned upstream fixture corpus or expected outcomes.

## 16. Acceptance criteria

- [ ] R1-F01 resolved before snapshot implementation.
- [ ] R1-F02 diagnostic consistency resolved.
- [ ] R1-F03 source-to-output preservation strengthened.
- [ ] R1-F04 recorded for WE-M1.7.
- [ ] R1-F05 documentation reconciled.
- [ ] Snapshot owns an independent canonical model.
- [ ] External aliases cannot mutate snapshot content.
- [ ] Public query results cannot mutate private state.
- [ ] Snapshot copying is bounded and preserves canonical information.
- [ ] Snapshot identity is distinct from revision.
- [ ] Foreign indexes and addresses are rejected.
- [ ] Older snapshots remain valid with their own indexes.
- [ ] Traversal is deterministic and covers the supported profile.
- [ ] Content IDs are preserved without reminting.
- [ ] Structural addresses resolve correctly.
- [ ] Parent and ancestor relationships are correct.
- [ ] Typed registry namespaces remain distinct.
- [ ] Reference resolution is separate from structural traversal.
- [ ] No external resource fetching.
- [ ] No derived editor state appears in canonical DJSON.
- [ ] All 53 upstream fixtures remain conformant.
- [ ] All 19 accepted fixtures pass snapshot and round-trip verification.
- [ ] Applicable TypeScript, browser and .NET tests pass.
- [ ] Published engine asset verified.
- [ ] Linux CI succeeds.
- [ ] Performance baseline recorded.
- [ ] No unauthorized functionality introduced.

## 17. Required deliverables

1. Revised `WE-M1.2-Directive.md`, revision 3.0.
2. Canonical boundary refinements.
3. Snapshot ownership implementation.
4. Deterministic traversal implementation.
5. Content identity and structural addressing implementation.
6. Typed registry indexes.
7. Reference resolution implementation.
8. Regression and conformance tests.
9. ADR covering snapshot ownership and index lifecycle.
10. Public API documentation.
11. Performance baseline evidence.
12. Updated technical debt and security registers.
13. `WE-M1.2-Completion.md`.
14. Updated `migration-log-v2.md`.
15. Proposed `WE-M1.3-Directive.md`.

## 18. Preparation for WE-M1.3

Prepare, but do not implement, the next milestone.

The proposed WE-M1.3 directive should address:

- Story and container identity.
- Model-based document positions.
- Unicode code-point offsets.
- Grapheme-safe cursor movement.
- Position affinity.
- Selection anchors and focus.
- Cross-block selection.
- Nested container boundaries.
- Snapshot-specific position validity.
- Future transaction position mapping.
- IME and composition requirements.

Use the approved DJSON editing semantics.

Do not introduce DOM Range as the canonical selection model.

Any unresolved position semantics must be identified for architecture review.

## 19. Completion report

Record:

- Baseline and resulting repository revisions.
- Pinned upstream contract revision.
- Disposition of R1-F01 through R1-F05.
- Architecture decisions.
- Ownership and index decisions.
- Verification evidence with commands, exit codes and counts.
- Deviations, blockers and deferred items.
- Architecture review recommendation before WE-M1.3.

---

## 20. Reconciliation against revision 2.0

Revision 2.0 was written during the WE-M1.1-R1 architecture review and is superseded where it conflicts with this
revision. The reconciliation is recorded here so the surviving decisions remain traceable.

### 20.1 Surviving from revision 2.0 (unchanged)

- **D-R1.1 — index the existing canonical model unchanged.** No parallel node-wrapper model. Revision 3.0 §2 states
  the same principle; nothing in revision 3.0 changes it.
- **D-R1.2 — derived indexes are bound to one snapshot and rebuilt when a new snapshot is created; incremental
  indexing deferred.** Revision 3.0 §9 keeps this and replaces the *revision-number* binding with an *opaque
  snapshot identity* binding (see 20.2).
- **D-R1.3 — WE-M1.2 introduces no document mutation mechanism.** `replaceNode`, `insertNode`, `removeNode` remain
  WE-M1.4 operations; revision 3.0 §14 repeats the exclusion.
- **D-R1.4 — full validation initially.** A scoped re-validation contract requires a documented soundness argument
  before adoption; revision 3.0 §9 keeps "prefer full validation initially".
- The revision 2.0 requirement that index construction respect the `ModelLimits` family and refuse invalid limit
  configuration before processing (revision 2.0 §6) is unchanged and is exercised by the WE-M1.2 snapshot-boundary
  tests.
- The revision 2.0 requirement that reference resolution report only existing diagnostic codes (revision 2.0 §9) is
  unchanged (revision 3.0 §8 F.3).
- The revision 2.0 prohibition of DOM, Blazor, `ArticleService` and `StorageService` dependencies is unchanged
  (revision 3.0 §10).

### 20.2 Superseded by revision 3.0

| Revision 2.0 statement | Superseded by revision 3.0 |
|---|---|
| §7: "The persisted model remains the only owner of content; snapshots and indexes are non-owning views." | §4 B.1: **a snapshot owns an independent canonical model instance**; it is explicitly *not* a non-owning view of a caller-owned mutable model. |
| §7 candidate ownership mechanisms 1–4, with "the approved starting point is (2) or (3) plus (4) as a defensive check, with (1) reserved for small documents" | §4 B.1 fixes the initial implementation to bounded validation → independent structural copy → private ownership → full validation of the copy → snapshot-specific indexes → read-only query surface. §4 B.1 and §9 forbid `Object.freeze(Map)` as proof of immutability, structural-equality re-checks on index access, `JSON.stringify`/`JSON.parse` cloning, shallow spread copies, `readonly` declarations as the sole mechanism, and caller promises. The rejected alternatives and their tradeoffs are recorded in ADR-009 rather than left open for review. |
| §7: "Each snapshot has a monotonically increasing revision. Indexes are keyed to that revision." and "an index must be rejected when its snapshot revision no longer matches" | §6 B.4: revision numbers alone must not establish snapshot identity; two independent snapshots may both be revision 1 and still be different snapshots. Indexes are bound to opaque snapshot identity, and an older snapshot stays valid alongside a newer one. |
| §8 conceptual surface `snapshotDocument`, `indexDocument(snapshot, options)`, `resolveReferences(snapshot, index, options)`, `walk(snapshot, order, options)` | §10: `createSnapshot`, `walk`, `findById`, `resolveAddress`, `getParent`, `getAncestors`, `findRegistryEntry`, `resolveReferences`, with the note that indexes may be exposed through a snapshot-owned query interface instead of being passed separately. The delivered surface is snapshot-owned (see `Docs/v2/ENGINE_API.md`). |
| §12 open question 5: "Does the published bundle growth change the CI asset strategy recorded as TD-17? (WE-M1.1-R1 evidence: the published bundle is unchanged at 186,538 bytes)" | Corrected by A.5 (R1-F05): the published bundle is **193,876 bytes at the accepted WE-M1.2 baseline** (186,538 bytes was the WE-M1.1 figure, see `WE-M1.1-R1-Completion.md` §8 and TD-23). The CI asset strategy under TD-17 is unchanged: the bundle stays gitignored and is regenerated by `npm run build` before `dotnet test`/`dotnet publish` verification. |
| §12 open question 2: whether the `UnknownBag`/`ExtensionMap` ownership boundary is sufficient for WE-M1.4 change control | Not resolved by WE-M1.2: WE-M1.2 introduces no change-control mechanism. The boundary is preserved and copied by the snapshot; the question remains open for the WE-M1.4 architecture review. |
| Status "proposed for architecture review and owner approval / planning only" | Status: Authorized for implementation (this revision). |

### 20.3 New in revision 3.0 (not present in revision 2.0)

- Work package A (canonical boundary refinements R1-F01…R1-F05), including the requirement that the malformed-model
  entry gate be completed **before** the public snapshot factory.
- Explicit source-to-output preservation from the original lossless JSON representation (A.3).
- Explicit identity categories and typed lookup-result vocabularies (§6 D.1, D.4).
- Explicit reference-edge separation from structural containment, cycle handling with visited-state tracking, and the
  resource resolution boundary (§8 F.1, F.4, F.5).
- Performance evidence requirements (§13) and the performance baseline deliverable.
- WE-M1.3 preparation (§18) and the completion-report requirements (§19).
