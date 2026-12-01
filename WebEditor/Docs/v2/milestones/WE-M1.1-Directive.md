# WE-M1.1 directive — Canonical document model, strict loading and canonical serialization

Revision: 1.1 | Date: 2026-11-29 | Status: **authorized for implementation**
Predecessor: WE-M1.0 — Accepted. Scope: WE-M1.1 only.

Revision 1.1 incorporates the WE-M1.0 architecture review (findings M10-F01 … M10-F08). The dispositions are
recorded against the implementation in `WebEditor/Docs/v2/WE-M1.1-Completion.md`; the review is not carried as an
open question into implementation.

## 1. Governing decisions

- WebEditor v2 is the first official editor implementation.
- Canonical DJSON v2 is the only supported document format.
- No DJSON v1 compatibility, migration, downgrade or dual-engine support.
- DocumentPlatform is authoritative for shared document semantics.
- WebEditor must not independently redefine the DJSON wire contract.
- The TypeScript engine remains independent of Blazor and application services.
- The canonical model, not the DOM, is the source of truth.

## 2. Contract authority (do not restate or re-derive)

| Item | Value |
|---|---|
| Upstream repository | `MarbleTree/DocumentPlatform`, branch `main` |
| Baseline upstream revision pinned by WE-M1.0 | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (fetched 2026-11-29T17:51:17Z UTC) |
| Normative specification | `Docs/Document_JSON_Specification_v2_r0.4.md` plus approved amendments |
| Approved amendment (legacy compatibility) | `Docs/DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md` |
| Adoption decision | `DJSON_v2_Implementation_Proposal/DJSON_v2_ADR_Canonical_Adoption.md` (A1–A8) |
| Governance | `Docs/PROJECT_GOVERNANCE.md` Revision 1.1 (2026-11-25); local mirror `WebEditor/Docs/GOVERNANCE.md` |
| Implemented profile | canonical flow profile `m1-flow`, schema `schemas/djson-v2-r0.4.m1-flow.schema.json`, schemaId `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Canonical fixtures | `WebEditor/EditorEngine/fixtures/upstream/djson-v2-m2/` — corpus `djson-v2-m2`, 53 fixtures plus `WebEditor/EditorEngine/fixtures/upstream/djson-v2-m2/manifest.json`, pinned by `WebEditor/EditorEngine/fixtures/upstream/PROVENANCE.json` with per-file SHA-256 |

Use the approved specification, amendments, canonical flow profile, runtime behaviour and shared fixtures. Review
the authoritative upstream implementation where specification interpretation is necessary: strict JSON reader and
writer, canonical document model, unknown-property preservation, numeric token handling, structural and semantic
validation, diagnostic classifications and codes, resource and document limits, fixture manifest and expected
outcomes.

Do not silently update the pinned upstream revision. Report any relevant upstream change and reconcile it
explicitly. The full normative specification and the implemented canonical flow profile are **not** equivalent;
implement the approved flow profile only.

## 3. Work package A — Resolve WE-M1.0 review findings

Record all eight findings and their dispositions (see `WebEditor/Docs/v2/WE-M1.1-Completion.md`).

- **M10-F01 Lossless numeric handling.** Establish the lossless JSON architecture before the canonical model.
- **M10-F02 Diagnostic parity.** Extend fixture acceptance criteria to verify classifications, diagnostic codes
  and fixture-specific limits.
- **M10-F03 Unknown-property preservation.** Distinguish ordinary unknown properties, explicit extension carriers
  and opaque payloads.
- **M10-F04 Serialization stability.** Require deterministic canonical serialization and semantic preservation,
  not arbitrary original whitespace preservation.
- **M10-F05 Directive corrections.** Use canonical top-level sections; remove references to the nonexistent
  `refuse-deferred-feature-declaration`; include `refuse-integer-extreme-exponent` explicitly; correct the
  fixture manifest path; separate syntax, structural and semantic validation.
- **M10-F06 CI coverage.** Add the live Blazor browser interop test (`npm run test:blazor`) to Linux CI.
- **M10-F07 Roadmap consistency.** Correct technical-debt and security-register milestone assignments:
  selection foundation WE-M1.3; transaction foundation WE-M1.4; history foundation WE-M1.5; basic renderer and
  Blazor integration WE-M1.6; advanced formatting WE-M4; paged layout WE-M6; fixed layout WE-M8. Assign resource
  authorization, transport and lifecycle integration to host-integration milestones. Removing a resource reference
  must not automatically delete a shared storage object.
- **M10-F08 Toolchain refinements.** Package namespace `@marbletree/webeditor-engine`; build/test-only
  dependencies in `devDependencies`; pinned Node.js, npm and .NET SDK toolchains; documented clean-checkout
  build and publish procedures; generated assets verified present in published application output; formal WE-M0
  evidence preserved and tracked transient session artifacts removed.

Do not implement the deferred capabilities named by M10-F07 during WE-M1.1.

## 4. Work package B — Lossless JSON architecture (ADR)

Create an ADR describing the strict, lossless JSON reader and writer (ADR-008). Evaluate a suitable maintained
library or a bounded custom tokenizer. Document numeric representation, duplicate-member detection, Unicode
validation, unknown payload preservation, resource limits, diagnostic generation, dependency and security
implications, and the serialization strategy. A runtime dependency is permitted when technically justified; do
not introduce one solely for convenience.

## 5. Work package C — Strict reader

### 5.1 Critical numeric requirements

`accept-opaque-extreme-exponent` authors `1e401`, `1e-400`, `9007199254740993` and
`1e000000000000000000401`; all four must survive load and save without corruption. Ordinary
`JSON.parse()`/`JSON.stringify()` is insufficient.

- Preserve numeric tokens until their semantic context is established.
- Apply field-specific conversion and range validation to known numeric fields.
- Preserve opaque numeric values without precision loss, overflow or underflow.
- Do not convert opaque numbers to JSON strings or `null`.
- Do not reject valid opaque numbers because JavaScript cannot represent them.
- Do not expand extreme exponents into unbounded strings or integers.
- Preserve valid numeric lexemes where the upstream contract requires it.
- Reject invalid or out-of-range known numeric fields with the appropriate diagnostics.

### 5.2 Strict parsing

Reject malformed and truncated JSON, invalid escape sequences, duplicate object members, duplicate members
expressed through escaped-name collisions, unpaired Unicode surrogates, invalid JSON number syntax, and input
exceeding approved encoded-size or nesting limits. Validate UTF-8 at byte-oriented entry points and Unicode
scalar integrity at string-oriented entry points. Do not silently normalise Unicode. Detect duplicate members
before materialising ordinary JavaScript objects. Treat all object keys as untrusted, including `__proto__`,
`constructor` and `prototype`; preserve or refuse them per the approved contract without permitting prototype
pollution. Do not use `eval`, executable expressions or unsafe raw-token injection.

## 6. Work package D — Canonical document model

Implement the approved canonical flow representation under `EditorEngine/src/model/`. Represent every node kind,
registry, property and structure the pinned flow profile supports: document envelope, sections, paragraphs and
supported inline nodes, supported lists and nested content, tables rows cells and spans, supported image and
resource references, styles, numbering definitions and instances, supported metadata, explicit extension carriers,
unknown-property preservation.

Use TypeScript strict typing and discriminated unions where appropriate.

- Preserve existing content IDs; do not generate replacement IDs during load or save.
- Preserve absent versus explicitly authored values, and explicit `false` values.
- Preserve collection ordering where semantically significant.
- Do not insert undocumented defaults; do not flatten nested structures.
- Keep editor session state, selection, history and derived indexes outside persisted DJSON.
- Define ownership and mutation boundaries so future transactions can control document changes.

The model must not depend on DOM APIs, Blazor, `ArticleService` or `StorageService`. Do not implement the full
identity indexing and traversal API — that is WE-M1.2. Validation may use internal traversal and temporary
indexes.

## 7. Work package E — Validation

Separate the responsibilities:

- **Syntax validation** — is the input well-formed JSON with valid Unicode?
- **Structural validation** — document envelope, property types, required members, supported versions, numeric
  constraints, applicable limits.
- **Semantic validation** — profile invariants: content ID format and uniqueness, typed registry namespaces,
  style references and style-kind compatibility, resource references and resource-kind compatibility, numbering
  references and instance consistency, table column definitions, table span validity and overlap, supported node
  kinds, approved URL schemes, extension carrier requirements, unknown payload constraints.
- **Capability validation** — distinguish supported documents, accepted documents carrying deferred capability
  declarations, unsupported layouts, unsupported structural features, invalid documents. An accepted document may
  carry nonfatal diagnostics; do not reject an accepted fixture because its expected diagnostic list is nonempty.

Do not create a competing authoritative schema.

## 8. Work package F — Unknown-content preservation

Distinguish (1) ordinary unknown properties, (2) explicit `x` extension carriers, (3) opaque payloads,
(4) unsupported structural features. Preserve unknown properties in their contract-defined locations; do not
relocate them into `x`; preserve nested objects, arrays, strings, booleans, nulls and numeric tokens where
permitted; preserve extension namespaces and declarations; preserve absent versus explicit values; keep opaque
content inert; never interpret unknown content as executable code, HTML or URLs to fetch; refuse unsupported or
unrepresentable content when the profile requires it; never silently discard content. Preservation must work
through supported nested structures, not only at the envelope.

## 9. Work package G — Resource and document limits

Implement the approved upstream limits and diagnostic behaviour: encoded document size, nesting depth, applicable
collection sizes, numeric conversion limits, unknown payload limits, diagnostic budget. Use fixture-specific
overrides declared in the upstream manifest. Enforce limits before unbounded allocation or expensive processing.
Prevent recursive stack exhaustion and excessive exponent expansion. Do not substitute browser or SignalR
transport limits for canonical DJSON limits; host transport integration remains deferred.

## 10. Work package H — Canonical serialization

Emit canonical DJSON v2 exclusively, following the upstream writer's member-ordering and normalisation rules.
Preserve stable IDs, unknown content and numeric precision, absent versus explicit values. Do not silently drop
unsupported data, serialize derived editor state, or emit an invalid model. Original whitespace and indentation
need not be preserved. Required stability: load accepted input → serialize canonical A → reload A → serialize
canonical B → verify model equivalence and byte equality of A and B.

## 11. Work package I — Shared fixture verification

Corpus: `WebEditor/EditorEngine/fixtures/upstream/djson-v2-m2/` — 19 accepted fixtures, 34 refused fixtures, one
manifest (`manifest.json`). Verify provenance before executing conformance tests. For every fixture verify
acceptance or refusal, expected diagnostic classification, required diagnostic codes, applicable fixture-specific
limits, and preservation requirements for accepted documents. Keep schema validity separate from runtime
acceptance. Where upstream diagnostics permit additional codes or ordering differences, document and test the
actual upstream comparison rules. For all accepted fixtures: load, serialize, reload, verify canonical model
equivalence, verify deterministic serialization, verify preserved opaque content. Do not modify upstream fixture
contents or expected outcomes. Add local fixtures only for missing coverage, labelled WebEditor-authored.

Additional tests are required for extreme opaque numerics, nested unknown numerics, prototype-pollution attempts,
escaped duplicate names, Unicode surrogate boundaries, diagnostic-budget exhaustion, limit boundary values,
deterministic serialization, and invalid in-memory model serialization.

## 12. Public engine API

A minimal framework-independent load, validate and serialize API:

```typescript
loadDocument(input, options): LoadResult
validateDocument(document, options): ValidationResult
serializeDocument(document, options): SerializeResult
```

Signatures are conceptual, not frozen. Requirements: explicit success/refusal results, structured diagnostics,
no partially accepted document exposed as valid, no silent fallback to another format, no DOM or application-service
dependency, documented input ownership and mutation behaviour, predictable error handling for invalid input. Do not
introduce production Blazor editing integration; the existing module-loading smoke surface may be extended minimally
to verify the engine remains importable.

## 13. Exact implementation paths

```text
WebEditor/EditorEngine/
  src/
	api.ts                  load / validate / serialize surface
	model/                  kinds, numeric, readers, binder (canonical flow model)
	serialization/          wire (strict reader), writer (canonical writer)
	validation/             diagnostics, limits, validator
  tests/                    one file per concern
	fixtures-conformance    provenance gate + 53-fixture runner + round-trip
	strict-reader           authored reader tests
	canonical-writer        authored writer tests
  fixtures/
	upstream/               pinned corpus + PROVENANCE.json (do not edit)
  tools/                    provenance and fixture fetch guards
