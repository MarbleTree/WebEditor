# WE-M1.4 — Transaction contract

**Status:** delivered at WE-M1.4.1 (contracts, ownership, budgets, identity mapping); mutation primitives are WE-M1.4.2–WE-M1.4.5
**Corrective amendments:** applied at WE-M1.4.1-R1 (see §10) — null-safe runtime validation, settings normalization before use, deep ownership of mapped records, selection normalization and change metadata, resource-budget preflight, empty-transaction lifecycle ordering, single-capture normalization of caller data (M14.1-F07)
**Date:** 2026-12-06 (WE-M1.4.1-R1 amendments 2026-12-04)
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
| 10 | Execute, validate finally, construct the snapshot, publish the mapping | `transaction.resultInvalid` | WE-M1.4.2–WE-M1.4.5 |

An empty command list is committed at step 7 as `no-change` and never reaches steps 8 or 9: no snapshot is manufactured
because a transaction was requested, and no working-copy allowance has to be large enough to duplicate the origin
document for an empty transaction to succeed (M14.1-F06). Ownership, settings proof and command-list proof all run
before that outcome is returned.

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

`transaction.primitiveUnavailable` is the WE-M1.4.1 boundary outcome: the command vocabulary is validated, but the
mutation primitives that would execute it are WE-M1.4.2–WE-M1.4.5, so no result and no mapping are published. A
transaction that did not run does **not** answer `no-change`, because that would read as if the edit had been applied.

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
| `maxWorkingCopyNodes` | model nodes the private working copy may hold | the snapshot's own `limits.maxNodes` (a caller may narrow, never widen) | `MODEL_NODE_CEILING` 100 000 000 | charged twice: the `applyTransaction` preflight (`workingCopyNodeBound`) before any copy exists, and the accepted reader while acquiring the copy | enforced now (conservative bound — see §8 and TD-44) | — |
| `maxResultNodes` | model nodes the result snapshot may hold | as for `maxWorkingCopyNodes` | `MODEL_NODE_CEILING` 100 000 000 | the snapshot publication path | deferred | WE-M1.4.2–WE-M1.4.5 (no result snapshot exists yet) |
| `maxAffectedOccurrences` | occurrences the transaction may touch | 1 024 | 65 536 | the mutation primitives | deferred | WE-M1.4.2–WE-M1.4.5 |
| `maxStructuralChanges` | structural nodes the transaction may change | 1 024 | 65 536 | the mutation primitives | deferred | WE-M1.4.2–WE-M1.4.5 |
| `maxMappingSteps` | mapping steps published | 1 024 | 65 536 | `publishMapping`, which refuses an over-budget step list | enforced now | — |
| `maxAddressCorrections` | address corrections published | 1 024 | 65 536 | `publishMapping`, which refuses an over-budget correction list | enforced now | — |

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

No mutation primitive executes yet, so no `applied` result exists at WE-M1.4.1. There is no history stack, undo/redo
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

Nothing in this corrective patch implements a mutation primitive, and no allowance that needs one was demonstrated:
`maxResultNodes`, `maxAffectedOccurrences` and `maxStructuralChanges` remain deferred to WE-M1.4.2–WE-M1.4.5.
