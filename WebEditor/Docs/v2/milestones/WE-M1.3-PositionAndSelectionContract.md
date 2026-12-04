# WE-M1.3 — Position and selection contract

**Date:** 2026-12-14 | **Status:** amended by WE-M1.3-R1, pending architectural acceptance
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile
`urn:djson:schema:v2:r0.4:profile:m1-flow` | **Implementation commit:** `198095d024212d27404ee6f2c83933432b2cc7df`
(WE-M1.3), hardened by `4f82853b51ee63d3aa0ff180b136ee8e2dd31d83` (WE-M1.3-R1)
**Source:** `WebEditor/EditorEngine/src/selection/{types,story,position,grapheme,movement,selection,index}.ts`,
`src/snapshot/inline-read.ts` | **Public surface:** `src/api.ts` | **ADR:** `adr/ADR-010-LogicalPositionsAndSelections.md`

This document is the operational contract: what each entry point accepts, returns and refuses. The reasoning behind the
eight architecture decisions is in ADR-010; the kind coverage matrix is in
`milestones/WE-M1.3-StoryAndInlineCoverage.md`; the measured costs are in `milestones/WE-M1.3-Performance-Baseline.md`.

## 1. Value shapes

```ts
interface DocumentPosition {
	readonly container: SnapshotAddress;   // snapshot-qualified structural address
	readonly offset: number;               // code-point offset, 0 … logical length inclusive
	readonly affinity: 'upstream' | 'downstream';
}

interface DocumentSelection {
	readonly anchor: DocumentPosition;     // preserved exactly as supplied
	readonly focus: DocumentPosition;      // preserved exactly as supplied
}
```

Position identity is the pair `(container, offset)`; `affinity` selects attachment and formatting context but never
changes logical ordering at the same container and offset. Snapshot identity is inherited from the `SnapshotAddress` —
no snapshot id is duplicated in the position, so there is no second identity to keep consistent.

Every returned position, selection, fragment, boundary and result object is `Object.freeze`d. Caller-owned option
objects are never mutated.

## 2. The nine entry points

| Entry point | Inputs | Success payload |
|---|---|---|
| `createPosition(snapshot, options)` | `PositionOptions { container, offset?, affinity? }` | `position` |
| `resolvePosition(snapshot, position)` | a candidate position (`unknown`, audited) | `position`, `context` |
| `comparePositions(snapshot, first, second)` | two positions | `order`, `logicalEqual`, `exactEqual`, `sameContainer`, `firstStoryIndex`, `secondStoryIndex` |
| `normalizePosition(snapshot, position, options)` | `NormalizeOptions { direction? }` | `position`, `alreadyCaret`, `snappedDirection` |
| `moveCursor(snapshot, position, direction, options)` | `direction: 'forward' \| 'backward'`, `MoveOptions { steps? }` | `position` |
| `createSelection(snapshot, anchor, focus)` | two positions | `selection`, `direction`, `collapsed` |
| `getSelectionRange(snapshot, selection)` | a selection | `start`, `end`, `direction`, `collapsed` |
| `collapseSelection(snapshot, selection, target, options)` | `target: 'anchor' \| 'focus' \| 'start' \| 'end'`, `CollapseOptions { affinity? }` | `position` |
| `selectRange(snapshot, selection, options)` | `SelectRangeOptions { maxFragments?, maxSpans?, maxBoundaries? }` | `fragments`, `boundaries`, `truncated` |

Omitted `affinity` means `downstream`. Omitted `steps` means 1. Omitted `direction` in `normalizePosition` means the
position's own affinity. An omitted allowance in `selectRange` means that record class's **ceiling** (65536), not an
unbound. Any other value is refused, never guessed.

## 3. Statuses and codes

`SELECTION_STATUS = 'ok' | 'invalid' | 'not-found' | 'snapshot-mismatch' | 'refused' | 'boundary'`

`boundary` is the only new status and is returned by `comparePositions` when the two positions are logically equal but
differ in affinity. Every other status is the existing engine vocabulary.

