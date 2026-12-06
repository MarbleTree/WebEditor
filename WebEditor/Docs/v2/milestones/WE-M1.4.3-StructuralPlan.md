# WE-M1.4.3 — Structural Mutation Implementation Plan

**Status:** **Architecturally accepted and authorized for implementation** (WE-M1.4.3 directive, 2026-12-06). The
directive's amendments supersede any conflicting statement in this plan; §20 records the amendments as applied, §21
records the implemented coverage, §22 records the WE-M1.4.3-R1 corrective amendments (F01–F03) and §23 the WE-M1.4.3-R1
architectural closure amendments (CP01–CP03). WE-M1.4.4 and every later checkpoint remains unauthorized pending architectural
acceptance of WE-M1.4.3 and of its R1 closure.

**Prepared from:** WE-M1.4 directive revision 2.0 (AD-07), the pinned WE-M1.4.2-R1 implementation baseline
`6be9da4ab24a58e35970a4cfdb5b5e7fdc27d907`, and the accepted contracts (transaction contract, command coverage,
position-mapping contract §6, position and selection contract, ADR-011).

**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.

**Repository baseline for implementation:** `6ab300d5aec7822bc5a03a12bf90466d90bed0a6` (the WE-M1.4.3-CP0 acceptance
head). **Accepted CP0 implementation:** `033214db9a03068b652603d1b350ebcf6a715481`. **Pinned upstream:**
`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.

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
  unit per atomic occurrence, exactly as the accepted position contract does. Because an atomic occurrence occupies
  exactly one logical unit, there is no representable integer logical position inside it — the offset space steps from
  the unit before the occurrence to the unit after it — so no split can request an interior position and no boundary
  has to be guessed. An offset outside the paragraph's logical space uses the existing position-validation diagnostics.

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
| `maxAffectedOccurrences` | every origin inline occurrence the command reads, plus every occurrence it creates: the reconstructed straddling run **and the created tail paragraph record** (R1 F03 closes the omission, so the table and the implementation agree) |
| `maxStructuralChanges` | one per created or removed block (unchanged) |
| `maxResultNodes` | the accepted canonical walk of the result, predicted before the result structures are allocated: origin walk count plus the created paragraph record, the reconstructed run **and every mark that run carries** (the accepted walk counts marks), charged against the inherited allowance |
| `maxAddressCorrections` | one per corrected ID-bearing address, enumerated by the remaining-budget-aware bounded walk introduced by R1 F02 |
| `maxMappingSteps` | one step per executed command (unchanged) |
| depth allowances | the new paragraph's depth against each inherited individual allowance (CP03) |

No allowance is widened; transaction options may only narrow (CP03 rule). Predictable result-node growth is refused in preflight before the corresponding result structures exist; the final canonical validation stays mandatory and remains the backstop at the exact allowance.

---

## 16. Canonical validation and failure atomicity

The result working copy goes through the accepted canonical validation and snapshot construction path with the
inherited model, wire and diagnostic allowances (CP01 and CP03). Nothing publishes before that pass succeeds:

- No result snapshot, no mapping, no partial tree on any refusal.
- Origin snapshot identity is unchanged on every refusal path (already proven for text mutations; the structural
  primitives must not acquire a working copy before a predictable budget refusal).
- **Warning safety (corrected per AD-S04).** The statement above that structural mutation "never creates a text run,
  never copies a mark set, and never modifies an inline item" is **contradictory** and was corrected before
  implementation: splitting **does** reconstruct the ordinary text run that straddles the split boundary, and merging
  **does** copy whole inline occurrences (each carrying its own mark set) into the surviving paragraph. The implemented
  invariant is therefore the narrower one that actually holds: **structural mutation never partitions, duplicates or
  drops a protected or warning-bearing occurrence.** Every run that would be cut at the boundary is first tested with
  the accepted CP0 predicates `markSetSemanticallySafe()` and `protectedTextRun()`; a protected run straddling the
  boundary refuses with `transaction.resultInvalid` before any working copy is acquired, so the run is either moved
  whole (into the head or the tail) or the operation refuses. Reconstructed straddle runs carry a **copy** of the
  origin run's mark set only in the semantically-safe case, which cannot introduce a tolerated canonical violation.
  Paragraph `format` and `layout` records are copied only after the pinned validator's `formatFindings` and
  `blockLayoutFindings` checks have been confirmed to emit **only** `SEVERITY_ERROR` diagnostics, so copying an
  understood paragraph record cannot introduce or worsen a tolerated warning. Zero-length occurrences are preserved
  whole under AD-S01 and are never duplicated or removed. Diagnostic truncation is never used to establish warning
  safety: the origin's own diagnostic allowance is inherited (CP01/CP03) and final canonical validation of the result
  remains mandatory, so any new violation is reported as an error that refuses publication. A source-level invariant
  with permanent regression evidence is the accepted form; no general warning-tracking subsystem was introduced.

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

## 18. Open questions for the architect — now answered

The WE-M1.4.3 directive answers every question below. The answers are recorded here as the implemented policy; the
original wording is retained so the resolution is traceable.

1. **Empty-paragraph outcome — authorized (Q1).** Splitting at the start, middle and end of a paragraph is authorized,
   as is splitting an empty paragraph into two empty paragraphs. The original paragraph retains its authored identity
   and the tail receives the explicitly supplied `newId`. No empty text run is created to represent an empty paragraph:
   an empty paragraph's inline collection stays empty.
2. **Tail metadata copy set — field-by-field matrix from the pinned canonical BlockModel (Q2).** Understood paragraph
   formatting (`format`, `layout`) and style references (`styleId`) are copied to the tail. Authored identity, list/numbering
   attachments, comment/annotation attachments and unknown extension metadata are **never** copied through a generic clone.
   Splitting a paragraph carrying an unsupported semantic attachment refuses. For merging, understood paragraph metadata
   must be equivalent; equality of unsupported semantic attachments does **not** establish safe merging, and no metadata
   precedence or conflict-resolution rule was invented.
3. **Reference rewriting — never authorized (Q3).** No reference rewriting or relocation is authorized. References to the
   original retained identity are preserved where their semantics remain valid. Removal of a paragraph identity with inbound
   references refuses, and any operation that would require reference relocation or rewriting refuses. The pinned reference
   target vocabulary was verified against the actual contract (§8.1 records the finding): the reference index is registry-keyed
   (namespaces `styles`, `numbering`, `numberingInstances`, `resources`) and edges are keyed by **source** node address, so
   there is no representation of an inbound reference to a document node and no text-range references exist. The ambiguity is
   documented rather than resolved by inventing a text-range reference form.
4. **Mapped cross-container selections — published (Q4).** A valid mapped cross-container selection is published; endpoint
   roles, direction and affinity follow the accepted mapping contract. Cross-container selection **representation** is distinct
   from cross-container **mutation** authorization, and a valid mapped selection is never collapsed or refused merely because a
   text mutation cannot currently consume it.
5. **Split inside an unsupported atomic occurrence — refused, code confirmed (Q5).** Atomic inline occurrences occupy one
   logical unit, so there is no representable integer logical position inside one. Splitting at a valid boundary before or after
   an explicitly supported atomic occurrence is authorized and preserves each occurrence whole. Malformed or out-of-range offsets
   use the existing position-validation diagnostics; interior-grapheme text positions use `selection.cursorNotCaret`. Relocation of
   opaque or unsupported inline content whose contextual semantics are not established refuses. §21 records the actual supported-kind
   coverage.
6. **Sibling correction cost — full explicit correction set authorized (Q6).** Bounded address corrections are authorized for
   this checkpoint. Every materialized correction, including required descendant corrections, is charged. Preflight enumeration
   and budget checks run **before** allocating correction records, all affected structural addresses are corrected while logical
   offsets are preserved, and allowance exhaustion refuses atomically. Compact prefix transformations may be recorded as a future
   optimization but are not required now (§13.1 records it as deferred).
7. **Structural merge of runs at the join — no normalization authorized (Q7).** Adjacent text runs are never coalesced during
   structural mutation. Merging concatenates the supported inline collections in logical order without normalizing; splitting
   reconstructs only the ordinary text run that straddles the boundary. Existing run boundaries and zero-length barriers are preserved.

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

---

## 20. Amendments applied by the WE-M1.4.3 directive

| ID | Amendment as implemented |
|---|---|
| AD-S01 | **Zero-length occurrence ownership.** For a split at logical offset `P`: empty occurrences before `P` remain in the head; empty occurrences exactly at `P` move to the tail; empty occurrences after `P` move to the tail. The partition is independent of affinity. Relative occurrence ordering and complete metadata are preserved, and tolerated empty occurrences are never duplicated or removed. **Ownership and relocation are distinct questions:** an empty occurrence that stays in the head is never relocated, while an empty occurrence that moves to the tail is relocated into a different paragraph exactly like a non-empty one and therefore stays subject to the approved positive relocation policy — a zero-length `text`, `lineBreak` or `tab` barrier passes it, and a zero-length occurrence of an unauthorized kind refuses like any other moved occurrence. |
| AD-S02 | **Grapheme validity after merging.** A merge can create a grapheme cluster across the former paragraph boundary. The mapped logical offset is preserved, caret validity is recomputed against the result snapshot, and no mapped position is implicitly normalized or snapped. Callers use the existing explicit normalization API. Permanent tests cover combining characters and other Unicode boundary cases at the join. |
| AD-S03 | **Complete resource accounting.** All applicable origin and newly created occurrences are accounted for: reconstructed text runs, copied supported formatting records, mark records, structural corrections and all applicable canonical nodes. Result-node growth is not derived from the number of created paragraphs alone; the accepted `createSnapshot` walk bound enforces `maxResultNodes`. The structural plan's resource table (§15) is reconciled with the implementation in §21. Engine-controlled enumeration and allocation stay bounded, exact inherited model/wire/diagnostic constraints are retained, and final canonical validation remains mandatory. |
| AD-S04 | **Warning safety.** The contradictory statement in §16 is corrected (see the corrected bullet). Structural splitting can create reconstructed text runs and copy safe mark sets, so the accepted predicates `markSetSemanticallySafe()` and `protectedTextRun()` are reused; protected or warning-bearing content is never partitioned or duplicated. Paragraph formatting copies were verified unable to introduce or worsen a tolerated canonical violation. Zero-length occurrences are preserved. Diagnostic truncation never establishes false warning safety. |
| Vocabulary | The exported validator mark vocabulary `KNOWN_MARK_TYPES` is now runtime-immutable (`Object.freeze`), so the transaction layer's safety predicate cannot be silently mutated at runtime. |
| Helpers | Obsolete private helpers were removed where appropriate without expanding the public engine API; the public surface stays `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`. |

## 21. Implemented coverage record

1. **Module:** `src/transactions/structuralMutation.ts` (new, narrowly scoped). Dispatched from `execution.ts` beside the
   text-mutation step; structural step records and address corrections are published through `mapping.ts`. No parallel editable
   document model, no intermediate snapshot publication, no multi-command execution.
2. **Supported parents for split:** paragraphs whose parent is the document root, a `section`, a `group`, a `listItem`, or a
   table cell — i.e. every canonically valid paragraph position. The tail is inserted immediately after the origin under the
   same parent with no reparenting or restructuring. Structural path lengths are never assumed (the section step is included).
3. **Supported paragraph metadata copied to the tail:** `format`, `layout` and `styleId` (deep-copied for understood plain
   values). Refused paragraph attachments: `list`, `comment`, `annotation`, any `ext:` extension carrier on the block, and any
   unknown block-level extension bag. A paragraph can never canonically carry `format.numbering` (`validation.numberingFieldMisplaced`),
   so numbering attachment is refused at the block `list` record level.
4. **Supported inline kinds relocated whole (superseded by R1 F01, see §22):** the positive authorization is `text`,
    `lineBreak` and `tab` only, and only when the item carries no carrier bag and no mark set that is opaque, unknown or
    semantically unsafe. Every other canonically accepted kind is preserved but refused for relocation: `image` (the pinned
    validator requires a non-empty `image.resourceId`, so every accepted image carries a paragraph-level reference edge and
    its contextual semantics are not established), `noteRef` (deferred), `field`, `bookmark`, `symbol`, `math`,
    `contentControl` (reserved), `opaque`, `ext:`-prefixed, unknown non-extension kinds, and any known kind carrying an
    unknown or extension carrier. Protected text runs are never relocated whole under the documented policy.
5. **Reference vocabulary finding (ambiguity reported, not invented):** the pinned contract's reference index is registry-keyed
   only, edges are keyed by source node address, no edge targets a document node, and no text-range reference exists. Therefore
   "inbound references to a paragraph identity" has no representation in the pinned contract. The implemented refusal covers the
   representable case — block-level `styleId` edges of the retired paragraph — and the limitation is recorded in
   `WE-TECHNICAL-DEBT.md` rather than resolved by inventing a reference form.
6. **Deferred optimization:** compact prefix transformations for sibling-chain corrections (Q6 note) remain a future optimization;
    full explicit correction enumeration with preflight budget pricing is implemented (TD-52 is retained).

---

## 22. WE-M1.4.3-R1 corrective amendments (F01–F03)

The architect approved the core architecture and requested a focused corrective patch. Each amendment below is the
implemented correction; `WE-M1.4.3-R1-Completion.md` records the root cause and the regression evidence.

| ID | Correction as implemented |
|---|---|
| F01 | **Explicit whole-occurrence relocation authorization.** The negative filter (`refuse opaque and ext:` only) is replaced by a positive authorization derived from the pinned canonical model and validator: only `text`, `lineBreak` and `tab` may be relocated whole, and only with an established semantic safety (no carrier bag, no opaque or unknown mark carrier, no unsafe mark set). Canonical acceptance is never treated as relocation safety. The check runs during planning, before the corresponding result collections are materialized, for both the split tail and the merge concatenation. No extension-specific semantic policy was introduced and the accepted CP0 predicates are reused rather than duplicated. |
| F02 | **Remaining-budget-aware bounded enumeration.** `idBearingSubtreeCount` (recursive, unbounded) is replaced by an iterative `idBearingSubtreeCountWithin(value, kind, remaining)` that stops as soon as the next occurrence would exceed the allowance, allocates no path or correction record during preflight, and keeps the deterministic traversal order and the accepted correction representation on success. The refusal reason reports the visited count, which is exactly allowance + 1, giving instrumented evidence that enumeration terminated at the allowance rather than merely being fast. TD-52 stays open for a compact mapping representation. |
| F03 | **Complete resource accounting.** The affected-occurrence charge now includes the created tail paragraph record, matching §15. Result-node growth is predicted completely (created paragraph + reconstructed run + the marks that run carries) and checked before the corresponding result structures are allocated, using the accepted canonical node-accounting rules; no divergent counting definition was introduced and no allowance was redefined. Final canonical validation remains mandatory and still owns the exact-allowance boundary. |
| Nonblocking | (a) There is no representable integer logical offset strictly inside a one-unit atomic occurrence; malformed or out-of-range offsets are invalid offset shape and are reported with the existing position-validation diagnostics, whereas an interior-grapheme position inside a multi-unit text run is a well-formed offset reported with `selection.cursorNotCaret`. (b) The approved reference model is registry-scoped; TD-51 stays open. (c) The structural mapping replay implemented here is approved for **single-command transactions only**; ordered composition of structural transformations and address corrections is WE-M1.4.5's work and is not implemented. (d) The no-normalization policy is retained unchanged. |

## 23. WE-M1.4.3-R1 architectural closure amendments (CP01–CP03)

The architect accepted F01 and requested three localized closure corrections. Each row below is the implemented contract;
`WE-M1.4.3-R1-Completion.md` §10 maps them to the exit gate. Nothing here expands relocation coverage: F01's positive
authorization, its refusal classes and its coverage are unchanged.

| ID | Closure contract as implemented |
|---|---|
| CP01 | **Truly bounded address enumeration.** The F02 row's traversal mechanism is superseded: the scan walks with collection-index cursor frames (`{value, kind, entered, containerIndex, cursor}`) and advances one child at a time through `nextIdBearingChild`, so a child collection is never pushed onto the traversal stack in bulk. Four work figures are instrumented alongside the processed occurrence count — child entries inspected, traversal frames created, peak pending traversal frames, and correction records materialised — and all five are reported in the refusal reason, so the bound is observable at runtime. Measured peak pending frames are 1 for a 2,000-paragraph sibling run and 2–4 for a 200-row × 3-cell table subtree, with 0 correction records on every refusal. Deterministic successful correction ordering, the accepted correction representation, and the absence of structural paths and correction records during preflight are all preserved. TD-52 stays open; no compact prefix corrections were implemented. |
| CP02 | **Final affected-occurrence accounting.** Split charges `content.length + createdRuns + 2` and merge charges `firstBlock.content.length + secondBlock.content.length + 2`; the two extra occurrences are the retained original paragraph plus the created tail (split) or retired second paragraph (merge). The separate structural-change allowance is retained, and the two dimensions measure different resources and may overlap — an origin paragraph occurrence is charged in the occurrence dimension and its structural change in the change dimension. The affected-occurrence allowance is checked before full relocation scans: split takes an early lower bound (`content.length + 2`) before any content scan and applies the exact charge once the straddling-run condition is established. Measured charges: empty split 2, one-run split 5, three-run boundary split 5, merge of two empty paragraphs 2, merge of two single-run paragraphs 4. |
| CP03 | **Exact result-node prediction in the canonical gate's domain.** The prediction counts with the same helper the binding gate uses: `checkModelShape` in `src/validation/model-shape.ts` is refactored into an internal `runShapeGate` plus an exported `countShapeNodes(value, kind, limits)`, and the prediction calls that helper rather than defining its own node arithmetic. `origin.structuralNodeCount()` is **not** used for the prediction — its `walkStructure` domain omits `meta`, `settings`, the styles catalog, `format`, `layout`, `indent`, `spacing`, length/colour value records and registry entries, all of which the gate counts. The prediction counts under an unbounded node allowance because the gate caps its own tally at `maxNodes`, which would otherwise hide a requirement above the allowance. Measured gate-domain requirements are 7 / 9 / 10 / 6 / 9 / 21 for the six probed shapes against `structuralNodeCount()` differences of 5 / 6 / 8 / 6 / 6 / 6; format, layout and registry subtrees count 6 / 3 / 3 gate nodes and 0 / 0 / 1 walk nodes. Final canonical validation remains the authoritative backstop, and the upstream canonical validator is unchanged. |
| Cost note | CP03's prediction walks the origin in the gate's domain, so that preflight step is O(origin model nodes) rather than O(allowance). An exact prediction cannot be cheaper than counting what the gate counts. The consequence is measured in the performance baseline §16.7, where the wide shape's applying split on the same node version moves from 162.7388 to 189.1382 ms/op. |
