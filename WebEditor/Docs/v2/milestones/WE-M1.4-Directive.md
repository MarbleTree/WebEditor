# WE-M1.4 directive — Transactions, mutation commands and position mapping

**Directive revision:** 2.0
**Date:** 2026-12-06
**Status:** **approved for implementation.** Revision 2.0 amends the revision 1.0 proposal below. Where revision 2.0
resolves or changes a proposed decision, revision 2.0 takes precedence; the revision 1.0 text is retained below for
history only.
**Authorization:** WE-M1.4.1 is authorized immediately. WE-M1.4.2 – WE-M1.4.6 are planned checkpoints subject to
acceptance of the WE-M1.4.1 foundation. WE-M1.5 must not begin until WE-M1.4 receives final architectural acceptance.
**Predecessor:** WE-M1.3-R1, including its architectural closure (`7d732104aeb86dd126ac5e4d6d045625020dca3d`).
**Successor:** WE-M1.5 — undo/redo and history.
**Scope:** WE-M1.4 only.

---

## 1. Accepted baseline (re-verified before implementation)

| Item | Value |
|---|---|
| Repository baseline | `7d732104aeb86dd126ac5e4d6d045625020dca3d` (branch `master`) |
| Closure implementation | `73d37cf2f8144ae7e8bfcf5c425c6153cb613369` |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged) |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| TypeScript tests at the baseline | 770 across 39 files |
| .NET tests | 122 |
| Upstream fixtures | 53 (19 accept / 34 refuse) |
| Production engine bundle | 273,577 bytes |
| Closure implementation Linux CI | `47253204885` |
| Closure documentation Linux CI | `47257398718` |

---

## 2. Architectural constraints

- Canonical DJSON v2 remains the sole document model; existing snapshots remain immutable and no parallel editable
  document tree may exist. A temporary canonical working copy is permitted during transaction execution only.
- Every successful changed result must pass the accepted canonical validation and snapshot construction path.
- No intermediate transaction state may be published; derived transaction and mapping state is never serialized into DJSON.
- The transaction layer carries no DOM, browser-input, rendering or Blazor dependency.
- The accepted position, selection, traversal and ownership contracts are not weakened; DocumentPlatform and the pinned
  upstream contract are not modified; previously accepted technical debt is preserved.

---

## 3. Authorized architecture decisions

