# WE-M1.1-R1 Directive — Canonical Boundary Corrections

Revision: 1.0 | Date: 2026-12-02 | Scope: corrective milestone only
Project: MarbleTree/WebEditor | Status: **Authorized for implementation**
Predecessor: WE-M1.1 — conditionally accepted. Findings M11-F01…M11-F08 are the input to this milestone.

---

## 1. Accepted baseline

| Item | Value |
|---|---|
| Baseline repository revision | `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b` |
| Verified GitHub Actions workflow run | `46685497358` — https://github.com/MarbleTree/WebEditor/actions/runs/46685497358 |
| Workflow conclusion | success |

The Blazor lifecycle correction, the delayed-import regression tests and the CI diagnostic improvements
delivered at WE-M1.1 are **architecturally accepted**. They must not be redesigned, reverted or weakened.
The pinned `DocumentPlatform` contract revision and the vendored fixture corpus are retained unchanged.

## 2. Governing principles

* WebEditor v2 is the first official editor.
* Canonical DJSON v2 is the only supported document format.
* No backward compatibility, no transitional processing, no legacy migration, no downgrade.
* `DocumentPlatform` remains authoritative for shared DJSON semantics.
* The canonical document model remains the single source of truth.
* No silent document corruption and no data loss.
* Invalid or incompletely validated documents must never be exposed as valid.
* No new editing functionality is authorized by this milestone.

## 3. Work package A — Canonical v2 enforcement (M11-F01)

Review `src/model/`, `src/validation/validator.ts`, `src/serialization/writer.ts` and `src/api.ts`.
Enforce the canonical envelope consistently across loading, validation and serialization:

* `schema === 'djson'`
* `version === 2`
* canonical `layoutMode` property
* layout supported by the currently implemented flow profile
* canonical section-based document structure

The validator must not accept `we-content` or version 1. The writer must not emit a legacy or transitional
document. Where appropriate, narrow TypeScript model declarations to canonical literal types, while keeping
runtime validation mandatory (compile-time types do not protect against malformed runtime objects).
Silent envelope repair during serialization is forbidden.

Regression tests: legacy schema identifier, version 1, unsupported future version, unsupported layout,
missing canonical envelope properties, manually constructed invalid models, runtime values that bypass
TypeScript type checking. All public entry points must enforce the same canonical contract.

## 4. Work package B — Diagnostic truncation (M11-F02)

Review diagnostic collection and propagation across wire scanning, JSON parsing, model binding, structural
validation, semantic validation, diagnostic merging, and public load and serialization results.
The binding context can record truncation independently of the final merged collection; truncation
information must be propagated through every processing stage.

Requirements: no discarded error may cause an invalid document to be accepted; validity must not depend
solely on the retained diagnostic array; the fact that an error occurred must survive even when its
diagnostic cannot be retained; a diagnostic-collection limit must be distinguishable from successful
validation; documents must be refused when validation cannot establish validity; behaviour must be
consistent across loading, validation and serialization; approved upstream classifications and codes
must be preserved. New wire-level diagnostic semantics must not be invented without reviewing the
authoritative contract.

Regression tests: warnings fill the budget before a structural error; warnings fill the budget before a
semantic error; multiple stages independently exhaust their budgets; count exactly at the limit; count
one above the limit; a valid document producing nonfatal diagnostics; an invalid in-memory model
exhausting the budget during serialization. Where upstream behaviour is ambiguous, document the issue
and request architecture review.

## 5. Work package C — Remove transitional processing (M11-F03)

Remove the publicly selectable `transitional` policy and the legacy `layout` fallback for canonical
`layoutMode`. No compatibility adapters. Removing transitional interpretation does **not** authorize
dropping ordinary unknown properties: unknown content is preserved under the approved canonical rules,
and an old property name occurring as permitted opaque or unknown content is preserved, not interpreted.
Canonical refusal tests for unsupported document formats are retained.

## 6. Work package D — Limit configuration (M11-F04)

Establish consistent limit resolution and validation for all public engine operations
(`wireLimitsOf()` and the equivalent validation-limit helpers).

