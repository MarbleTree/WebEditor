# WE-M1.4 — Transaction contract

**Status:** delivered at WE-M1.4.1 (contracts, ownership, budgets, identity mapping); mutation primitives are WE-M1.4.2–WE-M1.4.5
**Date:** 2026-12-06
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
| 2 | Prove the option record before reading any allowance | `invalid` / `validation.settingsInvalid` | a malformed record cannot widen or default a budget |
| 3 | Resolve budgets (node allowances inherit the snapshot's own) | — | later steps charge against the resolved values |
| 4 | Charge the command-list length | `refused` / `transaction.budgetExceeded` | an over-budget list never allocates its normalized form |
| 5 | Normalize every command into engine-owned frozen copies | `invalid` / `transaction.commandInvalid`, `transaction.commandKindUnknown` | the whole list is refused, never partially run |
| 6 | Charge inserted code points | `refused` / `transaction.budgetExceeded` | before any working copy exists |
| 7 | Validate every command against the **origin** snapshot, in supplied order | the selection contract's own status/code | a command cannot be reinterpreted as a working-copy address |
| 8 | Charge the working-copy node budget | `refused` / `transaction.workingCopyUnavailable` | before serializing or re-reading anything |
| 9 | Acquire the private working copy | `refused` / `transaction.workingCopyUnavailable` | bounded by the resolved allowance |
| 10 | Execute, validate finally, construct the snapshot, publish the mapping | `transaction.resultInvalid` | WE-M1.4.2–WE-M1.4.5 |

An empty command list is committed at step 8 as `no-change` and never reaches step 9: no snapshot is manufactured
because a transaction was requested.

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

| Allowance | Default | Ceiling | Charged before |
|---|---:|---:|---|
| `maxCommands` | 256 | 4096 | command normalization |
| `maxInsertedCodePoints` | 65 536 | 1 048 576 | working-copy acquisition |
| `maxAffectedOccurrences` | 65 536 | 65 536 | mutation work (WE-M1.4.2) |
| `maxStructuralChanges` | 1 024 | 65 536 | structural mutation (WE-M1.4.3) |
| `maxMappingSteps` | 1 024 | 65 536 | mapping publication (WE-M1.4.5) |
| `maxAddressCorrections` | 1 024 | 65 536 | mapping publication (WE-M1.4.5) |
| `maxWorkingCopyNodes` | the snapshot's own `limits.maxNodes` | `MODEL_NODE_CEILING` | working-copy acquisition |
| `maxResultNodes` | the snapshot's own `limits.maxNodes` | `MODEL_NODE_CEILING` | result construction |

An allowance must be an integer between 1 and its ceiling; anything else is a configuration fault refused with
`validation.settingsInvalid` rather than a default. An omitted allowance means the default, never unbounded. The two
node allowances are clamped **down** to the origin snapshot's allowance, so a transaction can be told to work in a
smaller space than its snapshot but never a wider one. The three selection enumeration ceilings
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

## 8. Working copy

The only authorized route to a mutable canonical model is `Snapshot.canonicalText()` → `loadDocument` with the resolved
node allowance (ADR-011 AD-01). The copy is module-private and never handed out; `acquireWorkingCopy` reports only
whether the copy exists and how many nodes it holds. The copy holds every structural node **plus the document node**,
so the pre-check is `structuralNodeCount() + 1`.

## 9. What WE-M1.4.1 does not do

No mutation primitive executes yet, so no `applied` result exists at WE-M1.4.1. There is no history stack, undo/redo
command, inverse transaction, persistent command log, replay service, persistent transaction ID or history coalescing
(AD-11). There is no DOM, browser-input, rendering or Blazor dependency, and no transaction or mapping state is ever
serialized into DJSON.
