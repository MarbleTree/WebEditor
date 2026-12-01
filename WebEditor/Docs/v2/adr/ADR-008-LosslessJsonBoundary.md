# ADR-008: Strict lossless JSON reader and canonical writer — bounded custom tokenizer, no runtime JSON dependency

- Status: Accepted (decided and implemented during WE-M1.1; owner authorization of WE-M1.1 recorded in
  `WebEditor/Docs/v2/milestones/WE-M1.1-Directive.md`)
- Decides: the JSON boundary inside `WebEditor/EditorEngine/src/serialization/` — how bytes become a document,
  and how a document becomes bytes
- Supersedes: nothing. It fills the gap ADR-002 (canonical model) and ADR-007 (v2-only) leave open: which
  JSON reader a v2 engine is allowed to use
- Related: ADR-002 (canonical model), ADR-007 (v2 only), WE-M1.1 work package B, findings M10-F01 and M10-F04

## 1. Problem

The canonical document model is the source of truth, and DJSON v2 is the only supported wire format.
Ordinary `JSON.parse()` followed by `JSON.stringify()` cannot serve as that boundary, for reasons the
pinned corpus proves rather than asserts:

1. **Numbers are not numbers on the wire.** `accept-opaque-extreme-exponent` authors `1e401`, `1e-400`,
   `9007199254740993` and `1e000000000000000000401`. `JSON.parse` maps the first two to `Infinity` and `0`,
   the third to `9007199254740992`, and `JSON.stringify` then writes `null`, `0`, `9007199254740992` and
   `1e+401`. Three of four values are corrupted before the binder ever sees them.
2. **Duplicate members are silently resolved.** `JSON.parse` keeps the last of `{"a":1,"a":2}`, while
   `refuse-duplicate-top-level` and `refuse-duplicate-escaped-names` require refusal with
   `json.duplicateMember`.
3. **Unicode integrity is not checked.** `JSON.parse` accepts a lone surrogate written as `"\ud800"` and
   accepts overlong/invalid UTF-8 that a byte-oriented entry point must reject (`refuse-lone-surrogate`).
4. **Unknown content has to survive.** `accept-unknown-data`, `accept-x-carriers` and
   `accept-custom-scalar-kinds` require that unknown members, extension carriers and opaque payloads keep
   their shape and their numeric lexemes, which a plain object graph cannot express.

The upstream contract (`DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`) defines the behaviour; WebEditor must reproduce it, not
reinterpret it.

## 2. Options considered

### Option A — a maintained JSON library as a runtime dependency

Candidates were evaluated against the contract rather than against convenience:

| Library | Verdict |
|---|---|
| `JSON.parse` / `JSON.stringify` (built-in) | Rejected. Loses extreme numerics, resolves duplicates, no UTF-8 validation, no diagnostic channel. |
| `json-bigint`, `json5`, `json-cdn`, `simdjson`-style parsers | Rejected. None preserves numeric **lexemes** (they normalise values), none reports duplicate members as a diagnostic instead of choosing a winner, and none reproduces the upstream diagnostic codes, ordering or limit vocabulary. |
| A schema/validation library (`ajv`, `@standard/schema`) | Rejected as the boundary. It cannot express "preserve this unknown subtree verbatim", and the directive forbids creating a competing authoritative schema. |

A runtime dependency was therefore not introduced. It would have bought none of the four behaviours above,
and would have added a versioned moving part to a wire contract that is pinned by hash.

### Option B — a bounded custom tokenizer, parser and writer

Chosen. The tokenizer, DOM and writer are written in the engine itself, under
`WebEditor/EditorEngine/src/serialization/wire.ts` (reader side) and `writer.ts` (writer side).

## 3. Decision

Implement a **bounded custom tokenizer + DOM + canonical writer** with the following properties.

### 3.1 Numeric representation

A JSON number is carried as its **authored lexeme** (`DomNumber { kind: 'number'; lexeme: string }`), never
as a JS `number`, from the moment it is tokenised until its semantic context is established.

- Field-specific conversion happens only in the binder, only for known numeric fields, and only through the
  readers in `src/model/readers.ts` (`intMember`, `byteMember`, `lengthMember`, `pixelMember`, `doubleMember`),
  which apply the field's own range rules and emit the field's own diagnostic.
- Opaque numerics (unknown members, extension payloads, `meta.custom` numbers) keep their lexeme for the
  whole life of the model. They are never converted to a JS number, to a JSON string, or to `null`.
- Extreme exponents are never expanded. `1e2000000000` stays an eleven-character lexeme; no BigInt, no
  repeated multiplication, no unbounded string.
- The writer re-emits the lexeme verbatim for opaque values, and formats known values through the upstream
  `FormatNumber` rules (`numberText` / `integerText` in `writer.ts`), including the upstream rule that a
  non-finite model value has no JSON form and is reported as `json.nonFiniteNumber` rather than written as
  `NaN`.

