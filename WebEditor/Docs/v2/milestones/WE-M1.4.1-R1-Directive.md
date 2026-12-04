# WE-M1.4.1-R1 directive — Transaction foundation hardening

**Directive revision:** 1.0
**Date:** 2026-12-04
**Status:** **authorized corrective implementation.** This revision authorizes the corrective foundation patch recorded
below against the accepted WE-M1.4.1 transaction layer.
**Authorization:** authorized by this revision. WE-M1.4's architectural direction is approved; WE-M1.4.2 remains
**not authorized** until architectural acceptance of this corrective patch.
**Predecessor:** WE-M1.4.1 (`9812e14d36315cd20dbf43e0c1aa13101f734c2c`; see
`WebEditor/Docs/v2/WE-M1.4-Completion.md`, `milestones/WE-M1.4-TransactionContract.md`,
`milestones/WE-M1.4-PositionMappingContract.md`, `adr/ADR-011-TransactionsAndPositionMapping.md`).
**Successor:** WE-M1.4.2 (planned subject to acceptance of this corrective patch; **not authorized** by this revision).
**Scope:** WE-M1.4.1-R1 only. Corrective work against the delivered transaction and position-mapping contracts.

This directive amends the accepted WE-M1.4.1 checkpoint. It does **not** redesign the transaction layer, introduce
mutation primitives or change the pinned upstream contract. All WE-M1.4 directive revision 2.0 decisions (ADR-011
AD-01…AD-12) remain in force.

---

## 1. Accepted baseline (re-verified before implementation)

| Item | Value |
|---|---|
| Repository baseline | `a955c30f7ecda9e908763dee0fa0163708772dfe` (branch `master`) — the WE-M1.4.1 CI-evidence commit |
| Accepted implementation under review | `9812e14d36315cd20dbf43e0c1aa13101f734c2c` |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (re-verified before implementation: **no drift**) |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Engine bundle at the baseline | 301,974 bytes |
| TypeScript tests at the baseline | 872 (41 files) |
| .NET tests | 122 |

---

## 2. M14.1-F01 — Null-safe runtime validation

Correct `isPlainRecord()` in `src/transactions/validation.ts`: explicitly reject `null` before calling
`Object.getPrototypeOf`. Audit all new transaction and mapping runtime record-validation helpers. Required regression
cases: null command, null command-list element, null selection, null selection endpoint, null mark request, null nested
mark value where not permitted, primitives, arrays where records are required, class instances, null-prototype records
according to the accepted policy. Malformed ordinary caller data must produce typed refusal results rather than
unexpected exceptions. Document the policy for accessor-bearing records and other non-data JavaScript objects.

## 3. M14.1-F02 — Normalize transaction settings before use

Correct the nested settings validation order in `src/transactions/limits.ts`. Required sequence: validate outer option
record shape; validate nested wire and transaction-limit record shapes; validate permitted field values; normalize
accepted values into engine-owned records; resolve effective allowances; consume only normalized settings during
execution. Do not resolve a nested allowance record before proving its shape. Do not continue consuming a malformed
nested record after detecting a shape failure. Avoid re-reading caller-owned settings after validation. Apply the same
principle to mapping options where appropriate. Retain TD-34 for the previously accepted engine layers; this patch must
not expand into a global settings redesign. Required tests: malformed nested wire records, malformed nested transaction-limit
records, unknown option keys, invalid numeric allowances, null and omitted settings, valid null-prototype records,
defensive normalization and caller-input independence, validation-before-consumption behaviour.

## 4. M14.1-F03 — Deep ownership and defensive copies

Correct mapping output construction in `src/transactions/mapping.ts`. Mapped positions and selections must contain
engine-owned immutable addresses and structural path steps; do not retain mutable caller-owned addresses. Reuse accepted
snapshot resolution and defensive address-copy helpers. Audit `publishMapping()`: mapping step records, source and target
container addresses, address corrections, nested arrays and records, origin and result snapshot ownership. The internal
publication path must not publish mappings containing unowned snapshots or mutable external data. Review which internal
constructors are exported and document the supported module boundary. Correct nested mark normalization in
`src/transactions/validation.ts`: `ColorValue` and other nested mark values must be copied into engine-owned records and
frozen where required; do not freeze caller-owned objects as a substitute for copying them. Required tests: map a position
supplied with a mutable address, mutate the original address and its path after mapping, verify the mapped position is
unchanged, verify mapped address and path immutability, repeat for mapped selections, verify caller-owned mark colour
records cannot affect normalized command records, verify mapping publication does not retain mutable nested input, verify
caller-owned inputs remain unfrozen and unmodified.

