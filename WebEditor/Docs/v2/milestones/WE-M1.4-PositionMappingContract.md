# WE-M1.4 — Position and selection mapping contract

**Status:** contract authorized and mapping representation, ownership and identity mapping delivered at WE-M1.4.1;
step replay for the insertion, deletion and replacement rules (§3–§5) is implemented at WE-M1.4.2; **structural replay
(§6) is implemented at WE-M1.4.3**; **mark replay (§17) is implemented at WE-M1.4.4** as a coordinate identity; **ordered
composition of steps (§8) is implemented at WE-M1.4.5 (see §19), which resolves TD-55, and hardened at WE-M1.4.5-R1
(see §20: stage-local rebound, stage-relative internal replay records, occurrence-provenance corrections); **WE-M1.4.6
verifies the whole origin-to-result lifecycle end to end and fixes the published correction ordering to the canonical
traversal order this contract defines (see §22)**
**Corrective amendments:** applied at WE-M1.4.1-R1 (§2 deep ownership, §7 collapsed normalization, §10 change metadata)
and at WE-M1.4.3-R1 (§16: single-command structural replay scope, atomic-occurrence offset statement), and at
WE-M1.4.5-R1 (§19 rebound and ownership rows corrected, §20 added)
**Date:** 2026-12-08 (WE-M1.4.6 mapping integration and ordering reconciliation; WE-M1.4.5-R1 mapping hardening and the
WE-M1.4.5 ordered composition it delivered; WE-M1.4.4 mark replay; WE-M1.4.3 structural replay 2026-12-06; WE-M1.4.2 step
replay 2026-12-05; WE-M1.4.1-R1 amendments 2026-12-04)
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. This document amends `milestones/WE-M1.3-PositionAndSelectionContract.md`
§9; the amendments are recorded there too. See `adr/ADR-011-TransactionsAndPositionMapping.md` AD-03/AD-04/AD-05.

## 1. Entry points

```ts
mapPosition(mapping: unknown, position: unknown, options: unknown): MappedPositionResult
mapSelection(mapping: unknown, selection: unknown, options: unknown): MappedSelectionResult

interface MappedPositionResult  { status; position; context; changed; diagnostics; truncated }
interface MappedSelectionResult { status; selection; direction; collapsed; anchorChanged; focusChanged; diagnostics; truncated }
```

Statuses: `ok`, `invalid`, `mismatch` (the existing `snapshot-mismatch`), `refused`, and `unmappable` — the explicit
outcome for a position with no valid destination. An unrelated container is never silently chosen instead.

Options: `mapPosition` accepts `{ affinity }`; `mapSelection` accepts `{ collapse, normalize }`. Unknown keys are refused
with the accepted settings code, never ignored.

## 2. Mapping representation and ownership

A mapping is created only through the module-private `publishMapping` path, which freezes the published record, its steps
and its corrections, records it in a `WeakSet`, and binds its internal state (origin snapshot, result snapshot, steps,
corrections) in a `WeakMap`. `isOwnedMapping` is the runtime proof; a hand-built look-alike refuses with
`transaction.mappingInvalid`.

### Deep ownership (M14.1-F03)

Nothing a caller can reach is ever published inside a mapping. `publishMapping` proves both snapshots with `isOwnedSnapshot`
and throws for an unproven snapshot — it is an internal constructor, not a caller-facing API, and the throw is a
programmer fault inside the engine, not a refusal a caller can trigger. Every address it accepts is copied: the address
record, every structural path step inside it, and the nested array itself. `mapPosition` and `mapSelection` likewise copy
the container address of every position and endpoint they return, so a mapped position never retains a caller-owned
address. Freezing a caller record in place is not accepted as a substitute for copying it: the caller's records stay
writable and unmodified, and mutating them after the fact cannot change what was already mapped.

**Module boundary.** `src/transactions/index.ts` re-exports only `applyTransaction`, `isOwnedMapping`, `mapPosition` and
`mapSelection`. `publishMapping`, `createIdentityMapping`, `applySteps` and the step/correction constructors are internal
to the transaction layer and are imported only by that layer's own tests; they are not part of the engine's public surface
and no caller is expected to build a mapping from them.

```ts
TransactionMapping { kind: 'transaction-mapping', identity, originSnapshotId, resultSnapshotId, steps, addressCorrections }
MappingStepRecord  { kind, container, startOffset, endOffset, removedLength, insertedLength, targetContainer, affinity }
AddressCorrection  { origin: SnapshotAddress, result: SnapshotAddress }
```

`identity` is an opaque per-process token, never derived from a revision, and never serialized into DJSON. Mapping state
is derived editor state: it lives outside canonical serialization.

A mapping binds the **exact** origin and result snapshots. Mapping across unrelated snapshots, arbitrary revision
rebasing and collaborative transformation are out of scope and refuse.

## 3. Insertion of L logical units at offset P

