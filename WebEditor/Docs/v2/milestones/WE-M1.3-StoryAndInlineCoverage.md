# WE-M1.3 — Story order and inline / text-bearing coverage matrix

**Date:** 2026-12-14 | **Authority:** `MarbleTree/DocumentPlatform@main` →
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile `urn:djson:schema:v2:r0.4:profile:m1-flow`
**Implementation:** `WebEditor/EditorEngine/src/selection/story.ts` | **Tests:**
`tests/story-order.test.ts`, `tests/grapheme-unicode.test.ts`, `tests/selection-ranges.test.ts`

No inline kind and no block kind below is invented. Every row is taken from the pinned contract's kind tables as the
engine enforces them in `src/validation/validator.ts` (`KNOWN_BLOCK_TYPES`, `KNOWN_INLINE_TYPES`,
`KNOWN_MARK_TYPES`, `KNOWN_LINE_BREAK_KINDS`, `isExtensionName`).

## 1. Block-kind coverage

| Block type | Category (`classifyBlockType`) | Story participation | Interior logical positions | Fixture evidence |
|---|---|---|---|---|
| `paragraph` | `text-bearing` | yes — one story entry | yes, 0…N | `accept-full-m1-flow` (p1…p8), `accept-paragraph-runs-marks`, `accept-absent-vs-explicit` |
| `heading` | `text-bearing` | yes | yes, 0…N | `accept-full-m1-flow` (h1) |
| `code` | `text-bearing` | yes | yes, 0…N | `accept-full-m1-flow` (code1) |
| `list` | `container` | boundary only (its `items[].blocks[]` nest text-bearing blocks) | no | `accept-nested-lists-numbering`, `accept-full-m1-flow` |
| `blockquote` | `container` | boundary only | no | `accept-full-m1-flow` |
| `group` | `container` | boundary only | no | `accept-absent-vs-explicit` |
| `table` | `container` | boundary only; rows and cells are containers, not text positions | no | `accept-table-columns-spans`, `accept-full-m1-flow` |
| `image` | `atomic` | boundary only | no | `accept-full-m1-flow`, `refuse-image-wrong-kind` |
| `horizontalRule` | `atomic` | boundary only | no | `accept-full-m1-flow` |
| `pageBreak` | `atomic` | boundary only | no | `accept-full-m1-flow` |
| `opaque` | `opaque` | boundary only; internals never descended as structure | no | `accept-opaque-*`, `refuse-opaque-*` |
| `ext:<ns>:<name>` | `extension` | boundary only | no | `accept-extension-*` (namespaces `docx`, `odt`, `pdf`, `html`, `layoutCache`, vendor namespaces) |
| anything else | `unknown` | boundary only | no | refused upstream; never reached through an accepted snapshot |

A position into any non-`text-bearing` category refuses with `selection.containerNotTextBearing`; the address itself is
still validated first, so a malformed or foreign address keeps its own status (`invalid` / `not-found` /
`snapshot-mismatch`).

## 2. Inline-kind coverage (AD-04 logical lengths)

| Inline type | Logical length | Interior positions | Notes |
|---|---:|---|---|
| `text` | Unicode code-point count | yes | the only kind that contributes more than one unit; `marks[]` apply to text runs only |
| `lineBreak` | 1 | no | kinds `line`, `page`, `column`; a newline inside a text run is refused upstream, so a break is always an occurrence |
| `tab` | 1 | no | |
| `image` | 1 | no | inline image with `image` placement payload |
| `field` | 1 | no | reserved (payload not authored at WE-M1.3) |
| `bookmark` | 1 | no | reserved |
| `symbol` | 1 | no | reserved |
| `math` | 1 | no | reserved |
| `contentControl` | 1 | no | reserved |
| `noteRef` | 1 | no | deferred upstream; preserved, never descended |
| `opaque` | 1 | no | `kind` names the preserved content; internals stay opaque |
| `ext:<ns>:<name>` | 1 | no | preserved extension occurrence |
| formatting **mark** | **0** | n/a | marks are not occurrences; they decorate a text run and contribute no unit |

Every non-text occurrence has a **before boundary and an after boundary and no interior position**. Two adjacent
occurrences therefore share exactly one boundary between them, which is why affinity matters at formatting edges.

## 3. Story order and boundaries

- One main reading-order story across sections. Order is `compareBlockPaths`: authored order at every level, parents
  before children, so a blockquote's paragraph follows its blockquote entry and a table cell's paragraph follows its
  cell, row and table entries.
- Every block occurrence gets an `entryIndex`; text-bearing occurrences additionally get a `textIndex`.
  `previousTextEntry` / `nextTextEntry` define entry, exit and movement behaviour around atomic, container and opaque
  occurrences: the cursor steps **over** them in one movement, and a range reports them in `boundaries`.
- Empty paragraphs contribute exactly one logical position at offset 0. Empty sections, empty lists, empty tables and
  empty cells contribute **no** synthetic paragraph and no text position.
- Registry entries (`styles`, `resources`, `numbering`, `sections` metadata) and mark sequences are not story
  containers and never appear in a fragment.
- Structural boundaries are preserved across sections, nested block containers, list items, table rows and cells: each
  fragment carries its own `address` and `ancestors`, so a cross-cell selection stays a set of per-container spans
  rather than a flattened range.

## 4. Measured coverage over the pinned corpus

- 53 fixtures re-verified against their recorded upstream SHA-256: 19 accepted, 34 refused — unchanged from WE-M1.2-R1.
- The 8 text-bearing story containers of `accept-full-m1-flow` are
  `sections:0/blocks:0`, `sections:0/blocks:1`, `sections:0/blocks:2/items:0/blocks:0`,
  `sections:0/blocks:3/blocks:0`, `sections:0/blocks:4`,
  `sections:0/blocks:5/rows:0/cells:0/blocks:0`, `sections:0/blocks:5/rows:0/cells:1/blocks:0`,
  `sections:0/blocks:9/blocks:0`.
- `accept-full-m1-flow` paragraph p1 has logical length 9 with occurrences at starts 0 (text), 5 (lineBreak), 6 (image),
  7 (field), 8 (bookmark) — the matrix's non-text rows are exercised by an accepted fixture, not only by synthetic
  documents.
- Canonical serialization is unchanged by the selection layer; the 19 accepted fixtures keep byte-stable round trips
  (`tests/selection-canonical-stability.test.ts`).
