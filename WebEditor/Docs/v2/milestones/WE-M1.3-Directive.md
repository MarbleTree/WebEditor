# WE-M1.3 directive — Positions, story identity and selection

**Directive revision:** 1.0
**Date:** 2026-12-14
**Status:** **proposed for architecture review and owner approval — planning only.**
**Authorization:** **not authorized for implementation.** WE-M1.3 requires a separate owner authorization of this
directive. WE-M1.2 does not authorize WE-M1.3.
**Predecessor:** WE-M1.2 (see `WebEditor/Docs/v2/WE-M1.2-Completion.md`).
**Scope:** WE-M1.3 only.

This directive is a proposal produced by the WE-M1.2 implementation agent at the close of WE-M1.2. It exists so the
next milestone can be reviewed against the delivered WE-M1.2 surface rather than written from scratch. Nothing in
WE-M1.2 implements any capability proposed here.

---

## 1. Accepted baseline (to be re-verified at authorization)

| Item | Value |
|---|---|
| WebEditor repository revision | the WE-M1.2 resulting commit (see `WebEditor/Docs/v2/migration-log-v2.md` WE-M1.2 entry and `git log`) |
| Linux CI evidence for that revision | the workflow run recorded in `Docs/v2/WE-M1.2-Completion.md` §5 |
| Pinned upstream contract revision | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (re-verified unchanged during WE-M1.2; re-verify at authorization) |
| Implemented profile | canonical flow profile `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Published engine bundle at the WE-M1.2 baseline | 228,970 bytes |

Do not silently update the pinned upstream revision; report and reconcile drift explicitly.

## 2. Inherited decisions (unchanged, do not re-open)

- Canonical DJSON v2 is the only supported document format; no v1 compatibility (ADR-007).
- DocumentPlatform is authoritative for shared document semantics; WebEditor must not redefine the wire contract.
- The canonical model, not the DOM, is the source of truth (ADR-002, ADR-008).
- **DOM `Range` is not the canonical selection model.** DOM ranges may exist only as a rendering-side convenience and
  must never be persisted, compared for equality across snapshots, or used as a document position.
- WE-M1.2 indexes the canonical model directly; no parallel node-wrapper model (D-R1.1).
- A snapshot owns an independent canonical model; indexes are private, effectively immutable, and bound to opaque
  snapshot identity (ADR-009). WE-M1.3 consumes that surface; it does not weaken it.
- WE-M1.2 introduced no mutation mechanism; mutation remains WE-M1.4 (D-R1.3).
- Derived editor state is never serialized into DJSON.

## 3. What WE-M1.2 already provides (the starting point)

The delivered WE-M1.2 surface (`Docs/v2/ENGINE_API.md`) gives WE-M1.3 everything it needs structurally:

- `snapshot.walk()` — deterministic document-order traversal with `kind`, `container`, `childIndex`, `depth`,
  `address`, `parent`, `contentId`.
- `snapshot.resolveAddress(address)`, `getParent`, `getAncestors`, `getChildAddresses`, `getSiblingAddresses`.
- `snapshot.findById(id)` — authored content IDs only, never re-minted.
- `snapshot.findRegistryEntry(namespace, key)` and `snapshot.resolveReferences()`.
- Opaque snapshot identity distinct from revision, and rejection of foreign indexes and addresses.

WE-M1.3 must build positions **on top of** structural addresses; it must not invent a second containment model, a
second traversal, or a mutable node wrapper.

## 4. Work package A — Story and container identity

Define the reading-order story over the supported flow profile: the sequence of containers a reader encounters,
derived from `walk` order, not from a parallel structure.

- Distinguish block containers, paragraph inline sequences, mark sequences, list item nesting, table row/cell
  traversal and nested block containers (blockquote, list items, table cells).
- Establish container identity from the structural address plus the authored content ID where one exists.
- Define entry and exit at nested container boundaries: entering a blockquote, a list item or a table cell is a
  boundary crossing, not a jump.
- Define whether empty containers participate in the story (an empty paragraph is a position-bearing container; an
  empty section is not).
- Registry entries are not part of the story.

## 5. Work package B — Model-based document positions

A document position is a model concept, not a DOM concept.

- A position is a structural address plus a code-unit-free offset within one inline or text-bearing container.
- Positions are defined only for the supported text-bearing kinds; a table, a row and a cell are containers, not
  text positions.
- Positions must be resolvable to the canonical model: given a position, the engine must be able to name the owning
  block, the inline item, the mark span, and the character within the run.
- Positions must round-trip: address → position → address must be stable within one snapshot.
- Positions are **not** persisted into DJSON.

### 5.1 Open position semantics (must be resolved by architecture review, not by this implementation)

1. Whether a position offset is relative to the container start or to the containing block start. Both are
   implementable; the choice affects cross-block selection cost and transaction position mapping.
2. Whether a position inside a mark span carries the mark identity or only the offset. Carrying mark identity
   duplicates information already resolvable from the model.
3. Whether positions inside opaque unknown content are addressable at all. WE-M1.2 exposes unknown content as opaque
   leaves; WE-M1.3 must not interpret their internals as canonical text.
4. How line-break inline nodes contribute to offsets (`lineBreak` nodes are inline nodes, not characters).

## 6. Work package C — Unicode code-point offsets and grapheme-safe movement

- Offsets are counted in Unicode code points, not UTF-16 code units. The engine must not expose UTF-16 indices as
  document positions.
- Cursor movement must be grapheme-safe: moving by one "character" must not split a grapheme cluster, a combining
  sequence, a ZWJ emoji sequence, a regional-indicator pair, or a variation-selector sequence.
- The grapheme segmentation rule must be stated and tested, and must be identified against the upstream contract:
  if the upstream specification does not define grapheme clustering, the engine must record that the rule is a
  WebEditor-side decision requiring architecture approval, not an inherited contract.
- No text normalization, case folding or locale collation may be introduced as a side effect of movement.
- Unpaired surrogates are already refused at the boundary (WE-M1.1); positions must not reintroduce them.

## 7. Work package D — Position affinity, anchors and focus

- **Affinity** distinguishes a position immediately before a boundary from the same visual position immediately after
  it, so cursor movement across a container boundary is deterministic and reversible.
- A selection is an **anchor** and a **focus**, each a position; anchor and focus are not ordered (the engine must not
  silently swap them).
- Anchor and focus must remain valid within the snapshot they were created against.
- Cross-block selection spans containers: the selection must be expressible as (anchor position, focus position) plus
  the traversal range between them, not as a flattened offset pair.
- Collapsing a selection to a single position must be defined and must respect affinity.

## 8. Work package E — Snapshot-specific position validity

- Every position, anchor and focus carries the snapshot it belongs to.
- A position used against a different snapshot is refused with the existing typed `snapshot-mismatch` status; no new
  diagnostic code may be invented.
- Structural addresses are not promised stable across future edits (WE-M1.2 §6 D.3); WE-M1.3 must not turn that into
  an implicit promise. Position validity is snapshot-scoped.
- A position must not be validated by comparing whole models on every access (WE-M1.2 §9).

## 9. Work package F — Preparation for transaction position mapping (do not implement)

WE-M1.4 owns transactions. WE-M1.3 must only make positions mappable:

- Position mapping across an edit is a pure function of (position, edit) that WE-M1.4 will define.
- WE-M1.3 must not introduce `replaceNode`, `insertNode`, `removeNode`, any mutation primitive, any index-mutation API,
  undo/redo, or history.
- Any position representation that cannot support later mapping must be flagged in the completion report.

## 10. Work package G — IME and composition requirements

Input composition is an editing concern that must not be deferred indefinitely:

- Define how an in-progress composition (IME candidate text not yet committed) relates to a position: composition
  happens at a position and produces text at that position.
- Define whether composition may split a mark span and what happens to the mark identity of the inserted text.
- Define the interaction between composition and selection (replacing a selection with composed text).
- WE-M1.3 records these requirements; the composition mechanism itself belongs to WE-M1.4.

## 11. Public surface (conceptual, not frozen)

```typescript
createPosition(snapshot, options): PositionResult      // refused if not resolvable in this snapshot
resolvePosition(snapshot, position): PositionContext   // owning block, inline item, mark span, run offset
moveCursor(snapshot, position, direction, options): PositionResult
createSelection(snapshot, anchor, focus): SelectionResult
collapseSelection(snapshot, selection, affinity): PositionResult
selectRange(snapshot, selection, options): SelectionContent  // ordered story items between anchor and focus
```

Requirements inherited from WE-M1.2: strong typing, explicit ownership, total functions, no throwing on malformed
input, no mutable model leakage, no DOM or Blazor dependency, no derived state on the wire.

## 12. Suggested source organization

```text
EditorEngine/src/
  selection/
	types.ts
	position.ts
	grapheme.ts
	selection.ts
