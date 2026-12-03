# WE-M1.3 directive — Positions, story identity and selection

**Directive revision:** 2.0
**Date:** 2026-12-14
**Status:** **approved for implementation.** Revision 2.0 amends and authorizes revision 1.0.
**Authorization:** authorized by the WE-M1.3 amendment (this revision). WE-M1.2 still does not authorize WE-M1.3 on
its own; the authorization is this revision.
**Predecessor:** WE-M1.2-R1, including the architectural closure patch
(`d4096c9c1b2697e12f8a4af765032e5a8f851ed6`; see `WebEditor/Docs/v2/WE-M1.2-R1-Completion.md`).
**Successor:** WE-M1.4 (proposed in `milestones/WE-M1.4-Directive.md`; **not authorized** by this revision).
**Scope:** WE-M1.3 only.

Revision 1.0 was a proposal produced by the WE-M1.2 implementation agent at the close of WE-M1.2. Revision 2.0 keeps
every inherited architectural decision, work package A–G, scope exclusion and acceptance criterion of revision 1.0, and
resolves the open architectural questions of §5.1, §6 and §15. **Where revision 2.0 resolves an open question, this
amendment takes precedence over revision 1.0.** The eight authorized architecture decisions AD-01…AD-08 are recorded in
§17 and in `adr/ADR-010-LogicalPositionsAndSelections.md`.

---

## 1. Accepted baseline (re-verified at authorization)

| Item | Value |
|---|---|
| Repository baseline | `e7a437cda49cb40a09dad8f2144152b0d4a9e279` (branch `master`) |
| Closure implementation | `d4096c9c1b2697e12f8a4af765032e5a8f851ed6` (WE-M1.2-R1 architectural closure patch) |
| Linux CI run for the baseline | `46953646706` (jobs `engine` `143721699146`, `host` `143722400276`) |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Engine bundle at the baseline | 239,386 bytes |
| TypeScript tests at the baseline | 406 (25 files) |
| .NET tests at the baseline | 122 |
| Upstream fixtures | 53 (19 accept / 34 refuse) |

**Re-verification at authorization (2026-12-14): no drift.** `git log -1` returned exactly
`e7a437cda49cb40a09dad8f2144152b0d4a9e279` with a clean working tree, and `git ls-remote` on
`MarbleTree/DocumentPlatform` returned `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` for both `HEAD` and `main`. The
pinned upstream revision was not silently updated; nothing needed reconciling.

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

### 5.1 Position semantics (resolved by revision 2.0; the amendment takes precedence)

1. **Container-relative offsets.** A position offset is measured from the start of the container the position names,
   in that container's logical units (AD-01). Cross-block selection is therefore an ordered list of per-container
   spans, never a flattened global offset pair, and no global offset space is invented for transaction mapping.
2. **Mark identity is not part of position identity** (AD-02). The owning block, the inline occurrence, the run-relative
   offset, the adjacent occurrences and the applicable marks are resolved from the canonical snapshot on demand. At an
   ambiguous formatting boundary, affinity decides which side's marks apply. Multiple applicable marks are supported;
   no single-mark-span assumption exists.
3. **Opaque content acquires no interior positions** (AD-04). An opaque inline occurrence and an opaque block
   occurrence each contribute exactly one logical unit: a before boundary and an after boundary, with no interior
   position. Their internals are never interpreted as canonical text.
4. **`lineBreak` contributes one logical unit** (AD-04), like every other non-text inline occurrence. It is not a
   character and it is not zero-width.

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

## 15. Open questions (all resolved by revision 2.0)

1. §5.1 items 1–4 — resolved in §5.1 (container-relative code-point offsets; no mark identity in positions; opaque
   content has no interior positions; `lineBreak` contributes 1).
2. **Grapheme clustering is a WebEditor-side decision, not an inherited contract.** The pinned upstream contract defines
   text as Unicode text and constrains encoding, but defines no caret or segmentation rule. The engine therefore records
   segmentation as its own decision (AD-03), names the implementation and version, and refuses to run the movement
   surface when no segmenter is available rather than silently substituting code-point movement.
3. **Selection content is reported as ordered story spans**, each carrying its source address and logical boundaries
   (AD-06). A set of positions is not the content model; the ordered range is derived separately from the endpoints.
