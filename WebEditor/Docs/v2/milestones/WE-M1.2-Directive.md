# WE-M1.2 directive — Traversal, stable identity and reference resolution

Revision: 2.0 | Date: 2026-12-02 | Status: **proposed for architecture review and owner approval**
Authorization: **planning only.** WE-M1.2 is **not** authorized for implementation by WE-M1.1 or by WE-M1.1-R1.
Implementation requires a separate owner authorization of this directive.
Predecessor: WE-M1.1, corrected by WE-M1.1-R1 (see `WebEditor/Docs/v2/WE-M1.1-Completion.md` and
`WebEditor/Docs/v2/WE-M1.1-R1-Completion.md`). Scope: WE-M1.2 only.

Revision 2.0 records the architecture decisions taken during WE-M1.1-R1 (finding M11-F05 / work package H).
It removes the document-mutation primitives that revision 1.0 placed in WE-M1.2, because those operations
belong to WE-M1.4 — Transaction Engine. **The snapshot system is not implemented during WE-M1.1-R1.**

## 1. Governing decisions (inherited, unchanged)

- WebEditor v2 is the first official editor implementation; DJSON v2 is the only supported document format.
- No DJSON v1 compatibility, migration, downgrade or dual-engine support (ADR-007).
- DocumentPlatform is authoritative for shared document semantics; WebEditor must not redefine the wire contract.
- The TypeScript engine remains independent of Blazor and application services.
- **The canonical model, not the DOM, is the source of truth** (ADR-002, ADR-008). WE-M1.2 adds an index over
  that model; it does not introduce a second representation of the document.
- **WE-M1.2 indexes the existing canonical model directly.** No parallel node-wrapper model is introduced
  (decision D-R1.1, resolving revision 1.0 open question 1). A wrapper would duplicate the source of truth.
- **Document snapshot ownership is established in WE-M1.2**, and every derived index is associated with one
  specific snapshot revision (decision D-R1.2, resolving revision 1.0 open question 3). Indexes are immutable
  or effectively immutable; they are rebuilt when a new snapshot is created. Incremental indexing is deferred
  until justified by actual editing workloads. Full validation is preferred initially.
- **WE-M1.2 introduces no document mutation mechanism.** `replaceNode`, `insertNode` and `removeNode` are
  removed from this directive; they are WE-M1.4 operations (decision D-R1.3).

## 2. Contract authority (do not restate or re-derive)

| Item | Value |
|---|---|
| Upstream repository | `MarbleTree/DocumentPlatform`, branch `main` |
| Pinned upstream revision | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (re-verified unchanged during WE-M1.1) |
| Normative specification | `Docs/Document_JSON_Specification_v2_r0.4.md` plus approved amendments |
| Implemented profile | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Canonical fixtures | `WebEditor/EditorEngine/fixtures/upstream/djson-v2-m2/` (53 fixtures + `manifest.json`), pinned by `WebEditor/EditorEngine/fixtures/upstream/PROVENANCE.json` |
| Model produced by WE-M1.1 | `WebEditor/EditorEngine/src/model/**` (`DocumentModel`, `SectionModel`, `BlockModel`, `InlineItemModel`, `MarkModel`, `ListItemModel`, `StylesCatalogModel`, registries, `UnknownBag`, `ExtensionMap`) |

Do not silently update the pinned upstream revision; report and reconcile drift explicitly. The full normative
specification and the implemented flow profile are not equivalent; implement the approved profile only. Do not
create a competing authoritative schema.

## 3. Scope and submilestones

| Submilestone | Focus | Deliverable |
|---|---|---|
| WE-M1.2.1 | Stable content identity | address model, ID well-formedness, cross-registry key separation |
| WE-M1.2.2 | Traversal | forward/backward walk over blocks, inline items, marks, list items, table cells |
| WE-M1.2.3 | Derived indexes | node index, registry index, reference index (built, never persisted) |
| WE-M1.2.4 | Reference resolution | style, resource and numbering references resolved to definitions |
| WE-M1.2.5 | Snapshot ownership and immutability | snapshot identity, read-only access, stale-index prevention (no mutation primitives) |
| WE-M1.2.6 | Conformance | identity/traversal behaviour over the pinned corpus |

## 4. Work package A — Identity

Implement the identity surface the profile defines, without re-minting:

- Content IDs are authored values; nothing in WE-M1.2 may generate, replace or renumber an ID on load or save.
- Address model: document → section → block → inline item → mark/list item, plus registry entries
  (styles, numbering definitions, numbering instances, resources) addressed by their typed namespace.
- Cross-registry key separation: `accept-cross-registry-same-key` proves the same key in two registries is two
  distinct identities; the index must not collapse them.