```

`src/selection/index.ts` already exists as a deferred layer marker; WE-M1.3 is the milestone that makes it
implemented. The canonical model and boundary layer must not depend on the selection layer.

## 13. Required regression tests

- Code-point offsets versus UTF-16 indices on astral-plane text, combining marks, ZWJ sequences, regional indicators.
- Grapheme-safe forward and backward movement, including at cluster boundaries and container boundaries.
- Position resolution to owning block, inline item, mark span and run offset.
- Position round-trip within one snapshot.
- Affinity behaviour across a container boundary.
- Anchor/focus ordering independence and cross-block selection over multiple sections.
- Nested container boundaries: blockquote, list item, table cell.
- Empty-container position behaviour.
- Foreign-snapshot position rejection (`snapshot-mismatch`).
- Refusal of positions into opaque unknown content.
- Repeated conformance over all 53 pinned upstream fixtures and the 19 accepted round trips, unchanged from WE-M1.2.

## 14. Explicitly out of scope

Mutation, commands and transactions (WE-M1.4); undo/redo and history (WE-M1.5); renderer and production Blazor
editing integration (WE-M1.6); advanced formatting authoring (WE-M4); paged layout (WE-M6); fixed layout (WE-M8);
host resource authorization, transport and lifecycle (WE-M5.2/WE-M5.3); external format conversion; collaboration;
DJSON v1 compatibility (withdrawn by ADR-007); incremental indexing and structural sharing (deferred by ADR-009);
any modification of DocumentPlatform without separate authorization.

## 15. Open questions for architecture review (must be answered before implementation)

1. §5.1 items 1–4 (position origin, mark identity in positions, addressability of opaque content, `lineBreak`
   contribution to offsets).
2. Whether grapheme clustering is defined upstream or is a WebEditor-side decision requiring approval (§6).
3. Whether selection content is reported as ordered story items, as a set of positions, or both.
4. Whether WE-M1.3 needs a position-normalization canonical form for later transaction mapping, and whether that form
   is comparable without retaining the originating snapshot.
5. Whether IME requirements change the position vocabulary (a composition cursor may need a distinct kind).

## 16. Acceptance criteria (to be completed at authorization)

- [ ] Positions are model-based and never DOM ranges.
- [ ] Offsets are code points, not UTF-16 units.
- [ ] Cursor movement is grapheme-safe and reversible.
- [ ] Affinity is defined and tested at container boundaries.
- [ ] Anchor and focus are unordered and snapshot-scoped.
- [ ] Cross-block selection is expressible over multiple sections and nested containers.
- [ ] Foreign-snapshot positions are rejected with existing typed statuses.
- [ ] No mutation primitive, transaction, undo/redo or history is introduced.
- [ ] All 53 upstream fixtures remain conformant; the 19 accepted round trips stay byte-stable.
- [ ] Canonical output is unchanged by the selection layer.
- [ ] Type check, Vitest, Playwright, live Blazor interop, .NET build and .NET tests pass in Linux CI.
