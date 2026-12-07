# WE-M1.4.5-R1 — Mapping Composition and Transaction Safety: Plan

**Milestone:** WE-M1.4.5-R1
**Status:** Planned and implemented; **not** finally accepted pending architectural review
**Directive:** WE-M1.4.5-R1, sections 2-6 (F01-F05)
**Repository baseline:** `3ee5ed2adb7ce3050f796c47f03f104c7e288fa8`
**Implementation under review:** `e729f53a63f18827cbb5b5113734d5d028991cde`
**Date:** 2026-12-08

This plan is the document the directive requires before F02 is implemented. It also records the
decisions F01, F03, F04 and F05 depend on, because all five findings touch the same replay and
accounting code and cannot be corrected independently.

---

## 1. The four coordinate spaces

Every path and address in this milestone lives in exactly one of four spaces. The defect F02 exists
because the implementation used two of them as if they were one.

| Space | What it names | Who may hold it |
|---|---|---|
| **Origin-qualified address** | A `SnapshotAddress` whose `snapshotId` is the origin snapshot's identity. Its path is a real address in the origin document. | The caller, and published mapping records that name origin content. |
| **Stage-relative pre-transformation path** | A bare `StructuralPath` naming a location in the state that existed **immediately before** stage *i* ran. | Engine-owned replay data only. Never published. |
| **Stage-relative post-transformation path** | A bare `StructuralPath` naming a location in the state that existed **immediately after** stage *i* ran. | Engine-owned replay data only. Never published. |
| **Final result-qualified address** | A `SnapshotAddress` whose `snapshotId` is the published result snapshot's identity. | Published mapping records that name result content. |

The private working view's identity is a **fifth**, transaction-local token. It qualifies nothing
that escapes the transaction: the working view never passes snapshot ownership and is never handed to a
caller.

A stage-relative path is only meaningful next to the stage it came from. `[block:2]` in the pre-space
of stage 2 is not an origin address and not a result address; it is where something sat after stage 1.
The previous implementation took a stage-relative path and stamped it with `origin.identity` (or with
the result identity) at publication. For stage 0 those coincide, which is why single-command mappings
were correct. From stage 1 onward the stamp is a lie: the path either names different content or names
nothing at all.

Concretely, in `[split p1 @2, merge p2+p3]` over `p1 / p2 / p3`, the merge step's container is
`[block:1]` **in the post-split space**, where `[block:1]` is the split-created tail. Stamping it
`origin` published an address for `p2`. Its `targetContainer` was `[block:3]` in that same space, and
the origin document has no `[block:3]` at all.

---

## 2. F02 representation: split the public record from the replay data

### 2.1 Internal stage-relative records (new)

```ts
interface StageStepRecord {
	kind: string;
	container: StructuralPath;          // PRE-stage space
	startOffset: number;
	endOffset: number;
	removedLength: number;
	insertedLength: number;
	targetContainer: StructuralPath | null; // split: created tail (POST-stage); merge: retired (PRE-stage)
	affinity: string;
}

interface StageCorrection {
	origin: StructuralPath;   // PRE-stage space
	result: StructuralPath;   // POST-stage space
}
```

These carry **paths only**. There is no `SnapshotAddress` anywhere in the internal replay data, so
there is no working-view token to leak (F02 requirement 4) and nothing for a reader to misinterpret
(requirement 5). They are copied and frozen by `publishMapping`, so they are engine-owned and immutable
(requirement 7).

`publishMapping`'s fifth parameter changes from `groups: AddressCorrection[][] | null` to
`replay: { steps: StageStepRecord[]; groups: StageCorrection[][] } | null`. When it is `null`, the
stage records are derived from the public steps and the public net corrections using the existing
`legacyGroups` anchoring rule, which is exactly the accepted single-command representation. No existing
caller supplies the fifth argument, so this is source-compatible for every caller except the transaction
itself (requirement 8).

The public per-stage `AddressCorrection[][]` is **removed**. Per-stage corrections were never a public
concept: the public `addressCorrections` list is the composed net origin→result list, and it stays
(requirement 9 — no silent public semantics change; the removed parameter was an internal constructor
argument, not a public field).

