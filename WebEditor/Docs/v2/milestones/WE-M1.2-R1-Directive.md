# WE-M1.2-R1 Directive — Snapshot and Traversal Contract Hardening

Revision: 1.0 | Date: 2026-12-14 | Status: approved for implementation
Predecessor: WE-M1.2 | Successor: WE-M1.3 | Classification: Corrective milestone | Repository: `MarbleTree/WebEditor`

## 1. Accepted baseline

WE-M1.2 delivered traversal, stable identity, addressing, typed registry indexes and reference resolution on top
of the canonical DJSON v2 model. Its architecture review produced six findings, M12-F01 … M12-F06, all of which are
boundary and contract concerns rather than feature requests. WE-M1.2-R1 resolves them without changing the
architectural direction WE-M1.2 established:

- DJSON v2 remains the canonical document model.
- Snapshots are immutable and independently owned.
- Authored identities remain distinct from structural addresses.
- Indexes belong to individual snapshots.
- Reference resolution remains deterministic and side-effect-free.
- No secondary editor document model is introduced.

Before implementation the following were reviewed: `ENGINE_API.md`, `ADR-009-SnapshotOwnershipAndIndexLifecycle.md`,
`milestones/WE-M1.2-Directive.md`, `WE-M1.2-Completion.md`, `WE-SECURITY-REGISTER.md`, `WE-TECHNICAL-DEBT.md`,
`milestones/WE-M1.2-Performance-Baseline.md`, and the pinned upstream contract
`MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`. The upstream revision was
re-verified with `git ls-remote` during WE-M1.2-R1 and is unchanged, so no drift reconciliation was required.

## 2. Governing principles

1. An explicitly supplied invalid option is a caller fault. It must not silently become a default, be truncated,
   or bypass a resource restriction. Omitted options remain the documented default path.
2. A truncation indicator states what actually happened. Reaching a budget is not evidence that findings were
   omitted.
3. A published snapshot cannot be forged, and no externally retained mutable object can change what it reports.
4. A structural path describes a shape location; a snapshot-qualified address describes a location in one snapshot.
   The two are distinct types, and public APIs that consume the second verify the ownership.
5. The reference collector follows the pinned upstream contract, not a list of WebEditor shapes.
6. Traversal must not materialize work it has not yet been allowed to do.

## 3. Work package R1.1 — Public API option validation (M12-F01)

Audit every public WE-M1.2 API accepting resource limits, diagnostic budgets, traversal options or reference
resolution limits. Explicitly supplied invalid values must not silently become defaults, be truncated, or bypass
resource restrictions. Cover at least: zero and negative values where prohibited; fractional values; `NaN`;
positive and negative infinity; values above supported ceilings; invalid runtime types; invalid option objects.
Distinguish omitted options from explicitly supplied invalid options. Use the existing canonical boundary's
validation and failure conventions. Do not introduce inconsistent exception or diagnostic behaviour between public
APIs.

Acceptance: every supported option has a documented validation rule; invalid options fail deterministically;
resource budgets cannot be bypassed through malformed values; existing valid callers remain supported unless an
intentional API correction is documented; regression tests cover each invalid-value category.

## 4. Work package R1.2 — Diagnostic truncation correctness (M12-F02)

Review every canonical document refusal path, including early returns. Correct diagnostic truncation reporting when
a diagnostic budget prevents additional findings from being returned. Include wire scanning failures, duplicate JSON
member detection, canonical validation failures, snapshot construction failures and other applicable early refusal
paths. The truncation indicator must accurately represent whether reporting or collection was incomplete because of
a configured limit. Reaching the diagnostic limit does not by itself prove that additional diagnostics were omitted.
Where collection stops before completeness can be established, document and consistently apply the truncation
semantics.

Acceptance: no early refusal helper incorrectly forces `truncated = false`; diagnostic limits are respected;
invalid documents remain refused regardless of diagnostic budget; tests distinguish complete reporting, exact-budget
reporting and incomplete reporting; existing canonical fixture expectations remain satisfied.

## 5. Work package R1.3 — Snapshot construction and ownership enforcement (M12-F03)

