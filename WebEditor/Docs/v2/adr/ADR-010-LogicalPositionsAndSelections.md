# ADR-010 — Logical document positions, story identity and selections

**Status:** accepted (implemented at WE-M1.3, authorized by WE-M1.3 directive revision 2.0)
**Date:** 2026-12-14
**Supersedes:** nothing. `adr/ADR-004-SelectionModel.md` remains the older DOM-range-vs-model decision and is
referenced, not replaced.
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`.

## Context

WE-M1.2 delivered an immutable snapshot surface over the canonical model: structural addresses, private snapshot-bound
indexes, ownership-checked queries, and no mutation. WE-M1.3 must give the editor positions and selections without
weakening any of that, and without becoming WE-M1.4. The open questions raised by WE-M1.3 directive revision 1.0
(position origin, mark identity in positions, opaque content addressability, `lineBreak` contribution, upstream
segmentation, selection content shape, a canonical comparable form, IME position kinds) are resolved by directive
revision 2.0 and recorded here.

## Decision

### AD-01 — Position representation

A position is `{ container: SnapshotAddress, offset: number, affinity: 'upstream' | 'downstream' }`.

- Offsets are **container-relative logical offsets**, not block-relative and not a global offset. No global document
  offset space exists anywhere in the engine.
- The position's snapshot identity is **inherited from its `SnapshotAddress`**; no identity field is duplicated, so there
  is nothing to keep consistent.
- Offsets are nonnegative safe integers within the container's logical length, so a container of logical length N
  accepts 0…N inclusive.
- A position is a **boundary between logical units**, not a character identity.
- Positions exist only in text-bearing containers. In the pinned profile those are `paragraph`, `heading` and `code`.
  Sections, lists, tables, rows and cells are containers, not text positions.

### AD-02 — Formatting context is resolved, not stored

Mark identity is **not** part of position identity. The owning block, the inline occurrence, the run-relative offset,
the adjacent occurrences and the applicable marks are resolved from the canonical snapshot when asked for. At an
ambiguous formatting boundary, affinity decides which side's marks apply. Multiple applicable marks are supported; the
layer never assumes a single mark span.

### AD-03 — Unicode semantics

- Text contributes **Unicode code-point units** to logical length. UTF-16 indices are never exposed as document
  positions; conversion stays internal to the layer.
- Cursor movement uses **extended grapheme clusters** per Unicode UAX #29. The pinned upstream contract defines text as
  Unicode text and constrains encoding, but defines **no caret or segmentation rule**, so segmentation is recorded as a
  **WebEditor-side decision**, not an inherited contract.
- Implementation and version (recorded, not assumed): the runtime's native `Intl.Segmenter` with grapheme granularity.
  The WE-M1.3 run used Node 26.14.0 (V8 14.6.202.34-node.58), ICU 78.3, `process.versions.unicode` = 17.0.
  Compatibility policy: the engine **refuses** the movement surface with `selection.segmenterUnavailable` when no
  segmenter exists. Code-point movement is never silently substituted. A version-dependent native segmenter is
  therefore acceptable only under that refusal policy, and conformance is pinned by tests over combining sequences,
  ZWJ emoji families, regional-indicator sequences, variation selectors, Indic viraha forms and Hangul jamo. That
  evidence is **targeted**, not exhaustive: no official Unicode `GraphemeBreakTest` corpus is vendored, fetched or executed
  in this repository, so no complete official-corpus verification is claimed.
- Clusters **span adjacent text runs** when no semantic inline boundary interrupts the text; a formatting change between
  runs does not split a cluster.
- Logical validity and interactive caret validity are **distinguished**: an interior code-point boundary is a valid
  logical position but not a caret position. `moveCursor` refuses a non-caret position
  (`selection.cursorNotCaret`); `normalizePosition` is the explicit, deterministic snap with a reported direction.
  Nothing normalizes silently on creation or resolution.
- Canonical text is never normalized or rewritten.
- **WE-M1.3-R1:** the segmentation implementation is retained, not replaced. Tested versions are Node v26.14.0
  (V8 14.6.202.34-node.58), ICU 78.3, `process.versions.unicode` = 17.0. No cross-runtime determinism is claimed;
  the conformance evidence is scoped to that version. A version-pinned segmentation implementation is adopted only
  when a table-driven UAX #29 segmenter (or a pinned ICU build) is vendored, the pinned version is recorded here and
  in the contract document, and both grapheme suites pass against it without being weakened. That decision is not
  authorized at  WE-M1.3-R1 and stays registered as TD-35.
- **WE-M1.3-R1 closure:** the conformance evidence is restated as *targeted* UAX #29 coverage. `tests/grapheme-unicode.test.ts`
  (21 tests) and `tests/m13-r1-grapheme-conformance.test.ts` (19 tests) pin the shapes the engine meets in the flow profile;
  the official Unicode `GraphemeBreakTest` corpus is not vendored, fetched or executed anywhere in this repository, so no
  complete official-corpus verification has been performed and none is claimed. Running that corpus stays an open step under
  the adoption criteria above and under TD-35.

### AD-04 — Inline logical lengths

| Inline category | Logical length |
|---|---:|
| `text` | Unicode code-point count |
| `lineBreak` | 1 |
| supported atomic non-text inline (`image`, `field`, `bookmark`, `tab`, `ext:` names) | 1 |
| opaque inline occurrence | 1 |
| formatting mark | 0 |

An atomic occurrence has a before boundary and an after boundary and **no interior position**. Opaque content stays
opaque; opaque block occurrences never acquire interior text positions. The logical-unit vocabulary is derived editor
state and never alters DJSON text or wire semantics. No unsupported inline kind was invented; the coverage matrix is in
`milestones/WE-M1.3-StoryAndInlineCoverage.md`.

### AD-05 — Affinity

Affinity is logical `upstream` / `downstream`. It chooses attachment to neighbouring content and the applicable
formatting context; it **never** changes logical ordering at the same container and offset. Logical equality
(`logicalEqual`: same container and offset) is separated from full equality including affinity (`exactEqual`).
Forward and backward movement is documented as reversible over **canonical caret positions** only; no claim is made
that normalizing arbitrary non-caret positions is reversible.

### AD-06 — Selection representation

- `DocumentSelection` keeps `anchor` and `focus` **exactly as supplied** after validation; nothing rewrites them.
- A **derived ordered range** (`start`, `end`) is provided separately, so direction and extent stay independent.
- Direction is `forward`, `backward` or `collapsed`. A selection is **logically collapsed** when its endpoints name the
  same logical boundary even if their affinities differ.
- Four explicit collapse operations: `anchor`, `focus`, `ordered-start`, `ordered-end`. Endpoint affinity is preserved
  by default; any override is an explicit option.
- `selectRange` returns ordered story spans (`SelectionFragment` with `OccurrenceSpan`s), each keeping its source
  address and logical boundaries. The document is never flattened into a single global offset space.
- **WE-M1.3-R1:** the enumeration is bounded per record class — `maxFragments`, `maxSpans` and `maxBoundaries`, each
  ceilinged at 65536 — and every count is derived before any record is allocated, so resource exhaustion refuses
  all-or-nothing with `truncated: true` and empty result arrays rather than answering with part of the range.
- **WE-M1.3-R1 closure (CP-01):** a fragment window is a half-open logical range, so an **empty** window (`start === end`,
  i.e. a collapsed selection) selects **zero** inline occurrence spans, and a zero-length occurrence (an empty text run,
  which the pinned contract forbids but the reader preserves with a `validation.textEmpty` warning) is never selected content.
  The preflight span count and the emitted spans share one window derivation and one overlap predicate, so a counted span
  can never name something the enumeration declines to emit. Fragment `empty` metadata is unchanged, so an empty paragraph
  and empty endpoint fragments in cross-container selections still report their fragment records with zero spans.

### AD-07 — Story identity

The supported flow profile has **one main reading-order story across sections**, derived from the accepted structural
traversal (`compareBlockPaths`: authored order at every level, parents before children). A story index is permitted as
snapshot-bound derived state: it is a private `WeakMap` keyed by the snapshot object, built once per snapshot, never
exposed, never serialized, and never a second document model. Structural addresses are container identity; authored
IDs are supporting metadata only and are never invented. Text-bearing containers participate per the pinned profile;
empty paragraphs have exactly one logical position at offset 0; empty sections create no synthetic paragraph or text
position; registry entries and mark sequences are not story containers. Structural boundaries are preserved across
sections, nested block containers, list items, table rows and cells. Entry, exit and movement behaviour around
non-text-bearing block occurrences is defined by `previousTextEntry` / `nextTextEntry` links plus the `boundaries`
records a range reports. Cross-container and cross-cell selection is a logical range and authorizes no future mutation.
- **WE-M1.3-R1:** a structural path is the container identity, but the *lookup key* derived from it must be injective.
  `structuralPathKey()` over the closed `CONTAINER_CHILD` vocabulary is that key, and `structuralPathsEqual()` confirms
  the match exactly; `addressText()` remains a diagnostic rendering only. This closes M13-F02 without introducing a
  second addressing model: `StructuralPath` and `SnapshotAddress` keep their approved shapes and ownership rules.

### WE-M1.3-R1 amendments

The corrective milestone does not change any decision above. It records four implementation-level corrections:

1. **Caret boundaries are numerically ordered (M13-F01).** `caretOffsetsOf()` merges two already numerically ascending
   runs (grapheme edges per text run, atomic-inline and line-break joins) instead of sorting with the default
   lexicographical comparator. The caret array is ascending, duplicate-free, inside the container's logical length,
   and inclusive of both container ends. Grapheme safety is unchanged.
2. **Structural identity is collision-free (M13-F02).** See AD-07 above.
3. **Selection enumeration is bounded per record class (M13-F03).** See AD-06 above.
4. **Ownership is proved before the caret table is read (M13-F04).** The exported `moveCursor()` wrapper classifies
   its origin position through the shared `locate()` path, so a foreign-snapshot position refuses with the existing
   `snapshot-mismatch` status rather than reaching the movement implementation.

### AD-08 — IME requirements (documented, not implemented)

Composition is transient input state, not canonical content. A future composition session references an originating
snapshot, a replacement selection or insertion position, candidate text, and a transient composition cursor — all of
which are existing kinds. **No new canonical document position kind is required or introduced.** Formatting
inheritance at composition commit is resolved from the insertion context plus affinity. Replacing a selection with
committed composition text belongs to the transaction layer (WE-M1.4). WE-M1.3 documents these requirements only.

## Consequences

**Positive**

- Positions and selections are DOM-free and snapshot-scoped, so the renderer layer can be built later without
  re-deriving the editing contract.
- Container-relative offsets keep position operations local: no whole-document traversal per cursor move or lookup.
- Separating logical equality from affinity equality makes boundary ambiguity observable rather than hidden.
- Keeping anchor/focus unordered and the ordered range derived matches how editors reason about caret vs. selection
  direction.

**Negative / accepted costs**

- Positions are **not comparable across snapshots**. A position used against a different snapshot refuses with the
  existing `snapshot-mismatch` status; rebasing is WE-M1.4 and is not introduced here.
- A structural address alone does not identify a text offset; round-tripping requires container address plus inline
  occurrence index plus run-relative offset, and boundary ambiguity is resolved by affinity.
- Grapheme segmentation depends on the host runtime's segmenter. The refusal policy makes that dependency explicit
  rather than silent, but it means caret behaviour is only as current as the platform's Unicode version.
- The story index costs one traversal per snapshot on first use (measured in
  `milestones/WE-M1.3-Performance-Baseline.md`); incremental indexing and structural sharing stay out of scope
  (ADR-009).

## Verification

WE-M1.3: `WebEditor/EditorEngine/tests/position-ownership.test.ts`, `position-resolution.test.ts`,
`grapheme-unicode.test.ts`, `cursor-movement.test.ts`, `selection-ranges.test.ts`, `story-order.test.ts`,
`selection-canonical-stability.test.ts` — 157 new tests over the delivered contracts, plus the 406 pre-existing
TypeScript tests, the 53 pinned upstream fixtures, the 19 byte-stable accepted round trips, and the compiled-JavaScript
runtime suites for ownership and malformed-input handling.

WE-M1.3-R1 adds `tests/m13-r1-caret-ordering.test.ts` (19), `m13-r1-address-integrity.test.ts` (19),
`m13-r1-api-audit.test.ts` (31), `m13-r1-grapheme-conformance.test.ts` (19) and
`m13-r1-selection-budgets.test.ts` (20) — 108 corrective regression tests, and `e2e/engine/selection-runtime.spec.ts`
exercises the same guarantees against the compiled bundle. The TypeScript suite is now **37 files / 671 tests** with no
pre-existing test removed or weakened.

The WE-M1.3-R1 closure patch adds `tests/m13-r1-empty-range-consistency.test.ts` (63) and
`tests/m13-r1-structural-vocabulary.test.ts` (36) — 99 further corrective regression tests - and the TypeScript suite is
therefore **39 files / 770 tests**, with no pre-existing test removed or weakened.