### 2.2 Public step records: amended contract

`MappingStepRecord.container` becomes `SnapshotAddress | null`. The rule for each published field:

* **`container`** — the occurrence the step acted in, resolved through provenance:
  * it has an origin occurrence → **origin-qualified** with that occurrence's origin path;
  * it was created by an earlier command in this transaction and survives into the result → **result-qualified** with its final result path;
  * it was created by an earlier command and retired by a later one → **`null`**.
* **`targetContainer`** —
  * `split`: the created tail. Result-qualified with its final result path when it survives; `null` when a later command retired it.
  * `merge`: the retired container. Origin-qualified when it has an origin occurrence; `null` when the retired container was itself created inside the transaction.
  * text and mark steps: `null`, unchanged.

A `SnapshotAddress` is self-qualifying through its own `snapshotId`, so no extra flag field is needed:
a reader can always tell which snapshot an exposed address belongs to, and `null` means "this step's
content has no name in either published snapshot".

**Compatibility impact.** `steps[i].container` can now be `null` for a step whose container was both
created and retired inside one transaction. That is the only narrowing. `targetContainer` was already
nullable and keeps its nullability; only its qualification wording is amended. `addressCorrections`
is unchanged in type and semantics. No other public API changes.

### 2.3 Why the rejected alternatives were rejected

* **Rewriting every internal path into final-result coordinates.** The directive forbids it, and it is
  actually unsound: replay needs each correction anchored to its stage's pre/post space, and a later
  stage's shift is expressed in that later stage's space. Flattening loses the stage information.
* **Inverse-walking later groups to recover an origin path.** Unsound for created containers: a later
  merge can shift an unrelated container *into* the path a created tail used, which is precisely the
  "stage-relative path happens to name unrelated content in the origin or result" case.
* **Refusing any transaction with an unnameable step container.** Would break legitimate content-restoring
  sequences such as split-then-merge-back, which the accepted no-change and content-restoring semantics
  already allow.

---

## 3. F03 provenance: occurrences, not path keys

The previous composition decided whether a stage correction becomes a net origin→result entry by asking
whether its origin path was a member of `before` (some tracked entry currently sits there) or `claimed`
(some tracked entry has that origin). Path membership does not establish **occurrence identity**.

The replacement is a transaction-local ledger of occurrences:

```ts
interface Occurrence {
	originPath: StructuralPath | null;  // null = created by an earlier command in this transaction
	current: StructuralPath;            // where it sits now
	retired: boolean;
	enumerated: boolean;                // a stage correction named it
}
```

* Seeded lazily. An origin container no stage correction ever named stays unknown, and an unknown
  occurrence is by definition unmoved — a correction group enumerates every ID-bearing container it
  moves — so its path is still a valid origin path.
* At a `split` stage, the created tail becomes an occurrence with `originPath: null`.
* At a `merge` stage, the occurrence at the retired path becomes `retired: true`, as does every known
  occurrence whose path has that path as a proper prefix.
* Each stage's correction group is applied as a **simultaneous** partial map over the occurrences that
  were live *before* the stage, using per-stage occupancy snapshots. Applying corrections one at a time
  would let a shift move an occurrence twice in the same stage.
* A group entry whose origin path is occupied by a known occurrence moves that occurrence. A group entry
  whose origin path is unoccupied creates a new occurrence — with `originPath: null` when the path is a
  descendant of a created container, and with `originPath` equal to that path otherwise.

The published net list is the occurrences that are `enumerated`, have `originPath !== null` and are not
`retired`, in first-encounter order. That preserves today's deterministic ordering for every case today
gets right, and drops the two it gets wrong: a created occurrence published as if it had an origin address,
and a retired occurrence published as a surviving origin→result correction.

Charging is unchanged and stays correct: `correctionsRemaining -= group.length` charges every actual
enumeration, including corrections that never reach the net list (F03 requirement about cumulative
allowance distinct from net count).

---

## 4. F01 stage-local rebound

`ReplayState.rebound` was set once and never cleared, so a position rebounded by stage *i* skipped the
correction group of every later stage. The flag exists for one reason: a split's created tail occupies the
path the next sibling held **before** the split, so applying that split's own group to a position the split
already rebound double-shifts it.