| Code | Cause |
|---|---|
| `settings.invalid` | the snapshot's own settings reject the operation |
| `validation.snapshotUnowned` | the snapshot is not owned by this engine instance |
| `selection.optionsInvalid` | an option record is not a record, or carries an unknown key |
| `selection.offsetInvalid` | offset negative, fractional, `NaN`, non-safe-integer, or above the container's logical length |
| `selection.affinityInvalid` | affinity outside `upstream` / `downstream` |
| `selection.addressInvalid` | malformed address, unknown step, or address outside the snapshot |
| `selection.selectionInvalid` | a selection record is malformed or its endpoints are not positions |
| `selection.containerUnresolved` | the address resolves to no block |
| `selection.containerNotTextBearing` | the address names a container, not a text-bearing block |
| `selection.cursorNotCaret` | `moveCursor` was given an interior code-point boundary |
| `selection.cursorBoundary` | movement was requested past the first or last caret of the document |
| `selection.segmenterUnavailable` | no grapheme segmenter in the runtime |
| `selection.budgetExceeded` | a selection enumeration exceeded `maxFragments`, `maxSpans` or `maxBoundaries` (each ceilinged at 65536) |
| `selection.endpointMismatch` | a selection's endpoints belong to different snapshots |

Foreign-snapshot work always refuses with the existing `snapshot-mismatch` status; no new mismatch vocabulary was
introduced. Malformed input refuses deterministically with a typed outcome — nothing throws, and diagnostics are
bounded by the existing limits.

## 4. Affinity behaviour

Affinity is consulted at boundaries where two different pieces of content abut the same offset. It never reorders
positions.

| Boundary | `downstream` (default) | `upstream` |
|---|---|---|
| Start of a text-bearing container | attaches to the first occurrence / first caret | no preceding content in this container; context reports no previous inline content |
| End of a text-bearing container | no following content in this container | attaches to the last occurrence / last caret |
| Between two adjacent text runs | takes the following run's marks | takes the preceding run's marks |
| At a formatting boundary (mark starts/ends) | the marks that apply to the content after the offset | the marks that apply to the content before the offset |
| Before/after an atomic inline occurrence | the after boundary of the occurrence | the before boundary of the occurrence |
| Empty paragraph (offset 0) | the single caret, no adjacent content either side | the same caret; the two positions are logically equal and differ only in affinity |
| Transition between text-bearing containers | the caret is the first caret of the next container | the caret is the last caret of the previous container |

Multiple applicable marks are returned as a set; the layer never assumes a single mark span. `comparePositions`
separates the two equalities explicitly: `logicalEqual` ignores affinity, `exactEqual` includes it, and a
`logicalEqual && !exactEqual` pair returns `status: 'boundary'`.

## 5. Round-trip semantics

A position round-trips through `(container address, inline occurrence, run-relative offset)`:

- `resolvePosition` reports the owning block address, the inline occurrence (kind, its start and end offsets, and its
  run-relative offset when the occurrence is text), the adjacent occurrences, and the applicable marks for the
  position's affinity.
- Feeding that address and offset back into `createPosition` yields the same logical position.
- **A structural address alone does not identify a text offset.** The address names a container; the offset is
  container-relative. Two paragraphs in different containers can both have offset 3 and be different positions.
- Boundary ambiguity is explicit: at an offset where two occurrences abut, the same `(address, offset)` with different
  affinity resolves to different adjacent content and different marks, and both resolutions are reported as valid.
- Positions are never silently normalized: an interior code-point boundary is created and resolved successfully, and
  only `normalizePosition` snaps it, reporting `alreadyCaret` and `snappedDirection`.

Forward and backward movement is reversible for **canonical caret positions**: moving forward n graphemes then backward
n graphemes from the result returns the original caret. No reversibility is claimed for normalization of arbitrary
non-caret positions — snapping is directional and one-way.

## 6. Selection contract

- `anchor` and `focus` are preserved exactly as supplied after validation; nothing is reordered inside the selection.
- Direction is `forward`, `backward` or `collapsed`, derived from the story order of the endpoints.
- A selection is **logically collapsed** when its endpoints identify the same logical boundary, even if their affinities
  differ. `collapsed` is therefore computed on logical equality, not on exact equality.
- The ordered range is derived separately by `getSelectionRange`, so direction and normalized range are independently
  represented.
- Collapse targets are the four explicit operations `anchor`, `focus`, `start`, `end`. Endpoint affinity is preserved by
  default; an override is only honoured when passed explicitly in `CollapseOptions`.
- `selectRange` returns ordered story spans. Each fragment carries its own `address`, its ancestors, its start and end
  offsets within that container, and a span kind of `textStart`, `textEnd` or `partial`. Non-text-bearing occurrences
  crossed between fragments are reported in `boundaries` with their source addresses. Nothing is flattened into a
  global offset space, and cross-block, cross-section, nested-list, block-container and cross-cell ranges are legal
  logical ranges. A legal range does not authorize any future mutation.
- Opaque content stays opaque: an opaque block or inline occurrence is reported as a boundary with its address; its
  internals are never enumerated and never acquire interior text positions.