```

## 14. Out of scope

DJSON v1 compatibility or migration; full document traversal and identity indexing API (WE-M1.2); selection and
document positions (WE-M1.3); editing commands and transactions (WE-M1.4); undo/redo (WE-M1.5); production rendering
and production Blazor editing integration (WE-M1.6); advanced formatting authoring (WE-M4); paged layout (WE-M6);
fixed layout (WE-M8); external format conversion; collaboration; modifications to DocumentPlatform without separate
authorization.

## 15. Acceptance criteria

- [ ] All M10-F01–F08 review findings addressed or explicitly dispositioned.
- [ ] Lossless JSON architecture documented (ADR-008).
- [ ] Strict TypeScript compilation succeeds.
- [ ] Canonical flow model implemented.
- [ ] All 53 upstream fixtures match expected runtime outcomes.
- [ ] Diagnostic classifications and required codes match upstream expectations.
- [ ] Fixture-specific limits honoured.
- [ ] All 19 accepted fixtures pass canonical round-trip tests.
- [ ] Opaque extreme numeric values survive without loss.
- [ ] Unknown properties and extension carriers preserved correctly.
- [ ] Stable IDs and absent/explicit distinctions preserved.
- [ ] Duplicate members and invalid Unicode refused.
- [ ] Prototype pollution prevented.
- [ ] Resource limits and diagnostic budgets enforced.
- [ ] Canonical serialization deterministic.
- [ ] Invalid model serialization refused.
- [ ] Fixture provenance verification passes.
- [ ] Applicable .NET, Vitest and Playwright tests pass.
- [ ] Live Blazor interop test passes locally and in Linux CI.
- [ ] No unauthorized editing or rendering features implemented.

## 16. Completion procedure

Record baseline and resulting repository revisions, upstream contract revision, architectural decisions, files
added/modified/removed, dependencies introduced, exact build and test commands, actual test counts and exit codes,
per-fixture conformance results, round-trip and preservation results, diagnostic parity results, observed CI
workflow evidence, deviations, blockers and unresolved questions. Commit and push all completed work.

**STOP after WE-M1.1. Request architecture review before beginning WE-M1.2.**
