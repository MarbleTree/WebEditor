# ADR-011 — Transactions, mutation commands and transaction-bound position mapping

**Status:** accepted foundation (implemented at WE-M1.4.1 and WE-M1.4.1-R1, authorized by WE-M1.4 directive revision 2.0;
the three text mutation primitives are implemented at WE-M1.4.2 and accepted at the WE-M1.4.2-R1 closure; **the two structural
mutation primitives are implemented at WE-M1.4.3** and accepted at the WE-M1.4.3-R1 architectural closure with its entry
correction; **the two mark mutation primitives are implemented at WE-M1.4.4** and hardened at WE-M1.4.4-R1, which is **finally
accepted and closed** through its mandatory entry corrections C01 and C02; **atomic multi-command execution is implemented at
WE-M1.4.5** and hardened at **WE-M1.4.5-R1** (mapping composition and transaction safety hardening), which is **finally
accepted and closed** at the **WE-M1.4.6 CP0** checkpoint; CP0 additionally corrects the intermediate counting ceiling so an
oversized intermediate model can no longer be mistaken for a model measuring exactly at the allowance; and the **WE-M1.4.6 integration
and verification implementation (WP1–WP6) is implemented, verified, architecturally accepted and verification closed**, which makes
this ADR **accepted and closed** and **WE-M1.4 complete within its authorized scope**. WP1–WP6 changed no decision in this ADR except
for the one ordering clarification recorded in its amendments section below)
**Date:** 2026-12-08 (WE-M1.4.6 integration amendments WP1–WP6; WE-M1.4.6 CP0 counting correction; WE-M1.4.5-R1 mapping hardening; WE-M1.4.5 multi-command amendments; WE-M1.4.4 mark mutation amendments; WE-M1.4.3 structural amendments 2026-12-06; WE-M1.4.2 implementation status 2026-12-05; WE-M1.4.1-R1 amendments 2026-12-04)
**Supersedes:** nothing. `adr/ADR-003-TransactionEngine.md` is the older v1-vs-v2 transaction decision and is
referenced, not replaced. `adr/ADR-010-LogicalPositionsAndSelections.md` remains the position and selection contract;
this ADR adds the mapping requirements that build on it.
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. The pinned upstream contract, its fixtures and its expectations are not
modified by this decision.

## Context

WE-M1.3-R1 delivered immutable snapshots, structural addresses, ownership-checked queries, container-relative logical
positions and cross-container selections, and closed four corrective findings plus an architectural closure patch. None
of it mutates: there is no way to change a document, and a position created against one snapshot cannot be used against
another. WE-M1.4 must add mutation and the mapping that connects an origin snapshot to a result snapshot without
weakening any of that, and without becoming WE-M1.5 (undo/redo) or a collaborative editor.

The open questions raised by WE-M1.4 directive revision 1.0 are resolved by revision 2.0 and recorded here: how a
transaction obtains a mutable document at all when every published model is immutable, where position mapping lives,
which coordinate space a multi-command transaction uses, what a mapping is allowed to remember, how formatting is
inherited, and where the undo/redo boundary sits.

## Decision

### AD-01 — Transaction execution and the private working copy

One pure entry point:

```ts
applyTransaction(snapshot, commands, options): TransactionResult
```

**The working copy route (the decision that could not be deferred).** A transaction that changes content needs a
mutable canonical model, because the accepted mutation surface is ordinary model mutation. The only authorized route to
one is the accepted pipeline: print the origin snapshot's own canonical text (`Snapshot.canonicalText()`) and read it
back through the accepted reader (`loadDocument`) with the transaction's resolved node allowance. Three alternatives
were considered and rejected:

1. *Hand the snapshot's owned model to the transaction.* Rejected: `Snapshot`'s model field is private and the snapshot
   layer's query surface is read-only by design (ADR-009). Widening that surface to expose an owned model would turn
   the snapshot into a mutable object and break the guarantee that a published snapshot never changes.
2. *Deep-copy the owned model inside the snapshot layer.* Rejected for this milestone: the copy would have to live in
   the snapshot factory to reach the owned model, which puts transaction state in the snapshot layer and makes the
   snapshot layer depend on the transaction layer — the dependency direction this milestone is required to keep
   `transaction → selection → snapshot/query → canonical model`.
3. *Round-trip through canonical text.* Chosen: it uses only published capabilities, keeps the snapshot layer untouched,
   and the reader re-validates the copy, so an unvalidated model cannot be produced by accident. The cost is O(document)
   per changed transaction, which is recorded as TD-42 rather than hidden; structural sharing and incremental
   validation stay out of scope (ADR-009, directive §10).

The copy is module-private: `acquireWorkingCopy` returns only whether the copy exists and how many nodes it holds. No
model, and no partially mutated model, is ever handed to a caller.

**Execution order is the contract.** Ownership → option proof → budget resolution → command-list proof and charge →
command normalization → semantic validation against the **origin** snapshot → working-copy budget → working-copy
acquisition → execution, final canonical validation, snapshot construction, mapping publication. Each step is placed so
that a refusal at that step has allocated nothing the next step would have allocated.

**Atomicity.** Any failed command or failed final validation aborts the whole transaction. Nothing escapes it: no
partial snapshot, no partial mapping, no working copy, and the origin snapshot is unchanged in every outcome.

**Outcomes.** `applied` (new validated snapshot plus mapping), `no-change` (the origin snapshot's own identity plus an
identity mapping), and refusal (`refused`, `invalid`, `snapshot-mismatch`). `snapshot-mismatch` is the existing lookup
status, kept verbatim, so a command naming another snapshot's container refuses exactly as the rest of the engine does.
A no-op never manufactures a new snapshot: an empty command list returns the origin snapshot itself.

### AD-02 — Command vocabulary and coordinate space

Seven command kinds exist and nothing else: `insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`,
`mergeBlocks`, `setMarks`, `clearMarks`. Each command record is proved against a closed key list before any field is
read, so a caller typo refuses the command rather than being ignored. No canonical inline, block or mark kind is
invented; the supported kinds and refusal conditions are tabulated in
`milestones/WE-M1.4-CommandCoverage.md`.

**All public command coordinates are in the origin snapshot's space.** For a multi-command transaction each supplied
address is validated against the origin snapshot, then mapped through the preceding successful commands'
transformations before that command executes; commands run in supplied order. An origin address is never reinterpreted
as a working-copy address, and a command may not implicitly target a newly created container through a fabricated
origin address — content created by one command is targeted by a later transaction. Transaction-local target handles
are deferred, not introduced.

`replaceSelection` is one atomic semantic operation, not a deletion and an insertion observed separately.

### AD-03 — Mapping lives in the transaction layer

Position mapping belongs to the transaction layer, not the selection layer:

```ts
mapPosition(mapping, position, options): MappedPositionResult
mapSelection(mapping, selection, options): MappedSelectionResult
```

The selection layer keeps no transaction dependency. A mapping is **derived from the commands that actually executed**
(one `MappingStepRecord` per executed command, plus `AddressCorrection` pairs for containers that moved), never from
comparing a before document with an after document.

**Ownership.** A mapping is published only through the module-private `publishMapping` path, which records it in a
`WeakSet` and binds its internal state (origin snapshot, result snapshot, steps, corrections) in a `WeakMap`.
`isOwnedMapping` is the runtime proof; a hand-built look-alike refuses with `transaction.mappingInvalid`. The published
record is frozen, its steps and corrections are frozen, and its identity is an opaque per-process token that is never
derived from a revision.

### AD-04 — Transformation semantics (specified now, implemented at WE-M1.4.2+)