The corrected lifecycle: the protection is scoped to the stage that set it. `replayThrough` clears the
flag before each step, lets `replayStep` set it, and skips only `groups[index]` for that same index.
Later stages correct the position normally. Both replay entry points — public mapping and subsequent
command resolution — share `replayThrough`, so they cannot drift (F01 requirement 6).

---

## 5. F04 intermediate canonical bounds

`createWorkingView` bounded the working state with `walkStructure`, which counts structural nodes on the
resolution path. That is not the accepted canonical shape count, which also charges `meta`, `settings`,
`styles`, paragraph format and block-layout records, nested mark-value records and registry entries, and
which separately charges preserved payload nodes.

The correction: `createWorkingView` keeps the structural walk (it builds the resolution indexes and its
own bound stays) and additionally runs the accepted canonical counter, `countShapeNodes(model, 'Document',
countingLimitsOf(inheritedLimits))`, comparing **both** `modelNodes` and `payloadNodes` against the
working-copy allowance. The two bounds are reported separately so a refusal says which one was exceeded.

This is a preflight on states a later command must resolve against, not a full validation pass: it runs
the gate's own traversal through a silent sink and performs no semantic checks, because the primitives
already enforce semantic safety at each mutation. The final canonical validation at step 10f remains a
mandatory backstop for the published result. `maxWorkingCopyNodes` and `maxResultNodes` stay distinct
size constraints; TD-62 stays reserved for the final-result prediction only.

---

## 6. F05 cumulative work accounting

**A. No-change planning work.** A mark command that planned, inspected runs and materialized temporary
mark collections paid its affected-occurrence charge during planning, then reported `affectedOccurrences:
0` because it changed nothing. The transaction subtracts what the command reports, so the work vanished
from the cumulative counter. The correction: the primitive reports the work it actually did
(`plan.affectedOccurrences`, `plan.structuralChanges`), and the transaction keeps `commandsApplied`
counting only canonical changes and keeps publishing no mapping step for a no-change command. The text
primitives were already honest: their logically-empty-edit fast path returns before any charge exists, and
their executed-but-unchanged path already reported the plan's charge.

**B. Mapping-step preflight.** The mapping-step allowance was charged only after the primitive had
materialized its result. Where a completed plan proves the command will change canonical content, the
primitive now refuses `budgetExceeded` before allocating the result. A no-change command is never refused
for a zero mapping-step allowance, because it publishes no step. The transaction's post-execution check
stays as a backstop.

**C. Charge formula.** The affected-occurrence charge is 1 per origin occurrence inspected in the
affected window, plus 1 per run the command produces, plus 1 per normalization boundary-neighbour candidate.
Temporary mark collections are **covered by** the per-origin-occurrence charge and are not charged a second
time; they are counted (`markCollections`) for measurement, not charged. This is the formula the WE-M1.4.4-R1
C02 documentation already corrected, and the R1 completion report restates it against the code.

---

## 7. Unresolved architectural ambiguities reported before implementing

1. **Whether a step whose container has no name in either published snapshot should be `null` or should
   refuse the transaction.** The directive requires that such addresses not be *claimed*, and it does not
   authorize refusing otherwise-valid content-restoring sequences. `null` was chosen and is documented as a
   contract amendment. If the architect requires non-nullability instead, the alternative is a refusal code,
   which would change observable behaviour for split-then-merge-back transactions.
2. **Whether the intermediate canonical bound should be the working-copy allowance or the result allowance.**
   The directive keeps the two distinct (F04 requirement 9), so the working-copy allowance is used for
   intermediate states. A transaction whose intermediate state is legal under the working-copy allowance but
   illegal under the result allowance is still caught at step 10f.
3. **Whether a no-change command should charge mapping-step allowance.** It publishes no step, so it charges
   none; the directive requires that a zero remaining mapping-step allowance not reject it. Recorded here
   because "actual work" for a no-change command is otherwise ambiguous.

No invented policy was needed beyond these three, each of which follows directly from the directive.
