# WE-M1.1 directive — Canonical flow model, strict loading and canonical serialization

Revision: 1.0 | Date: 2026-11-29 | Status: proposed for architecture review and owner approval
Authorization: **planning only.** WE-M1.1 is **not** authorized for implementation by WE-M1.0. Implementation
requires a separate owner authorization of this directive.

## 1. Contract authority (do not restate or re-derive)

| Item | Value |
|---|---|
| Upstream repository | `MarbleTree/DocumentPlatform`, branch `main` |
| Upstream revision observed | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (fetched 2026-11-29T17:51:17Z UTC) |
| Normative specification | `Docs/Document_JSON_Specification_v2_r0.4.md` (1,070 lines) plus approved amendments |
| Approved amendment (legacy compatibility) | `Docs/DJSON_v2_r0.4_Legacy_Compatibility_Amendment.md` (withdraws mandatory v1 readability, removes the M3 migration prerequisite) |
| Adoption decision | `DJSON_v2_Implementation_Proposal/DJSON_v2_ADR_Canonical_Adoption.md` (A1-A8) |
| Governance | `Docs/PROJECT_GOVERNANCE.md` Revision 1.1 (2026-11-25); local mirror `WebEditor/Docs/GOVERNANCE.md` |
| Implemented profile | canonical flow profile `m1-flow`, schema `schemas/djson-v2-r0.4.m1-flow.schema.json`, schemaId `urn:djson:schema:v2:r0.4:profile:m1-flow` |
| Canonical fixtures | `WebEditor/EditorEngine/fixtures/upstream/` — corpus `djson-v2-m2`, 53 fixtures + `manifest.json`, pinned by `PROVENANCE.json` with per-file SHA-256 |

**Full normative specification ≠ implemented profile.** The specification describes capability beyond the
canonical flow profile; only `m1-flow` is in scope at WE-M1.1. WebEditor must not modify DJSON wire semantics,
must not create a competing schema, and must not change upstream expected outcomes.

Owner decision in force (ADR-007): v2 only. No v1 compatibility, migration, downgrade or dual-engine support.
`refuse-v1-migration` fixtures must be **refused**, not migrated.

## 2. Scope and submilestones

| Submilestone | Focus | Deliverable |
|---|---|---|
| WE-M1.1.1 | Canonical flow document representation (in-memory model) | `EditorEngine/src/model/**` types and invariants |
| WE-M1.1.2 | Document envelope and section structure | envelope/section parsing and validation |
| WE-M1.1.3 | Strict JSON loading | `EditorEngine/src/serialization/**` strict reader |
| WE-M1.1.4 | Unknown-property preservation (`x`, opaque payloads) | preservation carriers in the model |
| WE-M1.1.5 | Unsupported-version and unsupported-layout handling | refusal diagnostics |
| WE-M1.1.6 | Validation boundaries and diagnostics | `EditorEngine/src/validation/**` |
| WE-M1.1.7 | Resource and document limits | limit enforcement with diagnostics |
| WE-M1.1.8 | Canonical serialization | deterministic writer |
| WE-M1.1.9 | Shared fixture verification | accept/refuse runner over the pinned corpus |

## 3. Exact implementation paths

```text
WebEditor/EditorEngine/
  src/
	model/            canonical flow document types, invariants, content IDs
	serialization/    strict reader (duplicate-member and Unicode rejection), canonical writer
	validation/       profile validation, diagnostics, limit checks
	identity/         stable content identity (no re-minting at save time)
	interop/          host-facing load/save surface (no transactions yet)
  tests/              Vitest unit tests, one file per concern above
  fixtures/
	upstream/         pinned canonical corpus + PROVENANCE.json (do not edit)
	local/            WebEditor-authored fixtures only when upstream lacks coverage, clearly labelled
  tools/
	verify-fixture-provenance.mjs   existing guard, must stay green
```

Existing files WE-M1.1 will replace or extend (do not modify in place): `src/index.ts`, `src/interop/bootstrap.ts`,
`src/version.ts`, `src/deferred.ts`, the ten layer stubs under `src/`. The v1 prototype modules under
`WebEditor/wwwroot/js/editor/` are **not** touched; they remain reference code (ADR-007, F04).

## 4. Operation-level requirements

Each requirement below is an operation with named inputs, expected outcome and the fixture(s) that prove it.
Outcomes are recorded as **accept** or **refuse** with the upstream expected outcome; fidelity vocabulary
(exact / normalized / preserved / lossy / dropped) is defined upstream and is not redefined here.

1. **Envelope and version.** Read `schema`, `version`, and required top-level blocks per the approved profile.
   Accept `schema: "djson"`, `version: 2`. Refuse other versions and transitional identifiers with a diagnostic.
   Proven by `accept-minimal-flow`, `accept-full-m1-flow`, `refuse-unsupported-layout`, `refuse-v1-migration`,
   `refuse-deferred-envelope-key`, `refuse-duplicate-top-level`.
2. **Section structure (flow).** Canonical flow sections only. Paged and fixed structures are out of profile:
   refuse with `unsupported-layout`, do not partially interpret. Proven by `refuse-unsupported-layout`.