This closes finding **M10-F01** (lossless numeric handling) and is proven by
`accept-opaque-extreme-exponent`, `accept-custom-scalar-kinds`, `accept-nested-lists-numbering` and the
authored tests in `tests/strict-reader.test.ts`.

### 3.2 Duplicate-member detection

Detection runs over the DOM **before** the envelope is bound and before any ordinary JS object is
materialised, walking container frames depth-first with a per-object name set (`parseDom` returns
`duplicates: [{ name, path }]`). Names are compared after escape decoding, so `"s\u0063hema"` collides with
`"schema"` (`refuse-duplicate-escaped-names`). The walk stops as soon as the diagnostic budget is full, so a
hostile document cannot drive unbounded diagnostic-path construction. Because nothing is bound from an
ambiguous object, the read refuses rather than choosing a winner.

### 3.3 Unicode validation

Two entry points, two checks, no silent normalisation:

- **Byte-oriented entry** (`Uint8Array`): `scanWire` validates UTF-8 sequences as it tokenises —
  overlong forms, stray continuation bytes and encoded surrogates are refused with `json.invalidUnicode`
  (`refuse-lone-surrogate`).
- **String-oriented entry** (`string`): `loadDocument` first scans for unpaired UTF-16 code units
  (`scanScalarSurrogates`) before encoding, because no encoding of a lone surrogate is legal JSON.
- Valid surrogate pairs are carried through untouched, so `accept-unicode-cjk-bidi` keeps its CJK, bidi and
  emoji content byte-for-byte in canonical output.

### 3.4 Unknown payload preservation

Three distinct carriers, matching the upstream profile rather than collapsing into one:

1. **Ordinary unknown properties** — kept in a per-node `UnknownBag` (`Map<string, DomValue>`) at the
   contract-defined location of the node that carries them. They are never relocated into `x`.
2. **Explicit `x` extension carriers** — kept in a dedicated `ExtensionMap` with their namespace and
   declaration intact.
3. **Opaque payloads** — kept as inert `DomValue` subtrees. They are never interpreted as code, HTML or a
   URL to fetch, and they are re-emitted verbatim.
4. **Unsupported structural features** — refused, not preserved (`refuse-unrepresentable-holder-extras`
   reports `json.unknownPayloadInvalid` and sets the unrepresentable flag).

Preservation is implemented through `preserveOrRefuse(ctx, name, value, path, bag, …)` in
`src/model/readers.ts`, called at every binding site, so it works through nested blocks, inline items,
marks, sections and registries — not only at the envelope. Nothing is ever silently discarded: either the
content is carried, or a diagnostic is recorded and the read is refused.

### 3.5 Resource limits

`src/validation/limits.ts` separates the two limit families so host transport limits can never be
substituted for canonical DJSON limits:

- `WireLimits { maxEncodedBytes, maxNestingDepth, maxDiagnostics }` — defaults 67,108,864 / 256 / 64.
  Encoded size is checked **before** tokenising, and nesting is checked **while** tokenising, so an
  over-deep or oversized input is refused before unbounded allocation. `effectiveNestingDepth` clamps the
  allowance to 256, which is why `accept-wire-depth-past-legacy-ceiling` passes while
  `refuse-nesting-past-wire-ceiling` is refused.
- `ModelLimits { maxBlockDepth, maxListDepth, maxTableDepth, maxNodes, maxTextRunCodePoints,
  maxInlineExtensionBytes, maxResourceInlineBytes }` — defaults 64 / 16 / 8 / 1,000,000 / 1,000,000 /
  65,536 / 51,200.
- Raw-JSON payloads are bounded by the upstream `RawJsonPolicy` (4,096 nodes, depth 64 per value), enforced
  by `isWithinRawJsonBounds` in `src/model/numeric.ts` with a breadth-first walk that cannot recurse.
- Fixture-specific overrides from the manifest (`maxEncodedBytes: 64`, `maxNestingDepth: 3`,
  `maxDiagnostics: 1`) are honoured. **Amended at WE-M1.1-R1:** `wireLimitsOf` distinguishes an omitted limit
  (approved default) from an explicit one, and an explicit limit must be an integer in 1…approved ceiling; zero,
  negative, fractional, non-finite or wrong-typed configuration is refused as `settings.invalid` /
  `validation.settingsInvalid` before any document processing. The fixture runner therefore sends only the
  overrides a fixture declares, instead of building a full limit record with `0` placeholders.
- The diagnostic budget truncates the report and marks the read truncated, which classifies as structural.

### 3.6 Diagnostic generation