## 5. M14.1-F04 — Selection normalization and change metadata

Correct the collapsed-selection branch of `mapSelection()`. When normalize is explicitly true: map the collapsed selection
as one caret; normalize that caret against the result snapshot; use the normalized position for both endpoints; recompute
direction and collapse metadata; preserve logical collapse. When normalize is omitted or false, preserve the logical mapped
position without implicit snapping. Define the semantics of `changed`, `anchorChanged` and `focusChanged` — whether they
represent logical location changes, full position changes or another documented distinction — and ensure the implementation
matches that definition, including explicit affinity overrides and normalization. Required tests: collapsed selection inside
a grapheme, both affinities, explicit normalization enabled and disabled, different endpoint affinities, noncollapsed
selection normalization, affinity-only mapping changes, change metadata after normalization, result caret validity
recomputation.

## 6. M14.1-F05 — Resource-budget foundation

Strengthen preflight resource handling. Inserted-text processing must stop when the remaining code-point allowance is
exceeded rather than scanning the entire over-budget input. Where practical, reject obviously oversized strings before
detailed Unicode validation. Bound nested mark-request normalization and diagnostic accumulation. Do not introduce
unlimited temporary records while processing malformed commands. Verify whether `structuralNodeCount() + 1` is equivalent
to canonical model-node accounting; if it is not, introduce a reliable bounded preflight or explicitly document and address
the difference before claiming a complete pre-allocation guarantee. For all eight transaction allowances document unit,
default, maximum, enforcement location, current enforcement status and the future checkpoint responsible for enforcement.
Allowances requiring actual mutation primitives may remain deferred to their authorized checkpoints; do not implement
mutation primitives to demonstrate those allowances. Required tests: exact inserted-text allowance, one code point beyond
allowance, astral Unicode characters, large over-budget strings, oversized nested mark requests, bounded diagnostic
accumulation, working-copy accounting on representative canonical structures, budget refusal without partial result or
mapping publication.

## 7. M14.1-F06 — Empty transaction lifecycle

Move the empty-command no-change branch before the working-copy allocation precheck. Ownership, settings validation and
command-list validation must still execute. An empty transaction must not require a working-copy budget sufficient to
duplicate the origin document. Return original snapshot identity, identity mapping, `commandsApplied` equal to zero and no
working-copy allocation. Add regression coverage using a valid working-copy allowance smaller than the origin document.
Do not implement nonempty command no-op detection in this corrective patch where it requires future mutation primitives.

## 8. Nonblocking observations

Review the need for randomized mapping identity; retain it only if its purpose is documented and it remains derived runtime
state outside canonical serialization. Do not introduce persistent transaction IDs. Retain TD-42 and TD-43. Retain all
previously accepted technical debt.

## 9. Verification

Preserve all 872 existing TypeScript tests and add permanent regression coverage for every confirmed finding. Execute strict
TypeScript type checking, the complete TypeScript test suite, all 53 upstream fixtures, canonical byte-stability
verification, the production engine build, Blazor asset publication, Playwright browser tests, live Blazor integration tests,
the .NET build and publish, all 122 existing .NET tests and Linux CI. Record actual test counts, implementation SHA, CI run
identifiers and production bundle size. Do not remove or weaken existing tests.

## 10. Documentation

Create a WE-M1.4.1-R1 completion report or clearly identified corrective addendum. Update the transaction contract, mapping
contract, API documentation, security register, technical debt register and migration log where applicable. For each finding
record confirmed behaviour, root cause, correction, regression coverage and remaining limitations. Do not claim a defect is
resolved solely because a test suite passes.

## 11. Scope exclusions

Do not implement: `insertText`, `deleteSelection` or `replaceSelection` mutation; paragraph splitting or merging; mark
mutation; non-identity transformation replay; undo/redo; history; UI integration; Developer Playground; `DocumentPlatform`
changes; DJSON specification changes.

## 12. Exit gate

WE-M1.4.1-R1 is ready for architectural review when all six findings have been resolved or explicitly justified with source-level
evidence. The original transaction architecture must remain intact. WE-M1.4.2 remains unauthorized until architectural
acceptance of this corrective patch.