- ID well-formedness and uniqueness are already validator concerns (`validation.idMalformed`,
  `validation.duplicateId`); WE-M1.2 must reuse those diagnostics, not introduce new codes for the same fault.
- Unknown content and extension carriers are **not** identity-bearing: they are preserved but never addressed.

## 5. Work package B — Traversal

- Provide a total, deterministic walk of the canonical flow model: document order, section order, block order,
  inline order, mark order, list nesting, table row/cell order.
- Traversal must be iterative (no recursion depth proportional to document size) and must terminate on cyclic
  reference graphs (`validation.cycleDetected` already names the fault).
- Traversal must cover preserved unknown subtrees as opaque leaves: reachable, never interpreted.
- Position/offset concepts from WE-M1.3 (selection, document positions) are **out of scope**; a traversal may
  expose structural order only.

## 6. Work package C — Indexes and reference resolution

- Build a node index, a registry index and a reference index on demand. Indexes are derived state: they must
  never be serialized into DJSON (WE-M1.1 already guarantees this; WE-M1.2 must not break it).
- Resolve style references to style definitions, resource references to resource descriptors, numbering
  instance references to numbering definitions, and report unresolved references through the existing
  `validation.dangling-reference`, `validation.styleKindMismatch`,
  `validation.resourceKindMismatch`, `validation.numberingInstanceMismatch` codes.
- Index construction must respect the existing `ModelLimits` family (`maxNodes`, `maxBlockDepth`,
  `maxListDepth`, `maxTableDepth`) and must not allocate an index before the limits are checked.
  Limit configuration follows the WE-M1.1-R1 rules (work package D): omitted limits take approved defaults,
  a supplied limit is applied only when it is a valid positive integer within the approved ceiling, and
  invalid configuration is refused with `validation.settingsInvalid` before any document input is processed.
- **Every derived index is bound to one snapshot revision.** An index carries the revision of the snapshot it
  was built from, and any consumer must refuse to use an index whose snapshot revision is stale (decision D-R1.2).
- Indexes are **immutable or effectively immutable** for the whole of WE-M1.2. Rebuilding on snapshot creation
  is the approved strategy; incremental (delta) indexing is deferred until a measured editing workload justifies
  it. This decision is recorded here and in the architecture-decision records; it is not re-opened at WE-M1.4.

## 7. Work package D — Snapshot ownership and immutability

WE-M1.1-R1 established that the canonical model is the single owner of document content and that no
transitional representation exists. WE-M1.2 makes that ownership usable by snapshots; it does **not**
provide a mutation mechanism.

- A **document snapshot** is an owned, frozen view of the canonical model plus the derived indexes built from
  it. Each snapshot has a monotonically increasing revision. Indexes are keyed to that revision.
- The persisted model remains the only owner of content; snapshots and indexes are non-owning views.
- **TypeScript `readonly` declarations alone are insufficient**: they are compile-time only and do not stop
  runtime mutation through an alias. The design must address every one of:
  * external aliases to mutable model objects — a caller holding a reference obtained from the model must not
    be able to change what a snapshot reports;
  * nested arrays and objects — `Map`/array containers are mutable even when the property holding them is
    `readonly`;
  * mutable `Map`s — `Map.set`/`delete` bypass a `readonly` property;
  * opaque extension payloads — preserved unknown content and `x` carriers are plain JS values and must be
    treated as attacker-mutable;
  * read-only access to indexes — index consumers must not be able to insert or reorder entries;
  * stale-index prevention — an index must be rejected when its snapshot revision no longer matches.
- Candidate ownership mechanisms, with tradeoffs to be recorded in an ADR before implementation:
  1. **Deep structural copy at snapshot creation.** Simple and provably safe; cost is proportional to document
     size, so it is only acceptable with the existing `ModelLimits` ceilings applied.
  2. **Freeze-on-snapshot (`Object.freeze` recursively, including maps converted to frozen projections).**
     Cheap for plain objects, but `Map` instances are not frozen by `Object.freeze`, so maps and opaque payloads
     need an explicit projection — a real cost, and it changes identity (`===`) for nested containers.
  3. **Accessor/proxy discipline (snapshot exposes frozen projections, never raw model containers).**
     Cheapest at creation, enforced at every access; requires discipline in every accessor and is not
     self-enforcing for code that already holds an alias.
  4. **Structural-equality re-check before index use** (the WE-M1.1-R1 complete structural comparison, work
     package E). Detects external mutation without preventing it; cost is proportional to document size, so it
     is a guard, not an ownership mechanism.
  The approved starting point is (2) or (3) plus (4) as a defensive check, with (1) reserved for small
  documents; the choice is a decision for the WE-M1.2 architecture review, not for WE-M1.1-R1.
