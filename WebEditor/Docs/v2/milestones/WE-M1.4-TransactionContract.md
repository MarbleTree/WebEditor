# WE-M1.4 — Transaction contract

**Status:** delivered at WE-M1.4.1 (contracts, ownership, budgets, identity mapping); the three text mutation primitives (`insertText`, `deleteSelection`, `replaceSelection`) are delivered at WE-M1.4.2 (see §11); the two structural mutation primitives (`splitBlock`, `mergeBlocks`) are delivered at WE-M1.4.3 (see §15) with the WE-M1.4.3-R1 corrective amendments and their architectural closure recorded in §16, including the mandatory WE-M1.4.3-R1 entry correction to nested mark-value node accounting; the two mark mutation primitives (`setMarks`, `clearMarks`) are delivered at WE-M1.4.4 (see §17) with the WE-M1.4.4-R1 corrective amendments and their mandatory entry corrections recorded in §18; **multi-command execution is delivered at WE-M1.4.5 (see §19)**, hardened at **WE-M1.4.5-R1** and at that hardening's **closure patch (C01–C03)**, which are **finally accepted and closed** at the **WE-M1.4.6 CP0** checkpoint; **WE-M1.4.6 integrates and verifies this contract end to end (see §20)** — implemented and verified, awaiting that milestone's architectural review
**Corrective amendments:** applied at WE-M1.4.1-R1 (see §10) — null-safe runtime validation, settings normalization before use, deep ownership of mapped records, selection normalization and change metadata, resource-budget preflight, empty-transaction lifecycle ordering, single-capture normalization of caller data (M14.1-F07)
**Date:** 2026-12-08 (WE-M1.4.6 integration amendments; WE-M1.4.5 multi-command amendments; WE-M1.4.4 mark mutation amendments; WE-M1.4.3-R1 closure amendments 2026-12-06; WE-M1.4.3 structural amendments 2026-12-06; WE-M1.4.2 amendments 2026-12-05; WE-M1.4.1-R1 amendments 2026-12-04)
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. See `adr/ADR-011-TransactionsAndPositionMapping.md` for the decisions and
`WE-M1.4-CommandCoverage.md` for the vocabulary matrix.

## 1. The entry point

```ts
applyTransaction(snapshot: unknown, commands: unknown, options: unknown): TransactionResult
```

Published from `src/transactions/index.ts` and re-exported by `src/index.ts`. It is total: it returns a result object,
never throws for malformed input, and never hands out a partially constructed document, snapshot or mapping.

```ts
interface TransactionResult {
	status: string;            // applied | no-change | refused | invalid | snapshot-mismatch
	snapshot: Snapshot | null; // applied: a new validated snapshot; no-change: the origin snapshot itself
	mapping: TransactionMapping | null; // null on every refusal
	commandsApplied: number;   // how many commands actually executed
	diagnostics: Finding[];
	truncated: boolean;
}
```

## 2. Lifecycle order (the contract, not an implementation detail)

| # | Step | Refusal if it fails | Why it sits there |
|---:|---|---|---|
| 1 | Prove `isOwnedSnapshot(snapshot)` | `invalid` / `validation.snapshotUnowned` | nothing is read from an unproven snapshot |
| 2 | Prove the option record, then normalize the accepted values into engine-owned records | `invalid` / `settings.invalid` (outer shape), `validation.settingsInvalid` (nested shape or field value) | a malformed record cannot widen or default a budget, and no later step re-reads the caller's record |
| 3 | Resolve budgets (node allowances inherit the snapshot's own) | — | later steps charge against the resolved values |
| 4 | Charge the command-list length and the inserted-text allowance while the list walks | `refused` / `transaction.budgetExceeded` | an over-budget list never allocates its normalized form |
| 5 | Normalize every command into engine-owned frozen copies | `invalid` / `transaction.commandInvalid`, `transaction.commandKindUnknown` | the whole list is refused, never partially run |
| 6 | Validate every command against the **origin** snapshot, in supplied order | the selection contract's own status/code | a command cannot be reinterpreted as a working-copy address |
| 7 | Commit an empty command list as `no-change` | — | an empty transaction copies nothing, so it is decided before the working-copy budget |
| 8 | Charge the working-copy node budget | `refused` / `transaction.workingCopyUnavailable` | before serializing or re-reading anything |
| 9 | Acquire the private working copy | `refused` / `transaction.workingCopyUnavailable` | bounded by the resolved allowance |
| 10 | Execute, validate finally, construct the snapshot, publish the mapping | `transaction.resultInvalid`, `transaction.budgetExceeded` | executed for the text commands (WE-M1.4.2), the structural commands (WE-M1.4.3) and the mark commands (WE-M1.4.4); a validated command list holding more than one command still answers `transaction.primitiveUnavailable` |

An empty command list is committed at step 7 as `no-change` and never reaches steps 8 or 9: no snapshot is manufactured
because a transaction was requested, and no working-copy allowance has to be large enough to duplicate the origin
document for an empty transaction to succeed (M14.1-F06). Ownership, settings proof and command-list proof all run
before that outcome is returned.

**Step 7b (WE-M1.4.2-R1, M14.2-F03).** A single-command transaction whose command is a **logically empty text edit** —
`insertText` with empty inserted text at a caret that is a grapheme boundary, `deleteSelection` on a logically collapsed
selection, or `replaceSelection` with empty replacement text on a logically collapsed selection — is committed as `no-change`
immediately after step 6, before steps 8 and 9. The command has already passed ownership, command-shape, container
resolution and endpoint preconditions (including grapheme-boundary endpoint proof and foreign-snapshot proof), so the
outcome is established without acquiring a working copy: the result is the exact origin snapshot identity with an
identity mapping and `commandsApplied: 0`. Malformed, foreign or interior-grapheme endpoints still refuse in step 6 and
never reach 7b.

## 3. Statuses

| Status | Meaning | Snapshot | Mapping |
|---|---|---|---|
| `applied` | the transaction ran and the result passed canonical validation | new snapshot | forward mapping |
| `no-change` | nothing to do; the origin snapshot is handed back | **the origin snapshot itself** | identity mapping |
| `refused` | a resource, scope or precondition refusal | null | null |
| `invalid` | a malformed record or unproven snapshot | null | null |
| `snapshot-mismatch` | a command names another snapshot's container | null | null |

`refused`, `invalid` and `snapshot-mismatch` are the existing lookup statuses reused verbatim, so the transaction layer
does not introduce a parallel failure vocabulary.

## 4. Refusal codes

Transaction-specific faults are named `transaction.*`. A fault that is really a selection-contract precondition keeps the
selection layer's own code (`selection.addressInvalid`, `selection.offsetInvalid`, `selection.affinityInvalid`,
`selection.selectionInvalid`, `selection.containerUnresolved`, `selection.containerNotTextBearing`), and the snapshot
fault keeps `validation.snapshotUnowned`. The transaction layer therefore never redefines what an address, an offset or
an affinity means.

At WE-M1.4.1 `transaction.primitiveUnavailable` was the boundary outcome for every validated command. At WE-M1.4.2 it
remains the boundary outcome, narrowed to the commands this checkpoint does not yet implement: a multi-command list,
or any structural or mark command. A supported single text command now executes, so its refusal codes are the selection
contract's own preconditions plus the transaction codes named in `WE-M1.4-CommandCoverage.md` §5. A transaction that did
not run still does **not** answer `no-change`, because that would read as if the edit had been applied.

## 5. Atomicity guarantees

1. The origin snapshot is unchanged after every outcome, including refusals.
2. No partial snapshot, partial mapping or working copy escapes a failed transaction.
3. Every changed result goes through the accepted canonical validation and snapshot construction path, so a published
   result is a fully validated document.
4. No intermediate transaction state is ever published.
5. Caller-owned command, selection, position and option records are never mutated or frozen; the engine consumes its own
   frozen copies.

## 6. Resource budgets

Every allowance is documented with its unit, default, maximum, where it is enforced, whether it is enforced today, and
the checkpoint responsible for the ones that are not. Nothing here is enforced by a mutation primitive, because WE-M1.4.1
authorizes no mutation primitive.

