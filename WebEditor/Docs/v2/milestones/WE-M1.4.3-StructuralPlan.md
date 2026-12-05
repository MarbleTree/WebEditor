# WE-M1.4.3 — Structural Mutation Implementation Plan

**Status:** Proposed plan awaiting architectural review. **Not authorized for
implementation.** No `splitBlock` or `mergeBlocks` code exists in the engine, and none will be written until this plan
receives architectural acceptance.

**Prepared from:** WE-M1.4 directive revision 2.0 (AD-07), the pinned WE-M1.4.2-R1 implementation baseline
`6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`, and the accepted contracts (transaction contract, command coverage,
position-mapping contract §6, position and selection contract, ADR-011).

**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.

**Baseline for implementation:** the WE-M1.4.3-CP0 head (this plan's §19 records the SHA once CP0 lands).

---

## 1. Authority and scope

The command coverage matrix already authorizes the structural vocabulary narrowly:

| Command | Authorized scope |
|---|---|
| `splitBlock` | paragraph blocks only, splitting at a grapheme-safe container-relative offset, under the existing parent |
| `mergeBlocks` | compatible adjacent paragraphs under the same parent |
| heading, code, list, blockquote, group, table, image, horizontal rule, page break, opaque, unknown | refuse |

The command records are already pinned by the coverage matrix and are **not** re-proposed here:

- `splitBlock` keys: `kind`, `container`, `offset`, `affinity`, `newId`.
- `mergeBlocks` keys: `kind`, `first`, `second`.

AD-07 fixes the identity policy: explicit new identity for splits, first-block identity for merges, reference safety,
and no implicit restructuring. Nothing in this plan invents a policy for unknown metadata, reference rewriting,
automatic identity generation, or unsupported structural kinds; §18 lists every point that must be answered by the
architect before implementation.

---

## 2. Shared architecture

Structural mutation reuses the accepted lifecycle end to end: caller-data single capture, ownership and shape
validation, selection resolution, budget planning, working-copy acquisition, mutation execution, canonical
validation, result snapshot construction, mapping publication. No new lifecycle stage is introduced and no
intermediate or partially validated working copy can escape.

The text-mutation module already separates planning, resource accounting and execution. Structural mutation follows
the same shape, in a new sibling module (`src/transactions/structuralMutation.ts`) that exports planning and
execution helpers consumed by `execution.ts` at the same step where text mutations run today.

Reuse, do not duplicate: canonical model types, traversal and address helpers, grapheme segmentation, selection
resolution, canonical validation and snapshot construction.

---

## 3. Paragraph splitting

Planned algorithm for `splitBlock { kind, container, offset, affinity, newId }`:

1. Resolve `container` to a block address and prove it is a `paragraph` block whose parent is a container that
   accepts paragraphs. Any other block kind refuses with `transaction.commandUnsupported` (coverage matrix).
2. Resolve the offset against the paragraph's logical code-point length using the same rules as text mutation: an
   offset outside the container refuses `transaction.positionInvalid`; an interior-grapheme offset refuses through the
   accepted `selection.cursorNotCaret` endpoint rule (no new diagnostic code, per WE-M1.4.2-R1 answer B).
3. Plan the split as two inline-item ranges: head `[0, offset)` and tail `[offset, len)`. The affinity selects which
   side an exactly-boundary caret belongs to only for mapping; the content partition is the half-open rule already
   used by text mutation.
4. Charge every affected occurrence before allocation: the origin paragraph, every inline item in both ranges, every
   newly created occurrence (the tail paragraph, any reconstructed text run), and the new structural address
   corrections. Predictable budget failures refuse before allocation (M14.2-F02 discipline).
5. Execute on the private working copy: keep the origin paragraph object as the head (identity preserved), append a
   new paragraph object carrying the tail items and the caller-supplied `newId`, inserted immediately after the head in
   the same parent at the next sibling index.
6. Preserve inline items by reference where they are unchanged. Items are **not** reconstructed when they do not need
   to be: the head and tail ranges reuse the existing `InlineItemModel` objects, so all semantic metadata (including
   tolerated zero-length runs and protected runs) travels unchanged. This is stronger than the text-mutation rule,
   which must rebuild only the runs it actually splits.
7. Reconstruct a text run only when a run straddles the offset. A straddled protected run (see §9) refuses; a straddled
   ordinary run splits into two runs that preserve every applicable semantic field, and the merge barrier rules from
   M14.2-F02 apply unchanged (created runs do not absorb pre-existing neighbours).

Empty-paragraph behaviour: the pinned validator treats an empty paragraph as valid and emits `validation.textEmpty`
only for empty text runs (validator message: "An empty text run carries no content; drop it or keep the paragraph
empty."). A split at offset 0 or at the container end therefore produces an empty paragraph on one side. §18 asks the
architect to confirm that empty-paragraph outcome rather than assuming it.

---

## 4. Compatible adjacent paragraph merging

Planned algorithm for `mergeBlocks { kind, first, second }`:

1. Resolve both addresses; both must be `paragraph` blocks in the same parent, and `second` must be the immediate next
   sibling of `first`. Non-adjacency or a different parent refuses with the accepted structural refusal code
   (`transaction.positionInvalid` for a foreign address, `transaction.commandUnsupported` for an unsupported kind);
   naming the same paragraph twice refuses `selection.selectionInvalid` per the coverage matrix.
2. Prove metadata compatibility before any mutation (§9). Incompatible metadata refuses atomically.
3. Charge the origin occurrences of both paragraphs, the concatenated inline-item range, and the address corrections
   for every sibling after `second`.
4. Execute: `first` keeps its identity and its inline items; `second`'s inline items are appended by reference; `second`
   is removed from the parent. No new paragraph object is created.
5. Adjacent text runs at the join are merged only when the accepted equivalence rule says they are equivalent and both
   are unprotected; otherwise the boundary is preserved as a barrier.

---

## 5. Original and new paragraph identity

- `splitBlock`: the head keeps the origin paragraph's authored identity; the tail takes the caller-supplied `newId`.
  No identity is ever generated by the engine (AD-07).
- `mergeBlocks`: the survivor is `first`; `second`'s identity is retired. No new identity is created.
- Identities are validated through the accepted authored-identity rules; the engine never invents inline or block
  identities (§6).

---

## 6. Explicit new-ID validation

`newId` is required, non-empty, and validated before any working-copy acquisition:

- Missing or empty `newId` → `transaction.invalid` with `transaction.identityInvalid` (coverage matrix).
- An `newId` that collides with an existing authored identity in the document → refuse with the accepted identity
  diagnostic; the plan does not renumber, suffix or namespace-collide automatically.
- `newId` must be a plain authored id string; extension/opaque identity shapes refuse `transaction.invalid`.
- Validation happens during command-shape validation (step 2 of the lifecycle) so a bad identity costs no budget and
  no allocation.

---

## 7. Parent and sibling constraints

- The parent must be a container that canonically accepts paragraph blocks. Paragraphs nested inside a table cell, a
  list item, a blockquote, or a group keep their existing parent; the plan does not reparent.
- Sibling ordering is preserved: the tail is inserted at `index(first) + 1`; merging removes `index(second)`.
- Structural limits are enforced through the accepted inherited constraints (CP03 exact inheritance): block, list and
  table depth allowances are checked individually for the new paragraph, and the result node allowance is charged for
  every newly created block. Widening is not permitted.
- Where a split would place a paragraph in a parent that canonically forbids it, the plan refuses rather than
  restructuring (§18 records whether any such parent exists beyond the coverage matrix).

---

## 8. Inbound reference safety

References are the accepted read-only integrity layer. The plan does not rewrite references.

- Every reference whose `target` addresses the split or merged paragraph must keep resolving after the mutation. The
  plan therefore requires an explicit reference-safety pass during planning: enumerate inbound references to the
  affected block address and prove each still resolves to the same authored identity, or refuse.
- A reference into the *tail* half of a split cannot be re-pointed without inventing rewriting policy; the plan
  refuses such references until the architect authorizes a rewriting rule (§18).
- A reference to `second` in a merge targets a retired identity; the plan refuses rather than silently redirecting to
  `first` (§18).
- Reference integrity is additionally re-proved by the canonical validation pass, which is the backstop: a broken
  reference produces an error diagnostic and the transaction refuses.

---

## 9. Protected inline content

Reuse the existing exported predicates — no duplicated policy:

- `protectedTextRun(item)` (carries `x`/`unknown`, or a mark set that is not semantically safe).
- `markSetSemanticallySafe(marks)` (unknown mark kinds, `ext:` names, malformed extension names, color+highlight pairs).
- `carriersPresent(item)` for block-level and inline extension carriers.

Rules:

- A protected inline item may be **moved by reference** (split and merge never modify inline items, so this is safe by
  construction) but may never be split, merged, removed, or have its marks propagated.
- A straddled protected text run refuses the mutation (`transaction.resultInvalid`, matching the CP01 policy).
- Mark inheritance for a newly created tail paragraph copies no marks at all: paragraph-level formatting is not an
  inline mark set, so there is nothing to propagate. Inline marks travel only with their own items.
- Structural and future mark primitives share these predicates (§2 states the module layout that makes this reusable).

---

## 10. Paragraph metadata compatibility

Paragraph blocks carry format, indent, spacing, style, list, comment and extension carriers. Merging requires
compatibility:

- Compatible means every applicable metadata field is equal (deep structural equality of the canonical records) or
  absent on both sides.
- Any differing field refuses; the plan does not merge with a precedence rule, does not drop either side's metadata,
  and does not create a merged compromise record.
- Any side carrying `x`/`unknown` carriers or extension carriers refuses regardless of equality (the CP01 rule: equal
  unknown payloads do not establish safe merge semantics).
- Splitting preserves the head's metadata on the head and gives the tail an independent metadata record: the tail
  copies the head's paragraph metadata only for fields the accepted model treats as block-level and non-authored
  (format, indent, spacing, style references). §18 asks the architect to confirm that copy set, because copying a
  `list` or `comment` record onto a second paragraph changes numbering and comment attachment semantics. Until that
  answer arrives, the conservative plan refuses a split of any paragraph carrying `list`, `comment`, or extension
  carriers, and copies only format/indent/spacing/style.

---

## 11. Zero-length occurrence preservation

The CP04 invariant carries over unchanged: the count of zero-length text runs in the affected window is preserved,
and zero-length occurrences act as normalization barriers. Splitting at an offset that lands beside a tolerated empty
run keeps that run on the side the accepted ordering rules place it, never removes it, and never creates a new empty
run. A merge whose join would place two empty runs adjacent keeps both (no dedup). The invariant is asserted
before publication, as in CP04.

---

## 12. Grapheme-safe split boundaries

- Offsets are container-relative Unicode code points, matching the text primitives.
- Endpoint validation reuses the grapheme segmentation already owned by the selection layer and the
  `selection.cursorNotCaret` refusal; no new diagnostic code (WE-M1.4.2-R1 answer B).
- A split offset inside an atomic inline occurrence (image, link occurrence, resource) is not a code-point offset in
  that item's space; the plan treats the paragraph's logical length as the sum of text-run code points plus one logical
  unit per atomic occurrence, exactly as the accepted position contract does, and refuses an offset that lands inside
  an unsupported atomic kind rather than guessing a boundary.

---

## 13. Structural address correction

- Every block whose address changes gets an `AddressCorrection { origin, result }` pair, per the mapping contract §6.
- Splitting corrects the addresses of every sibling after the head (and their descendants' address prefixes) inside the
  same parent chain; merging corrects the same set in the opposite direction.
- Corrections are engine-owned frozen addresses (M14.1-F03 deep ownership already applies).
- The count of corrections is charged against `maxAddressCorrections` during planning; text commands keep charging
  zero, so existing budget tests are unaffected. A structural command that would exceed the allowance refuses before
  allocation, and the refusal is atomic.
- `mapPosition` and `mapSelection` currently answer `mappingForeign` for an unknown step kind; the structural step
  kinds are added to the replay switch in `mapping.ts` alongside the existing insertion/deletion/replacement rules.

---

## 14. Position and selection mapping

The mapping contract §6 tables are the authority and are implemented as written:

- `splitBlock` at P in Q, tail R: `Q, offset < P` → unchanged; `Q, offset > P` → `R, offset − P`; `offset = P` with
  affinity `upstream` → end of Q; affinity `downstream` → start of R; other containers keep their logical offsets and
  receive corrected addresses.
- `mergeBlocks` of Q and R into Q (L = Q's pre-merge logical length): `Q` unchanged; `R, offset` → `Q, offset + L`;
  other containers unchanged with corrected addresses.
- Selections map their endpoints independently (non-collapsed) or as one caret with focus affinity (collapsed), per
  mapping contract §7; endpoint roles are preserved.
- A selection whose endpoints end up in different containers after a split is a cross-container selection in the
  result; the plan does not silently accept or reject it — §18 asks the architect whether such a mapped selection is
  published as-is or refused, since the accepted selection contract forbids cross-container selections in commands but
  is silent about mapped results.

---

## 15. Resource accounting

Charged during planning, before allocation, using the existing allowances:

| Allowance | Structural charge |
|---|---|
| `maxAffectedOccurrences` | origin inline items in both ranges plus newly created occurrences (tail paragraph, reconstructed runs) |
| `maxStructuralChanges` | one per created or removed block (already charged by existing structural planning) |
| `maxResultNodes` | origin node count plus newly created blocks, charged against the inherited allowance |
| `maxAddressCorrections` | one per corrected block address |
| `maxMappingSteps` | one step per executed command (unchanged) |
| depth allowances | the new paragraph's depth against each inherited individual allowance (CP03) |

No allowance is widened; transaction options may only narrow (CP03 rule).

---

## 16. Canonical validation and failure atomicity

The result working copy goes through the accepted canonical validation and snapshot construction path with the
inherited model, wire and diagnostic allowances (CP01 and CP03). Nothing publishes before that pass succeeds:

- No result snapshot, no mapping, no partial tree on any refusal.
- Origin snapshot identity is unchanged on every refusal path (already proven for text mutations; the structural
  primitives must not acquire a working copy before a predictable budget refusal).
- Warning safety: the CP04 approach extends to structural mutation. The plan proves the invariant at source level —
  structural mutation never creates a text run, never copies a mark set, and never modifies an inline item — so no
  warning-bearing occurrence can be duplicated or partitioned. The zero-length occurrence invariant is asserted
  before publication. If the architect finds a structural path that does copy marks or runs, the CP04 warning
  comparison through the canonical validation path becomes mandatory instead.

---

## 17. Integration points

1. `src/transactions/types.ts`: the structural command interfaces already exist in the closed vocabulary; no new
   public signature changes.
2. `src/transactions/execution.ts`: one new step for structural commands beside the text-mutation step, reusing the
   same planning/charge/execute/validation sequence.
3. `src/transactions/mapping.ts`: new structural step kinds plus the replay rules of §14.
4. `src/transactions/structuralMutation.ts` (new): planning, accounting and execution helpers.
5. `src/transactions/index.ts` and `src/transactions/capture.ts`: unchanged public surface.

---

## 18. Open questions for the architect

These are reported, not answered. Implementation must not proceed on an assumption for any of them:

1. **Empty-paragraph outcome.** Is a split at offset 0 or at the container end (producing an empty paragraph)
   authorized, or must it refuse? The pinned validator accepts empty paragraphs, but the coverage matrix does not state
   the boundary rule.
2. **Tail metadata copy set.** Which paragraph metadata fields may the tail of a split carry, given that copying `list`
   or `comment` records changes numbering and comment-attachment semantics? The conservative default in §10 refuses
   splits of paragraphs carrying those records.
3. **Reference rewriting.** Are inbound references into the tail half of a split, or to the retired block of a merge,
   ever rewritable, or always refused? §8 assumes refusal.
4. **Mapped cross-container selections.** §14: publish or refuse a selection whose mapped endpoints land in different
   containers?
5. **Split inside an unsupported atomic occurrence.** §12 assumes refusal; confirm the diagnostic code.
6. **Sibling correction cost.** Is a full sibling-chain address correction set acceptable for a deep document, or does
   the architect want a bounded representation for the common case (single-parent insertion)?
7. **Structural merge of runs at the join.** §4 keeps the M14.2-F02 barrier rule; confirm that no structural
   normalization is authorized at the join.

---

## 19. Planned verification (not yet executed)

Planned permanent suites, to be added when implementation is authorized:

- `tests/m14-3-split-block.test.ts` — splitting inside runs, at boundaries, at start/end, around empty runs, around
  protected runs, identity of head and tail, explicit `newId` validation and collisions.
- `tests/m14-3-merge-blocks.test.ts` — adjacency, same-parent requirement, metadata compatibility and refusal, identity
  of the survivor, same-paragraph-twice refusal.
- `tests/m14-3-structural-address-correction.test.ts` — correction pairs, ownership, allowance charging and refusal.
- `tests/m14-3-structural-mapping.test.ts` — §6 replay tables for positions and selections, including affinity
  boundaries and collapsed selections.
- `tests/m14-3-reference-safety.test.ts` — inbound reference refusal and canonical backstop.
- `tests/m14-3-structural-atomicity.test.ts` — failure atomicity on every refusal path, origin identity preserved.

Verification pipeline unchanged from CP0: strict type-check, full TypeScript suite, 53 upstream fixtures plus
provenance, canonical byte stability, production build and asset publication, Playwright, live Blazor interop, .NET
build and 122 tests, Linux CI.
