# WE-M1.4.5 — Atomic Multi-Command Execution: Completion Report

**Directive revision:** WE-M1.4.5 — Atomic Multi-Command Execution, revision 1.0, **authorized with mandatory entry
corrections**. The directive grants WE-M1.4.4-R1 conditional architectural acceptance, requires entry corrections **C01**
and **C02** as entry tasks, and authorizes this milestone to proceed once their targeted and full regression verification
passes.
**Date:** 2026-12-07 — the date of every commit this report describes. It is **not** the date of architectural acceptance,
which has not happened.
**Status:** **implementation complete and verified; ready for architectural review.** This document deliberately does **not**
describe WE-M1.4.5 as finally accepted. WE-M1.4.6 remains **not authorized** pending that acceptance.
**Scope:** the nine retained decisions AD-01, AD-02, AD-03, AD-04, AD-05, AD-09, AD-10, AD-11 and AD-12 from WE-M1.4
directive revision 2.0, plus the mandatory entry corrections. The canonical DJSON model remains the **sole** authoritative
document representation; no parallel editable tree was introduced.
**Repository baseline:** `01b60cf2e749b1900d92e13dde0ba6abcbe01ec9` (WE-M1.4.4-R1 documentation and CI-evidence head).
**Pinned upstream contract:** `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged).
**Implementation commits:** `336e154321aeadb2271b7f98b3ef29d4f4284a9f` (C01), `0490712fb5776348618eec24670619a00190113b`
(C02), `620902395a6800d993e3d28fd7c8afc0c89dd112` (groundwork), `e729f53a63f18827cbb5b5113734d5d028991cde` (execution),
`9bc938e1cccdf3b477157241249c845f2a346377`, `ca968b2b6d506df79ef9cd9e95f1dfd527b2effa`, `df318c041bd5a338746791e61f1325322850bdf3`
(tests), `ba1b2dedf0d0be7b51bafcedc4dbbb4b943fd292` (measurement tool).
**Verification headline:** strict `tsc` exit 0; **89 test files / 1,955 tests, 0 failures**; **122 .NET tests, 0 failures**;
53 pinned upstream fixtures re-verified (19 accept / 34 refuse); published bundle **382,396 bytes**, SHA-256
`7147608ab938df4ea7d080fd35eef55dad25b0a94d691ae1d09b12045678744f`; Linux CI run **`47862815377`** conclusion
**success** (§12.1).

---

## 1. Formal closure of WE-M1.4.4-R1

WE-M1.4.4-R1 is **finally accepted and closed on 2026-12-07**. The architect accepted F01–F05 in their core implementation
and architecture, verified Linux CI run `47762206593` (conclusion success) for documentation head
`ae4b9db0570d6975c97358b23bddf32e5b8e1851`, and required no standalone WE-M1.4.4-R2 milestone. The two mandatory entry
corrections were completed **before** any WE-M1.4.5 work and both pass targeted and full regression verification:

| Correction | What was actually wrong | What was done | Verification |
|---|---|---|---|
| **C01** — shared revision-family protection (TD-61) | `markSetSemanticallySafe` rejects mark-carrier opacity, `ext:` names, unknown mark types and a simultaneous `color` + `highlight` pair — but **not** the deferred known kinds. The shared `protectedTextRun` therefore never protected `comment`, `insertion`, `deletion` or `formatChange`; only `markMutation.ts`'s private `markCommandProtectedRun` did. KNOWN_MARK_TYPES membership established canonical *recognition*, not protection. | `src/transactions/protection.ts` became the single leaf owner of the policy and exposes the unified `protectedMutationRun(item) = protectedTextRun(item) || carriesRevisionFamilyMark(item.marks)`. All three primitives consume it; the private copies are deleted. The widened predicate is applied at modification, partition, removal, merge, inheritance and relocation sites, with revision-family-specific refusal messages in the structural split straddle check and in both relocation scans. Deferred non-contextual kinds (`font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`) are deliberately **not** folded in. | `tests/m14-4-r1-c01-revision-protection.test.ts` (68 tests) covering all four revision kinds, unrelated mark mutation, insertion inside protected runs, adjacent insertion without inheritance, partial and complete deletion, replacement, split, merge, normalization barriers, untouched-occurrence preservation, failure atomicity and ordinary supported formatting. Full suite green with **zero** inherited assertion changes. |
| **C02** — documentation reconciliation | The WE-M1.4.4-R1 completion report and contracts overstated what the planning counters describe, mis-described when temporary mark collections are materialized, described the lower-bound check as a whole-container count, implied a snapshot-absence proof, omitted the constant-sized boundary-neighbour cost, mis-described the existing shared `protectedTextRun` predicate, and carried `Date: 2026-12-08` — later than its own evidence. | Eleven corrections in `WE-M1.4.4-R1-Completion.md` plus a new §13 recording C01/C02 and the closure record; the transaction contract, ADR-011, `WE-M1.4.4-Completion.md` (superseded note), `WE-M1.4-CommandCoverage.md` and `WE-TECHNICAL-DEBT.md` (revision 1.20, TD-61 resolved) were reconciled. The accepted **exact post-normalization node prediction** is retained; **TD-62 and TD-63 are retained**. | Documentation-only; the full suite was re-run afterwards and stayed green. |

---

## 2. Approved architectural decisions

No decision AD-01…AD-12 was reversed. The nine the directive names are realised as follows.

| ID | Decision (as accepted at WE-M1.4.1) | How WE-M1.4.5 honours it |
|---|---|---|
| **AD-01** — transaction execution and the private working copy | One private canonical working copy, acquired through the accepted canonical acquisition path, never published. | **At most one** working copy for the whole command list, not one per command. It stays local to `applyTransaction` and unreachable; only a snapshot built by the accepted validation and construction path is published. The copy is rebuilt in place only when a command actually changed canonical content, and never after the final command, so the final model is bounded by `maxResultNodes` alone. |
| **AD-02** — command vocabulary and coordinate space | Seven closed command records; every public coordinate belongs to the **origin** snapshot. | Unchanged vocabulary, no new kind. Every command's positions, selections and addresses are proved against the exact origin snapshot, normalized before use, and then **mapped** through the preceding actual transformations. An origin address is never reinterpreted as a working-copy address, and no fabricated address is accepted for a container this transaction created. |
| **AD-03** — mapping lives in the transaction layer | Mapping is constructed only by the transaction layer and is reachable only from a transaction that ran. | Unchanged and strengthened: one composed mapping per transaction, holding per-command step and correction groups. `publishMapping` and `createIdentityMapping` remain module-private. |
| **AD-04** — transformation semantics | Insert, delete, replace, split, merge and mark replay rules, derived from what executed. | All six rules are retained verbatim and are now **composed** in execution order (TD-55 resolved). No mapping is derived from a before/after text diff, and no transformation is inferred from canonical equality. |
| **AD-05** — selection mapping and caret validity | Collapsed selections map as one caret at focus affinity; anchor/focus roles preserved otherwise; caret validity recomputed against the result. | Retained, and re-applied **at every command boundary**: a mapped endpoint that is no longer a valid caret refuses the transaction (`selection.cursorNotCaret` from the caret proof in the primitive) rather than being snapped or normalized. |
| **AD-09** — canonical validity and preservation | Every changed result passes the accepted validation and snapshot construction path. | The final canonical validation remains **mandatory** after the last command, and the accepted warning-safety and protected-content policies are re-evaluated at each command boundary. A later command cannot silently repair an intermediate semantic violation an individual primitive is required to refuse. |
| **AD-10** — determinism | Identical inputs and options produce byte-identical canonical output. | Pinned for multi-command lists, including a determinism test on a normalized mapping shape (kind + paths + offsets, excluding the per-run snapshot identity, which steps legitimately embed). |
| **AD-11** — undo/redo boundary | No history, inverse or replay. | Untouched. No inverse mapping, no persistent operation log, no history. The content-restoring transaction disposition (§10) is explicitly documented as a **future history implication**, not an implementation of history. |
| **AD-12** — runtime validation and resource management | Every allowance proved before use and charged before the allocation it bounds. | The eight allowances stay the public family, with **no new key**, and are now charged **cumulatively across the transaction**. Bounded planning, normalization and correction enumeration are retained, and predictable refusals still precede the corresponding oversized allocation. |

AD-06 (formatting inheritance), AD-07 (authored identity) and AD-08 (mark mutation scope) are also untouched: inserted text
still inherits only from an unprotected affinity-selected text run (C01 widened what counts as unprotected), no authored
identity is manufactured, and the mark commands keep the WE-M1.4.4/R1 authorization vocabulary.

---

## 3. Origin-coordinate command contract

Every public command coordinate belongs to the exact origin snapshot. For each command, in supplied order:

1. Its authorized origin target is resolved and proved against the **origin** snapshot (ownership, address, offset, affinity,
   selection, mark request, new identity).
2. That target is mapped through the **actual** transformations of the commands that already ran, using the same replay rules
   the published mapping will use.
3. The mapped target is resolved against the **current private working state**.
4. The command's applicable semantic and resource preconditions are re-evaluated against that current state.
5. The command executes.
6. If canonical content changed, the actual transformation is recorded as a step and a correction group.

| Rule | Implementation | Evidence |
|---|---|---|
| Origin ownership is proved, not assumed | Command normalization reads the origin snapshot only; a foreign snapshot id in an address refuses `transaction.addressForeign`. | `tests/m14-5-mapping.test.ts` origin-ownership cases |
| No reinterpretation of origin addresses | Mapping is a replay of recorded steps, never a re-resolution of the same path string against the working copy. | ordered-composition tests |
| No fabricated addresses for created containers | A block index the origin does not have refuses `transaction.containerUnresolved`; a command cannot name a container this transaction created. | `tests/m14-5-mapping.test.ts` fabricated-address case (`{container:'blocks', index:9}`) |
| Origin offsets are bounded by the **origin** container | An offset that only exists after an earlier command grew the container refuses `selection.offsetInvalid` during normalization, wherever it sits in the list. | pinned in `tests/m14-5-atomicity.test.ts` |
| No transaction-local target handles | Nothing returned to the caller names an intermediate state. A caller reaches newly created content only through a **subsequent** transaction. | §14 limitations |
| An original position may legitimately map into a created container | The accepted mapping contract decides, not a special case: a split maps offsets past the boundary into the tail, and a later command's mapped target follows that result. | split-tail mapping tests |

---

## 4. Current working-state resolution

The single-command primitives depend on origin-snapshot story and selection facilities. After a preceding command mutates the
working model, origin-derived information is stale, so the transaction derives a narrow **working view** over the private
canonical copy.

| Aspect | Mechanism |
|---|---|
| Surface | `src/snapshot/surface.ts` defines `SnapshotSurface` — exactly the six members the primitives already consumed: `identity`, `limits`, `walk`, `findById`, `inlineContentOf`, `referenceEdges` — and `Snapshot extends SnapshotSurface`. The primitives' required surface is therefore unchanged and provably narrow. |
| Working view | `src/transactions/workingState.ts` (`createWorkingView`, `WorkingView extends SnapshotSurface`) builds current structural address resolution, logical inline offsets, grapheme and caret validity, current text-container classification, identity and reference safety, and the effective model constraints over the private copy. |
| Derived indexes permitted, second model not | The view indexes the **same** canonical model the primitives mutate. No second authoritative document representation exists anywhere in the transaction. |
| Transaction-local, never escapes | The view is a local in `applyTransaction`; nothing in the published snapshot, mapping or diagnostics references it. `src/transactions/index.ts` still exports only `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`. |
| Invalidation rule | The view is rebuilt whenever a command actually changes canonical content, and is **not** rebuilt after the final command (the final model is bounded only by `maxResultNodes`). Cost: one traversal of the working model per changed command, priced by the working-copy proxy rows in §13 — flat 0.0138–0.1159 ms/op for resolution itself, against 1.1626 / 4.7307 ms/op for the copy acquisition that scales with the model. |
| No intermediate public snapshots | The view is not a snapshot: it is not owned by the mapping, cannot be passed to `applyTransaction`, and carries no canonical bytes. |

---

## 5. Ordered mapping composition (TD-55 resolved)

The composed mapping replays actual transformations in execution order, and a structural address correction occurs **at its
own point in that sequence** rather than in one global phase after all text and mark steps.

| Element | Detail |
|---|---|
| Correction grouping | `mapping.ts` holds `groups: AddressCorrection[][]` — one group per command — and `replayThrough` applies `groups[index]` immediately after `steps[index]`. |
| Replay state | `ReplayState` plus `replayStep` carry a position through one step; `replayCommandPosition` / `replayCommandAddress` drive the per-command replay used both for the published mapping and for mapping the *next* command's origin target. |
| Retained primitive rules | **insert**: `offset > startOffset`, or `=== startOffset` with downstream affinity, shifts by the inserted length. **delete**: `offset > endOffset` shifts back; an offset inside the interval collapses to its start. **replace**: `offset > endOffset` shifts by `inserted − removed`; inside the interval maps to `start + inserted` (downstream) or `start` (upstream). **split**: fires only when the step's container path matches; offsets past the boundary move to the tail at `offset − startOffset`, boundary + downstream maps to tail offset 0. **merge**: fires on the *retired* paragraph's path; offsets move onto the retained paragraph increased by its pre-merge logical length. **mark**: exact coordinate identity. |
| Not derived from diffs | No before/after text diff, no inference from canonical equality. Steps come from what executed. |
| Ownership preserved | Pre-step paths (a step's `container`, a merge's `targetContainer`, a correction's `origin`) carry the **origin** identity; post-step paths (a split's `targetContainer`, a correction's `result`) carry the **result** identity. No snapshot rebasing. |
| Affinity override semantics | The `affinity` option of `mapPosition` relabels the **mapped** caret after the replay; it does not re-run the replay. In a two-insertion transaction, `mapPosition(m, p@2 downstream, {affinity:'upstream'})` yields offset **4** with affinity `upstream`. This is pinned by test. |
| Address-correction composition | Tracked addresses are remapped **simultaneously** per command: the pre-command `before`/`claimed` path-key sets are snapshotted, a `Map<pathKey, StructuralPath>` is built from the command's whole group, every tracked entry is remapped once, and a new entry is pushed only when its origin path key is in neither set. Identity corrections are **kept** — the accepted representation retains them. |

---

## 6. Selection mapping

| Contract | Implementation |
|---|---|
| Logically collapsed origin selection | Detected with `getSelectionRange(origin, command.selection).collapsed` and mapped as **one** logical caret using the **focus** affinity. Differing endpoint affinities cannot accidentally turn a collapsed selection into a non-collapsed one. |
| Non-collapsed selection | Anchor and focus roles are preserved; the mapped range is derived from their resulting positions. |
| Caret validity recomputed in the current working state | A prior command may change grapheme boundaries. A subsequent editing command whose mapped endpoint is no longer a valid caret refuses with `selection.cursorNotCaret`; nothing is snapped or implicitly normalized. An interior-grapheme offset still resolves with `context.caret === false`. |
| Cross-container | A representable cross-container selection remains **distinct from authorization** to mutate it. Cross-container delete, replace and formatting stay unsupported; a mapped selection that becomes cross-container refuses `transaction.crossContainerUnsupported`. |
| A selection collapsed by an earlier deletion | Inside a caret-valid position it becomes an **empty edit** (`changed === false`), not a refusal: the transaction still applies with a lower `commandsApplied`. |
| Collapsed mark command | Still refused by the mark primitive (`selection.selectionInvalid`, "empty or backwards"). |

---

## 7. Overlapping commands and invalidated targets

Commands execute in supplied order against their mapped targets. There is **no** automatic reordering and **no** conflict
resolution, and a command is never reinterpreted into another command kind to make it succeed.

| Scenario the directive requires permanent coverage for | Behaviour | Suite |
|---|---|---|
| Two insertions at the same origin position, upstream affinity | Both apply; the second lands before the first in the final text. | composition |
| Two insertions at the same origin position, downstream affinity | Both apply in supplied order. | composition |
| Overlapping deletions | The second deletion's mapped target is the collapsed remainder; the edit is empty and contributes no step. | composition / mapping |
| Replacement followed by formatting of an original range | The formatting command's selection is mapped through the replacement and applied to the current runs. | composition |
| Formatting followed by replacement | The replacement inherits from the affinity-selected run, which now carries the marks. | composition |
| A range collapsed by an earlier deletion | Empty edit; `commandsApplied` reflects only the commands that changed content. | no-change |
| A paragraph split, then an operation whose origin target maps into the tail | Resolved against the current state through the split step. | composition / mapping |
| A merge, then an operation whose original second-paragraph position maps into the retained paragraph | Mapped onto the retained paragraph using its pre-merge logical length. | composition |
| A structural command whose target was retired by an earlier command | Refuses `transaction.containerUnresolved`; the whole transaction aborts. | mapping |
| A command whose mapped selection becomes cross-container | Refuses `transaction.crossContainerUnsupported`. | mapping |
| A command whose mapped caret becomes invalid from a newly formed grapheme cluster | Refuses `selection.cursorNotCaret`. | mapping |
| A self-merge (a mapped merge whose two paragraphs became one) | Refuses `selectionInvalid`. | mapping |

---

## 8. Atomicity

| Guarantee | Implementation |
|---|---|
| All-or-nothing | A failure in the first, a middle or the final command aborts the transaction: the private working copy is discarded, no result snapshot is published, no usable mapping is published, the origin snapshot and its canonical bytes are untouched, and the applicable typed refusal is returned. |
| No escape of an earlier success | Pinned directly: an insertion followed by a refused structural command, a refused mark command, or a cumulative-allowance trip each answers `snapshot === null`, `mapping === null`, `commandsApplied === 0` and unchanged origin text. |
| Final canonical validation mandatory | The accepted gate still runs over the final model. When the gate itself trips, the refusal carries the gate's own code (`validation.limit-exceeded`) rather than a transaction code, because `refuse()` reports the producer's findings when the producer supplied any. |
| No silent repair of an intermediate violation | Each command's preconditions and the protection policy are re-evaluated against the current state, so a violation an individual primitive must refuse cannot be papered over by a later command. |
| Warning-safety and protected-content policies preserved at every boundary | The C01 shared predicate is consulted per command, not once per transaction. |

---

## 9. Cumulative resource accounting

The eight allowances remain the public family; **no new key was introduced** and none may be widened past its ceiling
without architectural approval.

| Allowance | Cumulative rule | Measured boundary |
|---|---|---|
| `maxCommands` | Counts the supplied list once, charged during normalization. | 3 commands apply at 3, refuse at 2 ("names 3 commands, more than the 2 allowed"). |
| `maxInsertedCodePoints` | Summed across all inserting commands, charged during `normalizeCommands`. | two 2-code-point inserts: 4 applies, 3 refuses — before any working copy exists. |
| `maxAffectedOccurrences` | Charged again for every command's own planning work; repeated work on the same occurrence counts again. A mark command on one run of a single-run paragraph charges **4** (1 origin inspected + 3 runs planned + 1 temporary mark collection). | two mark commands total 8: 8 applies, 7 refuses. A no-change mark command charges 0 but still needs ≥1 remaining for its lower-bound check. |
| `maxStructuralChanges` | Summed per structural command (a split charges 3). | two splits total 6: 6 applies, 5 refuses. |
| `maxMappingSteps` | Charged **after** execution, one per command that actually changed content; a no-change command consumes nothing. | 2 applies, 1 refuses. |
| `maxAddressCorrections` | Pays for every correction the bounded enumeration must visit across **all** structural stages. | two splits publish **2** records but pay for **4**: 3 applies, 2 refuses ("bounded enumeration stopped after visiting 1 ID-bearing occurrences, one past the allowance … materialized 0 correction records"). |
| `maxWorkingCopyNodes` | A **size** constraint on the intermediate model at every point in the list, not a sum. | origin accounts to 9 structural nodes: below 9 refuses before any copy exists; at exactly 9, split+merge refuses ("the working document holds more structures than the working-copy allowance permits, so the transaction refuses before executing another command against it"); at 10 it applies. This is the oversized-intermediate-model evidence. |
| `maxResultNodes` | A size constraint on the **final** model. | The mark primitive preflight-predicts (first bold 12, third 15), so 12 refuses at the third command with "is predicted to require 15 model nodes … the final canonical gate would have refused the same result". For insert-only growth the final gate catches it instead: 10 applies, 8 refuses, and `diagnostics[0].code` is the gate's own `validation.limit-exceeded`. |

Inherited constraints are retained exactly: `TRANSACTION_OPTION_KEYS = ['limits','wire','maxDiagnostics','revision']`; the
three `wire` keys; the seven `MODEL_LIMIT_KEYS`; `REVISION_CEILING`; `transactionLimitsOf` clamps `maxWorkingCopyNodes` and
`maxResultNodes` to `min(supplied, originNodeAllowance)` so a transaction can narrow but never widen an inherited allowance;
`MAX_MARK_REQUESTS_CEILING = 1024` remains a fixed per-command ceiling. Settings faults still answer
`validation.settingsInvalid` (`maxCommands: 5000` exceeds the 4,096 ceiling; an unknown allowance key is refused). `settings.wire
{maxEncodedBytes: 1}` refuses with `json.oversized`. The accepted canonical shape-gate accounting mechanism (`countShapeNodes`)
is reused, and bounded planning, normalization and correction enumeration are retained.

---

## 10. No-change and content-restoring semantics

| Case | Disposition |
|---|---|
| Empty command list | Returns the **original snapshot identity** with `createIdentityMapping(origin)` and `commandsApplied: 0`. |
| A sequence of individually no-change commands | Same: original snapshot identity and an identity mapping. |
| Mixed applied and no-change commands | Applied: an owned result snapshot and a mapping holding only the steps of commands that actually changed content. |
| Actual transformations that restore byte-identical canonical content | Treated as **applied**. The actual composed mapping is **not** discarded merely because the final canonical bytes equal the origin's: an owned result snapshot and the real mapping are published. |
| Why this matters for history | A content-restoring transaction is not a no-op from the operation log's point of view — it performed transformations, and its mapping describes them. Recording it as applied keeps the mapping faithful to what executed. This is documented here as a **future implication for history and undo/redo**, which remain out of scope (AD-11). |
| Expressibility limit | A structural pair that would restore content (merge of a split-created tail) is **not expressible in origin coordinates** — a command cannot name the container this transaction created. The permanent test therefore pins the fabricated-address refusal instead, and that limitation is carried in §14. |

---

## 11. Test coverage

| Suite | Tests | Covers |
|---|---|---|
| `tests/m14-5-composition.test.ts` | 22 | text+text, text+mark, mark+text, mark+mark, text+split, split+text, merge+text, multiple structural operations, structural address shifts followed by unrelated commands, mixed transactions across all applicable command families, and the directive's overlap scenarios. |
| `tests/m14-5-mapping.test.ts` | 20 | origin ownership, exact result ownership, ordered text and structural transformations, multiple address-correction stages, affinity at repeated insertion boundaries, forward and backward selections, collapsed selections with differing affinities, cross-container mapped selections, newly formed grapheme boundaries, retired targets, fabricated addresses, deterministic mapping. |
| `tests/m14-5-atomicity.test.ts` | 31 | failure in the first / middle / final command, canonical validation failure, resource refusal after earlier successful commands, protected-content refusal after earlier successful commands, byte-identical origin after success and refusal, no intermediate publication, no usable mapping on refusal, and the inherited model / wire / diagnostic constraint families. |
| `tests/m14-5-no-change.test.ts` | 12 | empty command list, multiple individually no-change commands, mixed applied and no-change commands, mixed applied/no-change ordering, determinism of identical inputs and options, and the fabricated-address limitation. |
| `tests/m14-4-r1-c01-revision-protection.test.ts` | 68 | the C01 shared protection policy. |

**Inherited assertion changes — individually justified.** The baseline was **84 files / 1,800 tests** and all **122** .NET
tests; the result is **89 files / 1,955 tests** with **13 assertions across 6 files** superseded, each because it encoded the
retired multi-command `transaction.primitiveUnavailable` refusal:

| File | Count | Justification |
|---|---|---|
| `tests/m14-1-r1-caller-capture.test.ts` | 1 | The stingy-first-reading case now refuses the two-command list against the command allowance (`budgetExceeded`) instead of `primitiveUnavailable`. The proof is **strengthened**: the value the engine proved is the value it acted on, and the generous second answer is never used. |
| `tests/m14-1-r1-settings-normalization.test.ts` | 4 | Four "sufficient allowance reaches the primitive refusal" assertions become `applied`. The normalization-before-use order they pin is unchanged; only the outcome they were standing in for changed. |
| `tests/m14-1-transaction-lifecycle.test.ts` | 3 | The multi-command list now executes and publishes one result snapshot and one owned mapping with `commandsApplied: 2`. The command-budget refusal beyond the allowance is still pinned. |
| `tests/m14-2-atomicity.test.ts` | 3 | The "an unsupported command list cannot execute a supported prefix" guarantee is now asserted **directly** by making a later command fail (`identityInvalid`, `budgetExceeded`, `markInvalid`) and checking that nothing applied. This is a stronger form of the same guarantee. |
| `tests/m14-2-r1-empty-edits.test.ts` | 1 | The caret-proven empty-edit short-circuit is a single-command fast path; inside a longer list the empty edit contributes no step and no `commandsApplied`, and the list still applies the real change. |
| `tests/m14-4-mark-budget.test.ts` | 1 (+1 new) | Two mark commands now compose rather than refuse; the case also became the content-restoring transaction evidence, and one new test was added for the composition's budget behaviour. |

No other inherited assertion changed, and all 122 .NET tests pass unchanged.

---

## 12. Verification

| Stage | Command | Result |
|---|---|---|
| Strict TypeScript | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript regression | `vitest run` | exit 0, **Test Files 89 passed (89) / Tests 1,955 passed (1,955)** |
| Upstream fixtures | `tools/verify-fixture-provenance.mjs` | exit 0, 54 files recorded/present, **53 fixtures, 19 accept / 34 refuse**, every committed fixture matching its recorded upstream SHA-256 against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical byte stability | targeted `fixtures-conformance`, `canonical-envelope`, `canonical-writer`, `selection-canonical-stability` | exit 0, **4 files / 64 tests** |
| Production build and asset publication | `vite build` + `tools/publish-to-blazor.mjs` | exit 0, `dist/webeditor-engine.esm.js` **382,396 bytes** (gzip 83.69 kB, +14,746 / +4.01 % over the 367,650-byte WE-M1.4.4-R1 bundle), 54 modules |
| Playwright | `playwright test` | exit 0, **2 passed** (`e2e/engine/module-loading.spec.ts`, `e2e/engine/selection-runtime.spec.ts`) |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | exit 0, host `dotnet run --profile http` at `http://localhost:5190`, served asset **382,396** characters with SHA-256 `7147608ab938df4ea7d080fd35eef55dad25b0a94d691ae1d09b12045678744f` identical to the bundle built in the same run, **2/2** specs in `e2e/blazor/interop.spec.ts` |
| .NET restore / build | `dotnet restore WebEditor.slnx`, `dotnet build WebEditor.slnx` | exit 0, `Build succeeded. 0 Warning(s) 0 Error(s)` (net10.0, SDK 11.0.100) |
| .NET publish | `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | exit 0, `dist-verification/wwwroot/js/engine/index.mjs` at **382,396 bytes** |
| .NET tests | `dotnet test WebEditor.slnx` | exit 0, **Total 122 / Passed 122 / Failed 0 / Skipped 0** in 28 s |
| Asset identity | hash comparison | `dist/webeditor-engine.esm.js` and `WebEditor/wwwroot/js/engine/index.mjs` share `7147608ab938df4ea7d080fd35eef55dad25b0a94d691ae1d09b12045678744f` |
| Linux CI | pushed `master` head `a86682543dbe8af5902836609a9a881ad500ac85` | run **`47862815377`**, conclusion **success** (see §12.1) |

### 12.1 Commit and CI evidence

Nine commits sit on `master` on top of the 2026-12-06 baseline `01b60cf2e749b1900d92e13dde0ba6abcbe01ec9`, all dated
2026-12-07. They were pushed together as
`01b60cf2e749b1900d92e13dde0ba6abcbe01ec9..a86682543dbe8af5902836609a9a881ad500ac85`, so one CI run verifies all of
them:

| Commit | Content | Diff |
|---|---|---|
| `336e154321aeadb2271b7f98b3ef29d4f4284a9f` | C01 shared revision-family protection + 68 tests | 5 files, +664 / −169 |
| `0490712fb5776348618eec24670619a00190113b` | C02 documentation reconciliation | 6 files, +184 / −39 |
| `620902395a6800d993e3d28fd7c8afc0c89dd112` | plan document, `surface.ts`, `workingState.ts`, ordered mapping replay | 11 files, +962 / −129 |
| `e729f53a63f18827cbb5b5113734d5d028991cde` | atomic multi-command execution + 13 superseded assertions | 11 files, +699 / −176 |
| `9bc938e1cccdf3b477157241249c845f2a346377` | composition and mapping suites | 2 files, +865 |
| `ca968b2b6d506df79ef9cd9e95f1dfd527b2effa` | atomicity, cumulative accounting, no-change suites | 2 files, +758 |
| `df318c041bd5a338746791e61f1325322850bdf3` | inherited model / wire / diagnostic constraint coverage | 1 file, +72 |
| `ba1b2dedf0d0be7b51bafcedc4dbbb4b943fd292` | `tools/measure-m1-4-5-multi-command.mjs` | 1 file, +569 |
| `a86682543dbe8af5902836609a9a881ad500ac85` | documentation pass (this report, contracts, registers, API, measurement baseline) | 12 files, +745 / −37 |

The run of the `WE-M1 toolchain verification` workflow (`.github/workflows/we-m1-toolchain.yml`) for the pushed head
`a86682543dbe8af5902836609a9a881ad500ac85` is **run `47862815377`** (run number 58), event `push`, branch `master`,
run attempt 1, **conclusion `success`**, started 2026-12-07T16:09:04Z and completed 2026-12-07T16:11:30Z, both jobs on
`ubuntu-24.04`. **Engine job `146781137105`**: every substantive step success — checkout, Node toolchain pin, `npm ci`,
strict TypeScript type check, engine build with Blazor asset publication, upstream fixture provenance, Vitest unit tests,
Chromium install, Playwright browser smoke tests, live Blazor host browser interop test; the conditional
`Upload browser failure diagnostics` step is `skipped` because no step failed. **Host job `146782028620`**: every step
success — engine bundle published into the Blazor asset root, .NET toolchain report, restore, build, publish with the
generated engine asset verified present in the publish output, and the .NET test step (xUnit, bUnit, Blazor JS interop).
This paragraph is written by a follow-up documentation-only commit, mirroring `01b60cf2e749b1900d92e13dde0ba6abcbe01ec9`
for WE-M1.4.4-R1 and `1614fa886e96082976f8215fa8d57c883b3c75d6` for WE-M1.4.3-R1; that follow-up commit's own run is
not recorded. The carried-forward accepted evidence for the baseline this milestone builds on remains Linux CI run
**`47762206593`** (conclusion **success**, head `ae4b9db0570d6975c97358b23bddf32e5b8e1851`, started 2026-12-07T06:14:24Z),
which the architect independently verified.

---

## 13. Measurements

`tools/measure-m1-4-5-multi-command.mjs` (Q01–Q08) runs against the **published** bundle (node v26.14.0, 382,396 bytes).
Full rows are in `milestones/WE-M1.4-Performance-Baseline.md` §19.

| Shape | One multi-command transaction | Same commands separately | Default allowances |
|---|---|---|---|
| small mixed (397 source bytes, 10 nodes) | 0.6769 ms/op | 0.9635 | applied / 3 applied |
| long text container (1,200 code points, 1,445 bytes, 6 nodes) | 0.6426 | 0.9509 | applied / 3 applied |
| many-run document (600 runs, 18,109 bytes, 605 nodes) | 8.5686 | 12.2471 | applied / 3 applied |
| wide structural (600 paragraphs, 45,556 bytes, 1,204 nodes) | 24.6168 | 47.1466 | **refused, `transaction.budgetExceeded`**; widened publishes 590 corrections |
| deeply nested (12 levels, 2,129 bytes, 48 nodes) | 2.0532 | 3.1326 | applied / 3 applied, 2 corrections |

Repeated mapping over one composed mapping: `mapPosition` ×1000 = **3.4975 ms/op**, `mapSelection` ×1000 = **9.8773 ms/op**.
Correction stages: four commands with three structural stages publish 4 steps and 4 corrections. Refusal position: early
(protected target, before the working copy exists) **0.1357 ms/op**, late (three commands executed, then `maxMappingSteps: 3`
trips) **0.4077 ms/op**, all four applied **0.4493 ms/op**.

The wide-structural default refusal is the clearest cumulative-accounting result: the default `maxAddressCorrections` of 1,024
is exhausted by the first two correction stages (990 consumed), so the third refuses with "the split would correct more
structural addresses than the 34 the transaction may publish; bounded enumeration stopped after visiting 35 ID-bearing
occurrences, one past the allowance … materialized 0 correction records", while widening that one allowance publishes
**590** composed records.

**These rows are not a phase decomposition.** The public surface exports no per-phase hook, so the working-copy, current-state
derivation, final-validation and snapshot-construction rows are the **nearest observable operations** for those phases and are
reported separately from the totals; the difference between a total and a proxy is a set of phases, not one named phase. No
phase claim is made by subtracting separately measured totals.

---

## 14. Ambiguities reported, limitations retained, and what is **not** claimed

**Unresolved architectural ambiguities reported rather than invented.** The directive asked for a disposition on
content-restoring transactions; the directive's own instruction ("treat a transaction containing actual canonical transformations
as applied … unless an existing accepted contract explicitly requires otherwise") was followed, and the history implication is
documented rather than designed. No other policy was invented.

| Limitation | Status |
|---|---|
| **TD-64** — a split's created-tail path is post-step coordinate space and can become stale relative to the final result when a later command shifts that tail | **New debt at this checkpoint, recorded in `WE-TECHNICAL-DEBT.md` §22.** Not claimed resolved **by WE-M1.4.5**. WE-M1.4.5-R1 (F02) resolves it: internal replay records are stage-relative and every published address is qualified by the snapshot that actually names it — see `WE-M1.4.5-R1-Completion.md` §4 and `WE-TECHNICAL-DEBT.md` §23. |
| **TD-42** — the full-copy working copy is not optimized | **Retained**, and its cost is now paid once per transaction rather than once per command; the measurement rows show it scaling with the model. |
| **TD-52** — compact structural mapping | **Retained unchanged.** |
| Cross-container delete, replace and formatting | Still refused; a mapped selection that becomes cross-container refuses. |
| A command cannot name a container this transaction created | Pinned as a permanent test; a caller reaches new content through a subsequent transaction. |
| Origin offsets are bounded by the origin container's length | Consequence: an offset that only exists after an earlier command cannot be supplied, so it cannot demonstrate a *late* refusal. |
| Measurement phase proxies are not a decomposition | Stated in the tool's own header and in §13. |
| `TRANSACTIONS_LAYER.status` remains `deferred` | Deliberate: cross-container editing, relocation expansion and history are unauthorized. Only the `note` was refreshed, which also keeps `tests/module-loading.test.ts`'s deferred-layer count intact. |
| `transaction.primitiveUnavailable` | Still defined; **no longer produced** for a command list. Not removed, to avoid an unnecessary vocabulary change. |

**Not claimed:** that WE-M1.4.5 is accepted; that the working copy is cheap or optimized; that any phase was isolated in
measurement; that cross-container or newly-created-container targeting works; that correction-stage staleness is gone; that
revision tracking, annotation authoring, repair operations, pending typing marks, inverse mapping, operation logs, history,
collaborative editing, CRDT/OT, Developer Playground or production UI integration exist; and that any `DocumentPlatform` or
DJSON specification changed.

---

## 15. Exit gate

| # | Condition | Status |
|---|---|---|
| 1 | Mandatory entry corrections pass | **Yes** — C01 (`336e154`, 68 tests, zero inherited assertion changes) and C02 (`0490712`), both with full-suite verification. |
| 2 | All authorized command families compose in supplied order | **Yes** — seven kinds, mixed-family transactions pinned. |
| 3 | Origin-coordinate ownership is preserved | **Yes** — normalization and proof against the origin, mapping through actual transformations. |
| 4 | Current-state resolution never consumes stale origin-derived information | **Yes** — `workingState.ts` over the private copy, rebuilt on every content change; the primitives' surface is the six-member `SnapshotSurface`. |
| 5 | Ordered mapping composition is correct | **Yes** for the accepted rules — per-command correction groups replayed in sequence; **TD-64** recorded as a limitation at this checkpoint and hardened by **WE-M1.4.5-R1** (stage-local rebound, stage-relative records, occurrence provenance). |
| 6 | Transaction-wide resource accounting is enforced | **Yes** — all eight allowances measured at their cumulative boundaries. |
| 7 | Failure atomicity is established | **Yes** — first / middle / final failure, gate failure, resource and protected-content refusals after earlier successes, all publishing nothing. |
| 8 | No-change and content-restoring semantics documented and tested | **Yes** — §10 plus `tests/m14-5-no-change.test.ts`. |
| 9 | All required verification passes | **Yes** — the full local pipeline is green and Linux CI run `47862815377` for the pushed head has conclusion **success** (§12.1). |
| 10 | Documentation accurately describes the implemented guarantees | **Yes** for the eleven documents updated; this report states what is not claimed. |

WE-M1.4.5 is **ready for architectural review**. WE-M1.4.6 remains **not authorized** pending that acceptance.