| Origin position | Mapped position |
|---|---|
| offset < P | same container, same offset |
| offset > P | same container, offset + L |
| offset = P, affinity `upstream` | offset P (before the inserted content) |
| offset = P, affinity `downstream` | offset P + L (after the inserted content) |

Affinity is preserved unless an explicit override is supplied, so an insertion at an ambiguous boundary cannot silently
change which side's formatting applies.

## 4. Deletion of the half-open interval [A, B)

| Origin position | Mapped position |
|---|---|
| offset < A | same container, same offset |
| A < offset < B | same container, offset A (collapsed to the deletion boundary) |
| offset = A (either affinity) | offset A |
| offset = B (either affinity) | offset A |
| offset > B | same container, offset − (B − A) |

Both deletion boundaries map to the resulting deletion boundary. Affinity is preserved unless explicitly overridden.

## 5. Replacement as one atomic transformation

Replacement is one transformation, not a deletion followed by an insertion, so no intermediate position is observable.

| Origin position | Mapped position |
|---|---|
| offset < A | same container, same offset |
| offset > B | same container, offset + (L − (B − A)) |
| A ≤ offset ≤ B, affinity `upstream` | offset A (before the replacement content) |
| A ≤ offset ≤ B, affinity `downstream` | offset A + L (after the replacement content) |
| A < offset < B | collapsed to the boundary chosen by affinity, as above |

`L` is the executed logical length of the replacement text. Empty replacement text follows deletion semantics (§4).
An empty replacement range follows insertion semantics (§3). Affinity is preserved unless explicitly overridden.

**Architect answer A (WE-M1.4.2-R1): formally approved.** The rule above is the settled replacement endpoint mapping.
For a nonempty range `[A, B)` with nonempty replacement text of logical length `L`: offsets before `A` are unchanged;
offsets after `B` shift by `L − (B − A)`; and every offset in the **closed** interval `[A, B]` collapses to the side its
own affinity selects — `upstream` → `A`, `downstream` → `A + L`. The two endpoint/affinity combinations that WE-M1.4.2
annotated as gaps are therefore resolved in favour of this rule, and the annotations are removed. General position
mapping stays distinct from post-edit caret placement in the UI, which remains out of scope for this milestone.

## 6. Structural transformations

**`splitBlock` at offset P in paragraph Q, tail becoming paragraph R:**

| Origin position | Mapped position |
|---|---|
| in Q, offset < P | Q, same offset |
| in Q, offset > P | R, offset − P |
| in Q, offset = P, affinity `upstream` | Q at its end (offset P) |
| in Q, offset = P, affinity `downstream` | R at its start (offset 0) |
| in any other container | unchanged logical content position, corrected structural address if the container moved |