| Allowance | Unit | Default | Maximum | Enforced at | Status | Checkpoint that owns it |
|---|---|---:|---:|---|---|---|
| `maxCommands` | command records | 256 | 4096 | `normalizeCommands`, on the list length before any command copy | enforced now | — |
| `maxInsertedCodePoints` | Unicode code points the transaction would insert | 65 536 | 1 048 576 | `normalizeCommands`, charged while the list walks; the count stops as soon as the allowance is passed, so an over-budget insertion never scans its whole input | enforced now | — |
| `maxWorkingCopyNodes` | model nodes the private working copy may hold | the snapshot's own `limits.maxNodes` (a caller may narrow, never widen) | `MODEL_NODE_CEILING` 100 000 000 | charged twice: the `applyTransaction` preflight (`workingCopyNodeBound`) before any copy exists, and the accepted reader while acquiring the copy; from WE-M1.4.5 it is re-checked at every command boundary, and from WE-M1.4.5-R1 that re-check measures the **complete canonical model-node count** through the accepted shape gate and also enforces the inherited per-run text-length rule on the intermediate model | enforced now (conservative bound — see §8 and TD-44; intermediate domain corrected by WE-M1.4.5-R1 F04) | — |
| `maxResultNodes` | model nodes the result snapshot may hold | as for `maxWorkingCopyNodes` | `MODEL_NODE_CEILING` 100 000 000 | the accepted snapshot publication path, handed `{ maxNodes }` to `createSnapshot`; refusal answers `validation.limit-exceeded` | enforced now (WE-M1.4.2) | — |
| `maxAffectedOccurrences` | inline occurrences the transaction may touch (charging rule in §6.1) | 1 024 | 65 536 | mutation planning, before any result allocation | enforced now (WE-M1.4.2) | — |
| `maxStructuralChanges` | text-bearing containers whose `content` collection is rewritten (charging rule in §6.1) | 1 024 | 65 536 | mutation planning, one charge per rewritten container | enforced now (WE-M1.4.2) | — |
| `maxMappingSteps` | mapping steps published | 1 024 | 65 536 | `publishMapping`, which refuses an over-budget step list; from WE-M1.4.5-R1 a command whose completed plan proves a canonical change also refuses a spent allowance inside its own primitive, before materializing a result it could not publish | enforced now | — |
| `maxAddressCorrections` | address corrections published | 1 024 | 65 536 | `publishMapping`, which refuses an over-budget correction list | enforced now | — |

### 6.1 Charging rules for the allowances activated at WE-M1.4.2

`maxAffectedOccurrences` is charged in inline occurrences, the same unit the selection contract enumerates: one per origin
inline occurrence lying inside the edited logical window `[start, end)`, one further charge for the formatting-inheritance
source occurrence when that occurrence sits outside the window, and one per result inline occurrence the command creates
(each text-run slice plus the inserted run, counted before local merging; merging does not refund). A whole-run deletion
therefore charges 1, a mid-run insertion charges 4, and an insertion at container start charges 2. `maxStructuralChanges`
charges exactly 1 per text-bearing container whose `content` collection is rewritten: a text command never splits, merges
or removes a block, so a single-command text transaction costs at most 1. `maxMappingSteps` charges 1 step per executed
text command, and `maxAddressCorrections` is 0 for all three text commands because a text edit changes no container
address. Every one of these charges is taken during mutation planning, before any result structure is allocated, so an
over-budget mutation publishes no snapshot and no mapping. No existing budget was redefined: the allowances above keep
their documented units, and the implementation default for `maxAffectedOccurrences` was corrected from 65 536 to the
contract's 1 024 at this checkpoint.

**Neighbour participation (M14.2-F02).** When a command creates at least one new text run, the text runs **immediately
adjacent** to the edited range are charged as well, one each, because local normalization may merge such a neighbour with a
newly created run. Only immediate neighbours may participate: a run produced by a merge is never re-marked as created, so
normalization cannot be absorbed down an unlimited chain, and a zero-length text run is a barrier to the fold. An insertion
strictly inside a text run therefore charges 6 (the target occurrence, the two immediate neighbours, and three created
occurrences — the two slices plus the inserted run); the exact charges for boundary insertions, partial deletions and
replacements are pinned by `tests/m14-2-r1-normalization-window.test.ts`. The R1 measurement tool confirms the boundary on
a 4,000-run chain: allowance 5 refuses, allowance 6 applies.

**Zero-length occurrences (M14.2-F04).** A tolerated zero-length text run inside the affected window is preserved, not
dropped, and charges no occurrence of its own; no text command authorizes removing one. Unrelated canonical warnings are
never silently repaired, and a mutation whose preservation of a zero-length run would be incompatible with the supported
edit refuses rather than inventing a policy.

**Affected-window work versus working-copy cost.** The charges above bound the cost of the **affected window** only. Full
working-copy acquisition (`canonicalText()` plus the re-read) and final canonical validation remain O(document) and are
bounded by `maxWorkingCopyNodes` and `maxResultNodes`; the normalization window itself is bounded by the number of
participating occurrences and does not grow with the length of a run chain, as the WE-M1.4.2-R1 measurements show.

Two internal ceilings bound temporary work without being caller-tunable: mark-request normalization accumulates at most
`MAX_MARK_REQUESTS_CEILING` (1 024) requests per command, and the diagnostics run is bounded by `maxDiagnostics`
(default and ceiling 1 024) with `truncated` set when findings had to be dropped. Neither can grow without bound while
a malformed command is being normalized (M14.1-F05).

**Bounded retained diagnostics are not bounded validation work (M14.1-F07).** `maxDiagnostics` bounds what the
transaction *retains*: after that many findings exist the engine drops the rest and sets `truncated`. The work the
engine still performs is bounded by the ceilings instead — every element of a list up to `maxCommands` is still
normalized, and every mark request inside one command up to `MAX_MARK_REQUESTS_CEILING` is still walked — so a
maximum-length list of malformed commands costs normalization work proportional to the list even when the caller
asked for a single diagnostic. Both bounds are stated; stopping the walk itself once the finding budget is full is
deferred as TD-46 and is not claimed here.

An allowance must be an integer between 1 and its ceiling; anything else is a configuration fault refused with
`validation.settingsInvalid` rather than a default. An omitted or explicitly `null` allowance means the default, never
unbounded. The two node allowances are clamped **down** to the origin snapshot's allowance, so a transaction can be told
to work in a smaller space than its snapshot but never a wider one. The three selection enumeration ceilings
(`maxFragments`, `maxSpans`, `maxBoundaries`) are reused and never bypassed; selection budget refusal is an expected
transaction failure condition.

## 7. Options

```ts
interface TransactionOptions {
	limits: TransactionLimitOverrides | null;
	wire: WireLimitOverrides | null;
	maxDiagnostics: number;      // 1 … MAX_DIAGNOSTICS_CEILING
	revision: number | null;     // 0 … REVISION_CEILING
}
```

`revision` is the caller's revision for the result snapshot. The engine never derives it from the origin snapshot's
revision: revision management belongs to WE-M1.5 and a revision is not an identity. An omitted revision inherits the
origin snapshot's revision.

### Settings normalization order (M14.1-F02, corrected by M14.1-F07)

`normalizeTransactionSettings` is the single authority for the option record, and it runs in one required order — the
order the implementation in `src/transactions/limits.ts` carries, step by numbered step:

1. prove the outer option record shape (`settings.invalid` for an unknown key or a non-record);
2. capture the outer option fields **once** into an engine-owned record (`captureFields`), refusing with
   `settings.invalid` if the read itself faults;
3. prove the nested `limits` and `wire` record shapes (`validation.settingsInvalid`) **on the captured values, before a
   single allowance is read out of either of them**;
4. capture each supplied nested allowance record **once** into an engine-owned record — an omitted record stays omitted,
   and only a record that could not be read at all answers null, which refuses once with `validation.settingsInvalid`;
5. prove the permitted field values (`maxDiagnostics`, `revision`, and every nested allowance) **against the captured
   values**;
6. normalize the accepted values into engine-owned frozen records (`frozenTransactionLimitFromCapture`,
   `frozenWireLimitFromCapture`), built from the same captures;
7. resolve the effective allowances once from the normalized record (`transactionLimitsOf`), clamping the node budgets
   to the origin snapshot's own allowance.

A record whose shape failed is never read again, so a malformed nested record cannot widen, default or bypass a budget.
Each supported field of a caller record is read **exactly once**: the value proofs in step 5 and the engine's own copies
in step 6 both work on the captures, so an accessor, a getter that answers differently on a later read, or a Proxy trap
cannot make the proof and the defensive copy disagree about which value was supplied, and a read that faults refuses with
the settings code rather than throwing. `applyTransaction` consumes only the normalized record and never re-reads the
caller's `options`. The same principle applies to the mapping option records (`mapPosition`/`mapSelection` options) and
to structural addresses, which are proved and copied from one capture (`normalizeAddress` in
`src/transactions/capture.ts`). No caller-owned record is frozen, so the caller keeps full control of the records it
supplied.

## 8. Working copy

The only authorized route to a mutable canonical model is `Snapshot.canonicalText()` → `loadDocument` with the resolved
node allowance (ADR-011 AD-01). The copy is module-private and never handed out; `acquireWorkingCopy` reports only
whether the copy exists and how many nodes it holds. The copy holds every structural node **plus the document node**,
so the pre-check charges `workingCopyNodeBound(snapshot)`, which is `structuralNodeCount() + 1`.