`src/validation/diagnostics.ts` carries the upstream code and classification vocabulary rather than
inventing one: `Finding { code, severity, message, path }`, severities `info`/`warning`/`error`, codes
`json.*` for the reader and `validation.*` for the validator, plus the writer-only `writeRefused` and
`outputOversized`. Classification precedence is the upstream order: unrepresentable → recovery-needed;
truncated → structural; any `json.syntax` → syntax; duplicate/type-mismatch/envelope-conflict/limit/non-finite
→ structural; error `json.unsupportedCapability` → unsupported-capability; `json.migrationRequired` →
migration-required; otherwise semantic. Keys and paths are bounded (`boundedKey` 64, `boundedPath 256`)
before they reach a message.

### 3.7 Serialization strategy

The writer emits canonical DJSON v2 only: no whitespace, upstream member order, upstream normalisation
(`writeLength` writes a bare number or a `"50%"` string; `writeColor` writes `"auto"`, `"#rrggbb"` or
`{theme,tint}`; marks are written in object form even though the reader accepts the bare-string shorthand).
It validates the model first and refuses (`writeRefused`) rather than emitting a document that would read
back differently. Original whitespace and indentation are not preserved — the contract requires
**semantic** preservation and byte-stable canonical output, and the round-trip contract is
load → write A → reload A → write B, with model equivalence and `A === B` verified for all 19 accepted
fixtures.

## 4. Dependency and security consequences

- **No runtime dependency added.** `package.json` keeps `dependencies: {}`; every toolchain package stays in
  `devDependencies` (finding M10-F08). The published bundle is self-contained
  (`WebEditor/wwwroot/js/engine/index.mjs`, 193,876 bytes after WE-M1.1-R1; 186,538 after WE-M1.1).
- **No `eval`, no `Function`, no executable expression, no raw-token injection.** Numbers reach the writer
  only as validated lexemes; unknown content reaches the writer only as already-tokenised DOM.
- **Prototype pollution is impossible at the boundary.** Object members are held in `Map`s keyed by decoded
  name, never in prototype-chained objects, so `__proto__`, `constructor` and `prototype` are ordinary data
  keys (`tests/strict-reader.test.ts` asserts `Object.prototype` stays clean and that the hostile key
  round-trips).
- **No network or filesystem access** in the reader or writer; unknown URLs are never fetched, and approved
  URL schemes are a validator concern (`validation.linkSchemeInvalid`, closes SEC-03 for the engine).
- **Limits are enforced before allocation**, which is the defence against the size/depth findings in
  SEC-08 and the fixture-drift guardrail SEC-10.

## 5. Consequences

| Direction | Effect |
|---|---|
| Reader | Two passes (scan, then DOM parse) instead of one; the scan exists so size, depth and Unicode refusals happen before allocation, and so `json.syntax` and `json.tooDeep` can both be reported as upstream does. |
| Memory | The DOM costs its own size; the duplicate walk is bounded by active nesting depth plus the diagnostic budget, not by container count (same shape as the upstream implementation). |
| Writer | Refuses invalid models, so an invalid in-memory state can never produce a document. |
| Upstream drift | The pinned revision is recorded in `fixtures/upstream/PROVENANCE.json`; `npm run fixtures:verify` fails on drift, so the ADR does not silently track upstream. |
| Later milestones | WE-M1.2 (traversal, IDs, references) consumes this model unchanged; no identity or traversal API was added here. |

## 6. Amendment at WE-M1.1-R1 (boundary strengthening, decision unchanged)

WE-M1.1-R1 findings M11-F02, M11-F04 and M11-F06 strengthened this boundary without changing the decision. The
recorded behaviour after the corrective milestone is:

| Area | Behaviour after WE-M1.1-R1 |
|---|---|
| Reader sizing | Encoded UTF-8 size is bounded **while** it is computed, so an input above `maxEncodedBytes` is refused before an encoded buffer of that size is allocated. Multibyte input is measured in bytes, not code units. |
| Reader diagnostics | The diagnostic budget stops collection at the limit and marks the result `truncated`; validity is decided independently of the retained array, so a full budget cannot make an invalid document look valid. |
| Limit configuration | Omitted → approved default; explicit → integer in 1…approved ceiling, otherwise a configuration fault (`settings.invalid` / `validation.settingsInvalid`) with no document processing. Partial overrides remain supported. |
| Writer sizing | The encoded output limit is enforced **during** output generation; on overflow the writer returns no output rather than partial JSON. |
| Writer diagnostics | A malformed in-memory model exhausts the diagnostic budget and still refuses (`writeRefused`); non-plain or cyclic objects are refused without stack exhaustion. |
| Opaque numerics | Unchanged: valid numeric lexemes, including extreme exponents, are re-emitted verbatim and are never expanded. |
| Structural equality | The depth-limited delimiter digest used by the conformance runner was replaced by a complete structural comparison (`structuralDifference` in `tests/model-equivalence.ts`) that covers objects, arrays, maps, primitives, numeric lexemes, opaque payloads, unknown properties, `x` carriers and absent-versus-authored properties across the full approved nesting range. |