**`mergeBlocks` of Q and R into Q** (L = Q's pre-merge logical length):

| Origin position | Mapped position |
|---|---|
| in Q | Q, same logical offset |
| in R | Q, offset + L |
| any other container | unchanged logical content position, corrected structural address |

Unaffected containers retain their logical content positions and receive corrected structural addresses through
`AddressCorrection` pairs, so a reader proves both halves of a correction.

## 7. Selection mapping (AD-05, amending the WE-M1.3 logical-equality requirement)

1. **A logically collapsed selection maps as one caret.** Focus affinity is used by default; the collapse target may be
   explicitly overridden with any of the four documented collapse operations (`anchor`, `focus`, `ordered-start`,
   `ordered-end`). Its mapped anchor and focus remain logically collapsed.
2. **A non-collapsed selection maps its endpoints independently**, keeping endpoint roles (anchor stays anchor, focus
   stays focus). The ordered range and direction are re-derived through the accepted selection contract on the result
   snapshot, so a range that collapses when selected content is removed reports `collapsed: true` and the collapsed
   direction.
3. **Endpoint ordering.** When affinity-sensitive mappings change the ordered ordering of the endpoints, the roles are
   still preserved and the reported `direction` changes; the mapping never swaps anchor and focus.
4. **Caret validity is recomputed, never carried.** The mapped position is re-read against the result snapshot, so
   `context` reports the result's own grapheme boundaries. A position that is not valid in the result snapshot refuses
   with `unmappable` rather than being snapped somewhere else.
5. **Normalization is never silent.** `mapSelection` applies `normalizePosition` to both endpoints only when the caller
   supplies `normalize: true`, and only through the accepted selection contract against the result snapshot. When
   `normalize` is omitted or `false`, the logical mapped position is returned as mapped, with no implicit snapping.
   For a **collapsed** selection the rule is one caret, not two endpoints (M14.1-F04): the collapsed selection is mapped
   as a single caret, that caret is normalized against the result snapshot when `normalize: true`, the normalized value
   is used for **both** anchor and focus, and direction and `collapsed` are recomputed from those endpoints, so a caret
   inside a grapheme cluster lands on a boundary in the result snapshot while the selection stays logically collapsed.
6. **Budgets.** Mapping over a selection's fragments respects the existing resource limits and reports truncation
   rather than expanding without bound.

## 8. Composition

Mapping composes the effects of sequential commands: one `MappingStepRecord` per executed command, in execution order,
replayed over the origin position. A position is never mapped by comparing an origin document with a result document.

## 9. WE-M1.4.1 implementation status

`publishMapping`, `createIdentityMapping`, `isOwnedMapping`, `mapPosition` and `mapSelection` are complete, and every
ownership, option-proof, foreign-snapshot, recomputed-caret-validity, collapse and normalization rule above is exercised
by `tests/m14-1-mapping-contract.test.ts`. `applyTransaction` published only identity mappings at WE-M1.4.1, so
`applySteps` returned the same position for an empty step list and refused `unmappable` for a step list it could not yet
replay — no destination was guessed. At WE-M1.4.2 the replay rules in §3–§5 are implemented and exercised; §6 structural
replay still refuses `unmappable`. A step kind the replay does not know answers `unmappable` with `mappingForeign`,
never a guessed destination.

## 10. Change metadata

`changed`, `anchorChanged` and `focusChanged` are **full-position comparisons**, not logical-location comparisons and not
"the offset moved": a position counts as changed when its container address (snapshot identity plus structural path),
its offset **or** its affinity differ between the mapped input and the mapped output. The comparison is taken after any
explicit normalization has been applied, so an affinity override alone, or a normalization that snaps a caret to a
boundary, reports `changed: true`. A mapping that preserves offset and path but resolves a different affinity reports
`changed: true` because the position the caller holds is not the position the result carries.

| Field | Definition |
|---|---|
| `changed` | the mapped position differs from the supplied position in path, offset or affinity (collapsed selections compare the caret) |
| `anchorChanged` | the mapped anchor differs from the supplied anchor under the same comparison |
| `focusChanged` | the mapped focus differs from the supplied focus under the same comparison |

`direction` and `collapsed` are always re-derived from the mapped endpoints through the accepted selection contract, never
inherited from the supplied selection.

## 11. WE-M1.4.1-R1 corrective amendments

| Finding | Contract change | Regression suite |
|---|---|---|
| M14.1-F03 deep ownership | mapped positions, selections, published steps and corrections hold engine-owned frozen addresses and path copies (§2) | `tests/m14-1-r1-deep-ownership.test.ts` |
| M14.1-F04 selection normalization | the collapsed branch normalizes one caret against the result snapshot when `normalize` is explicitly true, keeps both endpoints equal, and recomputes direction, collapse and change metadata (§7, §10) | `tests/m14-1-r1-selection-normalization.test.ts` |
| M14.1-F07 single-capture normalization (corrective follow-up) | `mapPosition` and `mapSelection` capture their option record and their endpoint positions **once**, so the proved option/endpoint values are the consumed ones; every mapped address comes from `normalizeAddress`, which proves and copies a candidate address from a single capture, so a Proxy over the address record or its path array answers the typed address refusal instead of escaping; a faulting option read refuses `settings.invalid` and a faulting endpoint read refuses the position code (§2) | `tests/m14-1-r1-caller-capture.test.ts` |

## 12. WE-M1.4.2 implementation status

| Rule | Status at WE-M1.4.2 |
|---|---|
| §3 insertion replay | implemented; `L` is the executed logical length of the inserted text, never the requested length of a command that failed |
| §4 deletion replay | implemented for the half-open interval `[A, B)` produced by the accepted selection contract |
| §5 replacement replay | implemented as one atomic step; no intermediate deletion state is published |
| §6 structural replay | not implemented; an unknown step kind answers `unmappable` / `mappingForeign` |
| §7 selection mapping | unchanged; anchor/focus roles preserved for non-collapsed selections, collapsed selections map as one caret |
| §8 composition | not implemented; multi-command execution is deferred to WE-M1.4.5 |

Mapping is derived from executed mutations only, never inferred by comparing snapshots. Mapped addresses are rebound to
the result snapshot, result grapheme boundaries are recomputed against the result, caret normalization is applied only
when explicitly requested, and every published record remains an engine-owned frozen copy. Regression suites:
`tests/m14-2-position-mapping.test.ts` (30 tests) and the mapping assertions inside the insertion, deletion and
replacement suites.

## 13. WE-M1.4.2-R1 corrective amendments

| Item | Contract change | Regression suite |
|---|---|---|
| Answer A — replacement endpoints | §5 states the approved closed-interval rule with no reported gaps; `applySteps` already implements it, so no implementation change was required | `tests/m14-2-position-mapping.test.ts`, `tests/m14-2-text-replacement.test.ts` |
| Answer B — interior-grapheme refusal | interior-grapheme endpoints continue to reuse `selection.cursorNotCaret`; no new diagnostic code is introduced | `tests/m14-2-unicode-text-mutation.test.ts` |
| Answer D — collapsed-selection inheritance | formatting inheritance for a logically collapsed selection resolves from the **original focus position and its affinity**; a non-collapsed selection keeps the original ordered start and its affinity. Inheritance is resolved before content is deleted or modified. This governs inherited marks only and does not alter the mapped endpoint rule in §5 | `tests/m14-2-r1-metadata-preservation.test.ts` |
| M14.2-F03 empty edits | a logically empty edit that has passed ownership, command-shape, target and endpoint preconditions answers `no-change` with the exact origin snapshot identity and an identity mapping, before any working-copy acquisition or text-run normalization; mapped positions are therefore unchanged by construction | `tests/m14-2-r1-empty-edits.test.ts` |

## 14. WE-M1.4.2-R1 closure amendments

The endpoint rules in §3, §4 and §5 are unchanged; the closure patch adds a precondition on the empty-edit row above and
records that no mapping rule changed.

| Item | Contract change | Regression suite |
|---|---|---|
| CP02 — caret proof before no-change | the M14.2-F03 empty-edit short circuit above §5 requires an explicit **caret proof** for all three text commands, not merely a logically collapsed selection. An interior-grapheme caret offset answers `selection.cursorNotCaret` and an offset beyond the container answers `selection.offsetInvalid` before any `no-change` is committed, so no empty edit can be published over an endpoint that is not a valid caret. Because a proven empty edit maps every position to itself, the endpoint rules in §3–§5 remain the only transformations a published mapping can carry | `tests/m14-2-r1-empty-edits.test.ts` (combining-character grapheme, emoji ZWJ sequence, differing anchor/focus affinities) |
| CP03 — effective constraint inheritance | mapping behavior is unchanged, but the origin snapshot's effective constraints are now read exactly rather than re-derived, so a mapped result cannot be built under a widened allowance; `changed`, `anchorChanged` and `focusChanged` remain full-position comparisons taken after explicit normalization | `tests/m14-2-r1-effective-constraints.test.ts` |
| CP04 — warning safety | unchanged: a successful mutation publishes no new or worsened canonical violation, so a mapped position is never produced over a result whose canonical violations grew | `tests/m14-2-r1-warning-safety.test.ts` |

## 15. WE-M1.4.3 implementation status (structural replay)

The §6 tables are the pinned rules and were **not** changed by this checkpoint; the implementation realizes them exactly.

| Item | Status after WE-M1.4.3 |
|---|---|
| Step kinds | `split` and `merge` mapping-step records are published beside the existing insertion/deletion/replacement records. `split`: container = the origin paragraph, `startOffset = endOffset = P`, `removedLength = insertedLength = 0`, `targetContainer` = the **result-qualified** tail, `affinity` = the command affinity. `merge`: container = the first paragraph (origin-qualified), `targetContainer` = the second (retired) paragraph, `startOffset = endOffset = L` (first's pre-merge logical length), `affinity` empty |
| Split replay | offset < P stays in the original at the same offset; offset > P moves to the tail at offset − P; at offset = P, `upstream` affinity remains at the original paragraph end (offset P) and `downstream` affinity moves to the tail start (offset 0) |
| Merge replay | a position whose container matches the retired paragraph moves onto the survivor with offset increased by `startOffset` (= L); positions in the survivor keep their logical offsets |
| Address corrections | `applySteps(steps, corrections, position, resultSnapshotId)` replays the `AddressCorrection` pairs after the step rules, and a `rebound` guard prevents a correction being applied twice to a position the step rules already re-hosted. Unaffected positions keep their logical offsets and receive corrected structural addresses, so a reader proves both halves of every correction |
| Selection mapping | endpoint roles, direction and affinity follow the accepted §7 rules; logically collapsed selections keep their focus-affinity behavior; a valid mapped **cross-container** selection is published rather than collapsed or refused (representation is distinct from mutation authorization) |
| Caret validity | caret validity is recomputed against the **result** snapshot (`AD-S02`): a merge may create a grapheme cluster across the former paragraph boundary, so a mapped position can report `caret: false` where the origin caret was valid. No mapped position is implicitly normalized or snapped; callers use the existing explicit normalization API |
| Ownership | foreign or fabricated mappings remain unmappable (`mappingForeign`), and exact origin/result ownership is unchanged |

WE-M1.4.3 mapping regression coverage: `tests/m14-3-structural-mapping.test.ts` (25) — both split-boundary affinities,
merge offsets, unaffected siblings and descendants, forward and backward selections, logically collapsed selections with
differing affinities, valid mapped cross-container selections, grapheme changes at merge joins, foreign/fabricated mappings
and exact origin/result ownership.

## 16. WE-M1.4.3-R1 amendments

| Amendment | Statement |
|---|---|
| Single-command scope | the structural mapping replay implemented at WE-M1.4.3 is approved for **single-command transactions only**. A published mapping carries exactly one structural step plus its address corrections, and the replay guard refuses a correction already rebound by a step rule, so composing two structural transformations (or a structural transformation and a text step) is not authorized semantics here. §8 composition stays the pinned contract statement; ordered composition of structural transformations and address corrections is WE-M1.4.5's work and is **not** implemented in this patch |
| Atomic-occurrence offsets | an atomic inline occurrence occupies one logical unit, so there is **no representable integer logical offset strictly inside** it. A malformed or out-of-range offset is an invalid offset **shape** and is reported with the existing position-validation diagnostics; an interior-grapheme offset inside a multi-unit text run is a well-formed offset reported with `selection.cursorNotCaret`. The two conditions are distinct and use distinct diagnostics |
| Reference model | the approved reference model remains registry-scoped (namespaces `styles`, `numbering`, `numberingInstances`, `resources`) with edges keyed by source node address; TD-51 stays open in `WE-TECHNICAL-DEBT.md` and no text-range or document-node reference form was invented |
| No normalization | the no-normalization policy is retained unchanged: no adjacent text run is coalesced, no mapped position is implicitly normalized or snapped, and caret validity is recomputed against the result snapshot |

## 17. WE-M1.4.4 implementation status (mark replay)

A mark command changes no logical text offset, no structural address and no container identity, so its mapping is a
**coordinate identity over a changed snapshot**. The step is still recorded, because mapping stays derived from what executed
rather than from a snapshot comparison, and so a later milestone can compose it with other step kinds.

| Item | Status after WE-M1.4.4 |
|---|---|
| Step kind | the `mark` mapping-step record is published beside the insertion/deletion/replacement and structural records: `container` = the origin-qualified text-bearing container, `startOffset`/`endOffset` = the ordered range the command formatted, `removedLength = insertedLength = 0`, `targetContainer = null`, `affinity` = the ordered range start's affinity (the same convention the text primitive records) |
| Replay | `applySteps` recognizes the `mark` step and leaves the position untouched — container, offset and affinity all pass through unchanged. Before this milestone a `mark` step was an unknown kind and answered `unmappable`; that fall-through is what made the new case necessary, and an unknown step kind still answers `unmappable` with `mappingForeign` rather than guessing a destination |
| Caret validity | recomputed against the **result** snapshot through the accepted mechanism, exactly as for text and structural steps. Mark mutation cannot change text, so a caret that was valid stays valid; nothing is snapped or normalized |
| Selection mapping | anchor and focus roles, logical offsets, affinity and selection direction are preserved for forward and backward selections; grapheme-safe endpoints are required by the accepted caret proof, and an endpoint inside a combining-character grapheme or a ZWJ sequence refuses `selection.cursorNotCaret` rather than moving |
| Distinctness from no-change | a changed formatting result owns a distinct validated snapshot and a mapping carrying one `mark` step with `commandsApplied: 1`; a command with no canonical effect returns the **origin snapshot identity** with an identity mapping, no step and `commandsApplied: 0`. The two outcomes are distinguishable by snapshot identity and step count, not by comparing documents |
| Refusals | a collapsed mark command refuses `selection.selectionInvalid` and a cross-container selection refuses `transaction.crossContainerUnsupported`, both before any mapping exists; nothing is published on a refusal |
| Composition | §8 stays the pinned contract statement: a published mark mapping carries exactly one step, and ordered composition of a mark step with text or structural steps remains WE-M1.4.5's work |

WE-M1.4.4 mapping regression coverage: `tests/m14-4-mark-mapping.test.ts` (23) — forward and backward selections, grapheme-safe
endpoints, combining-character and ZWJ interior refusal, collapsed-selection refusal, cross-container refusal, identity-coordinate
mapping through `mapPosition` and `mapSelection`, exact origin/result ownership, and original-snapshot identity on no-change.

## 18. WE-M1.4.4-R1 implementation status (mapping preserved)

WE-M1.4.4-R1 changes **no** mapping semantics: the `mark` step kind, its coordinate-identity replay, caret recomputation and
the no-change distinction in §17 all stay as delivered. What R1 changes is the arithmetic the mapping is built on, so the
identity claim needed re-proving rather than restating.

| Item | Status after WE-M1.4.4-R1 |
|---|---|
| Coordinate validity | the before/selected/after coordinates a mark command derives from a selection are clamped into each window run's own span (`partitionWindowRun`), so a multi-run selection can no longer produce a negative tail length. The published `startOffset`/`endOffset` of the `mark` step are the ordered selection range, unchanged, and are now provably consistent with the slices that were taken |
| Logical-text preservation | for every window run the concatenated produced text equals the original text exactly, including astral characters, combining sequences and ZWJ sequences, so the container's logical-offset index and every logical offset in it are unchanged. This is what makes the identity-coordinate mapping over a changed snapshot correct rather than merely asserted |
| Selection direction and roles | re-proved over forward and backward selections in `tests/m14-4-r1-partition.test.ts`, together with exact logical-text preservation and the identity-coordinate mapping |
| Deferred mark kinds | a request naming a deferred known kind refuses in request proof, before any plan, snapshot or mapping exists, so nothing is published and no step is recorded |
| No-change distinction | unchanged, and re-proved for both commands: origin snapshot identity, `commandsApplied: 0`, no step |

## 19. WE-M1.4.5 implementation status (ordered composition)

§8 is now the implemented behaviour rather than a forward-looking statement. A multi-command transaction publishes one
`MappingStepRecord` per command that actually changed canonical content, in execution order, and publishes the address-
correction records for each command as a **stage** attached to that command's position in the sequence. `mapPosition` and
`mapSelection` replay the whole sequence over the origin position. TD-55 is resolved.

| Item | Implementation |
|---|---|
| Replay order | `src/transactions/mapping.ts` keeps `groups: AddressCorrection[][]` parallel to the step list. `replayThrough` applies `groups[i]` immediately after `steps[i]`, so a structural address correction happens at its own point in the sequence and never as one global phase after all text and mark steps |
| Step kinds | the accepted per-kind rules of §3–§6 and §17 are reused unchanged and now coexist in one sequence: `insert`, `delete`, `replace`, `split`, `merge`, `mark`. No step kind is dropped, reordered or synthesised |
| Split and merge guards | a `split` step fires only when the mapped position's container path equals the step's own `container.path`; a `merge` step fires only when the mapped path equals the step's retired `targetContainer.path`. A position in an unaffected sibling is therefore untouched by that stage, which is what makes a second structural stage in the same transaction well defined |
| Rebound | **WE-M1.4.5-R1 (F01) corrects this row.** A structural step that relocates a position suppresses **only the correction group anchored to that same stage**, because applying that stage's group would shift the position twice — the created tail already occupies the path the next sibling held beforehand. The suppression is stage-local: every **later** stage corrects the relocated position normally, so a position an earlier command moved into a created tail stays visible to a later command's address shifts. Before the correction the flag persisted across stages, so a rebound by command *n* silently skipped the corrections produced by commands *n+1* and beyond |
| No diff-based mapping | the composed mapping is built from the recorded actual transformations only. It is never derived from a before/after text comparison, and a transformation is never inferred from canonical equality — a transaction whose final bytes equal the origin's still publishes its actual steps and corrections |
| Ownership | pre-step paths carry the **origin** identity and post-step paths carry the **result** identity, as accepted. **WE-M1.4.5-R1 (F02) sharpens which snapshot may name a path:** a path that is valid at an intermediate stage is not automatically an address in either published snapshot, so each published address is qualified by the snapshot that actually names it, decided through the transaction's occurrence ledger — origin-qualified for an occurrence with an origin address, result-qualified for content this transaction created that survives into the result, and `null` for a container created and retired inside the transaction. `MappingStepRecord.container` is therefore `SnapshotAddress | null`. Steps embed the transaction's result snapshot identity, so two runs of the same input are compared on a normalised shape (kind, paths, offsets) rather than on raw serialisation |
| Affinity override | the explicit `affinity` option of `mapPosition` relabels the **mapped** caret's affinity after the replay completes; it does not re-run the replay. In a two-insertion transaction, mapping `offset 2` with `{ affinity: 'upstream' }` therefore yields offset 4 with affinity `upstream` |
| Caret recomputation | `mapPosition` re-reads the mapped position against the result snapshot. An offset that lands inside a grapheme cluster formed by an earlier command returns `ok` with `caret: false` — it is reported, never snapped. A subsequent **editing** command whose mapped endpoint is not a valid caret refuses instead |
| Selection roles | a noncollapsed selection maps anchor and focus independently through the same sequence with their roles preserved; a logically collapsed selection maps as one caret under the focus-affinity rule, so endpoint affinities that differ cannot make it noncollapsed |
| Mapping refusals | a mapped target with no unambiguous destination answers `mappingInvalid`; a merge whose two paragraphs have already been joined by an earlier command answers `selectionInvalid`; a mapped selection that has become cross-container answers `crossContainerUnsupported`; a retired structural target answers `containerUnresolved`. Every refusal publishes no mapping at all |
| Known limitation (resolved by WE-M1.4.5-R1) | TD-64 as recorded at WE-M1.4.5: a split's `targetContainer` path is expressed in that command's post-step space, and a **later** structural command can re-index that container, so a query landing on that stage could receive the intermediate path. WE-M1.4.5-R1 (F02) resolves it: the stage-relative paths replay needs stay internal and stage-qualified, and every published address is qualified by the snapshot that actually names it. See §20 |

Regression evidence: `tests/m14-5-mapping.test.ts` (20 tests) pins origin and result ownership, ordered text and structural
transformations, multiple address-correction stages, affinity at repeated insertion boundaries, forward and backward
selections, collapsed selections with differing affinities, cross-container mapped selections, newly formed grapheme
boundaries, retired targets, fabricated addresses and deterministic mapping; `tests/m14-5-no-change.test.ts` pins that a
content-restoring transaction keeps its actual mapping. Full report: `WE-M1.4.5-Completion.md`.

---

## 20. WE-M1.4.5-R1 implementation status (mapping composition hardening)

| Item | Implementation |
|---|---|
| Stage-relative records | `src/transactions/types.ts` exports the engine-owned `StageStepRecord`, `StageCorrection` and `StageReplay` shapes. A published mapping carries a frozen `StageReplay` whose step paths are **pre-transformation** paths of that stage and whose correction pairs are pre→post paths of that stage. `publishMapping` accepts it as an optional final argument, and `legacyStage()` supplies the equivalent single-stage record when a caller has none, so a single-command mapping keeps byte-identical accepted behaviour |
| Four coordinate spaces | origin-qualified address (caller's snapshot); stage-relative **pre**-transformation path (engine); stage-relative **post**-transformation path (engine); final result-qualified address (published snapshot). No transaction-local working-view token appears in any of them |
| Public record shape | `MappingStepRecord.container` is `SnapshotAddress | null`; `targetContainer` was already nullable. No other public mapping type, method or allowance changed. Callers reading `step.container.path` must now handle `null`, which is the documented compatibility impact of the amendment |
| Replay data ownership | the stage records are frozen and engine-owned; `isOwnedMapping` still proves the mapping belongs to the exact origin and result snapshots, and no internal stage record is reachable through the public surface |
| Correction provenance | the published net `addressCorrections` list is composed through a transaction-local occurrence ledger (`originPath`, `current`, `retired`, `enumerated`), so path-key membership alone never decides provenance: created occurrences are excluded, retired occurrences are excluded, surviving original occurrences keep their origin→result pairing, and identity corrections are handled as accepted. The list's ordering is stated in §21 — see the closure-patch row below; the earlier "deterministic first-encounter order" wording is superseded, not silently changed, by C02 |
| Replay equivalence | public mapping and subsequent-command resolution call the same `replayThrough`, so both observe the stage-local rebound rule and the same stage-relative correction groups |
| Regression evidence | `tests/m14-5-r1-rebound.test.ts` (13) and `tests/m14-5-r1-records.test.ts` (17), including the case where an incorrectly mapped paragraph would still have **accepted** the offset, a stage-relative path that names unrelated content in the origin or result, internal mapping immutability, and single-command compatibility. Full report: `WE-M1.4.5-R1-Completion.md` §3–§5 |
| Closure patch (C01, C02) | a `merge` step's retired paragraph keeps its origin-qualified `targetContainer` even when no earlier command moved it, and the published net list is ordered by origin document path. Both are described in §21 |

---

## 21. WE-M1.4.5-R1 closure patch (provenance and ordering reconciliation)

The closure patch changes no public type, method, allowance key or diagnostic code. It corrects two provenance and
ordering details behind the already-accepted shapes, and it states the coordinate-space distinction this contract had
previously only implied.

| Item | Implementation |
|---|---|
| Merge-target provenance (C01) | the occurrence ledger is populated **lazily**: an entry exists once a stage's correction group enumerates an occurrence or a command creates it. An original paragraph no earlier command moved is therefore absent from the ledger, and reading that absence as "no target" made the published `merge` step carry a `null` `targetContainer` — omitting a legitimate origin-qualified address for a genuinely retired paragraph, including in an ordinary single-command merge. Retirement now establishes provenance first: an occupant absent from the ledger has never been moved by any stage, so the stage-relative path the stage reports for it **is** its origin path, and a ledger record is synthesized for it. Content created inside the transaction is still recognised as created, and keeps a `null` origin address, so no fabricated origin address is published for it |
| Net-correction ordering (C02) | the published `addressCorrections` list is ordered by **origin document path** (container name, then child index, prefix before descendant). This is the ordering the accepted single-command behaviour already produced, because one stage enumerates its corrections over the affected siblings in traversal order. Ledger insertion order is first-encounter order, which is deterministic but follows the accident of command sequencing: a transaction that splits a later paragraph before an earlier one would otherwise report the later paragraph first. The internal per-stage `StageReplay` groups are emitted in execution order and are **not** re-sorted, so replay semantics are untouched |
| Enumeration marking (C02) | when a stage's correction group reaches an occurrence the ledger already tracks, that occurrence is now marked `enumerated`. Its `originPath` and `current` are left as the ledger established them. Today every already-tracked entry is already enumerated, so this is defensive correctness for the invariant the published list relies on: every occurrence it names has genuinely been enumerated by some stage |
| Cumulative charges (C02) | the per-stage correction charge is paid for the correction records the stage actually produced, independently of how many entries survive into the published net list. Ordering the net list never changes a charge |
| Created and retired exclusion (C02) | unchanged: a split-created tail has no origin address and is never published as a net origin→result pair; a retired occurrence is excluded, together with descendants retired inside it |
| Four coordinate spaces (C03B) | see the table below — the distinction is now normative rather than implied |

**The four coordinate spaces.** Only the first and last are public addresses.

| Space | Meaning | Reach |
|---|---|---|
| Occurrence identity | a `SnapshotAddress` qualified by the snapshot that actually names the occurrence: the caller's origin snapshot for an occurrence with an origin address, the transaction's result snapshot for content this transaction created that survives into the result, and `null` for a container created and retired inside the transaction | public: `step.container`, `step.targetContainer`, `AddressCorrection.origin`/`.result` |
| Execution-stage offsets | the `startOffset`, `endOffset`, `removedLength` and `insertedLength` the command actually used, measured against the state that existed **when that command ran** | public as `MappingStepRecord` fields, as a record of what executed |
| Internal stage-relative replay coordinates | the pre- and post-transformation structural paths of one stage, in the frozen engine-owned `StageReplay` | engine only; not reachable through the public surface |
| Fully resolved public mapped positions | the position `mapPosition`/`mapSelection` return after replaying the whole sequence and re-reading the result snapshot | public: the mapping result |

**Normative rule.** A public step's execution-stage offset is **not** necessarily a valid offset in the snapshot identified
by that step's `container` address. In a multi-command transaction an earlier command can change the text a later command's
offsets were measured against, while `container` names the occurrence in the origin or result snapshot. Public step records
must therefore never be presented as directly replayable snapshot positions: to obtain a position in a published snapshot,
call `mapPosition` or `mapSelection`. History, undo/redo and inverse mapping remain unauthorized.

Regression evidence: `tests/m14-5-r1-closure.test.ts` (18 tests) pins single-command merge provenance for two
never-enumerated original paragraphs, a merge after text-only commands, a merge after an unrelated structural command,
a previously shifted and enumerated target resolving to the authored occurrence, exclusion of a retired target and of a
retired paragraph inside a shifted ancestor from the surviving net list, absence of any working-view token, position and
selection mapping into the surviving paragraph, refusal of a created tail as a merge target, failure atomicity, single-command
shape compatibility, a later paragraph split before an earlier one, stages encountered in non-document order, nested
descendant ordering, deterministic net ordering, a later stage reaching an already-tracked occurrence, both sides of a
published pair naming the same authored occurrence, and a charge paid for work done rather than for the published list's
length. Full report: `WE-M1.4.5-R1-Completion.md` §14.

## 22. WE-M1.4.6 — mapping lifecycle integration and the ordering correction

No public type, method, allowance key, coordinate space or diagnostic code changed. What WE-M1.4.6 adds is permanent
end-to-end evidence for §2, §6, §7, §8 and §21, and one narrow correction to the ordering §21 C02 established.

**Lifecycle evidence (WP3).** `tests/m14-6-mapping-integration.test.ts` (32 tests) walks the complete lifecycle — origin
coordinates → ordered actual transformations → final result — with the expected canonical content, authored occurrence
identities, structural addresses, mapped carets and refusal codes written out independently of the engine (AD-I01). It covers
steps published in execution order over one mapping; a four-stage transaction in which each structural command shifts what a
later command addresses, including a caret inside an occurrence two earlier commands moved and a later command naming a
displaced origin address; created content never published as a net correction; retired content never published as a surviving
correction while still mapping into the surviving occurrence; both sides of a published pair naming the same authored
occurrence; forward, backward and logically collapsed selections with their anchor/focus roles preserved and each endpoint
mapped separately; insertion-boundary affinity and its explicit override, with an unsupported override refusing rather than
being ignored; deep immutability of the published records; and refusal of a fabricated record, a JSON-revived record, a
position belonging to another snapshot and a position taken from the result side. The origin snapshot is proved unchanged
throughout.

**The ordering rule, stated normatively.** The published `addressCorrections` list is ordered by **document order** — the
order §4's canonical traversal produces: parent occurrence, then its child containers in the order the pinned schema lists
them for that parent kind, then child index, with an ancestor before every descendant. Registry paths, metadata paths and
preserved payload paths are not structural addresses and never appear in the list.

**The correction (AD-I02).** The publication sort compared container **names**, which agrees with document order for every
standard block kind — the only standard block with more than one child container is a table, whose `columns` and `rows` are
already alphabetical in traversal order — but reverses for an `ext:` block, which the accepted validator permits to carry
`blocks` alongside `items` or `rows`: name order puts the nested `blocks` container first, traversal order puts it last. The
ordering function was aligned to the documented order rather than the documented order being redefined. `compareDocumentOrder`
(`src/traversal/types.ts`) ranks each container by its position in the parent kind's `CHILD_CONTAINERS` entry — the same closed
vocabulary the walker and the ID-bearing subtree scan already use — falls back to name comparison only for containers outside
that vocabulary so the order stays total, then compares child index, then prefix before descendant. `src/transactions/execution.ts`
sorts the published list with it, and `src/selection/story.ts`'s block reading-order comparator now delegates to the same
rule, so reading order and publication order cannot drift apart. The two pinned cases are an extension block carrying
`items` and `blocks`, and one carrying `rows` and `blocks`: in both, the corrections for the block's own content publish
before the corrections for its nested blocks.

History, undo/redo and inverse mapping remain unauthorized, and per AD-I04 the architecture that would provide them stays
an open WE-M1.5 question rather than a prescribed design. Full report: `WE-M1.4.6-Completion.md`.
