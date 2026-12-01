# WE-M1.2 directive — Traversal, stable identity and reference resolution

Revision: 1.0 | Date: 2026-11-29 | Status: **proposed for architecture review and owner approval**
Authorization: **planning only.** WE-M1.2 is **not** authorized for implementation by WE-M1.1. Implementation
requires a separate owner authorization of this directive.
Predecessor: WE-M1.1 — implemented 2026-11-29, see `WebEditor/Docs/v2/WE-M1.1-Completion.md`. Scope: WE-M1.2 only.

## 1. Governing decisions (inherited, unchanged)

- WebEditor v2 is the first official editor implementation; DJSON v2 is the only supported document format.
- No DJSON v1 compatibility, migration, downgrade or dual-engine support (ADR-007).
- DocumentPlatform is authoritative for shared document semantics; WebEditor must not redefine the wire contract.
- The TypeScript engine remains independent of Blazor and application services.
- **The canonical model, not the DOM, is the source of truth** (ADR-002, ADR-008). WE-M1.2 adds an index over
  that model; it does not introduce a second representation of the document.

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
| WE-M1.2.5 | Ownership and mutation boundaries | read-only view plus explicit change-application surface for WE-M1.4 |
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
- Index invalidation: define explicitly whether an index is immutable-per-snapshot or mutable-with-delta.
  This decision is required before WE-M1.4 transactions and must be recorded in an ADR.

## 7. Work package D — Ownership and mutation boundaries

WE-M1.1 defined ownership so transactions can control change; WE-M1.2 makes that boundary usable:

- The persisted model is the only owner of document content; indexes and views are non-owning.
- Expose a read-only view for consumers and an explicit, bounded change-application surface
  (replace-node / insert-node / remove-node primitives) that WE-M1.4 will wrap in commands and history.
  WE-M1.2 must **not** implement commands, selection, undo/redo or any editing UI.
- After any applied change, re-validation must be cheap and must reuse the WE-M1.1 validator; define the
  re-validation contract (full re-validate, or scoped re-validate with a documented soundness argument).
- No DOM API, no Blazor, no `ArticleService`, no `StorageService` dependency.

## 8. Public surface

Conceptual, not frozen:

```typescript
indexDocument(model, options): IndexResult
resolveReferences(model, index, options): ResolveResult
walk(model, order, options): WalkResult
applyChange(model, change, options): ApplyResult
```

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
- [ ] Mutation boundary is explicit and does not implement commands, selection, history or rendering.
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
- Code gate: WE-M1.1 model, reader, writer and validator are implemented and conformance-green.
- No new runtime dependency is expected; if one becomes necessary it must be justified in an ADR and added to
  the committed lockfile in the same change (ADR-008 §2 records why the JSON boundary has no dependency).
- Evidence required at completion: baseline and resulting commits, exact commands, exit codes, test counts,
  per-fixture regression results, index/identity evidence, deviations, and architecture review before WE-M1.3.

## 12. Open questions for architecture review (not resolved here)

1. Is the WE-M1.1 `src/model/kinds.ts` shape the shape WE-M1.2 should index unchanged, or should WE-M1.2
   introduce a parallel node wrapper? (Recommendation: index unchanged; a wrapper duplicates the source of truth.)
2. Is the `UnknownBag` / `ExtensionMap` ownership boundary sufficient for WE-M1.4 change control, or does
   transaction control need a node-level owner introduced in WE-M1.2?
3. Should the index be immutable-per-snapshot (simpler, more allocation) or mutable-with-delta (needed for
   WE-M1.4 performance)? This must be decided before WE-M1.4.
4. Does WE-M1.2 own a re-validation contract, or is full re-validation acceptable until a measured need exists?
5. Does the published bundle growth (186,538 bytes after WE-M1.1) change the CI asset strategy recorded as TD-17?