That bound is conservative, not exact: the canonical reader counts one document node plus one node per section and per
structural walk entry, while `structuralNodeCount()` also accounts for inline, mark and table-column entries, so the
preflight can refuse a transaction whose allowance sits between the canonical count and the bound. The bound is therefore
an **upper bound on the charge, never a lower one**: a transaction the preflight accepts always has room for its copy,
while a transaction it refuses may in fact have been affordable (it would have been refused later, by the accepted
reader, only if it genuinely did not fit). Computing the exact canonical count would mean printing and re-reading the
document, which is the cost this preflight exists to avoid paying (TD-42), so the bound is retained and the gap is
recorded as technical debt (TD-44) rather than closed by a print.

## 9. What WE-M1.4.1 does not do

No mutation primitive executed at WE-M1.4.1, so no `applied` result existed there; WE-M1.4.2 supplies `applied` results
for the three text commands. Still absent are block splitting and merging (WE-M1.4.3), mark application and removal
(WE-M1.4.4), atomic multi-command execution (WE-M1.4.5), cross-container deletion or replacement, and table, list or
section structural editing. There is no history stack, undo/redo
command, inverse transaction, persistent command log, replay service, persistent transaction ID or history coalescing
(AD-11). There is no DOM, browser-input, rendering or Blazor dependency, and no transaction or mapping state is ever
serialized into DJSON.

## 10. WE-M1.4.1-R1 corrective amendments

The transaction architecture is unchanged; these are corrections to the foundation, each with a permanent regression suite.

| Finding | Contract change | Regression suite |
|---|---|---|
| M14.1-F01 null-safe runtime validation | every runtime record check rejects `null` before consulting its prototype, so malformed caller data answers a typed refusal (`transaction.commandInvalid`, `transaction.selectionInvalid`, …) instead of throwing; accessor-bearing and other non-data objects are accepted only where the accepted policy says a record is a record (see `isPlainRecord` in `src/transactions/validation.ts`) | `tests/m14-1-r1-null-validation.test.ts` |
| M14.1-F02 normalize settings before use | `normalizeTransactionSettings` proves shapes before values and hands back engine-owned frozen records; `applyTransaction` consumes only those (§7) | `tests/m14-1-r1-settings-normalization.test.ts` |
| M14.1-F03 deep ownership | mapped positions, mapped selections, published steps, corrections and nested mark values are engine-owned frozen copies, never caller records; caller records stay writable and unmodified (see `WE-M1.4-PositionMappingContract.md` §ownership) | `tests/m14-1-r1-deep-ownership.test.ts` |
| M14.1-F04 selection normalization | the collapsed branch normalizes one caret against the result snapshot when `normalize` is explicitly true; `changed`, `anchorChanged`, `focusChanged` are defined as full-position comparisons (§ mapping contract) | `tests/m14-1-r1-selection-normalization.test.ts` |
| M14.1-F05 resource-budget foundation | the inserted-text allowance is charged while the list walks and stops past the allowance; mark-request normalization and diagnostic accumulation are bounded; the working-copy preflight bound is documented (§6, §8) | `tests/m14-1-r1-resource-budget.test.ts` |
| M14.1-F06 empty-transaction lifecycle | the empty-command `no-change` branch moved before the working-copy allocation precheck (§2 step 7) | `tests/m14-1-r1-empty-lifecycle.test.ts` |
| M14.1-F07 single-capture normalization of caller data | every supported field of a caller record (command, selection endpoint, mark request, nested color value, structural address, option record, nested allowance record, command-list element) is read exactly once into an engine-owned capture, and the shape proofs, the value proofs and the engine's own copies all work on that capture; a faulting accessor, `ownKeys`, `has` or Proxy trap answers one typed refusal under the code of the record that could not be read, so no `TypeError` escapes the transaction entry points (see `src/transactions/capture.ts`) | `tests/m14-1-r1-caller-capture.test.ts` |

Nothing in this corrective patch implements a mutation primitive, and no allowance that needs one was demonstrated at
that time: `maxResultNodes`, `maxAffectedOccurrences` and `maxStructuralChanges` were deferred to WE-M1.4.2–WE-M1.4.5
and are now enforced there (see §6.1).

## 11. WE-M1.4.2 text-mutation amendments

The architecture is unchanged; the three text commands execute inside the lifecycle above without new steps.

| Item | Behavior at WE-M1.4.2 |
|---|---|
| Executable commands | `insertText`, `deleteSelection`, `replaceSelection` as single-command transactions over supported text-bearing containers |
| Still refused | multi-command lists, structural commands, mark commands → `transaction.primitiveUnavailable` |
| Working copy | the same authorized private canonical acquisition path; no parallel editable tree, no intermediate escape |
| Validation | every changed result goes through the accepted canonical validation and snapshot construction path |
| No-change | the origin snapshot itself is returned, identity mapping published, `commandsApplied` is 0 |
| Budgets | `maxResultNodes`, `maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections` enforced (§6.1) |
| Mapping | derived from executed mutations only, never inferred by comparing snapshots |

Regression suites: `tests/m14-2-text-insertion.test.ts`, `tests/m14-2-text-deletion.test.ts`,
`tests/m14-2-text-replacement.test.ts`, `tests/m14-2-unicode-text-mutation.test.ts`,
`tests/m14-2-position-mapping.test.ts`, `tests/m14-2-atomicity.test.ts`,
`tests/m14-2-resource-budgets.test.ts`.

## 12. WE-M1.4.2-R1 corrective amendments

The lifecycle order, statuses, atomicity guarantees and budget units are unchanged. The corrections below are refinements
inside the accepted contract; each is backed by a permanent regression suite.