3. **Strict JSON loading.** Reject: malformed/truncated JSON, duplicate member names (including escaped-name
   collisions), unpaired surrogates, non-finite numbers, integers out of range, custom `null`, text containing
   raw newlines, missing structural separators. Proven by `refuse-truncated-json`, `refuse-missing-colon`,
   `refuse-duplicate-escaped-names`, `refuse-duplicate-top-level`, `refuse-lone-surrogate`,
   `refuse-nonfinite-number`, `refuse-int-out-of-range`, `refuse-custom-null`, `refuse-text-newline`,
   `accept-escaped-strings`, `accept-unicode-cjk-bidi`.
4. **Unknown-property preservation.** Unknown members at every level are retained in approved carriers (`x`)
   and re-emitted on save; opaque payloads are inert (never executed). No-op save must be byte-stable.
   Proven by `accept-x-carriers`, `accept-unknown-data`, `accept-extension-declaration-name`,
   `accept-extension-namespace-unknown`, `accept-opaque-extreme-exponent`, `refuse-extension-carrier-empty`,
   `refuse-extension-payload-multiple`, `refuse-invalid-unknown-payload`, `refuse-unknown-payload-size`,
   `refuse-unrepresentable-holder-extras`.
5. **Unsupported-version and layout handling.** Refuse rather than reinterpret; never silently interpret an
   unsupported input as canonical v2 (upstream amendment, reader/writer behavior). Proven by
   `refuse-unsupported-layout`, `refuse-v1-migration`, `refuse-deferred-block-type`,
   `refuse-deferred-feature-declaration` vs `accept-deferred-feature-declaration`.
6. **Validation boundaries.** Structural validation, ID well-formedness, style/numbering reference integrity,
   table spans, nesting and depth ceilings. Proven by `refuse-malformed-id`, `refuse-dangling-style`,
   `refuse-wrong-kind-style`, `refuse-numbering-instance-dangling`, `refuse-numbering-instance-mismatch`,
   `refuse-span-invalid`, `refuse-span-overlap`, `refuse-empty-columns`, `refuse-image-wrong-kind`,
   `refuse-too-deep`, `refuse-nesting-past-wire-ceiling`, `accept-wire-depth-past-legacy-ceiling`,
   `accept-nested-lists-numbering`, `accept-table-columns-spans`.
7. **Resource and document limits.** Enforce the approved limits (document size, nesting depth, collection
   sizes, diagnostic budget) and refuse beyond them with diagnostics. Proven by `refuse-oversized`,
   `refuse-diagnostic-budget`, `refuse-unknown-payload-size`, `accept-empty-collections`,
   `accept-custom-scalar-kinds`.
8. **Canonical serialization.** Deterministic, stable member order per the approved profile; round-trip of every
   accepted fixture must re-parse to an equal model; no silent drop. Proven by round-trip tests over all 19
   `accept-*` fixtures, including `accept-styles-resources`, `accept-paragraph-runs-marks`,
   `accept-cross-registry-same-key`, `accept-absent-vs-explicit`, `accept-full-m1-flow`.
9. **Shared fixture verification.** A runner consumes `fixtures/upstream/manifest.json`, checks `PROVENANCE.json`
   hashes before running, and reports per-fixture accept/refuse against the upstream expectation. Upstream
   expectations are never edited to make WebEditor pass.

## 5. Acceptance criteria (operation level)

- [ ] `npm run typecheck` clean (strict) and `npm run build` succeeds.
- [ ] All 53 upstream fixtures produce the upstream expected outcome; 19 accept / 34 refuse, with no
	  expectation edited locally.
- [ ] Round-trip equality for every accepted fixture; no-op save is stable.
- [ ] Unknown content survives load → save with no loss and no execution.
- [ ] Duplicate members, unpaired surrogates, unsafe URLs and unsupported versions/layouts are refused with
	  diagnostics (closes SEC-03, SEC-04, SEC-05, SEC-06 partially).
- [ ] Stable content identity: IDs are never re-minted at save time (closes TD-09 for v2).
- [ ] Limits enforced with diagnostics; oversize and over-deep inputs refused before parsing into ordinary
	  objects.
- [ ] `npm run fixtures:verify` green; provenance pinned to the recorded upstream commit.
- [ ] No v1 module, fixture or test is used as a conformance source.
- [ ] No unauthorized feature implemented: no transactions, selection, undo/redo, renderer, paged/fixed layout.

## 6. Explicitly deferred (not WE-M1.1 work)

Editing transactions and commands (WE-M1.4+), selection and positions (WE-M1.3), undo/redo history (WE-M1.5),
production renderer and Blazor integration beyond the existing smoke surface (WE-M1.6), paged and fixed layout
(M6/M8), styles/numbering authoring (M4), review/notes/fields (M7), collaboration, external format import/export
(DocumentPlatform owns conversion), and any v1 compatibility or migration work (withdrawn by ADR-007).

## 7. Dependencies and gates

- Contract gate: resolved (see §1). DocumentPlatform M3 is architecturally accepted.
- Tooling gate: resolved by WE-M1.0 (Vite/Vitest/Playwright/strict TS/CI/interop proven).
- No new runtime dependency is expected; if one is required it must be justified and added to the committed
  lockfile in the same change.
- Evidence required at completion: baseline and resulting commits, exact commands, exit codes, per-fixture
  results, deviations, and architecture review before the next milestone.
