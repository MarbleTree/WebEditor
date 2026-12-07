# WE-M1.4.5 — Atomic Multi-Command Execution: Implementation Plan

**Milestone:** WE-M1.4.5
**Status:** Planned and implemented; **not** finally accepted pending architectural review
**Directive:** WE-M1.4 directive revision 2.0, sections 4-18
**Entry corrections:** C01 (`336e154`), C02 (`0490712`) — both closed before this plan
**Repository baseline for this milestone:** `0490712`
**Date:** 2026-12-07

---

## 1. Scope and non-goals

This milestone replaces the `transaction.primitiveUnavailable` gate that refuses any command list
holding more than one command (`execution.ts` step 10a). Everything else the single-command path
guarantees stays guaranteed.

Retained from WE-M1.4 revision 2.0: AD-01 (origin-coordinate ownership), AD-02 (single supported
text-bearing container), AD-03/AD-04 (mapping derived from actual transformations, never from a
before/after diff), AD-05 (mapped addresses rebound to the result snapshot), AD-09 (one committed
snapshot per transaction), AD-10 (protected-content policy), AD-11 (typed refusals), AD-12 (command
list proved before any command copy exists).

Out of scope, unchanged from the directive's section 17: no new command kinds, no transaction-local
target handles, no cross-container delete/replace/format, no relocation expansion, no revision
tracking or annotation authoring, no repair operations, no pending typing marks, no inverse mapping,
no persistent operation logs, no history/undo/redo, no CRDT/OT, no Developer Playground, no production
UI integration, no `DocumentPlatform` or DJSON specification change.

---

## 2. Origin command ownership and normalization

The command list is proved and copied exactly once, before anything else runs (step 4-5,
`normalizeCommands`). The normalization walk already charges `maxCommands` and `maxInsertedCodePoints`
across the **whole list**, so the two allowances were already cumulative before this milestone; what
this milestone adds is cumulative charging of the four execution allowances that were previously charged
per single command.

Nothing about a command is re-read from the caller's record after normalization. The normalized
records keep the caller's addresses, offsets, affinities, selections and text verbatim (deep-copied),
and every one of them belongs to the **origin snapshot**. That is the coordinate contract: a command's
`container`, `selection.anchor`, `selection.focus`, `mergeBlocks.first` and `mergeBlocks.second` are
addresses qualified with `origin.identity`, and their offsets are logical offsets in the origin document.

Step 6 (`validateCommand(origin, command)`) runs for **every** command in supplied order before any
working copy exists. It is retained unchanged. It is not sufficient to make a later command correct —
it proves only that the command's target exists and satisfies its preconditions *in the origin*. The
mapped target is re-checked against the working state at execution time (section 5).

Because origin qualification is proved at step 6, a caller cannot name a container that only exists in
the private working copy: a working-view-qualified address fails `addressOwnership` with
`LOOKUP_STATUS.mismatch` and refuses as `selection.addressMismatch`. Fabricated addresses for newly
created containers are therefore structurally impossible (section 10, test M-C08).

---

## 3. Mapping each command into the current private working state

One private canonical working copy is acquired for the whole transaction (step 8/9, unchanged:
`workingCopyNodeBound` preflight, then `acquireWorkingCopy` through the accepted print-and-read-back
pipeline). No further model copy is taken for any command. The transaction mutates that one model in
place, in supplied command order.

For command *k* the transaction does, in this order:

1. **Map** the command's origin coordinates through the composed record of the actual transformations
   performed by commands 1..k-1 (section 6). The result is a *derived* command record whose addresses
   are qualified with the working view's identity. The caller's record is never mutated.
2. **Re-check** the mapped target's structural preconditions against the working view: the container
   must still exist, must still be a supported text-bearing container where the command requires one,
   a selection must still be single-container, and a structural target must not have been retired.
3. **Execute** the authorized primitive against `(workingModel, workingView, mappedCommand)`.
4. **Charge** the allowances the command actually consumed (section 9) and refuse the whole transaction
   if the cumulative total exceeds an allowance.
5. **Bound** the intermediate model (section 9) and **rebuild** the working view (section 5).