Consumers must not be able to construct a supposedly valid snapshot by bypassing the validated snapshot factory.
The snapshot abstraction must not rely solely on caller discipline or compile-time TypeScript restrictions.
Preferred implementation: a public read-only `Snapshot` interface, a module-private concrete snapshot
implementation, the validated factory as the exclusive supported construction path, and runtime enforcement of
snapshot authenticity where required by public APIs. Verify ownership and immutability for canonical document data,
traversal nodes, structural addresses, content identity indexes, registry indexes, reference edges, snapshot
identity and revision metadata, and resource-limit configuration. No externally retained mutable object may
invalidate an established snapshot or its indexes. Do not introduce unnecessary repeated deep cloning.

Acceptance: public consumers cannot bypass validated snapshot construction; forged snapshot objects are rejected
where applicable; mutating original input objects cannot affect an existing snapshot; returned query results cannot
corrupt internal indexes; multiple snapshots remain independent; tests exercise both TypeScript and JavaScript
runtime boundaries.

## 6. Work package R1.4 — Snapshot-bound structural addresses (M12-F04)

Establish an explicit distinction between a structural path and a snapshot-qualified address:

```typescript
type StructuralPath = readonly AddressStep[];

interface SnapshotAddress {
	readonly snapshotId: SnapshotIdentity;
	readonly path: StructuralPath;
}
```

Public APIs consuming snapshot-qualified addresses must verify snapshot ownership. Audit at least address
resolution, parent lookup, ancestor lookup, content identity lookup results, traversal results, registry lookup
results, and reference source and target addresses. Raw structural paths may remain available for explicitly
documented structural operations but must not silently acquire snapshot-qualified semantics. Snapshot identity must
not be inferred from revision numbers, matching document content, or matching structural paths. Do not introduce
cross-snapshot rebasing or address migration in this milestone.

Acceptance: an address originating from snapshot A cannot silently resolve against snapshot B; independently created
snapshots with identical document content remain distinct; parent and ancestor queries enforce the same ownership
rules as direct resolution; invalid addresses fail deterministically; caller-provided address objects are not
unexpectedly mutated; public API documentation clearly distinguishes structural paths from snapshot-qualified
addresses.

## 7. Work package R1.5 — Reference coverage verification (M12-F05)

Audit the reference collector against the pinned upstream DocumentPlatform DJSON v2 contract and produce a reference
coverage matrix (source location, reference role, target namespace, contract source, implementation, test coverage,
status). Pay particular attention to registry-contained references, references embedded in marks and formatting,
numbering definitions and numbering levels, nested extension carriers, and other contract-defined reference-bearing
structures. These are investigation targets, not assumptions. Implement corrections only for confirmed omissions
under the pinned contract. Do not infer reference semantics for arbitrary extension payloads. No upstream
specification change without architectural approval.

The audit and its result live in `milestones/WE-M1.2-R1-Reference-Coverage.md`.

Acceptance: every supported contract-defined reference role is accounted for; confirmed missing reference collection
is corrected; namespace resolution remains deterministic; unsupported or opaque extension data is handled according
to the canonical contract; no upstream specification change is introduced.

## 8. Work package R1.6 — Traversal resource budgeting (M12-F06)

Review traversal for wide and deeply nested structures. The current approach must be evaluated for temporary
allocation of child frames before the configured traversal budget is enforced. Preferred correction: incremental
child enumeration, cursor-based iterative traversal, avoid eagerly materializing all pending child frames, preserve
existing deterministic traversal order. Measure behaviour for wide documents, deep documents, small traversal
budgets applied to large documents, and traversal at supported canonical limits. Formal deferral is permitted only
when existing canonical limits adequately bound the risk, and must document measured behaviour, remaining risk,
proposed correction and a mandatory resolution milestone.

Acceptance: traversal order remains unchanged; traversal budgets remain enforceable; no recursion-related regression
is introduced; temporary allocation behaviour is measured and documented; any unresolved issue is explicitly
registered as technical debt.

## 9. Out of scope

Position or selection models, editing commands, mutation transactions, address rebasing, undo and redo, DOM
selection synchronization, new rendering functionality, new Blazor UI functionality, collaborative editing, DJSON
specification extensions, and changes to the pinned upstream contract.

## 10. Required verification

All applicable existing verification suites plus targeted regression tests: TypeScript type checking, the complete
TypeScript unit suite, all 53 pinned upstream canonical fixtures, the production editor engine build, Playwright
integration tests, live Blazor integration tests, the .NET solution build, the complete .NET test suite, Linux CI
verification, and a traversal performance comparison against the WE-M1.2 baseline. Actual results must be reported
rather than assumed. Existing tests may not be removed or weakened to obtain passing results.

## 11. Required documentation