- **WE-M1.3-R1 (M13-F03):** the enumeration is bounded per record class. `maxFragments` bounds text-bearing fragments,
  `maxSpans` bounds `OccurrenceSpan`s across all of them, and `maxBoundaries` bounds non-text-bearing boundary records;
  each ceiling is 65536 and an omitted allowance is that ceiling. All three counts are derived **before** any record is
  allocated (fragments from the story ordinals, boundaries from the cumulative non-text prefix, spans from two binary
  searches per fragment), so exhaustion refuses with `status: 'refused'`, `truncated: true`, empty `fragments` and
  `boundaries`, and one diagnostic naming the actual count and the allowance. The enumeration stays all-or-nothing:
  a partial range is never returned, and reading order is unchanged.
- **WE-M1.3-R1 closure (CP-01):** a fragment window is a half-open logical range, so an **empty** window (`start === end`,
  i.e. a collapsed selection) selects **zero** `OccurrenceSpan`s, wherever it sits: container start, inside a text run,
  container end, an inline boundary or an atomic `lineBreak` boundary. A zero-length occurrence - an empty text run, which
  §5.1 of the pinned specification forbids but the reader preserves with a `validation.textEmpty` warning, repeating a prefix
  offset - is never selected content. The preflight span count and the emitted spans share one window derivation and one
  overlap predicate, so a counted span can never name something the enumeration declines to emit. Fragment `empty` metadata
  is unchanged, so an empty paragraph and empty endpoint fragments in cross-container selections still report their fragment
  records with zero spans.

## 7. Ownership and immutability guarantees

- Every entry point proves `isOwnedSnapshot(snapshot)` before touching the document; a foreign snapshot refuses with
  `validation.snapshotUnowned` and `status: 'invalid'`.
- Positions and selections taken from one snapshot refuse against another, including against an independently built but
  structurally identical snapshot. The exported `moveCursor()` wrapper classifies its origin position through the same
  path as the other entry points, so a foreign position refuses with `snapshot-mismatch` before any caret table is read
  (WE-M1.3-R1 M13-F04).
- The single new read capability, `Snapshot.inlineContentOf(address)`, is ownership-checked and returns frozen derived
  records with snapshot-qualified addresses. It never hands out a mutable canonical object, and no canonical object
  leaks through any selection result.
- The dependency direction remains `selection → snapshot/query infrastructure → canonical model`. The canonical model
  and validation layers do not import the selection layer.