A command that reports `changed: false` contributes no step, no correction and no mapping-step charge.
It does contribute its affected-occurrence and structural-change charges, because the transaction really
did that planning work.

---

## 4. Current-state address and logical-position resolution

The primitives resolve coordinates through three facilities that are all snapshot-qualified:

| Facility | What it needs from the snapshot |
|---|---|
| `storyIndexOf(state)` → `textEntryForAddress`, `caretAt` | `identity`, `walk(null)`, `inlineContentOf` |
| `getSelectionRange(state, selection)` | `identity`, `inlineContentOf` (through the story index) |
| `state.findById(id, null)` | the state's own content index |
| `state.referenceEdges()` | the state's own reference-edge index |
| `state.limits.depthBound` | the state's own effective depth bound |

Reusing the origin snapshot for these after an earlier command has changed the working model would read
stale structure: a paragraph that no longer exists, an offset past the end of a shortened run, a
grapheme boundary that no longer forms. So the transaction resolves coordinates against a **working view**.

### 4.1 The narrow surface

A new module `src/snapshot/surface.ts` declares the read surface the mutation and selection layers
actually consume:

```ts
export interface SnapshotSurface {
	readonly identity: string;
	readonly limits: SnapshotLimitSummary;
	walk(options: WalkOptions | null): TraversalResult;
	findById(id: string, foreign: ContentIndexHandle | null): LookupResult;
	inlineContentOf(address: SnapshotAddress): InlineContentOutcome;
	referenceEdges(): ReferenceEdge[];
}
```

`Snapshot` now extends it, so every published snapshot still satisfies it and no existing call site
changes. `src/selection/story.ts`, `src/selection/selection.ts` and `src/selection/position.ts` take
`SnapshotSurface` instead of `Snapshot`, and the three mutation primitives take it for the state they
resolve against. This is a *narrowing* of the parameter type, not a widening: the layers could never use
more than these six members, and now they provably cannot.

### 4.2 The working view

`src/transactions/workingState.ts` builds a transaction-local view over the private working model. It
is not a snapshot: it never passes `isOwnedSnapshot`, it is never handed to a caller, and it publishes
nothing. It is built from the same accepted index builders the snapshot layer uses:

```
walkStructure(model, maxNodes, token)      -> structural nodes + values
buildContentIndex(nodes, maxNodes, sink)   -> authored-id -> address
collectReferenceEdges(nodes, values, model, token, maxNodes, sink) -> reference edges
inlineContentOf(model, token, path, depthBound) -> per-container inline occurrences
```

The token is minted from a module-private counter in the `working:` namespace, distinct from the
`snapshot:` namespace, so a working-view address can never be confused with a snapshot address in either
direction. `depthBound` is computed by the same formula the snapshot layer uses from the working copy's
model allowances.

The view is **not** validated. Canonical validation happens once, at the end of the transaction (section
11). The view is a resolution facility, not an authority.

### 4.3 Derived-index cost and invalidation rules

| Index | Build cost | Invalidation |
|---|---|---|
| Structural walk (`nodes`, `values`) | O(structural nodes), bounded by `maxWorkingCopyNodes` | Rebuilt wholesale on any canonical change |
| Content index (authored id → address) | O(structural nodes), bounded by `maxWorkingCopyNodes` | Rebuilt wholesale |
| Reference-edge index | O(structural nodes), bounded by `maxWorkingCopyNodes` | Rebuilt wholesale |
| Inline-content reads | O(occurrences of one container), per call, no cache | Never cached across a change; each call reads the current model |
| Story index (`STORY_INDEXES` `WeakMap`) | O(structural nodes + inline occurrences) | Keyed by the view object, so a new view is a new key: the stale entry becomes unreachable and is collected |

Invalidation is deliberately wholesale rather than incremental. A text command can change one run; a
structural command can retire a container and shift every sibling address after it. An incremental
patch would need a per-change invalidation map for four indexes, which is more state, more cost and more
ways to be wrong than a rebuild. The transaction therefore costs O(commands × document) for resolution.
This is a documented cost, measured in `WE-M1.4.5-Completion.md`, not something claimed away.