| Configuration | Result |
|---|---|
| Omitted limit | Approved default |
| Valid positive integer within ceiling | Apply supplied limit |
| Zero | Invalid configuration |
| Negative value | Invalid configuration |
| Fractional value | Invalid configuration |
| NaN or Infinity | Invalid configuration |
| Value above approved ceiling | Invalid configuration |
| Invalid runtime type | Invalid configuration |

Use the authoritative upstream limits and ceilings. If upstream defines a different meaning for a
particular limit, document and reconcile the difference rather than silently changing shared semantics.
Invalid values must not be silently replaced by defaults; partial limit overrides must remain supported;
limits must be validated before document input is processed; the rules must apply to reader, validator
and writer alike; invalid caller configuration must be distinguishable from invalid document content;
the public API's configuration-error behaviour must be documented. The fixture runner must stop relying
on zero-valued placeholders. Add boundary tests for every applicable configurable limit.

## 7. Work package E — Structural equality and preservation (M11-F05)

Replace or correct the existing depth-limited, delimiter-based `modelDigest()` comparison. The replacement
must compare the complete supported model structure without silently ignoring deeply nested values, and
must cover objects, arrays, maps, primitives, numeric lexemes, opaque payloads, unknown properties,
explicit extension carriers, absent versus explicitly authored properties, and the complete approved
nesting range. Ordered and unordered structures are compared according to their actual semantics.
A delimiter-based encoding is not proof of structural equality.

Targeted tests must demonstrate that differences beyond depth 96 are detected.

Source-to-output preservation must be verified from original input through canonical output for ordinary
unknown properties, explicit `x` carriers, nested opaque objects and arrays, extreme numeric exponents,
large exact integers, explicit `false`, explicit `null` where permitted, empty versus absent collections,
stable content IDs and significant collection ordering. All existing upstream fixture tests are retained.
For every accepted upstream fixture: successful load, required source-content preservation, successful
serialization, successful reload, complete structural equivalence, deterministic repeated canonical
serialization. Upstream fixture expectations are never modified.

## 8. Work package F — Resource-limit enforcement (M11-F06)

Strengthen the bounded processing architecture without introducing unnecessary performance optimization.

* **Reader** — avoid allocating an arbitrarily large encoded buffer before determining that the input
  exceeds its approved size limit; use bounded size calculation or another justified approach; preserve
  strict Unicode validation and upstream diagnostic behaviour.
* **Writer** — enforce the encoded-output limit during output generation rather than after constructing
  the complete output; count encoded bytes correctly; stop when the limit is exceeded; never return partial
  JSON as successful output; preserve valid opaque numeric lexemes without expanding extreme exponents;
  apply validated limit configuration consistently.
* **Validator** — enforce diagnostic collection limits during validation; do not collect an unbounded array
  and truncate afterwards; review traversal depth, collection processing and malformed in-memory model
  handling; reject cyclic or otherwise nonserializable runtime objects without stack exhaustion. Arbitrary
  cyclic JavaScript object graphs need not be supported.

Focused tests: input size exactly at and above the limit; multibyte Unicode input; output size exactly at
and above the limit; maximum supported nesting; excessive nesting; large diagnostic counts; extreme opaque
exponents; malformed in-memory model structures. Prefer small configurable test limits over enormous test
documents.

## 9. Work package G — CI evidence and tooling (M11-F07, M11-F08)

Record the already verified CI run (run `46685497358`, head `68bc41e94f81ac3555fa19cc4c7269a93cabbb3b`,
completed, conclusion success). M11-F07 is resolved; no additional CI repair is required unless a new
failure occurs. Complete the remaining tooling refinements: record and pin reproducible Node.js, npm and
.NET SDK versions; ensure local and CI toolchain configuration agree; preserve formal WE-M0 evidence in
the documentation tree; remove tracked transient session artifacts where appropriate; verify clean-checkout
dependency restoration; verify generated engine asset inclusion in actual `dotnet publish` output; document
build and publish commands. No unrelated dependency upgrades and no broad repository cleanup. The static-asset
preflight may optionally be strengthened with exact expected bundle content or a generated hash; that
refinement is nonblocking because the browser test verifies the expected engine marker. The normal-startup
and delayed-import browser regression tests are preserved.