| AD | Decision | Contract document |
|---|---|---|
| AD-01 / PT-01 | `applyTransaction(snapshot, commands, options): TransactionResult`; atomic execution, private working copy, `applied` / `no-change` / `refused` outcomes, `snapshot-mismatch` preserved | `milestones/WE-M1.4-TransactionContract.md` |
| AD-02 / PT-02 | Command vocabulary (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`) with origin-coordinate semantics and a coverage matrix | `milestones/WE-M1.4-CommandCoverage.md` |
| AD-03 / PT-03 | Transaction-bound mapping owned by the transaction layer; `mapPosition` and `mapSelection`; mapping derived from executed operations, never from snapshot comparison | `milestones/WE-M1.4-PositionMappingContract.md` |
| AD-04 | Insertion, deletion, replacement, split and merge mapping rules, including boundary affinity and the explicit `unmappable` outcome | `milestones/WE-M1.4-PositionMappingContract.md` |
| AD-05 | Selection mapping and caret validity: collapsed selections map as one caret at focus affinity by default; caret validity is recomputed against the result snapshot; normalization is explicit only | `milestones/WE-M1.4-PositionMappingContract.md` |
| AD-06 | Text mutation and formatting semantics: grapheme-safe endpoints, code-point offsets, no Unicode normalization, affinity-aware formatting inheritance, refusal on interior-grapheme endpoints | `milestones/WE-M1.4-TransactionContract.md` |
| AD-07 | Structural editing and authored identities: explicit new identity for splits, first-paragraph identity for merges, reference safety, no implicit restructuring | `milestones/WE-M1.4-CommandCoverage.md` |
| AD-08 | Mark application: non-collapsed selection inside one text-bearing container only; collapsed formatting commands refused; no pending typing marks | `milestones/WE-M1.4-CommandCoverage.md` |
| AD-09 / PT-04 | Canonical validity and preservation: existing warning policy, no new contract violations, opaque content never mutated | `milestones/WE-M1.4-TransactionContract.md` |
| AD-10 / PT-05 | Determinism: identical inputs produce byte-identical canonical output; no wall-clock, randomness or unordered iteration in canonical output | `milestones/WE-M1.4-Performance-Baseline.md` |
| AD-11 / PT-06 | WE-M1.4 returns the result and forward mapping only; no history, undo/redo, inverse transactions, command logs, replay or persistent transaction ids | `milestones/WE-M1.4-TransactionContract.md` |
| AD-12 / PT-05 | Runtime validation and resource management: normalized engine-owned records, documented budgets, no oversized allocation before budget checks, TD-34 and TD-40 preserved | `milestones/WE-M1.4-TransactionContract.md` |

---

## 4. Implementation checkpoints

| Checkpoint | Deliverables |
|---|---|
| WE-M1.4.1 | Command and mapping contracts, ownership model, typed refusal vocabulary, option normalization, resource-budget contract, identity mapping, origin-coordinate semantics, working-copy lifecycle design, contract documents, initial tests. **Submitted for architectural review before WE-M1.4.2.** |
| WE-M1.4.2 | Text mutation primitives, local run splitting/merging, formatting inheritance, grapheme-safe endpoint validation, single-container transforms |
| WE-M1.4.3 | Structural mutation primitives, address transformation, explicit identity, reference safety, empty-paragraph behaviour |
| WE-M1.4.4 | Basic mark mutation and identity position mapping for formatting-only changes |
| WE-M1.4.5 | Atomic multi-command execution, sequential origin-coordinate mapping, failure atomicity, final canonical validation, mapping composition |
| WE-M1.4.6 | Public API integration, runtime tests, browser interop, fixture verification, performance measurements, architecture documentation, completion report, proposed WE-M1.5 directive |

---

## 5. Source organization and dependency direction

```text
EditorEngine/src/transactions/
  index.ts        layer record and public surface
  types.ts        command, result, refusal and mapping vocabulary
  validation.ts   runtime proof and normalization of caller command records
  limits.ts       transaction resource budgets
  execution.ts    atomic transaction execution
  mapping.ts      transaction-bound position and selection mapping
```

Dependency direction: `transaction` → `selection` → snapshot/query infrastructure → canonical model and validation.
The selection, snapshot and canonical model layers must not depend on transaction implementation details.

---

## 6. Required regression coverage

The checkpoint coverage lists are recorded in `milestones/WE-M1.4-CommandCoverage.md` and
`milestones/WE-M1.4-PositionMappingContract.md`: transaction lifecycle, text editing, structural editing, mark editing,
position and selection mapping, and resource/canonical preservation, plus all inherited suites (770 TypeScript tests,
122 .NET tests, 53 pinned fixtures, byte-stable round trips for the 19 accepted fixtures). No existing test may be
removed or weakened.

---

## 7. Performance requirements

Measure separately: command validation, working-copy construction, mutation execution, canonical validation, result
snapshot construction, mapping construction, repeated position mapping and total transaction latency, across the
document shapes listed in `milestones/WE-M1.4-Performance-Baseline.md`. Record actual times, memory, runtime versions
and methodology; distinguish cold from warm measurements. Full snapshot copying must not be claimed as suitable for
interactive editing at every document size without evidence. The inconsistent selection-refusal speedup ratios from the
WE-M1.3-R1 closure review must be clarified.

---

## 8. Documentation deliverables

Updated: this directive (revision 2.0), `ENGINE_API.md`, `migration-log-v2.md`, `WE-SECURITY-REGISTER.md`,
`WE-TECHNICAL-DEBT.md`, `milestones/WE-M1.3-PositionAndSelectionContract.md` (mapping amendments).
Created: `adr/ADR-011-TransactionsAndPositionMapping.md`, `milestones/WE-M1.4-TransactionContract.md`,
`milestones/WE-M1.4-CommandCoverage.md`, `milestones/WE-M1.4-PositionMappingContract.md`,
`milestones/WE-M1.4-Performance-Baseline.md`, `WE-M1.4-Completion.md`, and a proposed WE-M1.5 directive that does not
authorize implementation.

---

## 9. Verification

TypeScript strict type checking, the complete TypeScript suite, upstream fixture provenance, canonical byte-stability,
production engine build, Playwright tests, live Blazor integration, .NET solution build, .NET publish, the complete .NET
suite, Linux CI, and the transaction/mapping performance measurements. Record actual test counts, implementation SHA,
upstream SHA, CI run ids, bundle size and known limitations; report failed runs and the corrections that followed.

---

## 10. Explicitly out of scope

Undo/redo and history, inverse transactions, persistent command logs, arbitrary snapshot rebasing, collaboration and
CRDT/OT, cross-container deletion and replacement, cross-cell editing, table/list/section structural editing, opaque-
content mutation, registry authoring, advanced formatting, pending typing marks, clipboard integration, DOM
synchronization, IME sessions, production Blazor editing integration, rendering and layout changes, incremental
validation, structural sharing, DJSON specification changes and DocumentPlatform modifications.

---

## 11. Exit gate

WE-M1.4 is ready for final architectural review when every authorized command has explicit scope and refusal behaviour;
all changed results come from the accepted validation and construction path; failed transactions leave the origin
snapshot unchanged and publish no partial result; mappings are transaction-bound, immutable and deterministic;
multi-command coordinate semantics are implemented and tested; canonical identity, references, formatting and opaque
content are preserved; no-change transactions preserve the original snapshot identity; all inherited and new suites pass;
resource behaviour and performance are documented; no WE-M1.5 functionality exists; and the completion report matches
the implementation.

---

## 12. Revision 1.0 proposal (superseded by revision 2.0 — retained for history)

**Directive revision:** 1.0 · **Date:** 2026-12-03 · **Status:** proposed, not authorized.
**Authorization:** none. **Predecessor:** WE-M1.3-R1 (`4f82853b51ee63d3aa0ff180b136ee8e2dd31d83`).
**Baseline at proposal time:** 671 TypeScript tests (37 files), 122 .NET tests, 53 fixtures, bundle 273,043 bytes,
Linux CI `47049987522`.

The sections below are the revision 1.0 proposal as written at the close of WE-M1.3. They are kept so the reasoning
behind the PT-nnn numbering remains readable; every decision they propose is superseded by the AD-nnn decisions above.

---

## 1. Accepted baseline for WE-M1.4 (to be re-verified at authorization)

| Item | Value |
|---|---|
| Repository baseline | `4f82853b51ee63d3aa0ff180b136ee8e2dd31d83` (branch `master`) — the WE-M1.3-R1 corrective implementation commit |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged; re-verify at authorization) |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Engine bundle at the WE-M1.3-R1 baseline | 273,043 bytes (gzip 58.69 kB) |
| TypeScript tests at the WE-M1.3-R1 baseline | 671 (37 files) — 406 inherited, 157 WE-M1.3 position/selection tests, 108 WE-M1.3-R1 corrective regression tests |
| .NET tests | 122 |
| Upstream fixtures | 53 (19 accept / 34 refuse) |
| Linux CI run for the baseline | `47049987522` (jobs `engine` `144059200335`, `host` `144059734538`) |

---

## 2. Architectural constraints carried forward

- Canonical DJSON v2 remains the sole document model. No parallel editable document tree may be introduced.
- The accepted immutable snapshot API and `SnapshotAddress` ownership rules are consumed, not redefined.
- Derived editor state (story indexes, caret tables, selection fragments) is never serialized into DJSON.
- The logical position and selection contract in `milestones/WE-M1.3-PositionAndSelectionContract.md` is authoritative;
  WE-M1.4 may extend it only by amendment, never by silent redefinition.
- The dependency direction remains `selection` → snapshot/query infrastructure → canonical model. The canonical model
  and validation layers must not depend on the selection layer, and the transaction layer must not become a second
  document model.
- The pinned DocumentPlatform contract, its fixtures and its expectations are not modified.
- The technical debt register and previously accepted limitations are preserved.

---

## 3. Proposed architecture decisions (PT-nnn — all require review)

### PT-01 — Transaction shape

A transaction is a pure function from an origin snapshot plus a command list to a result snapshot:

```typescript
applyTransaction(snapshot, commands, options): TransactionResult
```

The result is a new snapshot produced through the accepted `createSnapshot` path, so snapshot ownership enforcement,
canonical validation and canonical serialization behaviour are inherited rather than reimplemented. A transaction that
produces no change must be reported as such rather than returning an undocumented look-alike snapshot.

### PT-02 — Command vocabulary

Proposed initial commands, each expressed against the position and selection contract:

| Command | Input | Note |
|---|---|---|
| `insertText` | insertion position (or collapsed selection) + text | formatting inheritance resolved from insertion context and affinity (AD-02, AD-05) |
| `deleteSelection` | selection | collapsed selection is a no-op reported as such |
| `replaceSelection` | selection + text | equivalent to delete plus insert; must be defined as one atomic mapping |
| `splitBlock` / `mergeBlocks` | position or boundary | behaviour at empty paragraphs and container boundaries must be specified |
| `setMarks` / `clearMarks` | selection + mark set | mark application at ambiguous boundaries must use affinity |

The vocabulary is a proposal; the authorized set is decided at review. Table editing commands, advanced formatting
authoring and IME session mechanics remain out of scope.

### PT-03 — Position mapping

Mapping is the requirement set already recorded in `milestones/WE-M1.3-PositionAndSelectionContract.md` §9. Restated as
directives for WE-M1.4:

1. Mapping is `origin snapshot → result snapshot`; a position whose address belongs to another snapshot refuses with
   `snapshot-mismatch`.
2. Mapping is defined on `(container, offset, affinity)`; affinity is preserved unless an override is explicit.
3. Logical equality before a transaction implies logical equality after it, so collapsed selections stay collapsed.
4. Caret validity is recomputed from the result snapshot's grapheme table, never carried from the origin snapshot.
5. Container identity may move, so both address and offset are remapped; a structural address alone is insufficient.
6. Mapping stays container-relative; no document-wide offset space may be introduced.
7. Mapping over selection fragments respects existing resource limits and reports truncation.
8. Derived state stays derived and is never serialized.

Proposed entry point:

```typescript
mapPosition(snapshotOrigin, resultSnapshot, position, options): MappedPositionResult
mapSelection(snapshotOrigin, resultSnapshot, selection, options): MappedSelectionResult
```

Mapping must define deterministic outcomes for positions inside deleted content (collapse to a documented boundary,
with the side chosen by affinity), positions adjacent to inserted content, and positions in containers whose address
changed.

### PT-04 — Canonical validity after mutation

Every result snapshot must pass the existing canonical validation before it is published. A command sequence that would
produce an invalid document must refuse with existing validation codes rather than publish a partially valid snapshot.
No new document validation code may be invented without an upstream proposal.

### PT-05 — Determinism and identity

Result snapshots must be deterministic: the same origin snapshot, command list and options must produce byte-identical
canonical serialization. Authored IDs of newly created blocks must follow the existing identity rules; no ID may be
invented outside them.

### PT-06 — Undo/redo boundary

WE-M1.4 delivers the transaction result only. History, undo/redo and any command log live in WE-M1.5 and must not be
implied by a WE-M1.4 transaction API.

---

## 4. Proposed work packages

| Package | Objective |
|---|---|
| A | Command vocabulary, validation and typed refusal outcomes |
| B | Document model change: canonical construction of the result document through the existing validation path |
| C | Position and selection mapping from origin to result snapshot (PT-03) |
| D | Formatting inheritance at insertion and mark application (AD-02, AD-05 carried forward) |
| E | Story and structural boundary behaviour across sections, lists, tables and nested groups |
| F | Integration with the existing public API and documentation of the mapping contract |
| G | Verification: existing suites, new regression suites, fixture stability, performance evidence |

---

## 5. Required regression coverage (proposal)

- Every command applied at every documented boundary: container start and end, adjacent text runs, formatting
  boundaries, atomic inline occurrences, empty paragraphs, container transitions.
- Mapping of forward, backward and collapsed selections across every command.
- Positions inside deleted content, adjacent to inserted content, and in moved containers.
- Affinity preservation and explicit override through mapping.
- Foreign-snapshot positions and selections refused with `snapshot-mismatch`.
- Malformed command records, offsets, mark sets and option records refused through typed outcomes.
- Result snapshots always canonically valid; invalid results never published.
- Byte-identical canonical serialization for repeated identical transactions.
- All 53 pinned upstream fixtures retain expected outcomes; the 19 accepted fixtures retain canonical byte-stable
  round trips.
- No existing test removed or weakened (563 TypeScript tests and 122 .NET tests must keep passing).

---

## 6. Explicitly out of scope for WE-M1.4

Undo/redo and history (WE-M1.5), clipboard integration, DOM Range synchronization, browser editing events, production
Blazor editing integration, IME session implementation, visual or layout-dependent navigation, table editing commands,
advanced formatting authoring, paged or fixed layout, collaboration, DJSON specification changes, DocumentPlatform
modifications.

---

## 7. Exit gate proposal

WE-M1.4 would be ready for architectural review when: (1) every authorized command is implemented or documented as
deferred; (2) position mapping satisfies PT-03 with tested semantics; (3) every result snapshot is canonically valid and
produced through the accepted snapshot path; (4) transactions are deterministic and byte-stable; (5) all existing and
new verification suites pass; (6) canonical serialization of unchanged documents is unaffected; (7) resource behaviour is
documented; (8) no WE-M1.5 undo/history mechanism was introduced.

---

## 8. Open questions for the architect

1. Is a transaction a pure function returning a new snapshot (PT-01), or is an in-place incremental model authorized?
   The pure-function shape costs a full re-validation per transaction (TD-30) and is the conservative choice.
2. Should `mapPosition` be a selection-layer entry point or a transaction-layer one, and does the selection layer stay
   free of transaction knowledge?
3. What is the authorized position-inside-deleted-content rule: collapse to the ordered start of the deleted range, or
   an explicit `deleted` status?
4. Is mark application (`setMarks`/`clearMarks`) in scope for WE-M1.4 at all, or does advanced formatting authoring
   defer it to a later milestone?
5. Does WE-M1.4 need a command-level result identity (a transaction ID) for WE-M1.5 history, or must WE-M1.5 introduce
    it without WE-M1.4 pre-committing to a shape?
6. Do the three selection enumeration ceilings (`MAX_SELECTION_FRAGMENTS`/`SPANS`/`BOUNDARIES`, TD-40) become settings-
    derived allowances in WE-M1.4, and does that change land together with the nested option-record validation fix
    registered as TD-34?

---

## 9. WE-M1.3-R1 compatibility review

This proposal was reviewed against the corrected WE-M1.3-R1 contracts (directive §9 of WE-M1.3-R1). The position and
selection model was not redesigned at WE-M1.3-R1, so every requirement in this proposal still applies; four items
change the way WE-M1.4 must consume the contracts:

1. **M13-F01 (caret ordering).** The caret boundary representation is now numerically ascending, duplicate-free and
   inclusive of container endpoints. `mapPosition` inputs and any caret-snapping inside a transaction must be written
   against that invariant rather than the previous lexicographical order; no requirement in this proposal depends on the
   old ordering, so no requirement changes.
2. **M13-F02 (structural identity).** Structural lookup is keyed by `structuralPathKey()` and membership is proved
   through `structuralPathsEqual()`. WE-M1.4 must validate container addresses through the same path, and must not use
   `addressText()` as identity anywhere — it remains a diagnostic display representation. This closes the ambiguous
   `sections`/`blocks` collision for transaction inputs at no additional cost.
3. **M13-F03 (bounded enumeration).** `selectRange()` now budgets fragments, occurrence spans and structural boundary
   records independently against fixed ceilings and refuses with `selection.budgetExceeded` while allocating nothing.
   Any WE-M1.4 command whose input is a selection range must treat that refusal as an expected input condition rather
   than assuming a complete fragment list, and must not pre-allocate an oversized result before checking budgets.
4. **M13-F04 (ownership audit).** All nine public entry points now classify positions and selections through the shared
   `locate()` path and return the existing `snapshot-mismatch` status. A WE-M1.4 position-mapping entry point must be
   audited the same way; the proposal must not add a tenth path that bypasses `locate()`.

Nothing in this section authorizes WE-M1.4. Authorization remains a later revision of this document or an owner directive,
after WE-M1.3 receives architectural acceptance.
