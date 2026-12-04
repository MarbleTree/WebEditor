# WE-M1.4 — Position and selection mapping contract

**Status:** contract authorized and mapping representation, ownership and identity mapping delivered at WE-M1.4.1;
step replay is implemented by the mutation primitives of WE-M1.4.2–WE-M1.4.5
**Date:** 2026-12-06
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
| offset > B | same container, offset + (insertedLength − (B − A)) |
| offset = A, affinity `upstream` | offset A (before the replacement content) |
| offset = B, affinity `downstream` | offset A + insertedLength (after the replacement content) |
| A < offset < B | collapsed to the boundary chosen by affinity: `upstream` → A, `downstream` → A + insertedLength |

Empty replacement text follows deletion semantics (§4). An empty replacement range follows insertion semantics (§3).
Both endpoints are defined above rather than left to the implementation.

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
   supplies `normalize: true`, and only through the accepted selection contract against the result snapshot.
6. **Budgets.** Mapping over a selection's fragments respects the existing resource limits and reports truncation
   rather than expanding without bound.

## 8. Composition

Mapping composes the effects of sequential commands: one `MappingStepRecord` per executed command, in execution order,
replayed over the origin position. A position is never mapped by comparing an origin document with a result document.

## 9. WE-M1.4.1 implementation status

`publishMapping`, `createIdentityMapping`, `isOwnedMapping`, `mapPosition` and `mapSelection` are complete, and every
ownership, option-proof, foreign-snapshot, recomputed-caret-validity, collapse and normalization rule above is exercised
by `tests/m14-1-mapping-contract.test.ts`. `applyTransaction` publishes only identity mappings at WE-M1.4.1, so
`applySteps` returns the same position for an empty step list and refuses `unmappable` for a step list it cannot yet
replay — no destination is guessed. The step replay rules in §3–§6 are implemented by the mutation primitives of
WE-M1.4.2–WE-M1.4.5, which must implement the contract written here rather than invent one.