The rules are fixed in `milestones/WE-M1.4-PositionMappingContract.md` before any mutation exists, so the primitives
implement a written contract rather than inventing one: insertion at P of L units (before/at/after, upstream maps
before the inserted content, downstream maps after it), deletion of `[A, B)` (inside collapses to A, both boundaries map
to the resulting boundary), replacement as one atomic transformation (empty replacement text follows deletion, empty
replacement range follows insertion), split (affinity chooses the original paragraph's end or the new paragraph's start)
and merge (second paragraph offsets shift by the first paragraph's pre-merge logical length). Unaffected containers keep
their logical content positions and receive corrected structural addresses. When no valid destination exists the
outcome is explicitly `unmappable`; an unrelated container is never silently chosen.

### AD-05 — Selection mapping and caret validity

Individual positions at the same logical boundary may map differently when their affinities differ, so logical equality
is no longer required to be preserved endpoint-by-endpoint. A **logically collapsed** selection maps as **one caret**,
using focus affinity by default, and its mapped anchor and focus stay logically collapsed. A non-collapsed selection
maps its endpoints independently, keeps endpoint roles, and re-derives the ordered range and direction through the
accepted selection contract on the result snapshot; the range may collapse when selected content is removed.

Cached grapheme validity is never carried across a mapping: the mapped position is re-read against the **result**
snapshot, so caret validity is the result's own. Logical mapping never snaps to a different grapheme boundary;
normalization happens only when the caller asks for it, explicitly, through the accepted selection contract.

### AD-06 — Formatting inheritance (specified, not implemented)

Insertion formatting comes from the accepted affinity-aware position context, preserving every applicable supported
mark rather than one. Inheritance at container start/end, adjacent runs, empty paragraphs, atomic and opaque inline
boundaries and replacement ranges is enumerated in the contract document; replacement formatting context is resolved
from the original replacement range **before** deletion, so deletion cannot expose unrelated content to inherit from.
If applicable formatting or metadata cannot be preserved safely, the operation refuses.

### AD-07 — Authored identity

Splitting preserves the original paragraph's identity and requires an explicit new ID for the tail; the engine never
invents one, so random IDs, timestamps and counters are not used. Merging keeps the first paragraph's identity and
refuses when removing the second would invalidate or ambiguously change an inbound reference; references are never
rewritten automatically.

### AD-08 — Mark mutation scope

`setMarks` and `clearMarks` require a non-collapsed selection inside one supported text-bearing container. `setMarks`
adds or updates only the explicitly requested supported mark kinds and preserves unrelated marks; `clearMarks` removes
only the explicitly named kinds. A collapsed formatting command is refused in this milestone — it is not persistent
typing state, and pending typing marks belong to future input integration.

### AD-09 — Canonical validity and preservation

Every changed result passes the accepted canonical validation and snapshot construction path, reusing existing
diagnostics. Transaction-specific codes are named `transaction.*`; a fault that is really a selection precondition
keeps the selection layer's own code, so the transaction layer never redefines an address, an offset or an affinity.
The reader's tolerated-warning policy (including empty text runs) is preserved, no new violation is introduced, no
unrelated content is repaired, and no new empty text run is generated. Opaque inline and block occurrences are never
mutated; a selection containing them may be inspected but mutation refuses.

### AD-10 — Determinism

Identical origin content, commands and effective options produce byte-identical canonical result serialization.
Snapshot identity is runtime-specific and is not required to match between runs. No wall-clock time, random number,
global mutable counter or unordered iteration determines canonical output. The one random value in the layer — the
mapping identity token — is runtime identity only and never reaches canonical output.

### AD-11 — Undo/redo boundary

WE-M1.4 returns the transaction result and the forward mapping only. No history stack, undo/redo command, inverse
transaction, persistent command log, replay service, persistent transaction ID or history coalescing is introduced;
WE-M1.5 defines those against this foundation.

### AD-12 — Runtime validation and resource management

Every new public record (command, selection, position, options, mapping, mapping options) is proved at runtime before
any field is read, and normalized into engine-owned frozen copies; caller-owned inputs are never mutated or frozen.
Eight transaction allowances are defined (`maxCommands`, `maxInsertedCodePoints`, `maxAffectedOccurrences`,
`maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`, `maxWorkingCopyNodes`, `maxResultNodes`) with
documented ceilings; the two node allowances inherit and are clamped to the origin snapshot's own node allowance, so a
transaction may work in a smaller space than its snapshot but never a wider one. The three selection enumeration
ceilings are reused and never bypassed. TD-34 and TD-40 stay registered; the transaction option record is new but is
built to the accepted prove-before-read rule, so it does not reproduce the known validation-before-use defect.

## Public surface placement

The transaction entry points are exported from `src/transactions/index.ts` and re-exported by `src/index.ts`; they are
**not** added to `src/api.ts`. `execution.ts` already imports `loadDocument` from `../api`, so putting `applyTransaction`
in `api.ts` would create a module cycle (`api → transactions → api`). `publishMapping` and `createIdentityMapping` stay
module-private exports: they are the construction path, reachable by callers only through `applyTransaction`'s result.

## Consequences

**Positive**

- Snapshots stay immutable and the snapshot layer stays untouched, so ADR-009 and ADR-010 keep holding unchanged.
- Dependency direction is enforced by construction: nothing in the snapshot, selection or canonical layers imports the
  transaction layer.
- Origin-coordinate commands plus recorded transformations make multi-command transactions deterministic and make the
  mapping independent of any document comparison.
- Proving budgets before allocation means a refusal costs a bounded amount of work and allocates nothing oversized.

**Negative / accepted costs**

- A changed transaction pays a full canonical print-and-re-read of the document (TD-42). Nothing in this milestone
  claims that full copying is suitable for interactive editing at every document size; the measured numbers in
  `milestones/WE-M1.4-Performance-Baseline.md` are the evidence, and structural sharing is deferred.
- Mapping is transaction-bound only. Mapping across unrelated snapshots, revision rebasing and collaborative
  transformation are out of scope and refuse.
- Commands cannot target content created earlier in the same transaction, so some authoring sequences need two
  transactions. Handles are deferred, not invented.
- Cross-container deletion, replacement and mark editing refuse, so a selection spanning containers is inspectable but
  not editable in this milestone.

## Verification

WE-M1.4.1: `tests/m14-1-transaction-lifecycle.test.ts` (69 tests) and `tests/m14-1-mapping-contract.test.ts` (33 tests)
— 102 new tests over the delivered contracts: ownership and fabrication refusal, option proof, command normalization and
caller independence, budget boundaries, origin-coordinate validation, no-change identity, mapping ownership, identity
mapping, affinity override, foreign-snapshot refusal, collapsed-selection mapping, direction preservation, explicit
normalization and the `unmappable` step outcome. The full TypeScript suite is **41 files / 872 tests** (770 inherited +
102 new), with no pre-existing test removed or weakened.

## WE-M1.4.1-R1 amendments

WE-M1.4.1-R1 is a corrective patch over this checkpoint. Every decision AD-01…AD-12 above remains in force; three are
amended at the implementation level and no decision was reversed:

- **AD-03 (mapping ownership)** is strengthened: the internal publication path proves that both the origin and the result
  snapshot are engine-owned before a mapping is constructed, and every mapped position, selection, mapping step and address
  correction carries an engine-owned frozen address and frozen structural path steps rather than a caller-owned reference.
  The supported module boundary is documented: `src/transactions/index.ts` re-exports only `applyTransaction`,
  `isOwnedMapping`, `mapPosition` and `mapSelection`.
- **AD-05 (selection mapping)** gains explicit normalization for a logically collapsed selection: with `normalize === true`
  the collapsed selection maps as one caret, that caret is normalized against the result snapshot, both endpoints use the
  normalized position, direction and collapse metadata are recomputed and logical collapse is preserved; with `normalize`
  omitted or `false` the logical mapped position is returned with no implicit snapping.
- **AD-12 (resource budgets)** gains bounded preflight work: inserted-text code-point length is measured only up to the
  remaining allowance, nested mark requests are capped, and diagnostic vectors are sliced with a `producerTruncated` marker.
  The working-copy pre-check is documented as a **conservative structural upper bound** (`structuralNodeCount() + 1`) and
  not as a canonical model-node guarantee; the difference is registered as TD-44.

`changed`, `anchorChanged` and `focusChanged` are defined as **full position comparisons** — container path, offset and
affinity — evaluated after explicit normalization, and `positionChanged()` implements exactly that definition.

Verification: six new suites `tests/m14-1-r1-{null-validation,settings-normalization,deep-ownership,selection-normalization,resource-budget,empty-lifecycle}.test.ts` (87 new tests), full suite **47 files / 959 tests**, no pre-existing test removed or weakened.

## WE-M1.4.2 implementation status

WE-M1.4.2 implements the text mutation primitives inside this decision. No decision AD-01…AD-12 was reversed, and no
new decision was introduced; the following are implementation states against the accepted decisions.

| Decision | State at WE-M1.4.2 |
|---|---|
| AD-01 (private working copy) | unchanged: the three text commands acquire the result through the same authorized canonical acquisition path, and no intermediate or partially validated copy escapes |
| AD-02 (vocabulary, origin coordinates) | unchanged: commands are still validated against the **origin** snapshot before any working copy is read |
| AD-03 (mapping in the transaction layer) | unchanged; `applyTransaction` now publishes executed steps instead of only identity steps |
| AD-04 (transformation semantics) | insertion, deletion and replacement replay implemented from executed mutations; split and merge replay remain deferred |
| AD-05 (selection mapping, caret validity) | unchanged and exercised: mapped carets are re-read against the result snapshot, collapsed selections map as one caret, anchor/focus roles are preserved otherwise |
| AD-06 (formatting inheritance) | implemented for the specified cases: the inserted text inherits the full applicable `marks` array of the affinity-selected adjacent **text run**; an absent or non-text neighbour inherits none. The container-start/empty-container and atomic-occurrence-boundary cases the contract left open are reported at WE-M1.4.2 and settled by architect answer C at WE-M1.4.2-R1 |
| AD-07 (authored identity) | preserved: no new inline kind or authored identity is manufactured, and the container keeps its identity across a text edit |
| AD-08 (mark scope) | untouched — mark commands still refuse `transaction.primitiveUnavailable` |
| AD-09 (canonical validity and preservation) | every changed result goes through the accepted validation and snapshot construction path; a canonically invalid replacement refuses the whole operation |
| AD-10 (determinism) | repeated identical inputs produce byte-identical canonical output; verified in the atomicity suite |
| AD-11 (undo/redo boundary) | untouched — no history, inverse or replay was introduced |
| AD-12 (resource management) | `maxResultNodes`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps` and `maxAddressCorrections` are now charged, all before the allocation they bound (§6.1 of the transaction contract) |

Two underspecified points are reported rather than decided: the replacement endpoint affinities `offset = A` downstream
and `offset = B` upstream (`WE-M1.4-PositionMappingContract.md` §5), and formatting inheritance where the affinity-selected
side is an empty container or an atomic occurrence. Both are implemented with the only behaviour consistent with the
surrounding contract and flagged for review.

Verification: seven new suites `tests/m14-2-{text-insertion,text-deletion,text-replacement,unicode-text-mutation,position-mapping,atomicity,resource-budgets}.test.ts` (161 new tests), full suite **55 files / 1,163 tests**, exit 0; 26 inherited assertions that encoded the former `transaction.primitiveUnavailable` boundary were updated, and one inherited unmappable-mapping test was re-expressed with a replacement test added so its coverage is preserved.

## WE-M1.4.2-R1 amendments

The architectural review approved the WE-M1.4.2 text mutation architecture and settled both points reported above. No
decision AD-01…AD-12 was reversed; the amendments below refine inside those decisions.

| Item | Amendment to this decision |
|---|---|
| Answer A (AD-04) | the replacement endpoint mapping is **formally approved** as the closed-interval rule in `WE-M1.4-PositionMappingContract.md` §5: `offset < A` unchanged, `offset > B` shifted by `L − (B − A)`, `A ≤ offset ≤ B` upstream → `A`, downstream → `A + L`. The reported-gap annotations are removed. General position mapping remains distinct from UI post-edit caret placement |
| Answer B | interior-grapheme endpoint refusal continues to reuse `selection.cursorNotCaret`; no new diagnostic code is introduced |
| Answer C (AD-06) | an empty inline-mark set is approved when the affinity-selected neighbour is absent, atomic or otherwise not a supported text run; an empty container inherits no inline marks; paragraph properties and document-level styles are preserved; the engine never searches across atomic occurrences for formatting and introduces no pending typing marks |
| Answer D (AD-06) | replacement inheritance uses the original ordered start and its affinity for non-collapsed selections, and the **original focus position and its affinity** for logically collapsed selections; inheritance is resolved before content is deleted or modified |
| Answer E (AD-12) | the `maxAffectedOccurrences` default is corrected to **1024** (ceiling 65536 unchanged) |
| Answer F (AD-09) | deleting a completely selected, supported, nonopaque atomic occurrence is approved (logical length one); an occurrence beginning at the deletion end is not selected; unsupported inline link occurrences keep refusing pending explicit semantic coverage review |
| Answer G (AD-09) | deleting all content of a `code` block answers the pinned `validation.blockPayloadInvalid` refusal atomically — the block is not converted, removed or filled with placeholder content |
| Answer H (AD-12) | TD-44 and TD-46 are retained; TD-47 and TD-48 may remain deferred with accurate documentation; this checkpoint does not expand into JavaScript sandboxing, and arbitrary caller-executed JavaScript stays distinguished from engine-controlled resource consumption |
| M14.2-F01 (AD-06, AD-07) | construction of newly inserted runs is separated from reconstruction of existing runs: an existing text-run slice preserves every applicable semantic field of the source run, and a merge is permitted only when the complete formatting and semantic metadata are equivalent. Edits that would require unsafe interpretation, duplication or removal of opaque metadata refuse with `transaction.resultInvalid` |
| M14.2-F02 (AD-12) | local normalization has an explicit window: at most the immediate neighbours of the edited range may participate, newly created runs are the only fold seeds, and a zero-length text run is a barrier. Pre-existing run boundaries outside the window are preserved, and every participating origin and created occurrence is charged before allocation |
| M14.2-F03 (AD-02) | a logically empty edit is recognised after ownership, command-shape, target and endpoint preconditions and answers `no-change` with the exact origin snapshot identity and an identity mapping, before working-copy acquisition |
| M14.2-F04 (AD-09) | tolerated zero-length text runs inside the affected window are preserved unless removal is explicitly authorized; unrelated canonical warnings are never silently repaired |
| M14.2-F05 (AD-09, AD-12) | the result snapshot inherits the origin's applicable model limits (depth family, diagnostics) rather than global defaults, and only an authorized transaction option may change them |

Verification: five new suites `tests/m14-2-r1-{metadata-preservation,normalization-window,empty-edits,zero-length-runs,inherited-limits}.test.ts` (73 new tests), full suite **60 files / 1,236 tests**, exit 0; all 1,163 inherited tests remain green, with the single documented F03 consequence described in `WE-M1.4.2-R1-Completion.md`.

## WE-M1.4.2-R1 closure amendments

The architectural review approved the shared planning/execution algorithm, the bounded normalization approach and the
zero-length occurrence preservation, and answered four further questions. No decision AD-01…AD-12 was reversed; the
amendments below refine inside those decisions and no new decision was introduced.

| Item | Amendment to this decision |
|---|---|
| Answer 1 (AD-09, AD-06) — metadata-bearing run partitioning | **conservative refusal is the current policy.** Until explicit semantic rules are authorized, a text run carrying opaque or unknown extension metadata must not be modified, split, removed or merged with another occurrence, and an inherited mark payload carrying the same hazard is excluded from inheritance selection. Preserving an unknown payload while changing the text it describes does not establish semantic preservation, and equality of two unknown payloads does not establish safe merge semantics. No general-purpose partitioning rule is authorized, and no extension-specific partitioning rule is introduced. Insertion at an adjacent valid boundary remains supported while the protected occurrence stays unchanged |
| Answer 2 (AD-09) — zero-length occurrences | **approved**: tolerated zero-length text runs are preserved as normalization barriers, together with their metadata, and no new empty text run is introduced |
| Answer 3 (AD-12) — effective depth inheritance | **exact limits are required**; reconstructing the depth family from the combined `depthBound` is not accepted because the combined value is not an invertible representation of the individual allowances. A narrowly scoped WebEditor snapshot-layer enhancement is authorized: the engine-owned `effectiveConstraintsOf` accessor returns frozen defensive copies of the snapshot's effective `ModelLimits`, `WireLimits` and `maxDiagnostics`, applied at both private working-copy acquisition and result snapshot construction. The public read-only summary is not widened, `DocumentPlatform` is untouched and the DJSON specification is unchanged. TD-49 is resolved |
| Answer 4 (AD-09) — successful-result warnings | presentation of warnings on an `applied` outcome is **deferred to WE-M1.4.6**; prevention of new or worsened tolerated violations is required now and is established through source-level mutation invariants plus targeted regression evidence, not through total warning counts alone and not through successful snapshot construction alone (that path accepts warnings) |
| CP01 (AD-09) | protected-run detection covers a run's own `x`/unknown payload **and** a mark payload carrying `x`/unknown; the window walk refuses separately for the split condition and for the modification/removal condition, and the merge fold treats either side being protected as a barrier |
| CP02 (AD-02) | every empty-edit branch of the three text commands requires the caret proof before committing `no-change`, so a logically collapsed selection is no longer accepted as sufficient proof of caret validity |
| CP03 (AD-01, AD-12) | the private working copy and the result snapshot are both acquired under the origin's effective constraints; transaction options may narrow an allowance but never widen an inherited one |
| CP04 (AD-09) | a successful text mutation cannot introduce or worsen a tolerated canonical violation; the zero-length text-run count of the target container is proved after normalization and a mismatch refuses with `transaction.resultInvalid` before any result or mapping is published |

## WE-M1.4.3-CP0 amendments (mandatory entry prerequisites)

The architect conditionally accepted WE-M1.4.2-R1 and authorized WE-M1.4.3-CP0: two corrections that must hold before
any structural mutation code is written. No decision AD-01…AD-12 was reversed; both refine inside AD-01 (budgets),
AD-09 (canonical preservation) and AD-12 (limit inheritance).

| Item | Amendment to this decision |
|---|---|
| C01 (AD-01, AD-12) — diagnostic allowance inheritance | the result snapshot's effective diagnostic allowance is the **narrowing** of the origin snapshot's allowance and the transaction override, never the override alone. `narrowedAllowance` is reused with `inheritedConstraints.maxDiagnostics`, so a caller cannot widen a snapshot's diagnostic capacity through a transaction, and the guarantee composes across successive transactions. The caller-facing reporting budget (`maxFindings`) remains a distinct, accepted quantity |
| C02 (AD-09) — warning-bearing mark protection | the semantic-protection policy of AD-09 is extended so that a mark set is unsafe when it contains an unknown mark type, an extension (`ext:`) mark type, or a simultaneous `color` + `highlight` pair — the three conditions the pinned validator turns into warnings (`validation.markUnknown`, `validation.extensionNameInvalid`, `validation.markConflict`). A mark is not assumed safe to partition or duplicate merely because it lacks an opaque payload. Conservative refusal is authorized where semantic safety cannot be established; the predicate is exported so structural and mark primitives reuse one policy without duplicating it. Presentation of warnings on an `applied` outcome remains deferred to WE-M1.4.6 |

**Supersession of one C02 condition (2026-12-21, WE-M1.4-A4).** C02's third condition — the simultaneous `color` + `highlight` pair — followed from the pinned validator emitting `validation.markConflict` for it. DocumentPlatform **Amendment A4** (DJSON r0.4.1) establishes normatively that the two marks set different properties and are independent, so the pair is no longer a warning and `markSetSemanticallySafe()` no longer lists it. Conditions (1) unknown mark type and (2) extension mark type are retained exactly as written, as is C02's reasoning: a mark is not assumed safe to partition or duplicate merely because it lacks an opaque payload, and one exported predicate is still shared by the text, structural and mark primitives. C01, every AD-01…AD-12 decision and the rest of this amendment are unchanged. See `WE-M1.4-A4-Completion.md` §3. **Formal acceptance (2026-12-22):** the Project Lead formally accepted and closed **WE-M1.4-A4** and its verification closure at head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) green, which also closes the coordinated DocumentPlatform–WebEditor Amendment A4 workstream; the acceptance changes no production code, test or contract and authorizes no later milestone.

Verification: two new permanent suites `tests/m14-3-cp0-diagnostic-inheritance.test.ts` (13) and
`tests/m14-3-cp0-warning-bearing-marks.test.ts` (20); full suite **65 files / 1,320 tests**, exit 0, with all 1,287
inherited tests green and **no inherited assertion changed**.

## WE-M1.4.3 amendments (structural mutation implementation)

WE-M1.4.3-CP0 is accepted and WE-M1.4.2-R1 receives final architectural acceptance, which authorizes the structural
implementation. No decision AD-01…AD-12 was reversed; the amendments refine inside AD-01 (lifecycle and budgets), AD-04
(transformation semantics), AD-05 (selection mapping and caret validity), AD-07 (authored identity), AD-09 (canonical
preservation) and AD-12 (limit inheritance).

| Item | Amendment to this decision |
|---|---|
| AD-04 — structural transformations specified and implemented | the §6 structural replay tables of `WE-M1.4-PositionMappingContract.md` are realized as `split` and `merge` mapping-step records. Split at `P`: offsets before `P` stay in the original, offsets after `P` move to the tail at offset − `P`, at `P` upstream affinity stays at the original end and downstream affinity moves to the tail start. Merge: first's offsets are retained, second's move onto first increased by first's pre-merge logical length. Unrelated positions keep their logical offsets and receive corrected structural addresses |
| AD-05 — caret validity across a merge join (AD-S02) | a merge may create a grapheme cluster across the former paragraph boundary, so caret validity is **recomputed against the result snapshot** and a mapped position may legitimately report `caret: false`. No mapped position is implicitly normalized or snapped; the existing explicit normalization API remains the only way to move a caret |
| AD-05 — cross-container selections | a valid mapped cross-container selection is **published**; cross-container selection representation is distinct from cross-container mutation authorization, and a valid mapped selection is never collapsed or refused merely because a text mutation cannot currently consume it |
| AD-07 — authored identity across structural edits | the original paragraph retains its authored identity in both commands; the split tail receives the explicitly supplied `newId` and there is no automatic ID generation. Command-shape validation of `newId` is separated from semantic collision checking against the origin document |
| AD-07 — reference safety | no reference rewriting or relocation is authorized. Removal of a paragraph identity with inbound references refuses, as does any operation requiring relocation. **Reported ambiguity:** the pinned reference vocabulary is registry-keyed only and edges are keyed by source node address, so an inbound reference to a document node has no representation; the limitation is registered rather than resolved by inventing a reference form |
| AD-09 — metadata and inline preservation | paragraph metadata is copied field-by-field from the pinned canonical BlockModel (`format`, `layout`, `styleId`) and never through a generic clone; authored identity, list/numbering attachments, comment/annotation attachments and unknown extension metadata are refused rather than carried. Inline occurrences move **whole**; the relocation policy (WE-M1.4.3-R1 F01) authorizes only `text`, `lineBreak` and `tab` with established semantic safety and refuses every other canonically accepted kind, because canonical acceptance is not evidence of relocation safety |
| AD-09 — zero-length occurrence ownership (AD-S01) | for a split at logical offset `P`, empty occurrences before `P` remain in the head and empty occurrences at or after `P` move to the tail, independent of affinity; relative ordering, complete metadata and tolerated duplicates are preserved and never duplicated or removed |
| AD-09 — warning safety (AD-S04) | the invariant is that no protected or warning-bearing occurrence is partitioned, duplicated or dropped. Splitting **does** reconstruct the straddling ordinary text run and merging **does** copy whole inline occurrences with their mark sets, so the accepted predicates `markSetSemanticallySafe()` and `protectedTextRun()` gate the boundary; paragraph `format`/`layout` copies were verified against the pinned validator to emit only error-severity diagnostics. Diagnostic truncation never establishes warning safety and final canonical validation remains mandatory |
| AD-01, AD-12 — bounded address correction | every materialized correction, including required descendant corrections, is charged against `maxAddressCorrections`; the preflight enumeration is remaining-budget-aware (WE-M1.4.3-R1 F02) and bounded in every dimension by the R1 closure patch CP01 — collection-index cursor frames, processed occurrences and child entries inspected capped at allowance + 1, peak pending traversal frames independent of subtree width, and no path or correction record allocated — and the refusal reason reports all five work figures; exhaustion refuses atomically. Compact prefix transformations remain a future optimization (TD-52) |
| AD-12 — complete resource accounting (AD-S03) | reconstructed text runs, copied supported formatting records, mark records, structural corrections and all applicable canonical nodes are accounted for, including **both** paragraph records each command touches in `affectedOccurrences` (the created tail from WE-M1.4.3-R1 F03 and the retained origin from the R1 closure patch CP02); result-node growth is predicted before the corresponding result structures are allocated **in the same accounting domain as the binding canonical gate**, through the shared `countShapeNodes` helper in `src/validation/model-shape.ts` (R1 closure CP03), and the accepted snapshot walk bound still enforces `maxResultNodes` over the whole result tree |
| AD-12 — vocabulary immutability | the exported validator mark vocabulary `KNOWN_MARK_TYPES` is now runtime-immutable (`Object.freeze`), so the transaction layer's protection predicate cannot be silently mutated at runtime |

Verification: six new permanent suites `tests/m14-3-split-block.test.ts` (47), `tests/m14-3-merge-blocks.test.ts` (25),
`tests/m14-3-structural-mapping.test.ts` (25), `tests/m14-3-structural-address-correction.test.ts` (20),
`tests/m14-3-reference-safety.test.ts` (15), `tests/m14-3-structural-atomicity.test.ts` (36); full suite **71 files / 1,488
tests**, exit 0, with all 1,320 inherited tests green and **no inherited assertion changed**.

## WE-M1.4.3-R1 amendments (corrective hardening)

The architect approved the core structural architecture and requested a focused corrective patch. No decision AD-01…AD-12
was reversed: F01 refines AD-09 (inline preservation) into a positive relocation authorization, F02 refines AD-01/AD-12
into remaining-budget-aware correction enumeration, and F03 completes the AD-12 accounting contract. The patch adds no
public entry point, no command kind, no lifecycle stage and no diagnostic code, and it keeps structural mapping replay
approved for single-command transactions only — ordered composition stays WE-M1.4.5's work.

Verification: three new permanent suites `tests/m14-3-r1-inline-relocation.test.ts` (26), `tests/m14-3-r1-address-enumeration.test.ts`
(14), `tests/m14-3-r1-resource-accounting.test.ts` (15); full suite **74 files / 1,543 tests**, exit 0, with all 1,488
inherited tests green and three inherited assertions updated with recorded justification (one reserved-kind relocation
refusal, two `maxAffectedOccurrences` boundaries moved by one). WE-M1.4.3 is not described as finally accepted until the
architectural review of this patch is complete.

## WE-M1.4.3-R1 architectural closure amendments (CP01 / CP02 / CP03)

The architect accepted F01 and requested three localized closure corrections. No decision AD-01…AD-12 was reversed and no
relocation coverage was expanded: CP01 completes the AD-01/AD-12 enumeration bound (the first iterative version stopped at
the allowance but still expanded child frames eagerly, so the visited count bounded processed occurrences only), CP02
finalizes the AD-S03 occurrence charge so both paragraph records a command touches are counted, and CP03 makes the AD-S03
result-node prediction agree with the accounting domain the binding canonical gate uses. The patch adds no public entry point,
no command kind, no lifecycle stage and no diagnostic code, does not modify the upstream canonical validator, and keeps
structural mapping replay approved for single-command transactions only.

Verification: four permanent suites `tests/m14-3-r1-inline-relocation.test.ts` (26, unchanged), `tests/m14-3-r1-address-enumeration.test.ts`
(21), `tests/m14-3-r1-resource-accounting.test.ts` (24), `tests/m14-3-r1-cp03-node-prediction.test.ts` (18); full suite **75
files / 1,577 tests**, exit 0, with all 1,488 inherited tests green and inherited assertions updated only where an accounting
rule or the relocation policy changed, each justified individually in `WE-M1.4.3-R1-Completion.md` §5. WE-M1.4.4 remains
unauthorized pending acceptance of this closure record.

## WE-M1.4.4 amendments (mark mutation implementation)

The architect authorized WE-M1.4.4 with one mandatory entry correction to the WE-M1.4.3-R1 record. No decision AD-01…AD-12
was reversed, no command kind, lifecycle stage, allowance or public entry point was added, and the canonical validator was
not modified.

**Entry correction (nested mark-value accounting).** The structural split prediction added `1 + content[straddle].marks.length`,
which counted only the immediate mark records of a reconstructed run and not the nested canonical model records a mark carries
(such as `Mark.value: ColorValue`). The prediction now adds `countShapeNodes(content[straddle], 'InlineItem', countingLimits).modelNodes`
for the complete additional inline subtree, reusing the accepted shared helper from `src/validation/model-shape.ts` rather than
defining a second counting rule. Payload-node accounting on the mark path was verified against the same helper. Regression
evidence: `tests/m14-4-entry-nested-mark-nodes.test.ts` (16 tests) — unmarked partition, a run carrying multiple simple marks, a
run carrying a colour mark with a `ColorValue` record, other marks carrying nested model records, shared mark-object references
charged by occurrence, the effective result-node allowance minus one / at it / plus one, predictable refusal before result
allocation, and failure atomicity.

**AD-08 realized.** `setMarks` and `clearMarks` execute for a non-collapsed selection inside one supported text-bearing
container (`paragraph`, `heading`, `code`); a collapsed mark command refuses `selection.selectionInvalid` and a cross-container
selection refuses `transaction.crossContainerUnsupported`. All 25 pinned mark kinds are nameable, with the 6 payload-validated
kinds proved against their pinned payload rules and the 19 bare kinds refusing any payload attribute; `ext:`-prefixed and unknown
kinds refuse `transaction.markInvalid` before any mark is copied, so no extension mark, registry definition or opaque payload can
be authored. `setMarks` replaces the whole record of each named kind and preserves every other mark verbatim; `clearMarks` removes
named kinds by kind only and reconstructs nothing when the kind is absent. Neither command toggles. **Corrected at WE-M1.4.4-R1
(F03/AD-M04): only 14 of the 25 recognized kinds are mutation-authorized — see the R1 amendments below.**

**AD-09 realized.** A request that would create a canonical mark conflict or duplicate refuses `transaction.markInvalid` rather
than being repaired, and a request that would introduce a new canonical warning never applies. The accepted CP0 protection
predicates are reused, not restated: a run carrying its own `x`/`unknown` payload, a mark payload bag, an unknown or `ext:` mark
type, or a simultaneous `color` + `highlight` pair may only be kept whole and untouched, so a command that would change its mark
set refuses `transaction.resultInvalid` while a command that changes nothing keeps it verbatim. Non-text occurrences inside the
selection are preserved verbatim and receive no mark; tolerated zero-length runs are preserved and no new empty run is created.

**AD-10 and AD-12 realized.** Local normalization touches only runs this command created or reconstructed, requires full-record
equivalence including every mark subtree, treats protected, opaque, atomic and zero-length occurrences as barriers, and charges
every inspected and materialized occurrence. `maxAffectedOccurrences`, `maxStructuralChanges` and `maxResultNodes` are charged
from the plan before any result structure is allocated, with result-node growth predicted through the accepted shape gate using
the same resolved allowance the final canonical gate enforces; `maxAddressCorrections` and `maxInsertedCodePoints` are charged
zero because mark mutation changes no offset and no address. Final canonical validation remains mandatory.

**Mapping.** The `mark` step kind is added to the replay surface and replays as a coordinate identity, so a changed formatting
result has an identity-coordinate mapping bound to a distinct owned snapshot, deliberately distinct from a no-change transaction
that returns the origin snapshot with `commandsApplied: 0`. Before this milestone a `mark` step was an unknown kind and made every
position in the container `unmappable`; the new replay case is what closed that gap.

**Reported ambiguities (not invented policy).** (1) `MarkRequest` is fully defaulted by normalization, so a supplied attribute
cannot be distinguished from a defaulted one: `setMarks` therefore replaces the whole record of a named kind and `clearMarks`
ignores payload attributes on a removal request. (2) Atomic, opaque and other non-text occurrences inside a selection are left
unmarked rather than refused, because the pinned contract defines no formatting semantics for them. (3) A protected run cannot be
repaired — a `color` + `highlight` pair cannot be cleared — since clearing it would require interpreting the mark set the
protection predicate refuses to interpret. (4) Bare `comment`, `insertion`, `deletion` and `formatChange` marks are canonically
valid but carry no revision semantics in this milestone.

Verification: five new permanent suites `tests/m14-4-entry-nested-mark-nodes.test.ts` (16), `tests/m14-4-mark-formatting.test.ts`
(45), `tests/m14-4-mark-protection.test.ts` (21), `tests/m14-4-mark-mapping.test.ts` (23), `tests/m14-4-mark-budget.test.ts`
(31); full suite **80 files / 1,713 tests**, exit 0, with all 1,577 inherited tests green and four inherited assertions updated
with recorded justification — each previously asserted the `transaction.primitiveUnavailable` boundary this milestone moved, and
one canonical hex-colour form was corrected. WE-M1.4.5 remains unauthorized pending architectural acceptance of WE-M1.4.4.

## WE-M1.4.4-R1 amendments (mark mutation corrective hardening)

The architect authorized WE-M1.4.4-R1 for implementation against WE-M1.4.4's delivered code. No decision AD-01…AD-12 was
reversed, no command kind, lifecycle stage, allowance or public entry point was added, the canonical validator was not modified,
and the transaction architecture was not redesigned. WE-M1.4.3-R1 is **formally accepted and closed** by this revision: its
entry correction `a131166a93d02cf8298dd2e0721b5080388ca134` satisfies the nested mark-value accounting requirement, and the
architect independently verified Linux CI run `47698766658` (conclusion success) for documentation head
`ed71b1a61f4b24cc63d7a71549a82a4f4da9731b`.

**AD-M01 — Mark replacement.** `setMarks` performs **whole-record replacement** of the named kind; `clearMarks` performs
**kind-only removal**. Unrelated marks are preserved. There is **no attribute-level merge and no toggle semantics**. TD-56
stays open, because `MarkRequest` normalization still cannot distinguish a supplied attribute from a defaulted one.

**AD-M02 — Non-text occurrences.** Atomic, opaque and other non-text occurrences inside a formatting selection are left
**untouched**; formatting applies only to supported ordinary text. A selection covering only non-text occurrences may commit as
**no-change**, and success therefore does **not** imply that every selected occurrence was formatted. Protected text that would
require modification is never silently skipped — such an operation refuses **atomically**. TD-59 stays open.

**AD-M03 — Protected-content repair.** Existing warning-bearing and unsupported semantic content receives **conservative
refusal**: ordinary formatting commands are **not document-repair operations**. Explicit repair operations remain deferred
(TD-57).

**AD-M04 — Mutation authorization.** Canonical **recognition does not establish mutation authorization**. The authorized
mark kinds are exactly `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`,
`hidden`, `color`, `highlight`, `link`, `style` (14). The known kinds `font`, `fontSize`, `letterSpacing`, `scale`, `position`,
`language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange` (11) are **deferred**: both commands refuse a request
naming one, their existing semantics are not invented, documents carrying them stay readable, and their records are preserved by
unrelated operations where semantic preservation is established. The revision family additionally becomes a partition and merge
barrier, because partitioning or merging such a run changes which text the revision covers. **WE-M1.4.5 entry correction C01
resolves TD-61:** the barrier is no longer mark-command-local. `src/transactions/protection.ts` owns one shared predicate
`protectedMutationRun()` — ordinary protected content **or** a revision-family mark — consumed by the text, structural and mark
primitives alike, so revision-family content cannot have its text or marks modified, be partitioned or duplicated, be removed,
be merged with another occurrence, be inherited into newly inserted text, or be relocated into a different semantic context,
while untouched occurrences are preserved. The predicate stays contextual: a deferred known formatting kind such as `font`
or `language` is not unsafe merely because authoring it is deferred. TD-58 stays open and is reworded.

**F01 — Valid local slice coordinates.** The WE-M1.4.4 partition arithmetic could produce a **negative** tail length for a run
lying wholly inside a multi-run selection, and relied on out-of-range behaviour of the code-point slicer. One shared internal
calculation (`partitionWindowRun`) now clamps both selection coordinates into the run's own span and is used by planning, node
prediction and execution. Invariants proved in `tests/m14-4-r1-partition.test.ts` (15): nonnegative offsets within the source
run's logical length, positive selected length, produced slice lengths summing to the original run length, concatenation exactly
the original text, no Unicode normalization, no new zero-length runs, and no dependence on out-of-range helper behaviour.

**F02 — Bounded mark planning.** WE-M1.4.4 materialized a replacement-plan entry and a resulting mark collection for the whole
affected window **before** checking the final affected-occurrence allowance. R1 locates the window by binary search over the
container's accepted prefix index, refuses the window's lower bound **before any plan entry exists**, charges origin occurrences,
planned runs and normalization neighbours incrementally, and stops as soon as the effective allowance is exceeded. Planning work
is reported through counters — origin occurrences inspected, replacement-plan entries created, planned reconstructed runs, mark-set
materialization evidence, normalization candidates — measured at **2 of 600 occurrences inspected under an allowance of 5**. Timing
is not treated as evidence of bounded work. The accepted full working-copy architecture is preserved; no new public allowance was
introduced.

**F04 — Node prediction basis.** The mark prediction measured reconstructed runs **before** local normalization, reporting a
pre-normalization materialization bound as the result-node count. R1 measures the affected region **after** the normalization window
and merge groups are known: `originShape.modelNodes − originRegionNodes + resultRegionNodes`, with both regions counted through the
accepted `countShapeNodes` helper and no divergent counting definition. Three quantities are distinguished: the pre-normalization
materialization bound (charged against `maxAffectedOccurrences`), the normalized canonical result-node count (the prediction) and
the effective inherited model allowance (the narrowed `maxNodes` the final gate uses). `maxResultNodes` is **not** redefined. Measured
consequence: the 200-run partial-formatting selection requires **81** result nodes where WE-M1.4.4 predicted 336. The accepted
limitation — the prediction prices nodes, not the length of a merged run, so `maxTextRunCodePoints` remains a final-gate backstop
rather than a preflight refusal — is recorded as TD-62.

**F05 — Normalization materialization.** The bounded normalization window is retained, but the accepted pairwise fold
re-materialized the accumulated text at every step; R1 collects each merge group's fragments and materializes the merged run **once**,
in the shared pass used by both the text and mark paths, and the pairwise helper was removed as dead code. Metadata equivalence, the
window bounds and every protected, atomic, opaque and zero-length barrier are preserved, and no global normalization was introduced.
Performance documentation no longer attributes the difference between total transaction latency and isolated working-copy acquisition
to acquisition alone, and makes no linear-or-quadratic materialization claim from synthetic timing.

Verification: four new permanent suites `tests/m14-4-r1-partition.test.ts` (15), `tests/m14-4-r1-authorization.test.ts` (48),
`tests/m14-4-r1-planning.test.ts` (12) and `tests/m14-4-r1-nodes-normalization.test.ts` (12); full suite **84 files / 1,800 tests**,
exit 0, with all 1,713 inherited tests green and **one** inherited assertion updated with recorded justification — the bare-kind
sweep in `tests/m14-4-mark-formatting.test.ts` asserted that all 19 bare pinned kinds are applied by `setMarks`, which encoded the
F03 defect, and is now split into the authorized half (applied) and the deferred half (refused by both commands). WE-M1.4.4 and
WE-M1.4.4-R1 were **not** described as finally accepted at that time, and WE-M1.4.5 was then unauthorized pending that acceptance.
**Superseded by the WE-M1.4.5 entry corrections:** WE-M1.4.4-R1 is now **finally accepted and closed** — the architect accepted
F01–F05 conditionally and required the mandatory entry corrections C01 (shared revision-family protection, resolving TD-61) and
C02 (documentation reconciliation), both implemented and verified — which authorized WE-M1.4.5 to proceed. See the WE-M1.4.5
amendments section below and `WE-M1.4.4-R1-Completion.md` §13.

## WE-M1.4.5 amendments (atomic multi-command execution)

No decision AD-01…AD-12 is reversed or amended. WE-M1.4.5 **realises** the decisions that earlier checkpoints had specified
but not yet implemented: AD-01's single private canonical working copy is now acquired once for a whole command list rather
than once per command; AD-02's origin coordinate space is now the operative rule for every command in that list; AD-03's
transaction-owned mapping now composes; AD-04's transformation semantics now replay in execution order; AD-05's selection
mapping and caret recomputation are re-evaluated at every command boundary; AD-09's canonical validity and preservation gates
run once over the final model; AD-10's determinism is asserted over the composed mapping; AD-11's undo/redo boundary is now
the whole transaction rather than one command; and AD-12's accounting is cumulative across the list. AD-06, AD-07 and AD-08
are untouched. The milestone adds no public entry point, no command kind, no allowance, no status and no diagnostic code.

| Area | What was implemented |
|---|---|
| Working copy (AD-01) | at most one private canonical working copy per transaction, with its transaction-local view rebuilt only when another command remains to execute against it, so the final model is bounded by `maxResultNodes` alone and every intermediate model is bounded by `maxWorkingCopyNodes` |
| Current-state resolution | `src/transactions/workingState.ts` supplies a narrow transaction-local view over the private model — structural address resolution, logical inline offsets, grapheme and caret validity, current text-container classification, identity and reference safety, effective model constraints — implementing the same six-member surface the primitives already consumed via `src/snapshot/surface.ts`. Derived indexes are permitted; a second authoritative document representation is not, and nothing escapes the public API |
| Mapping composition (AD-03/AD-04) | TD-55 resolved: `src/transactions/mapping.ts` holds `groups: AddressCorrection[][]` parallel to the step list and `replayThrough` applies each command's correction stage immediately after that command's step. A structural address correction therefore occurs at its own point in the sequence, never as one global phase after all text and mark steps. No mapping is derived from a before/after text diff and no transformation is inferred from canonical equality |
| Selection mapping (AD-05) | a logically collapsed origin selection maps as one caret under the focus-affinity rule, so differing endpoint affinities cannot make it noncollapsed; a noncollapsed selection maps anchor and focus separately with roles preserved; caret validity is recomputed in the current working state, and a command whose mapped endpoint is no longer a valid caret refuses rather than being snapped |
| Accounting (AD-12) | the eight allowances are not reset per command. Command count, inserted code points, affected occurrences, structural changes, mapping steps and address corrections accumulate; repeated work on the same occurrence is charged again. `maxWorkingCopyNodes` and `maxResultNodes` stay size constraints rather than cumulative sums, so an oversized intermediate model is refused even when a later command would shrink it |
| Atomicity (AD-09) | all-or-nothing at every boundary: a failure in the first, a middle or the final command discards the private working state, publishes no snapshot and no usable mapping, and leaves the origin's canonical bytes identical. Final canonical validation stays mandatory, and a later command never silently repairs an intermediate violation an individual primitive was required to refuse |
| Undo/redo boundary (AD-11) | the transaction, not the command, is the boundary. A transaction that performs actual canonical transformations is treated as applied even when its final canonical bytes equal the origin's, so the composed mapping survives a content-restoring transaction. This is the property a history milestone would rely on, and it is documented rather than consumed here |

Verification: four new permanent suites `tests/m14-5-composition.test.ts` (22), `tests/m14-5-mapping.test.ts` (20),
`tests/m14-5-atomicity.test.ts` (31) and `tests/m14-5-no-change.test.ts` (12); full suite **89 files / 1,955 tests**, exit 0,
with all 1,868 inherited tests green and **thirteen** inherited assertions across six files updated with recorded justification
— each one encoded the retired `transaction.primitiveUnavailable` refusal for a command list longer than one, and each is
documented individually in `WE-M1.4.5-Completion.md` §8. WE-M1.4.5 is **not** described as finally accepted anywhere in this
ADR; it is ready for architectural review, and WE-M1.4.6 remains unauthorized pending that review. Full report:
`WE-M1.4.5-Completion.md`; plan: `WE-M1.4.5-MultiCommandPlan.md`.

## WE-M1.4.5-R1 amendments (mapping composition and transaction safety hardening)

No decision AD-01…AD-12 is reversed, amended or reinterpreted. WE-M1.4.5-R1 **corrects the realisation** of AD-03, AD-04
and AD-12 in three ways the approved architecture already required and the WE-M1.4.5 implementation had not fully delivered,
and it adds no public entry point, no command kind, no status, no diagnostic code and no allowance key.

| Area | Correction |
|---|---|
| Replay lifecycle (AD-04) | F01: rebound suppression is **stage-local**. A structural step that relocates a position suppresses only the correction group anchored to that same stage; every later stage corrects the relocated position normally. Before the correction the flag persisted across stages, so a rebound by an earlier command silently skipped the address shifts a later command produced — a mapped target could land in unrelated content that would have **accepted** the offset. Public mapping and subsequent-command resolution share the same corrected `replayThrough` |
| Mapping representation (AD-03) | F02, resolving TD-64: stage-relative pre- and post-transformation paths are kept in engine-owned frozen `StageReplay` records, and each **published** address is qualified by the snapshot that actually names it. `MappingStepRecord.container` becomes `SnapshotAddress \| null` — the only public record change, with its compatibility impact recorded in `WE-M1.4.5-R1-MappingPlan.md` and `migration-log-v2.md`. No transaction-local working-view token escapes, and single-command mapping behaviour is byte-identical |
| Correction provenance | F03: net origin→result corrections are composed through a transaction-local **occurrence ledger** (`originPath`, `current`, `retired`, `enumerated`) rather than path-key membership, so a created occurrence is never published as if it had an origin address and a retired occurrence is never published as a surviving correction, while all actual correction-enumeration work is still charged. **The closure patch (C01) closes the ledger's lazy-population gap:** an original paragraph no earlier command moved is absent from the ledger, and reading that absence as "no target" made a `merge` step omit the retired paragraph's origin-qualified `targetContainer`; retirement now establishes provenance first |
| Intermediate bounds (AD-01/AD-09) | F04: the working-copy size bound is measured in the **complete canonical model-node** domain through the accepted shape gate, and the inherited per-run text-length rule is enforced on every intermediate state, because a structural walk counts strictly fewer things than the canonical model-node count. Final canonical validation stays mandatory |
| Accounting (AD-12) | F05: a command that performs chargeable planning work may not bypass the affected-occurrence allowance by returning no-change; a command whose completed plan proves a canonical change refuses a spent mapping-step allowance **before** materializing a result it could not publish; and refusal prose reports the remaining allowance, which is what the implementation compares against |
| Consequence for callers | a mapping's published addresses are now trustworthy per-snapshot rather than per-stage, a step container can be `null` when its container was created and retired inside the transaction, and an intermediate state can no longer exceed the inherited canonical model-node allowance unnoticed. A command still cannot name a container this transaction created |

Verification: four new permanent suites `tests/m14-5-r1-rebound.test.ts` (13), `tests/m14-5-r1-records.test.ts` (17),
`tests/m14-5-r1-intermediate.test.ts` (12) and `tests/m14-5-r1-accounting.test.ts` (17); full suite **93 files / 2,014 tests**,
exit 0, with all 1,955 inherited tests green and **six** further inherited assertions in `tests/m14-5-atomicity.test.ts` and
`tests/m14-5-mapping.test.ts` superseded with recorded justification (the model-node bound domain, the preflight refusal point,
and the nullable step container). The closure patch adds `tests/m14-5-r1-closure.test.ts` (18) and supersedes one further
assertion in `tests/m14-5-r1-records.test.ts` (the published net list's ordering), bringing the suite to **94 files / 2,032
tests**. WE-M1.4.5 and WE-M1.4.5-R1 are **not** described as finally accepted anywhere in this ADR; they have **conditional**
architectural acceptance pending the closure review recorded in `WE-M1.4.5-R1-Completion.md` §14, and WE-M1.4.6 remains
unauthorized pending final acceptance. Full report: `WE-M1.4.5-R1-Completion.md`; plan: `WE-M1.4.5-R1-MappingPlan.md`.

## WE-M1.4.5-R1 closure patch amendments (provenance and ordering reconciliation)

The closure patch changes no decision AD-01…AD-12, no public entry point, no command kind, no status, no diagnostic code,
no allowance key and no public record shape. It corrects two details behind the shapes above and states one rule this ADR
had previously only implied.

| Area | Amendment |
|---|---|
| Merge-target provenance (AD-03, C01) | the occurrence ledger is populated lazily, so an original paragraph no earlier command moved is absent from it. Retirement now establishes that paragraph's provenance before retiring it: an occupant absent from the ledger has never been moved by any stage, so the stage-relative path the stage reports for it is also its origin path, and a ledger record is synthesized. A `merge` step therefore publishes the retired paragraph's origin-qualified `targetContainer` even in an ordinary single-command merge. Content created inside the transaction is still recognised as created and keeps a `null` origin address, so no fabricated origin address is published, and an occurrence with no legitimate published address keeps the accepted `null` |
| Net-correction ordering (AD-03, C02) | the published `addressCorrections` list is ordered by **origin document path**. This is the ordering the accepted single-command behaviour already produced, because one stage enumerates its corrections over the affected siblings in traversal order; ledger insertion order is first-encounter order, which is deterministic but follows the accident of command sequencing. The internal per-stage `StageReplay` groups stay in execution order and are never re-sorted, so replay semantics and the cumulative correction charges are untouched |
| Enumeration marking (C02) | a correction group reaching an occurrence the ledger already tracks marks it `enumerated`, leaving its `originPath` and `current` as the ledger established them. Today every already-tracked entry is already enumerated, so this is defensive correctness for the invariant the published list relies on |
| Coordinate spaces (AD-02, C03B) | the four spaces are now normative: **occurrence identity** (a `SnapshotAddress` qualified by the snapshot that actually names the occurrence — origin or result, or `null`); **execution-stage offsets** (the `startOffset`/`endOffset`/`removedLength`/`insertedLength` a command used against the state that existed when it ran); **internal stage-relative replay coordinates** (engine-owned frozen `StageReplay` paths, unreachable publicly); and **fully resolved public mapped positions** (what `mapPosition`/`mapSelection` return after replay and re-read). A public step's execution-stage offset is **not** necessarily a valid offset in the snapshot identified by that step's `container` address, and public step records are never directly replayable snapshot positions |
| Intermediate counting guarantees (AD-01/AD-09, C03A) | the intermediate gate charges **two** counters against the working-copy allowance — the complete canonical model-node counter and the preserved payload-node counter — and separately enforces the inherited per-run text-length rule. The counting allowance is raised to `MODEL_NODE_CEILING` so a tripped gate reports its true size. The one inconclusive corner (an allowance exactly at that ceiling, where a truncated tally equals rather than exceeds it) was reported here as resolved by the mandatory final canonical validation and left uncorrected, on the reasoning that refusing at equality would falsely reject a legitimate exactly-ceiling-sized model. **That reasoning did not hold — deferring detection is not sufficient, because a later command can shrink an oversized intermediate model back inside the allowance before publication — and the WE-M1.4.6 CP0 checkpoint corrects it** (see the section below) without refusing at equality |
| Consequence for callers | a `merge` step's retired paragraph now names an origin address whenever it is a genuine origin occurrence; the published net list is in document order; and a step's offsets must not be reused as coordinates in the snapshot its `container` names — call `mapPosition` or `mapSelection` instead. History, undo/redo and inverse mapping remain unauthorized |

Verification for the closure patch: `tests/m14-5-r1-closure.test.ts` (18 tests — 11 merge-target provenance and 7 net-ordering
and enumeration cases), full suite **94 files / 2,032 tests** exit 0, `tsc --noEmit` exit 0, 53 pinned upstream fixtures at
19 accept / 34 refuse, 64 canonical byte-stability tests, 68 revision-family protection tests, 122 .NET tests, Playwright 2/2
and live Blazor interop 2/2 against the published bundle. Full report: `WE-M1.4.5-R1-Completion.md` §14.

## WE-M1.4.6 CP0 amendments (intermediate counting ceiling)

CP0-A is the mandatory entry condition for WE-M1.4.6. It changes no decision AD-01…AD-12, no public entry point, no command
kind, no status, no diagnostic code, no allowance key and no public record shape. It closes the one corner the closure patch
above reported rather than corrected.

**The ambiguity, restated.** `countShapeNodes` truncates by refusing to descend once a counter reaches its allowance, so a
returned tally is capped at that allowance. The gate compares the tally with the working-copy allowance using a greater-than
test. When the two allowances are equal — which is what `workingCopyModelLimitsOf` (`execution.ts:321-331`) produces, since it
narrows the counting allowance to `min(inherited, maxWorkingCopyNodes)` — a capped tally and an exact tally are the same number.
That configuration is **legal**, not hypothetical: `rejectInvalidModelSettings` validates `maxNodes` inclusively against
`MODEL_NODE_CEILING` (`validation/limits.ts:169`), and the inheritance chain preserves an allowance already at the ceiling
(`transactions/limits.ts:83`, `:126-131`). Deferring the case to final canonical validation does not close it, because the working
view is rebuilt after every changing command (`execution.ts:1140`) and a shrinking command can bring an oversized intermediate
model back inside the allowance before publication.

**The correction, as an AD-01/AD-09 consequence.** Two mechanisms, both internal:

| Mechanism | Where |
|---|---|
| A bounded count states whether it stopped early | `src/validation/model-shape.ts` — `ShapeTally.modelCountIncomplete` and `.payloadCountIncomplete`, set at every truncation site before the limit-report latch, surfaced by `runShapeGate` and `countShapeNodes` |
| The counting allowance is kept strictly above the comparison allowance | `src/transactions/structuralMutation.ts` `countingLimitsOf(modelLimits, countingCeiling)` — **raise-only**, so no caller can lower a real allowance through it; `src/transactions/workingState.ts` counts under `countingCeiling > maxNodes ? countingCeiling : maxNodes + 1` (`:276`, default ceiling `MODEL_NODE_CEILING`, so the boundary can reach `MODEL_NODE_CEILING + 1` when the allowance already sits at that ceiling) and refuses when the tally exceeds the allowance **or** stopped early (`:280`). The boundary belongs to the counting domain; the public model allowance stays `maxNodes` |

A refusal whose count stopped early appends a sentence naming its figure as a lower bound, so the diagnostic is truthful about
what it measured. Legitimate exactly-at-allowance models are still accepted, no allowance is widened, and the two structural
growth predictions (`structuralMutation.ts:888-890`, `:1165-1170`) are left unchanged because each adds only nodes the walk already
charged, so their tallies provably cannot reach the boundary.

**What CP0 does not claim.** TD-65 stays open: the gate still runs at view rebuild, so an oversized intermediate model is still
materialized once before it is refused. CP0 makes the *count* trustworthy, not the materialization point earlier.

Verification for CP0: `tests/m14-6-cp0a-counting-boundary.test.ts` (24 tests), full suite **95 files / 2,056 tests** exit 0,
`tsc --noEmit` exit 0, 53 pinned upstream fixtures at 19 accept / 34 refuse, 64 canonical byte-stability tests, 68 revision-family
protection tests, 122 .NET tests, Playwright 2/2 and live Blazor interop 2/2 against the published bundle
(389,527 bytes, SHA-256 `cdc23689d08e8ff11d867043f7b23f497a9491097cfba456407a38c6cbbd13fb`). Full report:
`WE-M1.4.6-CP0-Completion.md`.

## WE-M1.4.6 integration amendments (WP1–WP6)

The integration milestone changes no decision AD-01…AD-12 and adds no public entry point, command kind, status, diagnostic code,
allowance key or record shape. It verifies this ADR against the implementation, and it settles one ordering question that CP0
had left imprecise.

| Amendment | What is now normative |
|---|---|
| **Document order is canonical traversal order (AD-I02)** | The published net `addressCorrections` list is ordered by the **canonical traversal order** the engine itself walks (`ENGINE_API.md` §4): an occurrence precedes its own descendants, and a node's children are visited container by container in the fixed order of that table, each container in authored order. The internal comparator previously ranked sibling containers by container **name**, so a block's nested `blocks` container sorted ahead of that same block's `content`, `items`, `columns` and `rows` containers — the opposite of the documented order — and a correction to a block nested inside an extension block published before a correction to that block's own inline content, list items or table rows. The comparator now ranks sibling containers by the documented container order for the parent kind (`src/traversal/types.ts` `compareDocumentOrder`, falling back to name comparison for containers outside that vocabulary), keeps a prefix before its descendants, and is shared with the block reading-order index in `src/selection/story.ts` so the two orderings cannot drift. The set of published records, their contents and their snapshot qualification are unchanged. Structural addresses are document paths — registry, metadata and preserved payload paths are not structural addresses and never enter this list |
| **Forward-only mapping; history architecture undecided (AD-I04)** | This ADR specifies forward mapping from origin coordinates to result coordinates and nothing else. It does **not** require per-command retained snapshots, per-command inverse transformations, or any other history design. Whether WE-M1.5 keeps transaction-level snapshots, a persistent structural log, or another representation is an open architectural question to be decided in WE-M1.5's own review, and nothing in this ADR should be read as pre-committing it |
| **Public surface is exactly this ADR's surface (WP1)** | The exported transaction and mapping API is audited by a permanent suite (`tests/m14-6-public-api-audit.test.ts`, 57 tests): seven command kinds, the documented option keys and defaults, the four result statuses, the record fields and their nullability, and the absence of internal working-view, stage-relative or occurrence-ledger representations from the public exports. No unnecessary public expansion is permitted, and none was found |

Verification for the integration milestone: `tests/m14-6-public-api-audit.test.ts` (57), `tests/m14-6-integrated-commands.test.ts`
(21), `tests/m14-6-mapping-integration.test.ts` (32) and `tests/m14-6-o02-counting-consumers.test.ts` (15), `e2e/blazor/transaction-verification.spec.ts`
(7 live-host specs) and `e2e/blazor/interop.spec.ts` (2), and the three compiled-module browser specs `e2e/engine/module-loading.spec.ts`,
`e2e/engine/selection-runtime.spec.ts` and `e2e/engine/transaction-runtime.spec.ts` (4 tests), full suite **99 files / 2,181 tests** exit 0, `tsc --noEmit` exit 0, 53 pinned upstream
fixtures at 19 accept / 34 refuse, 64 canonical byte-stability tests, 68 revision-family protection tests, 77 R1 regression tests,
24 CP0-A counting-boundary tests, 123 .NET tests, Playwright 4/4 and live Blazor interop 9/9 against the published bundle
(389,556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, served byte-identical through the
Blazor host). Full report: `WE-M1.4.6-Completion.md`.

**Acceptance.** The architect accepted WE-M1.4.6 and closed WE-M1.4 on **2026-12-08** (reviewed head `19d57748427097e38201e904cc9bc881f655cb3f`,
implementation head `2b336653d018e8cb6db165790d30393ec0432ce6`, verified by Linux CI runs `48186839645` and `48190781706`, both `success`).
The amendments above are therefore **accepted normative behaviour**, and the shared canonical document-order comparator is approved as
the single ordering definition for both structural correction publication and selection reading order. Two conditions travel with the
acceptance: the counting-consumer safety argument in `WE-TECHNICAL-DEBT.md` §25 holds only while every prediction site counts a
**validated private working state**, and must be re-established if a future architecture bypasses that gate; and the history architecture
remains **undecided**, so nothing here pre-commits WE-M1.5 to per-command snapshots or inverse transformations. No further change to
this ADR is authorized by the WE-M1.4 closure, which is documentation-only.