## 10. Work package H — Prepare WE-M1.2

Revise `WE-M1.2-Directive.md` according to the architectural decisions below.

Approved direction: index the existing canonical model directly; no parallel node-wrapper model; establish
document snapshot ownership; associate derived indexes with a specific snapshot revision; use immutable or
effectively immutable indexes initially; rebuild indexes when creating a new snapshot; prefer full validation
initially; defer incremental indexing until justified by actual editing workloads.

Ownership requirements: TypeScript `readonly` alone is insufficient. The snapshot design must address external
aliases to mutable model objects, nested arrays and objects, mutable maps, opaque extension payloads,
read-only access to indexes, and prevention of stale indexes caused by external mutation. Evaluate suitable
ownership mechanisms and document their tradeoffs. **Do not implement the snapshot system during WE-M1.1-R1.**

Intended WE-M1.2 scope: document snapshot ownership, deterministic document traversal, stable content-ID
indexing, parent and ancestor resolution, typed registry indexing, reference resolution, read-only document
addressing, snapshot-specific derived indexes.

Deferred mutation operations: `replaceNode`, `insertNode` and `removeNode` are removed from the WE-M1.2
directive; they belong to WE-M1.4 — Transaction Engine. WE-M1.2 must not introduce an independent document
mutation mechanism. Selection and position semantics remain WE-M1.3 scope.

## 11. Out of scope

DJSON v1 compatibility; new DJSON wire semantics; new document capabilities; production document snapshots;
public identity indexing implementation; document mutation commands; selection; transactions; undo/redo;
production rendering; paged or fixed layout; external format conversion; `DocumentPlatform` repository
modifications; production deployment.

## 12. Required verification

Execute the applicable existing verification commands: fixture provenance verification, TypeScript type
checking, Vitest unit and conformance tests, engine build, Playwright engine tests, live Blazor interop
tests, .NET build, .NET tests, .NET publish verification. All 53 upstream fixtures must continue matching
their expected runtime outcomes. All 19 accepted upstream fixtures must pass strengthened preservation and
canonical round-trip verification. Record actual test counts and exit codes. Commit and push the completed
correction, then verify the resulting Linux CI workflow. The previous successful workflow must not be
substituted for verification of the new corrective revision.

## 13. Acceptance criteria

* M11-F01: loader, validator and writer enforce canonical DJSON v2.
* M11-F02: diagnostic truncation cannot conceal invalid documents.
* M11-F03: unnecessary transitional processing removed.
* M11-F04: invalid limit configurations explicitly refused.
* M11-F05: complete structural equality and preservation tests pass.
* M11-F06: resource limits enforced during processing.
* M11-F07: previous successful CI evidence recorded.
* M11-F08: tooling and housekeeping findings resolved or explicitly dispositioned.
* All 53 upstream fixtures remain conformant; all 19 accepted fixtures pass strengthened round-trip
  verification; existing Blazor lifecycle regression tests pass; the generated engine asset is verified in
  published output; applicable TypeScript, browser and .NET tests pass; Linux CI succeeds for the corrective
  revision; the revised WE-M1.2 directive is ready for review; no unauthorized feature implementation
  occurred.

## 14. Required deliverables

1. `WE-M1.1-R1-Directive.md` (this document).
2. Canonical boundary corrections.
3. Additional regression tests.
4. Updated architecture decisions where applicable.
5. Updated technical debt and security registers.
6. Updated `WE-M1.1-Completion.md`.
7. `WE-M1.1-R1-Completion.md`.
8. Revised `WE-M1.2-Directive.md`.
9. Updated `migration-log-v2.md`.

## 15. Completion report

For each finding M11-F01…M11-F08 record: original finding, root cause, resolution, affected source files,
regression tests, verification evidence, remaining limitations, final disposition. Also record baseline and
resulting revisions, upstream contract revision, dependencies, test counts, publish evidence and the successful
CI run ID. If a finding cannot be resolved without changing the approved DJSON contract, stop the affected
work and request architecture review.

Commit and push all completed work.

**STOP after WE-M1.1-R1. Do not begin WE-M1.2 without separate authorization.**