- No position or selection value is ever serialized into DJSON, and canonical serialization is unchanged
  (`tests/selection-canonical-stability.test.ts`, plus the 19 accepted fixtures' byte-stable round trips).

## 8. IME composition requirements (documented, not implemented)

Composition is transient input state, never canonical document content. A future composition session will reference:

1. the originating snapshot,
2. a replacement selection or an insertion position — both already expressible with the delivered types,
3. candidate text held outside the document model,
4. a transient composition cursor, which is a session-local index into the candidate text and **not** a new canonical
   document position kind.

Consequences fixed by this milestone:

- No new position kind may be introduced for composition; the caret is a `DocumentPosition` and the composition cursor
  is session state.
- Formatting inheritance at composition commit is resolved from the insertion context plus the position's affinity —
  exactly the context `resolvePosition` already returns for that affinity.
- Replacing a selection with committed composition text belongs to the transaction layer and is out of scope here.

## 9. Transaction position-mapping requirements (for WE-M1.4)

Any WE-M1.4 transaction must satisfy these requirements against this contract; none of them is implemented in WE-M1.3:

1. **Snapshot scoping.** Positions map from an origin snapshot to a result snapshot. The origin snapshot is the one the
   position was created against; a mapping call must refuse a position whose address belongs to a different snapshot
   with `snapshot-mismatch`.
2. **Boundary semantics survive.** Mapping is defined on `(container, offset, affinity)`. Affinity must be preserved
   through a mapping unless the transaction explicitly requests an override, so an insertion at an ambiguous boundary
   cannot silently change which side's formatting applies.
3. **Collapse equality survives.** Two positions that are logically equal before a transaction must remain logically
   equal after it, so a collapsed selection stays collapsed across the mapping.
4. **Caret validity is recomputed, not carried.** A mapped position is a logical position; caret validity must be
   re-derived from the result snapshot's grapheme table rather than assumed from the origin snapshot.
5. **Container identity may change.** Structural addresses are the identity, so an edit that moves a block must remap
   the address as well as the offset. A structural address alone is not sufficient input to a mapping, per §5.
6. **No global offset space.** Mapping must remain container-relative; introducing a document-wide offset space would
   contradict AD-01 and the story-index design.
7. **Budgets.** Mapping over a selection's fragments must respect the existing resource limits and report truncation
   rather than expanding without bound.
8. **Derived state stays derived.** Story indexes, caret tables and fragments must never be serialized into the result
   document.

### 9.1 Authorized amendments (WE-M1.4, ADR-011)

WE-M1.4 directive revision 2.0 amends two of the requirements above and adds three. The amendments are authoritative for
WE-M1.4 and later; the full semantics are in `milestones/WE-M1.4-PositionMappingContract.md`.

- **Amendment to requirement 3 (collapse equality).** The original logical-equality requirement is too strong for
  individual positions: two positions at the same logical boundary **may** map to different offsets when their affinities
  differ, because insertion and deletion boundaries are affinity-sensitive by design. Equality is instead required of a
  **logically collapsed selection**: it maps as one caret, focus affinity by default, and its mapped anchor and focus
  remain logically collapsed. Endpoint roles (anchor stays anchor, focus stays focus) are preserved even when affinity
  changes the ordered ordering, which may flip the reported `direction`.
- **Amendment to requirement 4 (caret validity).** Recomputation is now observable: `mapPosition` re-reads the mapped
  position against the result snapshot and reports the result's own `context`, and a position that is not valid there
  answers `unmappable` rather than being snapped to a neighbouring boundary. Logical mapping never silently snaps to a
  different grapheme boundary; normalization is applied only when a caller explicitly asks for it, and only through the
  accepted selection contract against the result snapshot.
- **Addition — mapping is transaction-bound.** A mapping belongs to the transaction layer, is immutable, is created only
  through an authorized engine construction path, binds the exact origin and result snapshots, enforces snapshot
  ownership, rejects fabricated mapping records, and is derived from the operations that actually executed — never from
  comparing an origin document with a result document. The selection layer must not depend on transaction
  implementation details.
- **Addition — an explicit unmappable outcome.** When no valid destination exists (for example a merge or a structural
  move with no compatible container), the mapping answers `unmappable`; an unrelated container is never silently chosen.
- **Addition — origin coordinates.** Every public command position and selection is expressed in the origin snapshot's
  coordinate space and is validated against the origin snapshot; a command's address is mapped through the preceding
  successful commands' transformations before execution, and an origin address is never reinterpreted as a working-copy
  address.

## 10. Verification of this contract

- WE-M1.3: `tests/position-ownership.test.ts`, `tests/position-resolution.test.ts`, `tests/grapheme-unicode.test.ts`,
  `tests/cursor-movement.test.ts`, `tests/selection-ranges.test.ts`, `tests/story-order.test.ts`,
  `tests/selection-canonical-stability.test.ts` — 157 new tests over the categories above.
- WE-M1.3-R1: `tests/m13-r1-caret-ordering.test.ts` (19), `tests/m13-r1-address-integrity.test.ts` (19),
  `tests/m13-r1-api-audit.test.ts` (31), `tests/m13-r1-grapheme-conformance.test.ts` (19),
  `tests/m13-r1-selection-budgets.test.ts` (20) — 108 corrective regression tests, plus
  `e2e/engine/selection-runtime.spec.ts` against the compiled bundle.
- Compiled-JS runtime tests exercise ownership and malformed-input handling through the published bundle.
- Full suite at WE-M1.3 implementation time: 32 test files, 563 tests, 0 failures (406 inherited + 157 new).
- Full suite at WE-M1.3-R1 implementation time: **37 test files, 671 tests, 0 failures** (563 inherited + 108 new);
  no pre-existing test removed or weakened.
- WE-M1.3-R1 closure: `tests/m13-r1-empty-range-consistency.test.ts` (63) and `tests/m13-r1-structural-vocabulary.test.ts`
  (36) — 99 further corrective regression tests for the empty-window rule and the closed structural vocabulary.
- Full suite at the WE-M1.3-R1 closure: **39 test files, 770 tests, 0 failures** (563 inherited + 108 WE-M1.3-R1 + 99
  closure); no pre-existing test removed or weakened.
- WE-M1.4.1 mapping foundation: `tests/m14-1-mapping-contract.test.ts` (33) pins the amendments in §9.1 — snapshot
  scoping, affinity preservation, collapsed-selection focus default, recomputed caret validity, `unmappable` refusal,
  fabricated-mapping and foreign-snapshot refusal, and explicit normalization only on request — and
  `tests/m14-1-transaction-lifecycle.test.ts` (69) pins the transaction lifecycle around it.
- Full suite at WE-M1.4.1: **41 test files, 872 tests, 0 failures** (563 inherited + 108 WE-M1.3-R1 + 99 closure +
  102 WE-M1.4.1); no pre-existing test removed or weakened.