- Re-validation: full validation is preferred initially (decision D-R1.4). A scoped re-validation contract may
  only be introduced with a documented soundness argument, and must reuse the WE-M1.1 validator including its
  canonical-envelope and malformed-model guards and its diagnostic-budget behaviour.
- No DOM API, no Blazor, no `ArticleService`, no `StorageService` dependency.

## 8. Public surface

Conceptual, not frozen:

```typescript
snapshotDocument(model, options): Snapshot            // owned snapshot + revision, no mutation
indexDocument(snapshot, options): IndexResult         // index bound to snapshot.revision
resolveReferences(snapshot, index, options): ResolveResult
walk(snapshot, order, options): WalkResult
```

There is deliberately **no** `applyChange`, `replaceNode`, `insertNode` or `removeNode` in this surface.
Mutation primitives are introduced at WE-M1.4 as part of the transaction engine.

Requirements mirror WE-M1.1: explicit success/refusal results, structured diagnostics from the existing code
vocabulary, no partially valid state exposed as valid, no new wire format, no derived state on the wire,
predictable error handling.

## 9. Acceptance criteria

- [ ] `npm run typecheck` clean (strict) and `npm run build` succeeds.
- [ ] All 53 upstream fixtures still produce their expected outcomes after WE-M1.2 changes (no regression).
- [ ] All 19 accepted fixtures still round-trip byte-stably after WE-M1.2 changes.
- [ ] Identity: no ID is generated, replaced or renumbered by any WE-M1.2 operation.
- [ ] `accept-cross-registry-same-key` keeps two distinct identities.
- [ ] Traversal is total, deterministic and iterative over every supported node kind.
- [ ] Indexes are derived and never serialized; canonical output is unchanged by WE-M1.2.
- [ ] Reference resolution reports only existing diagnostic codes.
- [ ] Snapshot ownership is explicit: an index cannot be used against a stale snapshot revision, and no mutation
  primitive exists in WE-M1.2.
- [ ] No independent document mutation mechanism is introduced (mutation belongs to WE-M1.4).
- [ ] Index invalidation decision recorded in an ADR.
- [ ] Applicable Vitest, Playwright and .NET tests pass, including the live Blazor interop test in Linux CI.
- [ ] No unauthorized feature implemented: no selection/positions (WE-M1.3), no transactions (WE-M1.4),
	  no undo/redo (WE-M1.5), no renderer (WE-M1.6).

## 10. Explicitly out of scope

Selection and document positions (WE-M1.3); commands, transactions and editing UI (WE-M1.4); undo/redo
(WE-M1.5); renderer and production Blazor editing integration (WE-M1.6); advanced formatting authoring (WE-M4);
paged layout (WE-M6); fixed layout (WE-M8); host resource authorization, transport and lifecycle (WE-M5.2/WE-M5.3);
external format conversion; collaboration; DJSON v1 compatibility (withdrawn by ADR-007); any modification of
DocumentPlatform without separate authorization.

## 11. Dependencies and gates

- Contract gate: resolved (§2). The pinned upstream revision is verified current.
- Code gate: WE-M1.1 model, reader, writer and validator are implemented and conformance-green **as corrected by
  WE-M1.1-R1** (canonical envelope enforcement, truncation-safe validation, strict limit configuration, complete
  structural equality, limits enforced during processing).
- No new runtime dependency is expected; if one becomes necessary it must be justified in an ADR and added to
  the committed lockfile in the same change (ADR-008 §2 records why the JSON boundary has no dependency).
- Evidence required at completion: baseline and resulting commits, exact commands, exit codes, test counts,
  per-fixture regression results, index/identity evidence, deviations, and architecture review before WE-M1.3.

## 12. Decisions and open questions

Resolved by the WE-M1.1-R1 architecture decisions (recorded in this directive revision 2.0):

1. **Decided — index the existing canonical model unchanged.** No parallel node-wrapper model.
3. **Decided — immutable (or effectively immutable) indexes bound to a snapshot revision**, rebuilt when a new
   snapshot is created; incremental indexing deferred until justified by actual editing workloads.
4. **Decided — full validation initially.** A scoped re-validation contract requires a documented soundness
   argument before it may be adopted.

Still open for architecture review (not resolved here):

2. Is the `UnknownBag` / `ExtensionMap` ownership boundary sufficient for WE-M1.4 change control, or does
   transaction control need a node-level owner introduced in WE-M1.2?
5. Does the published bundle growth change the CI asset strategy recorded as TD-17?
   (WE-M1.1-R1 evidence: the published bundle is unchanged at 186,538 bytes; see
   `WebEditor/Docs/v2/WE-M1.1-R1-Completion.md` §8.)