Created: `milestones/WE-M1.2-R1-Directive.md`, `WE-M1.2-R1-Completion.md`,
`milestones/WE-M1.2-R1-Reference-Coverage.md`.
Updated as applicable: `ENGINE_API.md`, `adr/ADR-009-SnapshotOwnershipAndIndexLifecycle.md`,
`WE-SECURITY-REGISTER.md`, `WE-TECHNICAL-DEBT.md`, `migration-log-v2.md`,
`milestones/WE-M1.2-Performance-Baseline.md`.
The proposed WE-M1.3 directive must be reviewed for compatibility with the corrected snapshot and address contracts.

## 12. Milestone exit gate

WE-M1.2-R1 is ready for architectural review only when M12-F01 … M12-F04 are resolved, M12-F05 is verified with all
confirmed omissions resolved, M12-F06 is resolved or supported by a documented deferral, existing verification suites
pass, new regression tests pass, documentation reflects the actual implementation, and the corrected API provides a
reliable foundation for WE-M1.3. WE-M1.3 implementation must not begin before architectural acceptance of WE-M1.2-R1.

## 13. Implementation decisions taken (recorded for review)

| Finding | Decision |
|---|---|
| M12-F01 | One validation core in `src/validation/limits.ts` (`rejectInvalidAllowanceRecord`, `wireLimitsOf`, `modelLimitsOf`, `rejectInvalidSnapshotSettings`, `rejectInvalidWalkOptions`). Omitted (`null` where declared, absent property, or `undefined`) takes the approved default; anything else must be an integer within the approved ceiling. Wire-family records refuse as `settings.invalid`; snapshot and walk query options refuse as `validation.settingsInvalid`. Non-plain objects, arrays, and objects off `Object.prototype` are refused as invalid option records; unknown keys are refused rather than ignored. |
| M12-F02 | `truncated` is true **only when a finding was actually dropped**. A private `ScanReport { findings, truncated }` replaces the per-call `truncated: false` early returns in `src/serialization/wire.ts`; `refused(...)` in `src/api.ts` derives truncation from the budget it actually applied. A configuration fault is always reported at the approved default diagnostic budget, so the fault a bad budget causes cannot be suppressed by that budget. |
| M12-F03 | `interface Snapshot` (read-only) published from a module-private `class OwnedSnapshot`; `OWNED_SNAPSHOTS: WeakSet` records authenticity and every public query refuses a foreign object with `validation.snapshotUnowned`. Public query results, traversal nodes and resolved node wrappers are `Object.freeze`d. Registry **entry payloads** stay unfrozen deliberately, because an existing ownership test asserts a caller write into an entry payload cannot reach the snapshot. |
| M12-F04 | `StructuralPath = readonly AddressStep[]` (shape only) versus `SnapshotAddress { snapshotId, path }`. Every public location answer, traversal node `address`/`parent`, reference edge `address`, and lookup result carries the snapshot's opaque identity. Cross-snapshot use returns `LOOKUP_STATUS.mismatch = 'snapshot-mismatch'`; a non-address value returns `LOOKUP_STATUS.invalid`. Identity is `'snapshot:' + seq + ':' + random`, never derived from revision, content, or path shape. |
| M12-F05 | Twelve confirmed omissions collected against the holder that carries them (see the coverage matrix). Six of the twelve are unreachable under the pinned validator's evaluation order and are pinned as refusals; no ordering change was introduced. |
| M12-F06 | Resolved, not deferred. `src/traversal/walker.ts` carries a cursor (`containerIndex`, `cursor`) per frame and materializes one child at a time; the allowance is charged before the next frame is built. Order is unchanged. Measured in `tools/measure-traversal-allocation.mjs`. |

## 14. Intentional public API changes

1. `Snapshot.resolveAddress`, `getParent`, `getAncestors`, `getChildAddresses`, `getSiblingAddresses` now consume
   `SnapshotAddress` instead of a bare `AddressStep[]`. `snapshotAddress(snapshot, path)` is exported for callers who
   hold a raw path.
2. `TraversalNode.address` and `TraversalNode.parent` are `SnapshotAddress` values; `addressText` takes a
   `StructuralPath`, so callers pass `node.address.path`.
3. `SnapshotOptions.maxDiagnostics: null` now refuses; only `undefined` selects the default. `revision: null` and
   `WalkOptions.maxNodes: null` keep the documented "use the default" sentinel.
4. `snapshotAddress` and `isOwnedSnapshot` are re-exported from `src/index.ts`.