The story index is the one facility that could otherwise serve stale data silently, because it caches by
object identity. The view's identity token is what makes that safe: even if a stale story index were
reachable, `entryForAddress` refuses any address whose `snapshotId` is not the index's own identity.

---

## 5. Derived story, caret and reference-index validity after earlier commands

- **Story validity.** A mapped address carries the working view's token, so `entryForAddress` accepts it
  only against the current view's index. A container retired by an earlier merge resolves to `null` and
  the command refuses.
- **Caret validity.** Recomputed against the current view by the primitives themselves (`caretAt` over
  the current container's occurrences). A position that was a caret in the origin but sits inside a
  grapheme cluster formed by an earlier command refuses with the accepted `selection.cursorNotCaret`
  status. Nothing is snapped or normalized implicitly.
- **Reference-index validity.** `referenceEdges()` returns the current model's edges, so a merge's
  relocation authorization is evaluated against the references that actually exist at that point in the
  transaction, not the ones that existed at its start.
- **Identity safety.** Every derived record the view hands out is its own copy. The view's token never
  appears in a published mapping's `originSnapshotId`/`resultSnapshotId`, and the view object itself is
  never returned to a caller.

---

## 6. Ordered composition of text, mark and structural transformations

### 6.1 The TD-55 defect

`mapping.ts` `applySteps` replays steps in order but applies the transaction's address corrections **once,
after the whole loop** (`if (!rebound)` at the end). For one command that is equivalent to applying them
at that command's point. For several commands it is wrong: a split in paragraph A that shifts sibling
container C's address must be visible to a step that later acts inside C's shifted address, and a position
sitting in C must be corrected *before* that step is replayed, not after.

### 6.2 The fix

The published mapping keeps its public shape — `steps` plus a net `addressCorrections` list — and the
internal state gains a parallel per-step array of correction groups:

```ts
interface MappingInternalState {
	origin: Snapshot;
	result: Snapshot;
	steps: MappingStepRecord[];
	corrections: AddressCorrection[];      // published net origin -> result pairs
	groups: AddressCorrection[][];         // internal, anchored to each step
}
```

`applySteps` becomes: for each step *i*, apply the step's accepted rule, then — only while the position
has not been rebound by a structural step — apply group *i*'s corrections. The single-command case has
exactly one group attached to exactly one step, so the behaviour is byte-identical to the accepted
implementation, which the existing 1,800-plus tests pin.

> **WE-M1.4.5-R1 (F01) amendment.** "While the position has not been rebound" was implemented as a flag on the
> replay state that no stage cleared, so a rebound suppressed the correction groups of **every later** stage as
> well. The rule is now stage-local: replaying stage *i* clears the flag and captures whether *that* stage rebounded
> the container, so only the group anchored to the rebounding stage is skipped. The protection against applying one
> stage's correction twice is exactly what remains. See `WE-M1.4.5-R1-Completion.md` §3.

The accepted per-kind rules are unchanged and are reused verbatim: insert shifts positions after the
insertion with affinity deciding attachment at the boundary; delete collapses positions inside the
interval to its start; replace is one atomic step; split maps offsets into the retained head or created
tail by offset and affinity; merge maps second-paragraph positions into the retained first paragraph using
its pre-merge logical length; mark is exact coordinate identity.

Mappings are still derived only from what actually executed. No text diff, no inference from canonical
equality, no snapshot rebasing.

### 6.3 Published corrections are the composed net

Command *k*'s group is expressed in the coordinate space that preceded command *k*. The transaction keeps
a running map `originPath -> currentPath`. When command *k* publishes `(from_k, to_k)` pairs, the transaction
finds the tracked origin path whose current path equals `from_k` and repoints it at `to_k`. The published
`addressCorrections` are then exactly the tracked paths whose final path differs from their origin path,
qualified origin→result. So the public record stays "where an origin structural address ended up", while
the internal replay stays ordered.

> **WE-M1.4.5-R1 (F03) amendment.** A path is a location, not an occurrence: a split-created tail can occupy a
> path an origin occurrence once held, and an enumerated occurrence can later be retired by a merge. The running
> path map is replaced by a transaction-local **occurrence ledger** carrying `originPath` (null for content this
> transaction created), `current`, `retired` and `enumerated`. A net entry is published only for an occurrence that
> is enumerated, has a genuine origin address and was not retired, while every actual stage correction still pays
> the enumeration allowance. See `WE-M1.4.5-R1-Completion.md` §5.

### 6.4 Step coordinate spaces

A step's `container`/`targetContainer` paths are recorded in the coordinate space of the state that
preceded that step, because that is the space ordered replay compares against. Their `snapshotId` is
re-qualified with the **origin** snapshot's identity at publication, so no transaction-local token escapes
into a published mapping. This is recorded as a documented limitation (TD-64) rather than presented as an
origin-qualified address: the paths of steps after the first structural command are not origin addresses.

> **WE-M1.4.5-R1 (F02) amendment — TD-64 resolved.** Re-qualifying a stage-relative path with the origin identity
> claims an address the transaction never established. Stage-relative pre- and post-transformation paths are now
> kept in engine-owned internal `StageReplay` records, and each **published** address is qualified by the snapshot
> that actually names it, decided through the occurrence ledger: origin-qualified for an occurrence with an origin
> address, result-qualified for created content that survives into the result, and `null` for a container created
> and retired inside the transaction. `MappingStepRecord.container` therefore becomes `SnapshotAddress | null`. The
> full representation, the compatibility impact and the rejected alternatives are in `WE-M1.4.5-R1-MappingPlan.md`
> §1–§3 and `WE-M1.4.5-R1-Completion.md` §4.

---

## 7. Selection mapping

The accepted selection contract is retained.

- **Collapsed selection.** Mapped as **one** logical caret using the focus-affinity rule (the same rule
  `mapSelection` uses through `collapseSelection` + `mapPosition`). Mapping the two endpoints separately
  is not done, so two differing endpoint affinities cannot turn a collapsed selection into a noncollapsed
  one. The mapped selection is rebuilt with anchor and focus at the same mapped caret, carrying the focus
  affinity.
- **Noncollapsed selection.** Anchor and focus are mapped separately, their roles preserved, and the
  mapped range is derived from the resulting positions.
- **Caret validity** is recomputed in the working state by the primitive, per section 4.3. A subsequent
  editing command whose mapped endpoint is no longer a caret refuses the whole transaction.
- **Cross-container.** A mapped selection whose anchor and focus sit in different containers refuses with
  `transaction.crossContainerUnsupported`. Representability stays distinct from authorization to mutate:
  the transaction inspects the mapped selection and refuses rather than dividing it into per-container edits.

---

## 8. Overlapping commands, retired targets and fabricated addresses

Commands run in supplied order against their mapped targets. There is no reordering, no conflict
resolution, no rewriting of a command into another kind to make it succeed.

| Situation | Behaviour |
|---|---|
| Two insertions at one origin position, upstream affinity | Both map to the same current caret; the second lands after the first's inserted text because the first's insert step shifted offsets after it. |
| Two insertions at one origin position, downstream affinity | The second maps past the first's inserted text, so the two texts appear in command order. |
| Overlapping deletions | The second's mapped range is collapsed or shortened by the first's delete step; the accepted command-specific preconditions then decide. |
| Replace then format an original range | The mark command's range maps through the replace step; a range the replacement consumed collapses and the mark command refuses as a collapsed mark target. |
| Format then replace | The mark step is coordinate identity, so the replace command's range maps unchanged. |
| Range collapsed by an earlier deletion | The mark command refuses (`selectionInvalid`, collapsed mark target); a delete of the collapsed range is a logical no-change. |
| Split, then a command whose origin target maps into the tail | The position maps into the tail with its offset reduced by the split offset and resolves against the tail in the working state. |
| Merge, then a command whose second-paragraph position maps into the retained paragraph | The position maps into the retained paragraph with its offset increased by the join offset. |
| Structural command whose target was retired | The path mapper refuses: a `splitBlock` container or a `mergeBlocks` endpoint whose path equals an earlier merge step's retired container has no destination. |
| Selection that maps cross-container | Refused with `transaction.crossContainerUnsupported`. |
| Caret invalidated by a newly formed grapheme cluster | Refused by the primitive with `selection.cursorNotCaret`. |
| Fabricated address for a created container | Refused at step 6 with `selection.addressMismatch`, before any working copy exists. |

---

## 9. Cumulative resource accounting

The eight public allowances are unchanged; no new public allowance is introduced.

| Allowance | How it is charged in a multi-command transaction |
|---|---|
| `maxCommands` | Charged by the normalization walk over the whole list (already cumulative). |
| `maxInsertedCodePoints` | Charged by the normalization walk over the whole list (already cumulative). |
| `maxAffectedOccurrences` | Cumulative. Each command's actual charge is reported by its primitive and subtracted from the remaining allowance handed to the next command. |
| `maxStructuralChanges` | Cumulative, same mechanism. |
| `maxMappingSteps` | Cumulative: one step per command that actually changed the document. |
| `maxAddressCorrections` | Cumulative: each structural command's correction count. |
| `maxWorkingCopyNodes` | A **size** bound on the single private copy, not a sum. Re-checked after every command against the current model's structural node count. |
| `maxResultNodes` | A **size** bound on the final published snapshot, not a sum. |

> **WE-M1.4.5-R1 (F04, F05) amendments.** `maxWorkingCopyNodes` is measured in the **canonical model-node** domain
> the accepted counting definition uses (`countShapeNodes`), not the narrower structural-walk domain, and the
> inherited per-run text-length rule is scanned over the intermediate model as well. A no-change mark command now
> charges the affected occurrences it actually inspected instead of zero, and a command whose completed plan proves a
> canonical change refuses a spent `maxMappingSteps` allowance **inside its primitive**, before materializing a result
> it could not publish. See `WE-M1.4.5-R1-Completion.md` §6 and §7.

The mechanism is: each command receives a `TransactionLimits` record whose four cumulative allowances are
the *remaining* values, so each primitive's existing preflight checks are already checks against the
remaining budget, and the primitive reports its actual charge so the transaction can subtract it. This
keeps the accepted "predictable refusal before the oversized allocation" property at every command
boundary: a command that would exceed the remaining affected-occurrence allowance refuses inside its own
planning, before any result node exists.

Repeated work on the same occurrence is charged again, because the transaction really performs that work
again. A mark command over a window and then a second mark command over the same window charge the
window's occurrences twice.

`MAX_MARK_REQUESTS_CEILING` (1024) stays a fixed per-command ceiling on the mark-request array, not a
cumulative allowance; it is documented as such.

**Intermediate materialization bound.** After each command the working view is rebuilt with
`maxNodes = maxWorkingCopyNodes`. If the walk reports over-budget, the transaction refuses with
`transaction.budgetExceeded` and publishes nothing. So an intermediate model that exceeds the working-copy
allowance cannot survive merely because a later command would shrink the document back down.

> **WE-M1.4.5-R1 (F04) amendment.** The structural walk stays as the cheap first bound, and the accepted shape
> gate `countShapeNodes(model, 'Document', limits)` plus the inherited run-length rule are then applied to the
> actual working model, because a structural walk counts strictly fewer things than the canonical model-node count
> (a plain two-paragraph fixture walks 6 structures and holds 7 model nodes; a colour partition holds 11 model
> nodes where the walk counts 9). The gate's own diagnostic code is `validation.limit-exceeded`. Its ordering is
> disclosed as debt **TD-65**: it runs when the view is rebuilt, so an oversized intermediate state is materialized
> once and then refused before the next command runs. See `WE-M1.4.5-R1-Completion.md` §6.

---

## 10. Failure atomicity

Any refusal at any point aborts the whole transaction:

- the private working model is discarded (it is a local; nothing holds it);
- no result snapshot is created, or the created one is dropped without publication;
- no mapping is published — the result carries `mapping: null`;
- the origin snapshot and its canonical bytes are untouched, because the transaction only ever mutated
  the private copy;
- the applicable typed refusal is returned.

A successful earlier command cannot escape when a later command fails. The final canonical validation
(step 10e, `createSnapshot` through the accepted path) remains mandatory and runs once, over the fully
composed working model. An intermediate semantic violation is never repaired by a later command: each
primitive still applies its own warning-safety and protected-content refusals at its own boundary, and
the working view is rebuilt from the model exactly as that command left it.

---

## 11. No-change and content-restoring semantics

| Case | Behaviour |
|---|---|
| Empty command list | `noChange`, the origin snapshot, an identity mapping, `commandsApplied: 0`. Decided before the working-copy budget (unchanged). |
| A sequence of individually no-change commands | `noChange`, the origin snapshot, an identity mapping, `commandsApplied: 0`. No step was recorded, so the composed mapping is the identity. |
| Mixed applied and no-change commands | `applied`; `commandsApplied` counts only the commands that actually changed the document. |
| Actual transformations that restore byte-identical canonical content | `applied`. The transaction publishes an owned result snapshot and the **actual** composed mapping. |

The last row is the deliberate decision for this milestone. A transaction that performed real
transformations is treated as applied even when its final canonical bytes equal the origin's, because
the composed mapping describes what actually happened and discarding it would misrepresent the
transaction's history. The consequence for a future history layer is documented: history must key on
"transformations occurred", not on "canonical bytes differ", or a content-restoring transaction will
look like a no-op to a history consumer while its mapping says otherwise.

---

## 12. Intermediate-state semantic safety

The working model is mutated in place and is only validated at the end. The safety of intermediate states
is therefore bounded by three things:

1. Each primitive refuses at its own boundary (warning safety, protected content, caret validity,
   cross-container scope, structural relocation authorization), so an intermediate state cannot be produced
   by a command the primitive would have refused.
2. The working view is rebuilt from the model exactly as the last command left it, so no command resolves
   against a model that differs from the one it mutates.
3. The final canonical validation is mandatory, so an intermediate violation that no primitive could see
   still refuses the transaction rather than publishing.

> **WE-M1.4.5-R1 (F04) amendment.** Item 3 is now stronger than "the final validation catches it": the rebuild
> itself enforces the complete canonical model-node allowance and the inherited per-run text-length rule on **every
> intermediate state**, so a later command cannot conceal an intermediate resource violation and an oversized
> intermediate state cannot be carried into the next command. What is still not claimed is that every intermediate
> model is fully canonically validated — the shape gate and run scan are resource and inherited-constraint bounds,
> not a substitute for the final validation backstop.

What is *not* claimed: that every intermediate model is canonically valid. A split followed by a merge
passes through a state with an extra paragraph; that state is never published, never validated as a
document, and never handed to a caller.

---

## 13. Unresolved architectural ambiguities reported rather than invented

1. **Step coordinate space (section 6.4).** The directive requires ordered replay, which forces step
   container paths into per-stage coordinate spaces, and it requires origin-coordinate ownership, which
   describes the *caller's* coordinates. It does not say what a published multi-command step's container
   address means. This plan records steps in the coordinate space preceding that step, re-qualified with
   the origin identity so no transaction-local token escapes, and files the residual ambiguity as TD-64
   for architectural review. No alternative policy is invented silently.
2. **`commandsApplied` for no-change commands.** The accepted single-command semantics count commands that
   actually changed the document. This plan retains that meaning rather than introducing a second
   "commands attempted" count, and documents it.
3. **Whether `maxAffectedOccurrences` should charge planning counters or materialized occurrences.** The
   accepted WE-M1.4.4-R1 semantics (planning counters describe instrumented planning work) are retained
   unchanged and simply summed.

---

## 14. Implementation order

1. `src/snapshot/surface.ts` — the narrow read surface; `Snapshot extends SnapshotSurface`.
2. `src/selection/{story,selection,position}.ts` — parameters narrowed to `SnapshotSurface`.
3. `src/transactions/workingState.ts` — the transaction-local working view.
4. `src/transactions/{textMutation,markMutation,structuralMutation}.ts` — resolve against
   `SnapshotSurface`; report actual charges in their outcomes.
5. `src/transactions/mapping.ts` — per-step correction groups; ordered correction application; internal
   replay helpers for the transaction layer.
6. `src/transactions/execution.ts` — replace step 10a with the ordered loop; cumulative accounting;
   intermediate bound; single publication.
7. Permanent regression tests, then documentation and measurement.