4. **A canonical comparable form is not required at WE-M1.3.** Positions are snapshot-scoped and are not comparable
   without the snapshot they belong to; that is the documented contract, and rebasing across snapshots stays WE-M1.4
   (out of scope). What WE-M1.3 must supply is enough structure for mapping to be a pure function of
   (position, edit): the container address, the inline occurrence index and the run-relative offset give it that.
5. **IME does not add a position kind** (AD-08). A composition session references an existing position; no composition
   cursor type is introduced and composition sessions are not implemented at WE-M1.3.

## 16. Acceptance criteria (evaluated in `WebEditor/Docs/v2/WE-M1.3-Completion.md` §6)

- [x] Positions are model-based and never DOM ranges.
- [x] Offsets are code points, not UTF-16 units.
- [x] Cursor movement is grapheme-safe and reversible over canonical caret positions.
- [x] Affinity is defined and tested at container boundaries.
- [x] Anchor and focus are unordered and snapshot-scoped.
- [x] Cross-block selection is expressible over multiple sections and nested containers.
- [x] Foreign-snapshot positions are rejected with existing typed statuses.
- [x] No mutation primitive, transaction, undo/redo or history is introduced.
- [x] All 53 upstream fixtures remain conformant; the 19 accepted round trips stay byte-stable.
- [x] Canonical output is unchanged by the selection layer.
- [x] Type check, Vitest, Playwright, live Blazor interop, .NET build and .NET tests pass in Linux CI.

## 17. Amendment 2.0 — authorized architecture decisions

The amendment authorizes eight decisions. Each is implemented in `WebEditor/EditorEngine/src/selection/` and recorded
in `adr/ADR-010-LogicalPositionsAndSelections.md`.

| AD | Decision | Delivered |
|---|---|---|
| AD-01 | Position representation: container-relative logical offsets inside a snapshot-qualified container, with affinity; offsets are nonnegative safe integers within the container's logical length, so a container of length N has offsets 0…N inclusive; positions name boundaries, not character identities | `src/selection/types.ts` (`DocumentPosition`), `src/selection/position.ts` |
| AD-02 | Formatting context is resolved from the snapshot, never stored in position identity; multiple applicable marks are supported and affinity decides at ambiguous boundaries | `src/selection/position.ts` (`resolvePosition` context, `occurrenceSide`) |
| AD-03 | Unicode semantics: text contributes code-point units; caret movement uses extended grapheme clusters (UAX #29) via the native `Intl.Segmenter`; clusters may span adjacent text runs when no semantic inline boundary interrupts them; logical validity is distinguished from interactive caret validity; no silent normalization | `src/selection/grapheme.ts`, `src/selection/story.ts` (`TextSegment`, `caretOffsets`) |
| AD-04 | Inline logical lengths: text = code points, `lineBreak` = 1, supported atomic non-text inline = 1, opaque inline occurrence = 1, formatting mark = 0; the logical-unit vocabulary is derived state and never changes DJSON text or wire semantics | `src/selection/story.ts` (`inlineLogicalLength`), `milestones/WE-M1.3-StoryAndInlineCoverage.md` |
| AD-05 | Affinity is logical upstream/downstream: it chooses attachment and formatting context, never ordering at the same container and offset; logical equality is separated from equality including affinity | `src/selection/position.ts` (`comparePositions`: `logicalEqual` vs `exactEqual`) |
| AD-06 | Selection keeps anchor and focus exactly as supplied, derives an ordered range separately, defines forward/backward/collapsed, and offers four explicit collapse operations with affinity preserved by default | `src/selection/selection.ts`, `src/selection/types.ts` (`COLLAPSE_TARGET`) |
| AD-07 | One main reading-order story across sections, derived from the accepted structural traversal; a story index is snapshot-bound derived state only, never a second model; structural addresses are container identity; empty paragraphs have one position at offset 0; empty sections create nothing | `src/selection/story.ts` (private `WeakMap` story index) |
| AD-08 | IME requirements are documented only: composition is transient input state referencing an existing position, needs no new position kind, and inherits formatting from insertion context plus affinity at commit; replacing a selection with committed text belongs to the transaction layer | `milestones/WE-M1.3-PositionAndSelectionContract.md` §IME, `WE-M1.4` directive proposal |

Work packages A–G map to the internal checkpoints WE-M1.3.1…WE-M1.3.5 and are all delivered; see
`WebEditor/Docs/v2/WE-M1.3-Completion.md`.