| Item | Contract refinement |
|---|---|
| Semantic metadata (M14.2-F01) | an existing text-run slice keeps every applicable semantic field of the source run (marks, `x`, and the run's other canonical fields), and a merge is permitted only when the complete formatting and semantic metadata are equivalent. A newly inserted run is the only occurrence constructed from scratch, carrying the approved inherited marks. An edit that would require unsafe interpretation, duplication or removal of opaque or unknown metadata refuses the whole transaction with `transaction.resultInvalid` — for a run that would be split, and for a whole metadata-bearing occurrence the command would remove |
| Normalization window (M14.2-F02) | §6.1 states the window and the neighbour charge; unrelated pre-existing run boundaries outside the window are preserved |
| Empty edits (M14.2-F03) | step 7b commits a logically empty edit as `no-change` before working-copy acquisition, with the exact origin snapshot identity, an identity mapping and `commandsApplied: 0` |
| Zero-length runs (M14.2-F04) | tolerated zero-length text runs inside the affected window are preserved; they are neither dropped nor silently repaired |
| Inherited limits (M14.2-F05) | the result snapshot is constructed with the origin's applicable model limits — the depth family (`maxBlockDepth`, `maxListDepth`, `maxTableDepth`) is inherited when the origin's depth bound is inside the inheritable range, and `maxDiagnostics` is inherited unless an authorized transaction option supplies a value. Only `maxNodes` may be narrowed by `maxResultNodes`. A transaction never silently widens an unrelated limit (superseded by §13, which replaces the re-derivation with exact effective-constraint inheritance) |
| Refusal codes observed | emptying a `code` block answers `invalid` / `validation.blockPayloadInvalid` (answer G: atomic refusal, no conversion, removal or placeholder content); an over-narrow `maxResultNodes` answers `refused` / `validation.limit-exceeded`; a metadata-carrier refusal answers `refused` / `transaction.resultInvalid` |
| Retained diagnostics | an `applied` outcome publishes `diagnostics: []`. Diagnostics on a transaction result carry **refusal** findings; a changed result that carries only tolerated canonical warnings publishes because the accepted snapshot layer accepts warnings, and the warnings remain discoverable by re-validating the result's canonical text. Errors refuse. This policy is stated here because it was previously implicit |
| Accepted weakening | an unfaithful private working copy would now answer `no-change` rather than `transaction.workingCopyUnavailable` for a command already proved to be a logically empty edit. This is an engine invariant (the working copy is engine-owned and canonical by construction), not caller input, and no caller-visible guarantee is lost |

Regression suites: `tests/m14-2-r1-metadata-preservation.test.ts`, `tests/m14-2-r1-normalization-window.test.ts`,
`tests/m14-2-r1-empty-edits.test.ts`, `tests/m14-2-r1-zero-length-runs.test.ts`,
`tests/m14-2-r1-inherited-limits.test.ts`.

## 13. WE-M1.4.2-R1 closure amendments

The lifecycle order, statuses, atomicity guarantees and budget units remain unchanged. The closure patch refines four
items inside the accepted contract; each is backed by a permanent regression suite and no new public entry point is
introduced.

| Item | Contract refinement |
|---|---|
| Protected text runs (CP01) | a text run is **protected** when its own canonical `x` or unknown payload is present, or when its `marks` array contains a mark carrying canonical `x` or an unknown payload. While a protected run lies inside an edited range it may not be **modified**, **split**, **removed** or **merged with another occurrence**: the whole transaction refuses with `transaction.resultInvalid`. Preserving an unknown payload while changing the text it describes does not establish semantic preservation, and equality of two unknown payloads does not establish merge semantics, so two protected occurrences are never merged. Insertion at an adjacent valid boundary remains supported because the protected occurrence itself remains unchanged. Inherited marks are never taken from a neighbour carrying an opaque mark payload. No extension-specific partitioning rule is introduced (architectural answer 1) |
| Empty-edit caret proof (CP02) | all three text commands establish their required **grapheme-safe endpoint preconditions** before any `no-change` is committed. A logically collapsed selection is **not** sufficient proof of caret validity: the engine requires a caret proof (`caretProvenEmptyEditAt`) that the resolved entry is non-null, classifies as text-bearing, and that the offset sits on a grapheme boundary under the accepted `caretAt` rule. An invalid caret endpoint answers the accepted typed refusal — `selection.cursorNotCaret` for an interior-grapheme offset, `selection.offsetInvalid` beyond the container — and the no-working-copy optimization is retained only for valid empty edits |
| Effective constraint inheritance (CP03) | the transaction reads the origin's **effective** snapshot constraints through an engine-owned accessor (`effectiveConstraintsOf(snapshot)`, returning frozen defensive copies of the effective `ModelLimits`, `WireLimits` and `maxDiagnostics`) instead of re-deriving a limit family from `SnapshotLimitSummary.depthBound`, which is not an invertible representation of the individual allowances. The inherited allowances are applied at **both** the private working-copy acquisition and the result snapshot construction. Transaction-specific options may narrow an applicable allowance; they must not silently widen an inherited one. TD-49 is resolved by this change (architectural answer 3) |
| Warning safety (CP04) | a successful text mutation cannot introduce or worsen a tolerated canonical violation. The engine-owned invariants are (1) the mutation writes only `text` into existing occurrences and only whole new runs, so no new inline `type`, `kind`, mark payload, reference or extension name is manufactured; (2) `validation.textEmpty` is the only warning category a text mutation could manufacture, and it is prevented because no new empty run is created and the count of zero-length text runs in the target container is proved unchanged after normalization, refusing with `transaction.resultInvalid` otherwise; (3) the accepted snapshot construction path refuses a **truncated** validation, so diagnostic truncation can never be mistaken for warning safety. Presentation of result warnings remains deferred to WE-M1.4.6 (architectural answer 4) |

Closure regression suites: `tests/m14-2-r1-protected-metadata.test.ts`, `tests/m14-2-r1-empty-edits.test.ts`,
`tests/m14-2-r1-effective-constraints.test.ts`, `tests/m14-2-r1-warning-safety.test.ts`,
`tests/m14-2-r1-metadata-preservation.test.ts`.

## 14. WE-M1.4.3-CP0 — transaction foundation prerequisites

WE-M1.4.2-R1 was **conditionally accepted**. The two corrections below are mandatory entry prerequisites for WE-M1.4.3
and are delivered inside the accepted contract: no new public entry point, no changed signature, no new lifecycle stage,
and no new diagnostic code.

| Item | Contract refinement |
|---|---|
| **C01 — diagnostic allowance inheritance** | the effective **result snapshot** diagnostic allowance can never exceed the origin snapshot's allowance. The transaction computes `resultMaxDiagnostics = narrowedAllowance(inheritedConstraints.maxDiagnostics, settings.maxDiagnostics)` and passes that value to the result snapshot construction, so a caller-supplied `maxDiagnostics` larger than the origin's own allowance is **narrowed to the origin value** rather than widening it (the pre-CP0 expression `settings.maxDiagnostics === null ? origin.limits.maxDiagnostics : settings.maxDiagnostics` widened it). An omitted override inherits the origin allowance exactly; a smaller override narrows it; an equal override is accepted unchanged. The allowance is inherited across successive transactions, so a chain cannot grow a document's diagnostic capacity. TD-46's distinction remains: the **caller-facing reporting** budget `maxFindings` is a deliberately different quantity (it caps findings reported from command normalization and is pinned at the `MAX_DIAGNOSTICS_CEILING` default by `tests/m14-1-r1-resource-budget.test.ts`), and CP0 does not change it. `refuse()` still marks `truncated` when the retained findings exceed the effective allowance, and the accepted snapshot construction path still refuses a truncated validation, so a diagnostic-allowance mismatch yields an atomic refusal with no result snapshot and no mapping |
| **C02 — warning-bearing mark protection** | the CP01 protected-run predicate is extended from payload hazards to **mark-set semantics**. A text run is protected when it carries its own canonical `x` or unknown payload, **or** when its mark set is not semantically safe, where an unsafe mark set is any set containing (1) a mark whose type is not in the pinned `KNOWN_MARK_TYPES` (the pinned validator emits `validation.markUnknown` **twice** per such mark, so duplicating the occurrence duplicates a warning), (2) a mark whose type is an extension name (`ext:` prefix), whether or not the name is well formed (a malformed one emits `validation.extensionNameInvalid`), or (3) both a `color` and a `highlight` mark (the pinned validator emits `validation.markConflict` for that pair). Lacking an opaque payload is therefore **not** proof that a mark is safe to partition or duplicate. The predicate is exported (`markSetSemanticallySafe`) and the run-level predicate (`protectedTextRun`) is shared, so the future structural and mark primitives reuse one policy rather than restating it. Consequences: a protected run cannot be split, modified, removed or merged (refusal `transaction.resultInvalid`); an unsafe neighbour is never selected for formatting inheritance; insertion at an adjacent valid boundary remains supported because the protected occurrence itself stays unchanged; existing tolerated warnings are preserved. **Superseded for condition (3) at WE-M1.4-A4 (2026-12-21):** DocumentPlatform Amendment A4 (DJSON r0.4.1) declares `color` and `highlight` independent, so the pair is no longer warning-bearing and `markSetSemanticallySafe()` no longer lists it; conditions (1) and (2), the exported predicate and every other protection rule above are unchanged |

CP0 regression suites: `tests/m14-3-cp0-diagnostic-inheritance.test.ts` (13), `tests/m14-3-cp0-warning-bearing-marks.test.ts`
(20).

## 15. WE-M1.4.3 — structural mutation primitives (`splitBlock`, `mergeBlocks`)

WE-M1.4.3-CP0 is accepted and WE-M1.4.2-R1 receives final architectural acceptance. The structural implementation is
authorized and delivered inside the accepted contract: **no new public entry point, no changed public signature, no new
lifecycle stage, and no new diagnostic code.** The public surface stays `applyTransaction`, `isOwnedMapping`, `mapPosition`,
`mapSelection`. Structural mutation reuses the accepted transaction lifecycle, immutable snapshots, the private canonical
working copy, ownership validation, effective constraint inheritance (CP03), canonical validation and atomic publication.
There is no parallel editable document model, no intermediate snapshot publication and no multi-command execution.

| Item | Contract refinement |
|---|---|
| Module and dispatch | structural mutation lives in the new narrowly scoped module `src/transactions/structuralMutation.ts`, exported as `applyStructuralMutationCommand(workingModel, origin, command, limits)`. `execution.ts` dispatches a structural command to that module beside the text-mutation step and reuses the same planning → charge → execute → validate → publish sequence. `primitiveUnavailable` remains the refusal for any other command kind |
| `splitBlock` scope | paragraph blocks only, at a grapheme-safe container-relative logical offset, inserted immediately after the origin under the same parent. Supported parents are every canonically valid paragraph position: document root, `section`, `group`, `listItem` and table cell. Structural path lengths are never assumed (the section step is included in a paragraph's address). No reparenting, restructuring, heading/code splitting, list restructuring, table-row/cell editing or cross-parent merge is authorized |
| `mergeBlocks` scope | compatible adjacent paragraphs under the same parent. The second address must be the **immediate next sibling** of the first; identical, reversed, nonadjacent and different-parent pairs refuse with `selectionInvalid` before any snapshot proof runs |
| Identity | the original paragraph retains its authored identity in both commands. The split tail receives the explicitly supplied `newId`; there is no automatic ID generation. Command-shape validation of `newId` (non-empty string, pinned node-id shape) is distinguished from semantic collision checking against the origin document: a malformed id refuses `identityInvalid` at command normalization, a well-formed id that collides with an applicable existing identity refuses `resultInvalid` |
| Paragraph metadata matrix | copied to the split tail: `format`, `layout` (deep plain copy of understood records) and `styleId`. **Never** copied through a generic clone: authored identity, list/numbering attachments (`numberingId`, `numberingInstanceId`, `listFormat`, `ordered`, `start`, `restart`, `format.numbering`), comment/annotation attachments, block carrier bags (`x`, `unknown`) and any `ext:` extension metadata. A paragraph carrying an unsupported semantic attachment refuses on split. For merging, understood metadata must be **equivalent** (`type`, `kind`, `styleId`, plus deep equality of `format` and `layout`); equality of unsupported semantic attachments does not establish safe merging, and no precedence or conflict-resolution rule was invented |
| Reference safety | no reference rewriting or relocation is authorized. References to the original retained identity survive unchanged where their semantics remain valid. Removal of a paragraph identity with inbound references refuses, as does any operation that would require reference relocation. **Reported ambiguity (not invented policy):** the pinned reference vocabulary is registry-keyed only (namespaces `styles`, `numbering`, `numberingInstances`, `resources`) and edges are keyed by **source** node address, so no edge targets a document node and no text-range reference exists — "inbound references to a paragraph identity" has no representation in the pinned contract. The implemented refusal covers the representable case (block-level `styleId` edges of the retired paragraph); the limitation is registered in `WE-TECHNICAL-DEBT.md` |
| Inline relocation policy | a structural command moves an inline occurrence **whole** and never touches its record. Authorized relocation (WE-M1.4.3-R1 F01 positive authorization): `text`, `lineBreak` and `tab` only, and only when the item carries no carrier bag and no opaque, unknown or semantically unsafe mark set. Refused relocation: `image` (the pinned validator requires a non-empty `image.resourceId`, so every accepted image carries a paragraph-level resource edge), `noteRef` (deferred), `field`, `bookmark`, `symbol`, `math`, `contentControl` (reserved), `opaque`, any `ext:`-prefixed name, unknown non-extension kinds, any item carrying a carrier bag, and any protected run. Canonical acceptance is never treated as relocation safety, and no extension-specific semantic policy was introduced. The check runs during planning, before the corresponding result collections are materialized. A boundary falling inside a non-text occurrence refuses `resultInvalid` |
| Zero-length occurrence ownership (AD-S01) | for a split at logical offset `P`: empty occurrences **before** `P` remain in the head; empty occurrences **exactly at** `P` move to the tail; empty occurrences **after** `P` move to the tail. The distinction matters for relocation: an empty occurrence that stays in the head is not relocated at all, while one that moves to the tail is a whole-occurrence move and is therefore subject to the approved relocation policy above — an empty `text` run moves, an empty protected or opaque occurrence refuses. The partition is independent of affinity, relative ordering and complete metadata are preserved, and tolerated empty occurrences are never duplicated or removed |
| Grapheme validity after merging (AD-S02) | a merge may create a grapheme cluster across the former paragraph boundary. The mapped logical offset is preserved, caret validity is recomputed against the **result** snapshot, and no mapped position is implicitly normalized or snapped. Callers use the existing explicit normalization API |
| Resource accounting (AD-S03) | every applicable origin and newly created occurrence is charged: `affectedOccurrences` = split `content.length + createdRuns + 2` (the **retained original** and the **created tail** paragraph records are both charged; WE-M1.4.3-R1 F03 adds the created tail, the R1 closure patch CP02 adds the retained original) / merge `firstBlock.content.length + secondBlock.content.length + 2` (the **retained first** and the **retired second** paragraph); `createdRuns` is 2 when a text run straddles the boundary and 0 otherwise, so an empty-paragraph split charges 2, a split inside one run charges 5, a boundary split of a three-run paragraph charges 5, a merge of two empty paragraphs charges 2 and a merge of two single-run paragraphs charges 4. For a split the lower bound `content.length + 2` is checked **before** any content scan, so an oversized inline collection is refused without scanning, and the exact charge is taken once the straddling-run condition is established. `structuralChanges` = 3 for both commands; it measures a different resource dimension from `maxAffectedOccurrences` and the two may overlap on the same nodes. `maxInsertedCodePoints` and `maxMarkRequests` are 0. Result-node growth is predicted completely before the corresponding result structures are allocated, and the prediction counts in the **same accounting domain as the binding canonical gate** through the shared `countShapeNodes` helper in `src/validation/model-shape.ts` — created paragraph plus reconstructed run plus every mark that run carries, plus the `format`, `layout`, value-record and registry subtrees the gate counts and `structuralNodeCount()` does not (WE-M1.4.3-R1 closure CP03). The accepted `createSnapshot` walk bound still enforces `maxResultNodes` over the whole result tree, so final canonical validation remains mandatory and owns the exact-allowance boundary. Engine-controlled enumeration and allocation stay bounded and exact inherited model, wire and diagnostic constraints are retained |
| Address corrections | every materialized correction, including required descendant corrections, is charged against `maxAddressCorrections`. Preflight enumeration (`idBearingSubtreeCountWithin`, remaining-budget-aware per WE-M1.4.3-R1 F02 and bounded in every dimension per the R1 closure patch CP01) runs **before** a single correction record is allocated, walks with collection-index cursor frames so a child collection is never expanded onto the traversal stack in bulk, and stops as soon as the next occurrence would exceed the allowance: processed occurrences and child entries inspected are both allowance + 1 at most, peak pending traversal frames stay at 1 for a flat sibling run and 2–4 for a nested one, and no structural path or correction record is allocated during counting. The refusal reason reports all five work figures (processed occurrences, child entries inspected, traversal frames created, peak pending traversal frames, correction records materialised); the domain is the ID-bearing subtrees of the shifted siblings only, all affected structural addresses are corrected while logical offsets are preserved, and allowance exhaustion refuses atomically. Compact prefix transformations are recorded as a future optimization (TD-52), not implemented |
| Warning safety (AD-S04) | see the corrected invariant in `milestones/WE-M1.4.3-StructuralPlan.md` §16: structural splitting **does** reconstruct the straddling ordinary text run and merging **does** copy whole inline occurrences with their mark sets, so the implemented invariant is that no protected or warning-bearing occurrence is ever partitioned, duplicated or dropped. The accepted CP0 predicates `markSetSemanticallySafe()` and `protectedTextRun()` are reused; paragraph `format`/`layout` copies were verified against the pinned validator to emit only error-severity diagnostics |
| Vocabulary immutability | the exported validator mark vocabulary `KNOWN_MARK_TYPES` is now runtime-immutable (`Object.freeze`), so the transaction layer's safety predicate cannot be silently mutated at runtime |

Structural mapping publishes the accepted §6 replay rules: split at `P` keeps positions before `P` in the original, moves
positions after `P` to the tail with offset reduced by `P`, keeps upstream affinity at the original end and moves downstream
affinity to the tail start; merge keeps first's offsets and moves second's onto first increased by first's pre-merge logical
length. Unrelated positions keep their logical offsets and receive corrected structural addresses. Collapsed-selection focus
affinity, valid mapped cross-container selections and foreign/fabricated mapping rejection are unchanged.

WE-M1.4.3 regression suites: `tests/m14-3-split-block.test.ts` (47), `tests/m14-3-merge-blocks.test.ts` (25),
`tests/m14-3-structural-mapping.test.ts` (25), `tests/m14-3-structural-address-correction.test.ts` (20),
`tests/m14-3-reference-safety.test.ts` (15), `tests/m14-3-structural-atomicity.test.ts` (36).

## 16. WE-M1.4.3-R1 — corrective hardening (F01–F03)

The architect approved the core architecture and requested a focused corrective patch. The corrections change no public
signature, no lifecycle stage, no diagnostic code and no split or merge semantics: they replace a negative filter with a
positive relocation authorization (F01), make correction enumeration remaining-budget-aware (F02) and complete the
occurrence charge plus a result-node preflight (F03). The full record is `WE-M1.4.3-R1-Completion.md`.

Three contract statements are restated by this patch, and the rows above already carry the corrected wording: the inline
relocation policy, the address-correction enumeration and the resource-accounting charge. Everything else in §15 stays as
delivered. WE-M1.4.3 is **not** described as finally accepted until the architectural review of this patch is complete.

## 17. WE-M1.4.4 — mark mutation primitives (`setMarks`, `clearMarks`)

The lifecycle of §2, the status set of §3, the refusal-code families of §4, the atomicity guarantees of §5 and the allowance
family of §6 are unchanged: WE-M1.4.4 activates the mark commands already authorized by the vocabulary, adds no command kind,
no allowance and no public entry point. One module, `src/transactions/markMutation.ts`, owns planning, resource accounting,
mutation execution and local run normalization for both commands, mirroring the accepted text and structural modules. The
canonical DJSON model stays the only authoritative document representation: there is no parallel formatting model, no run-style
cache and no intermediate snapshot publication.

| Contract item | Guarantee |
|---|---|
| Authorized scope (AD-08) | a **non-collapsed** selection resolving inside one supported text-bearing container (`paragraph`, `heading`, `code`). A collapsed mark command refuses `selection.selectionInvalid` — it is not persistent typing state, and pending typing marks remain deferred. A selection resolving across two containers refuses `transaction.crossContainerUnsupported` before planning |
| Request proof (**corrected at WE-M1.4.4-R1, F03/AD-M04**) | the requested kind must be one of the **14 authorized mark kinds** — `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link`, `style` — **not** the 25-kind pinned `KNOWN_MARK_TYPES` collection. The 6 payload-validated authorized kinds (`underline`, `strike`, `link`, `color`, `highlight`, `style`) are proved against their pinned payload rules and the 8 authorized bare kinds must carry no payload attribute; `description` is accepted on every kind. The 11 **deferred** known kinds (`font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange`) are recognized by the reader but refuse `transaction.markInvalid` for **both** commands, in request proof before any protection or partition logic runs. `ext:`-prefixed and unknown kinds, malformed colours, malformed `href` values and payload attributes on bare kinds also refuse `transaction.markInvalid` (status `invalid`) before any mark is copied. A kind named twice in one request list refuses `transaction.markInvalid`, because two records of one type on a run is the pinned `validation.markDuplicate` error. The request list is bounded by the accepted `maxMarkRequests` command budget |
| `setMarks` semantics (AD-09) | for each explicitly named kind, the whole mark record is replaced — updated in place where the run already carries that kind, appended in request order where it does not — and every other mark of the run is preserved verbatim in its existing order. Unrelated marks, run text, run identity fields and all understood metadata are untouched. The logical text is preserved exactly and Unicode is never normalized. There is no implicit toggle: a `setMarks` request never removes a mark |
| `clearMarks` semantics (AD-09) | the explicitly named kinds are removed **by kind only**; the remaining attributes of a removal request are ignored, because the shared `MarkRequest` record is fully defaulted by normalization so a supplied attribute cannot be distinguished from a defaulted one, and requiring one would make a `color` or `link` mark unclearable without reading its stored value back. Clearing an absent mark reconstructs nothing. `clearMarks` is never "clear all formatting" |
| Canonical-error safety (AD-10) | a request whose resulting mark set would contain a canonical conflict or duplicate refuses `transaction.markInvalid` rather than being repaired, and a request that would introduce a new canonical warning (an unknown or `ext:` mark type, a `color` + `highlight` pair) never applies. An existing tolerated warning-bearing state is preserved, not repaired. No registry definition is created or modified, and no new style, font or extension payload can be authored through a mark request. **Superseded for the colour pair at WE-M1.4-A4 (2026-12-21):** under Amendment A4 a `color` + `highlight` pair introduces no canonical warning, so it is no longer in the set of states this row refuses; unknown and `ext:` mark types and the subscript/superscript conflict remain refused exactly as stated |
| Protected content (AD-10) | the accepted CP0 predicates `protectedTextRun()` and `markSetSemanticallySafe()` decide, reused and never restated: a run carrying its own `x`/`unknown` payload, a mark carrying a carrier or payload bag, an unknown or extension mark type, or a simultaneous `color` + `highlight` pair may only be kept whole and untouched. A command that would change such a run's mark set refuses `transaction.resultInvalid`; a command that provably changes nothing on it keeps the run verbatim, so protected occurrences survive untouched rather than being refused wholesale. **Reported consequence, not invented policy:** a protected run cannot be repaired through this milestone — a `color` + `highlight` pair cannot be cleared — because clearing it would require interpreting the mark set the predicate refuses to interpret. **WE-M1.4.4-R1 (AD-M02, AD-M03)** adds the revision-family barrier: a run carrying a revision-family mark (`comment`, `insertion`, `deletion`, `formatChange`) is also a partition and merge barrier, because splitting or folding such a run changes which text the revision covers. **WE-M1.4.5 entry correction C01 makes that barrier shared rather than mark-command-local:** `src/transactions/protection.ts` owns one predicate `protectedMutationRun()`, consumed by the text, structural and mark primitives alike, so revision-family content is protected from text modification, partition, duplication, removal, merge, inheritance into newly inserted text and relocation exactly as ordinary protected content is. Protected text is never silently skipped — an operation that would require modifying it refuses atomically. The predicate stays **contextual**: a deferred known formatting kind such as `font` or `language` is not treated as unsafe merely because authoring it is deferred. **Superseded for the colour pair at WE-M1.4-A4 (2026-12-21):** the simultaneous `color` + `highlight` pair named in this row is no longer a protected state under Amendment A4, and the reported consequence that such a pair cannot be cleared no longer applies; opaque payloads, unknown and extension mark types, extension marks and the revision family remain protected, and this milestone authorizes no change to a run that was previously protected on those other grounds |
| Non-text occurrences | ordinary `text` runs are the only occurrences a mark command gives marks to. `lineBreak`, `tab`, `image`, `field`, `bookmark`, `noteRef`, `formula`, `symbol`, `contentControl`, `math`, `av:`, `ext:` and `opaque` occurrences inside the selection are preserved verbatim and receive no mark, because the pinned contract defines no formatting semantics for them. A selection covering only such occurrences has no canonical effect and commits as a no-change. Unknown and extension mark payloads are never propagated, and unsupported semantic attachments are never discarded |
| Zero-length runs | a half-open interval never selects a zero-length text run, so it stays in the result verbatim, never takes part in a merge and is never re-created. No path in the module builds an empty run |
| Local normalization (AD-12) | only runs this command created or reconstructed may fold, and only with an immediate equivalent neighbour, where equivalence is deep equality of the complete record including every mark subtree. Protected, opaque, atomic and zero-length occurrences are barriers, so no normalization chain crosses them and no global pass exists. Every inspected and materialized neighbour is charged, and the chain stays bounded. **WE-M1.4.4-R1 (F05):** each merge group's text fragments are collected and the merged run is materialized **once**; the shared pass replaces the accepted pairwise fold, which re-materialized the accumulated text at every step, and that helper was removed as dead code once both the text and mark paths used the single-materialization pass |
| Local partition coordinates (**WE-M1.4.4-R1, F01**) | the before/selected/after coordinates of a window run are produced by one shared internal calculation (`partitionWindowRun`) used by planning, node prediction and execution, which clamps both selection coordinates into the run's own span before subtracting. Every local offset is therefore nonnegative and within the source run's logical length, the selected middle has positive length, the produced slice lengths sum to the original run length and their concatenation is exactly the original text; no path depends on out-of-range behaviour of the code-point slicer |
| Bounded planning (**WE-M1.4.4-R1, F02**) | the affected window is located by binary search over the container's accepted prefix index, its lower bound is compared against the effective allowance **before any replacement-plan entry exists**, and origin occurrences, planned runs and normalization neighbours are charged incrementally with an immediate stop. Planning reports the work it actually performed (origin occurrences inspected, replacement-plan entries created, planned reconstructed runs, mark-set materialization evidence, normalization candidates), so boundedness is evidenced by counters rather than by timing |
| Position and mapping (AD-12) | mark mutation changes no logical text offset and no structural address, so `maxAddressCorrections` and `maxInsertedCodePoints` are charged zero and the published mapping carries one `mark` step whose replay is a coordinate identity. Anchor and focus roles, logical offsets, affinity and selection direction are preserved, and caret validity is recomputed through the accepted result-snapshot mechanisms. A changed formatting result owns a distinct validated snapshot with an identity-coordinate mapping; a no-change transaction returns the origin snapshot identity with `commandsApplied: 0` and no step, and the two are distinguishable |
| Resource accounting (AD-12) | `maxAffectedOccurrences` charges every origin occurrence in the affected window plus every run the command reconstructs plus every normalization neighbour the bounded pass may inspect; `maxStructuralChanges` charges 1 for the rewritten content collection of the one container and 0 when nothing is reconstructed; `maxResultNodes` is predicted through the accepted shape gate (`countShapeNodes`) as the working copy's own node count **minus the affected origin region plus the normalized result region** — that is, the count is taken **after** local normalization, so it is the canonical result-node figure rather than a pre-normalization materialization bound, and it includes every nested canonical model record a mark carries, such as a `ColorValue`. The comparison uses the same resolved allowance the final canonical gate enforces, so prediction and gate cannot drift apart. Every charge is taken **before** a result structure is allocated; final canonical validation remains mandatory |
| Entry correction inherited from WE-M1.4.3-R1 | the structural split prediction now adds `countShapeNodes(content[straddle], 'InlineItem', …)` for the complete additional inline subtree rather than `1 + marks.length`, so nested canonical mark-value records carried by marks are counted. The shared helper is reused; no separate counting definition and no change to the canonical validator were introduced. Regression evidence: `tests/m14-4-entry-nested-mark-nodes.test.ts` (16 tests). **WE-M1.4.3-R1 is formally accepted and closed by WE-M1.4.4-R1** |
| Failure atomicity | nothing is published on any refusal: no snapshot, no mapping, no correction records, and the origin snapshot stays byte-identical. A canonical validation failure after execution aborts the transaction the same way |

## 18. WE-M1.4.4-R1 — mark mutation corrective hardening

The lifecycle of §2, the status set of §3, the refusal-code families of §4, the atomicity guarantees of §5 and the eight-
allowance family of §6 are unchanged. WE-M1.4.4-R1 adds no command kind, no allowance, no public entry point and no new
lifecycle stage; it corrects the mark commands' partition coordinates, planning order, authorization vocabulary, node-prediction
basis and normalization materialization, and it records the four approved architectural decisions **AD-M01** (whole-record
replacement for `setMarks`, kind-only removal for `clearMarks`, no attribute-level merge, no toggle), **AD-M02** (non-text
occurrences are left untouched inside a formatting selection, a selection covering only them may commit as no-change, and
protected text that would require modification refuses atomically rather than being skipped), **AD-M03** (conservative refusal
for existing warning-bearing and unsupported semantic content — ordinary formatting commands are not document-repair operations)
and **AD-M04** (canonical recognition does not establish mutation authorization).

| Contract item | Guarantee added or corrected |
|---|---|
| Local coordinates | the §17 Local partition coordinates row; the WE-M1.4.4 tail length could become negative for a run lying wholly inside a multi-run selection, and that expression is replaced by clamped coordinates |
| Planning | the §17 Bounded planning row; a refusal under a small allowance inspects only the occurrences the allowance permits (measured: 2 of 600 under an allowance of 5), and a refusal reports exactly `allowance + 1` affected occurrences because every charge is one unit |
| Authorization | the §17 Request proof row; deferred known kinds remain readable and are preserved by unrelated operations, but cannot be set or cleared |
| Node prediction | the predicted figure is the **normalized** canonical result-node count. Three quantities are distinguished: the pre-normalization materialization bound (charged against `maxAffectedOccurrences`), the normalized result-node count (the prediction) and the effective inherited model allowance (the narrowed `maxNodes` the final gate uses). `maxResultNodes` itself is **not** redefined |
| Accepted prediction limitation | the prediction prices nodes, not the length of a run that normalization merges, so a merged run longer than `maxTextRunCodePoints` is refused by the final canonical gate rather than by prediction. This conservative gap is recorded as technical debt (TD-62), does not widen any inherited constraint, and does not claim that final validation would have accepted the normalized result |
| Normalization | the §17 Local normalization row; merged text is materialized once per group |
| Mapping | unchanged: the coordinate-identity mapping over a changed snapshot stays distinct from a no-change transaction returning the origin snapshot |

Regression evidence: `tests/m14-4-r1-partition.test.ts` (15), `tests/m14-4-r1-authorization.test.ts` (48),
`tests/m14-4-r1-planning.test.ts` (12) and `tests/m14-4-r1-nodes-normalization.test.ts` (12), plus one individually
documented assertion correction in `tests/m14-4-mark-formatting.test.ts`. Full report: `WE-M1.4.4-R1-Completion.md`.

## 19. WE-M1.4.5 — atomic multi-command execution

The lifecycle of §2, the status set of §3, the refusal-code families of §4, the atomicity guarantees of §5, the eight-
allowance family of §6 and the option set of §7 are unchanged. WE-M1.4.5 adds no command kind, no allowance, no public
entry point, no new status and no new lifecycle stage. `applyTransaction` already accepted a command **list**; what changes
is that the list is now executed as one transaction instead of being refused past its first element, and that the mapping
it publishes composes every actual transformation in execution order.

| Contract item | Guarantee |
|---|---|
| Authoritative representation | the canonical DJSON model stays the sole authoritative document representation. No parallel editable tree is introduced. The transaction acquires **at most one** private canonical working copy for the whole list, and rebuilds its transaction-local view of that copy only when another command remains to execute against it |
| Coordinate ownership | every public command coordinate belongs to the **exact origin snapshot**. Positions, selections and structural addresses are validated against the origin, and caller-owned data is normalized before use. An origin address is never reinterpreted as a working-copy address, and a caller may not fabricate an address for a container this transaction created — such a command refuses `transaction.containerUnresolved` with nothing published |
| Per-command resolution | for each command in supplied order: resolve its authorized origin target, map that target through the **preceding actual** transaction transformations, resolve the mapped target against the current private working state, re-evaluate the command's applicable semantic and resource preconditions, execute it, and record the actual transformation only when canonical content changes |
| Current-state resolution | `src/transactions/workingState.ts` provides a narrow transaction-local view over the private canonical model that supplies structural address resolution, logical inline offsets, grapheme and caret validity, current text-container classification, identity and reference safety, and the effective model constraints. It implements the same six-member snapshot surface the primitives already consumed (`identity`, `limits`, `walk`, `findById`, `inlineContentOf`, `referenceEdges`), so no primitive had to be rewritten. Derived indexes are permitted; a second authoritative document representation is not. The view never escapes through the public API and no intermediate snapshot is published |
| Staleness | a command never consumes origin-derived story, selection or position information after an earlier command has changed the working state. Origin data is used only to identify the target and to compute its mapping; every caret, container classification and constraint check is re-evaluated against the current working view |
| Ordered composition | the published mapping replays actual transformations in execution order, and each command's address-correction stage is applied **immediately after that command's step**, not as one global correction phase after all text and mark steps. This resolves TD-55. Mappings are never derived from a before/after text diff, and transformations are never inferred from canonical equality. **WE-M1.4.5-R1 (F01):** rebound suppression is **stage-local** — a structural step that relocates a position suppresses only the correction group anchored to that same stage, because applying that group would shift the position twice; every later stage corrects the relocated position normally, so a position an earlier command moved into a created tail stays visible to a later command's address shifts |
| Primitive mapping rules | unchanged and reused: insert shifts positions after the insertion with affinity deciding attachment at the boundary; delete collapses positions inside the deleted interval to its start; replace applies the accepted atomic replacement mapping; split maps original offsets into the retained head or the created tail by offset and affinity; merge maps second-paragraph positions into the retained first paragraph using its pre-merge logical length; mark is coordinate identity |
| Selection mapping | a logically collapsed origin selection is mapped as **one** caret using the focus-affinity rule, so differing endpoint affinities cannot accidentally turn a collapsed selection into a noncollapsed one. A noncollapsed selection maps anchor and focus separately with their roles preserved, and the mapped range is derived from the resulting positions. Caret validity is recomputed in the current working state before mutation: a prior command may form a new grapheme cluster, and a subsequent editing command whose mapped endpoint is no longer a valid caret **refuses** — positions are never implicitly snapped or normalized. A representable cross-container mapped selection stays distinct from authorization to mutate it: cross-container delete, replace and formatting remain refused (`transaction.crossContainerUnsupported`) |
| Overlap and retired targets | commands execute in supplied order against their mapped targets. There is no automatic reordering and no conflict resolution. A target that cannot be mapped unambiguously, or that no longer satisfies that command's own preconditions, refuses the **whole** transaction. A command is never reinterpreted into another command kind to make it succeed |
| Atomicity | all-or-nothing. If any command fails, the transaction aborts, the private working state is discarded, no committed result snapshot is published, no usable mapping is published, the origin snapshot and its canonical bytes are preserved, and the applicable typed refusal is returned. A successful earlier command never escapes a later failure, and a later command never silently repairs an intermediate semantic violation an individual primitive is required to refuse. Final canonical validation stays mandatory, and the accepted warning-safety and protected-content policies hold at every command boundary |
| Cumulative accounting | the eight allowances of §6 stay the public allowance family and are **not reset per command**. Command count, inserted code points, affected occurrences, structural changes, mapping steps and address corrections accumulate across the whole list. Repeated work on the same occurrence is charged again when the transaction performs that work again. `maxWorkingCopyNodes` and `maxResultNodes` remain **size constraints**, not cumulative sums: the working-copy allowance bounds the largest intermediate model the transaction reaches, so an oversized intermediate model is refused even when a later command would shrink it. The accepted canonical shape-gate accounting, bounded planning, normalization and correction enumeration are reused, and predictable refusals stay ahead of the corresponding oversized allocation. No new public allowance is introduced. **WE-M1.4.5-R1 (F04, F05):** the working-copy size bound is measured in the **canonical model-node** domain the accepted shape gate uses (`countShapeNodes`), not the narrower structural-walk domain, and the inherited per-run text-length rule is enforced on every intermediate state as well. A command that performs chargeable planning work may not bypass the affected-occurrence allowance by returning no-change: a no-change mark command charges the origin occurrences it actually inspected in its affected window. A command whose completed plan **proves** a canonical change refuses a spent `maxMappingSteps` allowance inside its own primitive, before materializing a result it could not publish; a no-change command publishes no step and is therefore never rejected for a spent mapping-step allowance. `commandsApplied` still counts only actual canonical changes, and a caret-proven empty edit still charges nothing. The affected-occurrence refusal text reports the **remaining** allowance, which is what the implementation compares against |
| No-change | an empty command list returns the origin snapshot and an identity mapping. A sequence of individually no-change commands does the same, with `commandsApplied: 0`. A transaction that performs **actual** canonical transformations is treated as applied even when its final canonical bytes equal the origin's: the composed mapping is not discarded because the bytes match, and an owned result snapshot plus the actual mapping are published. This distinction is deliberate and is the property a later history milestone would depend on |
| Result ownership | exact origin and result ownership is preserved as accepted: paths appearing before a step carry the origin identity, paths appearing after a step carry the result identity, and a merge's retired `targetContainer` is origin-qualified. No arbitrary snapshot rebasing occurs. **WE-M1.4.5-R1 (F02, TD-64):** a path that is valid at an intermediate stage is not automatically an address in either published snapshot, so each published address is qualified by the snapshot that actually **names** it, decided through the transaction's occurrence ledger — origin-qualified when the occurrence has an origin address, result-qualified when it is content this transaction created that survives into the result, and `null` when it was created and retired inside the transaction and so has no name in either snapshot. `MappingStepRecord.container` is therefore `SnapshotAddress | null`; the stage-relative pre- and post-transformation paths replay needs stay in engine-owned, frozen internal `StageReplay` records that never escape the public API. **WE-M1.4.5-R1 (F03):** the published net `addressCorrections` list contains only occurrences that a stage enumerated, that have a genuine origin address and that this transaction did not retire, so a created occurrence is never published as if it had an origin address and a retired occurrence is never published as a surviving origin→result correction, while every actual stage correction still pays the enumeration allowance. **WE-M1.4.5-R1 closure (C01, C02):** the ledger is populated lazily, so an original paragraph no earlier command moved is absent from it; retirement now establishes that paragraph's provenance before retiring it, so a `merge` step publishes the retired paragraph's origin-qualified `targetContainer` even in an ordinary single-command merge, while content created inside the transaction keeps a `null` origin address and an occurrence with no legitimate published address keeps the accepted `null`. The published net list is ordered by **origin document order** — the canonical traversal order, in which an occurrence precedes its
own descendants and a node's children are visited container by container in the documented fixed order — which is the ordering the
accepted single-command behaviour already produced; ledger first-encounter order is not the public guarantee, and the internal per-stage `StageReplay` groups stay in execution order so replay semantics are unchanged. A correction group reaching an already-tracked occurrence marks it enumerated. WE-M1.4.6 WP3 established that the internal comparator had ranked sibling containers by container name rather than by that documented order, and corrected it narrowly (§20); the published set, contents and snapshot qualification are unchanged |

Regression evidence: `tests/m14-5-composition.test.ts` (22), `tests/m14-5-mapping.test.ts` (20), `tests/m14-5-atomicity.test.ts` (31) and `tests/m14-5-no-change.test.ts` (12). Thirteen assertions across six existing files were individually superseded by multi-command authorization and are documented in `WE-M1.4.5-Completion.md` §8. WE-M1.4.5-R1 adds `tests/m14-5-r1-rebound.test.ts` (13), `tests/m14-5-r1-records.test.ts` (17), `tests/m14-5-r1-intermediate.test.ts` (12) and `tests/m14-5-r1-accounting.test.ts` (17), and supersedes six further assertions in `tests/m14-5-atomicity.test.ts` and `tests/m14-5-mapping.test.ts`, individually justified in `WE-M1.4.5-R1-Completion.md` §8. The R1 closure patch adds `tests/m14-5-r1-closure.test.ts` (18) and supersedes one further assertion in `tests/m14-5-r1-records.test.ts`, individually justified in `WE-M1.4.5-R1-Completion.md` §14. Full reports: `WE-M1.4.5-Completion.md` and `WE-M1.4.5-R1-Completion.md`; plans: `WE-M1.4.5-MultiCommandPlan.md` and `WE-M1.4.5-R1-MappingPlan.md`.

## 20. WE-M1.4.6 — integrated verification of this contract

WE-M1.4.6 adds no contract item. It verifies the contract above against the implementation, and it is the milestone at which
the contract's own wording was reconciled with the code in two places.

**The intermediate bound, in the words the code uses.** `createWorkingView` (`src/transactions/workingState.ts:231`) counts the
private working model with `countShapeNodes(model, 'Document', countingLimitsOf(modelLimits, countingBoundary))` where
`countingBoundary = countingCeiling > maxNodes ? countingCeiling : maxNodes + 1` (`:276`, `countingCeiling` defaulting to
`MODEL_NODE_CEILING`), and refuses when `countIncomplete || tally.modelNodes > maxNodes || tally.payloadNodes > maxNodes`
(`:280`). Three consequences are normative:

| Item | Statement |
|---|---|
| Public allowance | `maxWorkingCopyNodes` (the `maxNodes` above) is the only model allowance a transaction is charged against. The counting boundary belongs to the counting domain and may reach `MODEL_NODE_CEILING + 1`; that is an overflow probe, never a wider allowance, and no caller can raise it |
| Distinguishability | a tally that equals the allowance is accepted; a tally that exceeded the allowance, or a count that stopped early at its own boundary (`ShapeTally.modelCountIncomplete` / `.payloadCountIncomplete`), refuses. A refusal whose count stopped early states that its reported figure is a lower bound |
| Timing | the bound is enforced at every working-view rebuild, i.e. between commands, so a later shrinking command cannot conceal an oversized intermediate model. Final canonical validation stays mandatory and is not the enforcement point |

**What WP1 and WP2 verify.** `tests/m14-6-public-api-audit.test.ts` (57 tests) proves the exported surface is exactly this document's
surface: the seven command kinds, the option keys and their normalization and ownership, the `applied` / `no-change` / `refused` /
`snapshot-mismatch` result contracts, snapshot and mapping ownership, `MappingStepRecord.container` nullability, execution-stage
offset semantics, and the absence of working-view, stage-relative and occurrence-ledger representations from the public exports.
`tests/m14-6-integrated-commands.test.ts` (21 tests) exercises all seven commands individually and in mixed transactions against
**independently authored** expected canonical content, logical text, formatting, authored occurrence identities, structural addresses,
position and selection mappings, refusal codes and origin preservation — the engine's own single-command resolution is retained as a
cross-check but is never the sole oracle. The file asserts that unrelated content is byte-for-byte unchanged, and it covers a
transaction of several structural transformations followed by text and mark mutation.

**Counting consumers audited (O02).** Every `countShapeNodes` consumer was traced: intermediate working-state construction
(`workingState.ts:277`, the corrected gate), structural split prediction (`structuralMutation.ts:888-890`), structural merge
prediction (`structuralMutation.ts:1165-1170`), mark mutation prediction (`markMutation.ts:1046`) and nested formatting and mark-value
counting (`model-shape.ts` payload sites). The two structural predictions and the mark prediction add only nodes the walk already
charged, and each compares its tally against an allowance it obtained through `countingLimitsOf`, which is raise-only; their tallies
provably cannot reach the boundary, so an incomplete count cannot reach them as a complete count. `tests/m14-6-o02-counting-consumers.test.ts`
(15 tests, added at O02) pins that reasoning at the boundary for each consumer.

**Ordering correction (AD-I02).** `compareStructuralPaths` ranked sibling containers by container **name**, which placed a block's
nested `blocks` container ahead of that same block's `content`, `items`, `columns` and `rows` containers — the opposite of the
documented traversal order. It is replaced by the shared `compareDocumentOrder` (`src/traversal/types.ts`), which ranks sibling
containers by the documented container order for the parent kind, falls back to name comparison for containers outside that
vocabulary, and keeps a prefix before its descendants; the block reading-order index in `src/selection/story.ts` now routes through
the same comparator so the two orderings cannot drift. Registry, metadata and preserved payload paths are not structural addresses.
The correction is confined to the comparator used for the published net list; replay semantics and the internal stage groups are
untouched. Regression: `tests/m14-6-mapping-integration.test.ts` (32 tests), which compares the published order against the actual
canonical traversal order over the supported heterogeneous child-container vocabulary, including an extension block carrying
`items` with `blocks` and one carrying `rows` with `blocks`.

**Verification at this milestone:** full suite **99 files / 2,181 tests** exit 0, `tsc --noEmit` exit 0, 53 pinned upstream fixtures
at 19 accept / 34 refuse, 64 canonical byte-stability tests, 68 revision-family protection tests, 77 R1 regression tests, 24 CP0-A
counting-boundary tests, 4 Playwright browser tests over the compiled module, 9 live Blazor interoperability tests, 123 .NET tests,
bundle 389,556 bytes (SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`). Full report: `WE-M1.4.6-Completion.md`.
