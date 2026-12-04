# WE-M1.4.1-R1 completion report — transaction foundation hardening

## 1. Revisions and authority

| Item | Value |
|---|---|
| Directive | `milestones/WE-M1.4.1-R1-Directive.md`, **revision 1.0**, status *authorized for implementation* (corrective foundation patch; predecessor WE-M1.4.1) |
| Accepted implementation under review | `9812e14d36315cd20dbf43e0c1aa13101f734c2c` (WE-M1.4.1) |
| Repository baseline | `a955c30f7ecda9e908763dee0fa0163708772dfe` (branch `master`) — the WE-M1.4.1 CI-evidence commit; re-verified before implementation, working tree clean, and the implementation commit's parent is exactly this commit, so **no drift reconciliation was required** |
| Implementation commit | `6d2d1af7200cec9f19ae5a20908c2f3c9835097a` (branch `master`, pushed, `a955c30..6d2d1af`, 11 files, +2,079/−149) |
| Documentation commit | `472c06177e115e1f3893308ebd1c8970cec681b0` (branch `master`, pushed as `6d2d1af..472c061`, 12 files, +658/−35); its own Linux CI run is recorded in §3.4 |
| Corrective follow-up commit | `15f64bddc301d1bb5f44615954aeaafd81a9b40a` (branch `master`, pushed as `3b040c7..15f64bd`, 5 files, +1,405/−168) — M14.1-F07 single-capture normalization of caller data; its Linux CI run is recorded in §3.5 |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` — **unchanged**; provenance re-verified in this run, no upstream contract, fixture or expectation was modified |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` (unchanged) |
| Governance | `PROJECT_GOVERNANCE.md` Revision 1.1 |
| Scope of this report | **WE-M1.4.1-R1 only** — corrective patch over the accepted WE-M1.4.1 transaction and mapping contracts. WE-M1.4.2 … WE-M1.4.6 are **not started**; WE-M1.5 is **not started** |

All WE-M1.4 directive revision 2.0 decisions (ADR-011 AD-01 … AD-12) remain in force. The transaction architecture was
not redesigned, no mutation primitive was introduced, and the pinned upstream contract was not changed.

---

## 2. Findings, corrections and evidence

Each finding is recorded with the behaviour that was actually observed, the root cause, the correction, the permanent
regression coverage that now pins it, and the limitations that remain. A defect is not claimed resolved because a suite
is green; the source-level evidence is cited in each row.

| Finding | Confirmed behaviour at WE-M1.4.1 | Root cause | Correction | Regression suite |
|---|---|---|---|---|
| M14.1-F01 | `applyTransaction(snapshot, null, {})` threw a `TypeError` out of the call instead of returning a refusal | `isPlainRecord()` called `Object.getPrototypeOf(value)` before rejecting `null`; `null` has no prototype to compare, so the prototype test threw | `isPlainRecord()` rejects `null` first (`validation.ts:57`); every record helper in the transaction and mapping layers routes through it | `tests/m14-1-r1-null-validation.test.ts` (16 tests) |
| M14.1-F02 | A malformed nested `limits` / `wire` record could be resolved into an allowance before its shape was proved, and the resolved values were re-read from the caller-owned record afterwards | `rejectInvalidTransactionSettings()` proved shape and value but returned nothing, so `applyTransaction` re-derived allowances from caller-owned `options` (`limits.ts:146` legacy helper, `execution.ts` consumption) | `normalizeTransactionSettings()` (`limits.ts:249`) returns a proved, engine-owned frozen record; the seven-step order is outer shape → one capture of the outer fields → nested shapes proved on the captures → one capture of each nested allowance record → field values proved against the captures → engine-owned frozen copies → allowances resolved once from the normalized record | `tests/m14-1-r1-settings-normalization.test.ts` (18 tests) |
| M14.1-F03 | A mapped position kept the caller's own address object and its own `StructuralPath` element objects, so mutating the caller's address or path after mapping changed the mapped position; nested mark values (e.g. `ColorValue`) were frozen in place rather than copied | `frozenPosition`/`frozenSelection` reused the supplied address reference; `normalizeMarkRequest` froze the caller's nested value object | Engine-owned copies: `frozenAddressCopy`/`frozenPositionCopy`/`frozenSelectionCopy` (`validation.ts:155-173`), `frozenColorCopy` (`validation.ts:180`), `ownedAddress`/`frozenEndpoint`/`frozenPosition`/`frozenSelection` (`mapping.ts:190-614`), plus an ownership proof inside `publishMapping` | `tests/m14-1-r1-deep-ownership.test.ts` (17 tests) |
| M14.1-F04 | A logically collapsed selection ignored `normalize: true` (the caret was never snapped against the result snapshot), and `changed` / `anchorChanged` / `focusChanged` reported offset-only differences | The collapsed branch of `mapSelection()` returned the mapped caret without normalization; the change flags compared `offset` only | Collapsed branch normalizes the single caret against the result snapshot when `normalize === true`, uses that position for both endpoints, recomputes direction/collapse metadata and preserves logical collapse; `positionChanged()` (`mapping.ts:205`) compares container path + offset + affinity | `tests/m14-1-r1-selection-normalization.test.ts` (16 tests) |
| M14.1-F05 | Inserted-text length was measured over the whole string before the allowance was consulted, so a multi-megabyte over-budget string was fully scanned; nested mark normalization and diagnostic accumulation were unbounded | `codePointLength(text)` is total; `normalizeMarkList` had no request ceiling; refusals carried the full diagnostic vector | `codePointLengthWithin(text, limit)` (`validation.ts:98`) stops once the remaining allowance is exceeded; `MAX_MARK_REQUESTS_CEILING = 1024` bounds nested requests; `CommandBudget` charges remaining allowance per command; `refuse(..., maxDiagnostics, producerTruncated)` slices and flags truncation | `tests/m14-1-r1-resource-budget.test.ts` (20 tests) |
| M14.1-F06 | An empty command list required a working-copy budget large enough to duplicate the origin document before it returned no-change | The working-copy node pre-check ran before the empty-command branch (`execution.ts` legacy ordering) | The empty-list `noChange` branch now runs after ownership, settings and command-list proof and **before** the working-copy charge (`execution.ts:349` vs the charge at `365`) | `tests/m14-1-r1-empty-lifecycle.test.ts` (10 tests) |
| M14.1-F07 | The same caller-owned property could be read more than once — once for the proof and again for the defensive copy — so a getter, an accessor or a Proxy trap could answer differently between the two, and a faulting accessor or Proxy trap escaped `applyTransaction` / `mapPosition` / `mapSelection` as a `TypeError` | The normalization helpers read caller fields inline (`record.text`, `record.kind`, `address.snapshotId`, `color.kind`, …) and the copy helpers re-read the same records, so nothing guaranteed the proof and the copy saw the same value; no read was contained | `src/transactions/capture.ts` is the single read-once policy: `captureFields`, `captureOwnKeys`, `allowanceRecordShapeFaults`, `normalizeAddress`, `capturePositionFields` read each supported field exactly once into an engine-owned record and contain a faulting read as a typed refusal; `normalizeCommand`, `normalizeCommands`, `normalizeMarkRequest`, `normalizeSelectionField`, `normalizeTransactionSettings`, `mapPosition` and `mapSelection` prove and consume the same capture, and nested color values are copied from the capture the proof used | `tests/m14-1-r1-caller-capture.test.ts` (42 tests) |

### 2.1 M14.1-F01 — null-safe runtime validation

- **Confirmed behaviour:** with `commands = null`, `commands = [null]`, `selection = null`, a null selection endpoint,
  a null mark request, or a null nested mark value, WE-M1.4.1 threw `TypeError: Object.getPrototypeOf() argument must be
  an object` (or an equivalent property-read failure) out of `applyTransaction` / `mapPosition` / `mapSelection`.
- **Root cause:** `isPlainRecord()` read the prototype before proving the value was not `null`.
- **Correction:** `isPlainRecord()` (`src/transactions/validation.ts:57`) rejects `null` before the prototype read. The
  documented at that helper: `null` and `undefined` are rejected before the prototype read; a record whose prototype is
  neither `Object.prototype` nor `null` (a class instance, an array, a built-in such as `Date`, `Map`, `Set`, `RegExp`)
  is refused; object literals, `new Object()` and **null-prototype records** are accepted because a null-prototype record
  inherits nothing and therefore cannot smuggle an inherited accessor; and accessor-bearing plain records are accepted with
  a documented caveat — the prototype rule is about inheritance, not own properties, so an own accessor runs once during
  normalization and the value it returned then is the value the transaction used, because the engine never re-reads a
  caller record afterwards.
  Every new record helper in the transaction and mapping layers (`normalizeCommand`, `normalizeMarkRequest`,
  `normalizeMarkList`, `normalizeSelectionField`, `isPlainSelection`, the mapping option proof) routes through it, so
  malformed ordinary caller data answers a typed refusal result rather than an exception.
- **Regression coverage:** `tests/m14-1-r1-null-validation.test.ts` — 16 tests over null command, null list element,
  null selection, null endpoint, null mark request, null nested mark value, primitives, arrays where records are required,
  class instances and null-prototype records.
- **Remaining limitation:** the policy is a *shape* policy, not a deep-immutability policy for caller data: a plain object
  wrapped in a `Proxy` still has `Object.prototype`, so it is accepted as a record and the engine trusts the keys and values
  it observed during normalization exactly once. That is the same trust boundary as the accepted snapshot and selection layers
  and is not widened here; the caveat is documented at `isPlainRecord()`.

### 2.2 M14.1-F02 — normalize transaction settings before use

- **Confirmed behaviour:** allowances were re-derived from the caller-owned `options` record after validation, so a
  getter-bearing or later-mutated record could disagree with what was validated; nested allowance records were resolved
  before their shape was proved.
- **Root cause:** `rejectInvalidTransactionSettings()` returned only findings, so consumption had no normalized value to
  use and re-read caller state.
- **Correction:** `normalizeTransactionSettings(options)` (`src/transactions/limits.ts:249`) returns
  `TransactionSettingsResult` and, on success, `TransactionSettings { limits, wire, maxDiagnostics, revision }` built by
  `frozenTransactionLimitFromCapture` / `frozenWireLimitFromCapture`. The sequence is exactly the one the implementation
  carries, numbered in the source: (1) outer option record shape, (2) **one capture** of the outer option fields,
  (3) nested `wire` and `limits` record shapes proved **on the captured values**, (4) **one capture** of each supplied
  nested allowance record, (5) permitted field values proved against the captures, (6) engine-owned frozen copies built
  from the same captures, (7) effective allowances resolved once (node budgets still clamped to the snapshot's own
  allowance). An omitted nested allowance record stays omitted; only a nested record that could not be read at all
  answers null from the capture, and that single distinction is what refuses with `validation.settingsInvalid`. `applyTransaction` reads `settings.limits`, `settings.wire` and
  `settings.maxDiagnostics` and never re-reads `options`. The same principle is applied to mapping options
  (`mapPosition` / `mapSelection` prove and then consume their own normalized option values).
- **Regression coverage:** `tests/m14-1-r1-settings-normalization.test.ts` — 18 tests over malformed nested wire records,
  malformed nested limit records, unknown option keys, invalid numeric allowances, null and omitted settings, valid
  null-prototype records, defensive normalization with caller-input independence, and validation-before-consumption.
- **Remaining limitation:** TD-34 (nested option records validated after use in the previously accepted snapshot/writer
  layers) is retained unchanged; this patch does not expand into a global settings redesign.

### 2.3 M14.1-F03 — deep ownership and defensive copies

- **Confirmed behaviour:** `mapPosition` returned a position whose `container` was the caller's own address object and
  whose `path` elements were the caller's own step objects; mutating `address.path[0].container` after mapping changed
  the mapped position's path. Nested mark values were frozen in place, so a caller-owned `ColorValue` became frozen
  (visible side effect on caller data) instead of being copied.
- **Root cause:** the freezing helpers reused the supplied reference instead of copying it, and `publishMapping` did not
  prove that the snapshots it bound were engine-owned.
- **Correction:** `frozenSnapshotAddress`, `ownedAddress`, `frozenEndpoint`, `frozenPosition`, `frozenSelection`
  (`src/transactions/mapping.ts`) build engine-owned frozen addresses and frozen path steps for every mapped position,
  selection, mapping step and address correction; `publishMapping` proves both origin and result snapshots with
  `isOwnedSnapshot()` before constructing the immutable mapping, so an unowned snapshot cannot appear in a published
  mapping (it throws at the internal constructor, and the public path already refuses with `transaction.snapshotUnowned`
  before reaching it). `frozenColorCopy` (`src/transactions/validation.ts:180`) copies nested mark values into engine-owned
  frozen records; no caller-owned object is frozen.
- **Module boundary (documented in `src/transactions/mapping.ts` and `src/transactions/index.ts`):** the public surface is
  `applyTransaction`, `isOwnedMapping`, `mapPosition`, `mapSelection`. Internal constructors (`publishMapping`,
  `createIdentityMapping`, the step/correction builders) are not re-exported; a mapping can only be obtained from a
  transaction that actually ran.
- **Regression coverage:** `tests/m14-1-r1-deep-ownership.test.ts` — 17 tests: mutable address in, mutate the original
  address and its path afterwards, mapped position unchanged; mapped address and path immutability; the same for mapped
  selections; caller-owned mark colour records cannot affect the normalized command record; mapping publication retains no
  mutable nested input; caller-owned inputs remain unfrozen and unmodified.
- **Remaining limitation:** the ownership proof in `publishMapping` is a runtime guard on an internal constructor, not a
  compile-time barrier; the module boundary is documented rather than enforced by the packaging system.

### 2.4 M14.1-F04 — selection normalization and change metadata

- **Confirmed behaviour:** a collapsed selection mapped with `{ normalize: true }` returned the logical caret without
  normalization against the result snapshot; `changed` compared offsets only, so an affinity-only change (same offset,
  different affinity) reported `changed: false`.
- **Root cause:** the collapsed branch of `mapSelection()` never applied normalization, and the change flags were
  offset-only comparisons.
- **Correction and definition:** `changed`, `anchorChanged` and `focusChanged` are defined as **full position
  comparisons** — container path, offset **and** affinity — evaluated **after** explicit normalization. That definition
  is documented in `src/transactions/types.ts` and in `milestones/WE-M1.4-PositionMappingContract.md` §10, and
  `positionChanged()` (`src/transactions/mapping.ts:205`) implements exactly it. When `normalize === true`, a collapsed
  selection maps as one caret, that caret is normalized against the result snapshot, both endpoints use the normalized
  position, direction and collapse metadata are recomputed, and logical collapse is preserved. When `normalize` is
  omitted or `false`, the logical mapped position is returned with no implicit snapping.
- **Regression coverage:** `tests/m14-1-r1-selection-normalization.test.ts` — 16 tests: collapsed selection inside a
  grapheme, both affinities, normalization enabled and disabled, different endpoint affinities, non-collapsed selection
  normalization, affinity-only mapping changes, change metadata after normalization, result caret validity recomputation.
- **Remaining limitation:** non-identity step replay still answers `unmappable` for step shapes the mutation primitives
  cannot yet produce (WE-M1.4.2–1.4.5), so these normalization semantics are exercised through identity mapping and
  explicit option behaviour only.

### 2.5 M14.1-F05 — resource-budget foundation

- **Confirmed behaviour:** a 4 MB inserted string against a small allowance was fully code-point scanned before the
  refusal; nested mark requests and diagnostic vectors grew without a bound; the working-copy pre-check used
  `structuralNodeCount() + 1`, which is **not** the canonical model-node count.
- **Root cause:** total `codePointLength` measurement before the budget charge; unbounded nested normalization; an
  unexamined equivalence claim for the working-copy node bound.
- **Correction:** `codePointLengthWithin(text, limit)` (`src/transactions/validation.ts:98`) returns as soon as the count
  exceeds the remaining allowance, so over-budget input is rejected without a full scan (and the unpaired-surrogate scan
  is guarded by the same bound, so oversized strings are rejected before detailed Unicode validation).
  `MAX_MARK_REQUESTS_CEILING = 1024` (`src/transactions/limits.ts`) bounds nested mark-request normalization;
  `normalizeMarkRequest`, `normalizeMarkList`, `normalizeSelectionField` and `normalizeCommand` all take
  `maxFindings` and report `truncated`, and `refuse(...)` slices the diagnostic vector to `maxDiagnostics` and marks
  `producerTruncated`. `CommandBudget` charges the remaining inserted-text allowance per command, so processing stops at
  the first command that crosses the budget rather than after normalizing the whole list.
- **Working-copy accounting:** `structuralNodeCount() + 1` is **not** equivalent to canonical model-node accounting. A
  scratch measurement on a 1-section / 2-paragraph document gave `structuralNodeCount() + 1 = 5` against a canonical
  `nodeCount = 3`. The pre-check is therefore documented as a **conservative upper bound** (the structural walk visits
  inline, mark and table-column entries in addition to blocks, list items, table rows and table cells, so the bound is
  never below the canonical count) rather than as a complete pre-allocation guarantee; the difference is registered as
  TD-44. Existing tests pin the `structuralNodeCount()` refusal outcomes, so the bound was documented, not silently
  changed.
- **Eight allowances** (unit, default, maximum, enforcement location, current status, owning checkpoint) are tabulated in
  `milestones/WE-M1.4-TransactionContract.md` §6 and repeated in the `execution.ts` file header. Allowances that require
  mutation primitives (`maxAffectedOccurrences`, `maxStructuralChanges`, `maxMappingSteps`, `maxAddressCorrections`,
  `maxResultNodes`) remain deferred to WE-M1.4.2–1.4.5 and are **not** demonstrated by inventing primitives.
- **Regression coverage:** `tests/m14-1-r1-resource-budget.test.ts` — 20 tests: exact inserted-text allowance, one code
  point beyond, astral Unicode, large over-budget strings, oversized nested mark requests, bounded diagnostic accumulation,
  working-copy accounting on representative canonical structures, budget refusal without partial result or mapping
  publication.
- **Remaining limitation:** the bound is conservative, so a document whose canonical node count is well below the
  structural bound can still be refused for a working-copy allowance that would in fact fit (TD-44).

### 2.6 M14.1-F06 — empty transaction lifecycle

- **Confirmed behaviour:** `applyTransaction(snapshot, [], { limits: { maxWorkingCopyNodes: 1 } })` refused with
  `transaction.workingCopyUnavailable` even though no command needed a working copy.
- **Root cause:** the working-copy node pre-check ran before the empty-command no-change branch.
- **Correction:** ownership proof, settings normalization and command-list proof still run first; the empty-list
  `noChange` branch (`src/transactions/execution.ts:349`) now precedes the working-copy charge (`:365`). An empty
  transaction returns the original snapshot identity (`Object.is(result.snapshot, snapshot)`), an identity mapping,
  `commandsApplied = 0`, and performs no working-copy allocation.
- **Regression coverage:** `tests/m14-1-r1-empty-lifecycle.test.ts` — 10 tests, including a valid working-copy allowance
  smaller than the origin document, an unproven snapshot still refusing `snapshotUnowned`, malformed options refusing
  `settings.invalid`, a non-array command list refusing `commandListInvalid`, `[null]` refusing `commandInvalid`, and a
  non-empty list against a tiny budget still refusing `workingCopyUnavailable`.
- **Remaining limitation:** non-empty command lists that would be no-ops are **not** detected here; that detection needs
  the mutation primitives of WE-M1.4.2 and is deliberately out of scope.

### 2.7 M14.1-F07 — single-capture normalization of caller data (corrective follow-up)

- **Confirmed behaviour:** the same caller-owned property could be read more than once across the transaction and mapping
  layers. `normalizeCommand` read `command.text` and `command.kind` inline, `frozenColorCopy` re-read `kind`, `hex`,
  `theme` and `tint` from the caller-owned color record after the proof had inspected them, `frozenAddressCopy` re-read
  `snapshotId` and `path`, and `normalizeTransactionSettings` built engine-owned copies from caller records it had already
  validated rather than from the validated values. A getter, an accessor or a Proxy trap could therefore answer one value
  to the proof and a different value to the defensive copy, so the frozen engine value could disagree with the value that
  was proved. Separately, a throwing accessor or a faulting Proxy trap escaped `applyTransaction`, `mapPosition` and
  `mapSelection` as an uncaught `TypeError`, contradicting the documented typed-refusal guarantee.
- **Root cause:** the normalization helpers and the copy helpers each read the caller record independently, so nothing
  guaranteed that the proof and the copy observed the same value, and no read of caller state was contained.
- **Correction:** `src/transactions/capture.ts` is the single read-once policy for the transaction and mapping layers.
  `captureFields` reads each supported field of a record exactly once into an engine-owned array and reports a faulting
  read as a capture failure; `captureOwnKeys` does the same for key enumeration; `allowanceRecordShapeFaults`,
  `normalizeAddress` and `capturePositionFields` capture nested allowance records, structural addresses and position
  endpoints in one pass; `normalizeCapturedPosition` and `normalizePositionField` then validate and normalize **the
  captured values** only. `normalizeCommand`, `normalizeCommands`, `normalizeMarkRequest`, `normalizeSelectionField`,
  `normalizeTransactionSettings`, `mapPosition` and `mapSelection` prove and consume the same capture, and
  `frozenColorFromCapture` builds the engine-owned color record from the capture the proof used, so a nested color value
  cannot differ between validation and defensive copying. Every read of caller state is now inside a containment guard:
  a throwing getter or a Proxy trap that faults is refused with a typed diagnostic
  (`transaction.commandInvalid`, `transaction.primitiveUnavailable`, `validation.settingsInvalid`,
  `transaction.addressInvalid`, …) rather than escaping as an exception. The command **list** itself was covered the same
  way: the element read in `normalizeCommands` is guarded, so a Proxy over the list with a throwing element or `length`
  trap answers `transaction.commandInvalid` / `transaction.commandListInvalid`. No caller-owned object is frozen;
  `Object.freeze` is applied only to records the engine constructs, and caller records remain writable.
- **Regression coverage:** `tests/m14-1-r1-caller-capture.test.ts` — 42 tests: a getter returning different values on
  successive reads (the first captured value is the one normalized and consumed), a getter returning an invalid value
  during capture, nested color accessors returning inconsistent values, throwing getters and Proxy traps over command
  records, nested records, addresses, positions and the command list itself, ordinary and null-prototype records, engine
  immutability of normalized values, and caller records remaining writable and unmodified.
- **Remaining limitations:** the containment guarantee covers the reads the engine performs, not arbitrary work a caller
  performs inside a trap; a trap that returns successfully on every read is still free to return a different value on a
  later **unsupported** read, which is outside the documented policy of reading each supported field at most once. Bounded
  retained diagnostics are not bounded validation work — the finding budget caps what is retained, not how far the
  normalization walk continues — and that gap is registered as TD-46 rather than closed in this corrective patch.

---

## 3. Verification evidence

### 3.1 Local Windows verification (Node v26.14.0, PowerShell, final tree)

| Command | Exit | Measured result |
|---|---:|---|
| `tsc --p tsconfig.json` | 0 | no diagnostics (strict) |
| `vitest run` | 0 | **47 files / 959 tests / 0 failures** (3.64 s) — 872 inherited tests preserved, 87 new |
| six R1 suites alone | 0 | 6 files / 87 tests |
| `tools/verify-fixture-provenance.mjs` | 0 | 54 fixture files recorded/present, **19 accept / 34 refuse**, "provenance verified: every committed fixture matches its recorded upstream SHA-256" |
| `vite build` | 0 | 48 modules transformed, `dist/webeditor-engine.esm.js` **306.26 kB** │ gzip **66.37 kB** |
| `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` at **306,267 bytes** (WE-M1.4.1 head 301,974; **+4,293**) |
| `playwright test` | 0 | **2/2** (2.3 s) |
| `tools/run-blazor-interop.mjs` | 0 | live host `http://localhost:5190`, served asset **306,267 chars**, preflight SHA-256 `6e63c03ff4f32e516d919d35ef33ccde95d3fc6c8112491dfc8b7f03563d84d8` identical to the bundle built in the same run, **2/2** specs |
| `dotnet build WebEditor.slnx` | 0 | `0 Warning(s) 0 Error(s)` |
| `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` | 0 | `dist-verification/wwwroot/js/engine/index.mjs` at **306,267 bytes** |
| `dotnet test WebEditor.slnx` | 0 | **Failed 0 / Passed 122 / Skipped 0 / Total 122** (27 s, net10.0) |

No existing test was removed or weakened: the 872 WE-M1.4.1 tests, the 53 pinned fixtures (19 accept / 34 refuse), the
canonical byte-stability round trips of all 19 accepted fixtures and the 122 .NET tests are all still green.

### 3.1.1 Corrective follow-up local verification (M14.1-F07, final tree)

| Command | Exit | Measured result |
|---|---:|---|
| `tsc --p tsconfig.json` | 0 | no diagnostics (strict) |
| `vitest run` | 0 | **48 files / 1,001 tests / 0 failures** (3.9 s) — the 959 WE-M1.4.1-R1 tests preserved, 42 new |
| `tests/m14-1-r1-caller-capture.test.ts` alone | 0 | 1 file / 42 tests |
| `tools/verify-fixture-provenance.mjs` | 0 | 54 fixture files recorded/present, **19 accept / 34 refuse**, "provenance verified: every committed fixture matches its recorded upstream SHA-256" |
| `vite build` | 0 | 49 modules transformed, `dist/webeditor-engine.esm.js` **311.71 kB** │ gzip **67.19 kB** |
| `tools/publish-to-blazor.mjs` | 0 | `WebEditor/wwwroot/js/engine/index.mjs` at **311,711 bytes** (WE-M1.4.1 head 301,974; **+9,737**) |
| `playwright test` | 0 | **2/2** (2.1 s) |
| `tools/run-blazor-interop.mjs` | 0 | live host `http://localhost:5190`, served asset **311,711 chars**, preflight SHA-256 `c7adee821594c46cdbb26829366043a2eec5ab3acc5de48e79be9e76356af0e1` identical to the bundle built in the same run, **2/2** specs |
| `dotnet build WebEditor.slnx` | 0 | `0 Warning(s) 0 Error(s)` |
| `dotnet publish WebEditor.slnx` | 0 | engine asset present in publish output |
| `dotnet test WebEditor.slnx` | 0 | **Failed 0 / Passed 122 / Skipped 0 / Total 122** (26 s, net10.0) |

The 959 WE-M1.4.1-R1 tests, the 53 pinned fixtures (19 accept / 34 refuse), the canonical byte-stability round trips and
the 122 .NET tests remain green; the engine asset grew by 5,444 bytes over the WE-M1.4.1-R1 head because `capture.ts`
and the rewritten normalization helpers are new code, and the fixture expectations are unchanged by construction.

### 3.2 Canonical byte-stability verification

`tools/verify-fixture-provenance.mjs` re-hashes every committed fixture against the pinned upstream contract and re-runs
the accept/refuse expectation table; the canonical suites `tests/canonical-envelope.test.ts`, `tests/canonical-writer.test.ts`
and `tests/selection-canonical-stability.test.ts` remain in the run and pin byte-identical round trips. No writer, model
or validation file was modified by this patch, so canonical output is unchanged by construction.

### 3.3 Linux CI evidence

Workflow `WE-M1 toolchain verification` (`.github/workflows/we-m1-toolchain.yml`), branch `master`:

- Run **47382284211** — https://github.com/MarbleTree/WebEditor/actions/runs/47382284211 — head
  `6d2d1af7200cec9f19ae5a20908c2f3c9835097a` (the WE-M1.4.1-R1 implementation commit), status `completed`, conclusion
  **success** (created 2026-12-04T17:00:39Z). Job `engine` `145213302144` success: strict type check clean, `vite build`
  published to the Blazor asset root, fixture provenance verified, `vitest run` **47 files / 959 tests passed**,
  `playwright test` 2 passed, live Blazor interop served asset 306,267 chars with the same preflight SHA-256 and 2 passed.
  Job `host` `145214237964` success: `dotnet build` 0 warnings / 0 errors, publish output engine asset present,
  `dotnet test` Failed 0 / Passed 122.
- Run for the documentation head carrying this report: recorded in §3.4 below.
- Run for the corrective follow-up implementation head `15f64bddc301d1bb5f44615954aeaafd81a9b40a`: recorded in §3.5 below.
- Run for the corrective documentation head `1dffd793773b1079f3bf355ef01e39a50f81ae63`: recorded in §3.6 below.

### 3.5 Corrective follow-up CI run (M14.1-F07 implementation head)

Run **47416115465** (run number 40, created 2026-12-04T20:11:57Z, completed 2026-12-04T20:14:35Z) —
<https://github.com/MarbleTree/WebEditor/actions/runs/47416115465>, branch `master`, head
`15f64bddc301d1bb5f44615954aeaafd81a9b40a` (the corrective follow-up implementation commit carrying M14.1-F07),
status `completed`, conclusion **success**.

Job `engine` `145332150009` conclusion **success**: strict type check clean; `vite build` **49 modules transformed**,
`dist/webeditor-engine.esm.js` **311.71 kB** │ gzip **67.19 kB**, published to the Blazor asset root at **311,711 bytes**;
`fixtures:verify` **53 fixtures, 19 accept / 34 refuse**, "provenance verified: every committed fixture matches its
recorded upstream SHA-256"; `vitest run` **Test Files 48 passed (48) / Tests 1001 passed (1001)**; `playwright test`
**2 passed** (1.4 s); live Blazor interop served asset **311,711 chars** with preflight SHA-256
`c7adee821594c46cdbb26829366043a2eec5ab3acc5de48e79be9e76356af0e1` reported identical to the bundle built that run and
**2 passed** (2.5 s).

Job `host` `145332856734` conclusion **success**: `dotnet build WebEditor.slnx` `0 Warning(s) 0 Error(s)`; publish output
`dist-verification/wwwroot/js/engine/index.mjs` at **311,711 bytes**; `dotnet test WebEditor.slnx`
`Passed! - Failed: 0, Passed: 122, Skipped: 0, Total: 122, Duration: 9 s` (`net10.0`).

### 3.4 Documentation-head CI run (filled in by the addendum commit)

Following the WE-M1.4.1 practice, the addendum commit pushed immediately after this documentation head records the
Linux CI run for the documentation head itself: run ID, both job IDs, conclusion and the reproduced measurements.
Recorded here: run **47385554659** (run number 38, created 2026-12-04T17:18:24Z, completed 2026-12-04T17:21:03Z) —
<https://github.com/MarbleTree/WebEditor/actions/runs/47385554659>, branch `master`, head
`472c06177e115e1f3893308ebd1c8970cec681b0` (the documentation commit carrying this report and the WE-M1.4.1-R1
migration-log entry), status `completed`, conclusion **success**. Job `engine` `145224823237` success: strict type
check clean; `vite build` 48 modules transformed, `dist/webeditor-engine.esm.js` **306.26 kB** (gzip 66.37 kB),
published to `WebEditor/wwwroot/js/engine/index.mjs` at **306,267 bytes**; `fixtures:verify` 53 fixtures **19 accept /
34 refuse** with provenance verified; `vitest run` **Test Files 47 passed (47) / Tests 959 passed (959)**; `playwright
test` 2 passed; `tools/run-blazor-interop.mjs` served asset **306,267 chars** with preflight SHA-256
`6e63c03ff4f32e516d919d35ef33ccde95d3fc6c8112491dfc8b7f03563d84d8` identical to the bundle built that run and 2 passed.
Job `host` `145225501362` success: `dotnet build WebEditor.slnx` clean, `dotnet publish WebEditor/WebEditor.csproj -o
dist-verification` engine asset present at **306,267 bytes**, `dotnet test WebEditor.slnx` Failed 0 / **Passed 122** /
Skipped 0 / Total 122 (9 s, net10.0). The addendum commit that records this run is pushed immediately afterwards and
changes no production code, test, fixture or project file.

### 3.6 Corrective documentation-head CI run (filled in by the addendum commit)

Run **47420651557** (run number 41, created 2026-12-04T20:38:33Z, `engine` job completed 2026-12-04T20:39:43Z,
`host` job completed 2026-12-04T20:41:17Z) — <https://github.com/MarbleTree/WebEditor/actions/runs/47420651557>,
branch `master`, head `1dffd793773b1079f3bf355ef01e39a50f81ae63` (the corrective documentation commit carrying this
report, the M14.1-F07 register updates and the migration-log follow-up entry), status `completed`, conclusion
**success**.

Job `engine` `145347971371` conclusion **success** (Linux, Node v26.13.1): strict type check clean; `vite build`
**49 modules transformed**, `dist/webeditor-engine.esm.js` **311.71 kB** │ gzip **67.19 kB**, published to
`WebEditor/wwwroot/js/engine/index.mjs` at **311,711 bytes**; `fixtures:verify` **53 fixtures, 19 accept / 34 refuse**,
"provenance verified: every committed fixture matches its recorded upstream SHA-256"; `vitest run` **Test Files 48
passed (48) / Tests 1001 passed (1001)** (13.88 s); `playwright test` **2 passed** (1.1 s); `tools/run-blazor-interop.mjs`
served asset **311,711 chars** with preflight SHA-256
`c7adee821594c46cdbb26829366043a2eec5ab3acc5de48e79be9e76356af0e1` reported identical to the bundle built that run and
**2 passed** (2.0 s).

Job `host` `145348652408` conclusion **success**: `dotnet build WebEditor.slnx` `0 Warning(s)` / `0 Error(s)`;
`dotnet publish WebEditor/WebEditor.csproj -o dist-verification` engine asset present at **311,711 bytes**;
`dotnet test WebEditor.slnx` `Passed! - Failed: 0, Passed: 122, Skipped: 0, Total: 122, Duration: 10 s` (`net10.0`).
The addendum commit that records this run is pushed immediately afterwards and changes no production code, test,
fixture or project file.

---

## 4. Contracts delivered unchanged

The accepted position, selection, traversal, ownership, snapshot and canonical-model contracts are unchanged; the
transaction layer consumes them and nothing in those layers consumes the transaction layer. The pinned upstream contract,
the 53 fixtures and their expectations are untouched. `src/index.ts` and `src/transactions/index.ts` re-export the same
four names as WE-M1.4.1, so module-loading expectations (`tests/module-loading.test.ts` pins exactly four deferred layers)
are unchanged.

---

## 5. Exit gate

- All six WE-M1.4.1-R1 findings and the corrective follow-up finding M14.1-F07 are corrected with source-level evidence
  and permanent regression coverage; none is justified only by a green suite.
- The original transaction architecture (ADR-011 AD-01 … AD-12) remains intact: no mutation primitive, no new command kind,
  no new public entry point, no change to the pinned upstream contract.
- WE-M1.4.1-R1 is ready for architectural review. **WE-M1.4.2 remains unauthorized** until that acceptance.

---

## 6. Remaining limitations and technical debt

- **Retained (unchanged):** TD-34 nested option-record validation in the previously accepted layers, TD-35 grapheme
  segmentation version dependency, TD-36 per-snapshot story and caret index, TD-37 intermittent Blazor CI host startup,
  TD-38 story sort and linear ancestor-address derivation, TD-39 caret table retention, TD-40 fixed selection enumeration
  ceilings, TD-41 degenerate-window linear walk, TD-42 working-copy print/re-read cost, TD-43 transaction allowance family.
- **Introduced by this patch:** TD-44 (the working-copy pre-check is a conservative structural bound, not canonical
  model-node accounting; it is an upper bound on the charge, so it can refuse an otherwise affordable copy) and TD-45
  (the accepted `isPlainAllowanceRecord` in the previously accepted layer consults the prototype before rejecting `null`;
  it is guarded at its call sites and deliberately not rewritten in this corrective patch).
- **Introduced by the corrective follow-up:** TD-46 (bounded retained diagnostics are not bounded validation work — the
  `maxDiagnostics` budget caps the findings retained, while normalization keeps walking the malformed input up to
  `maxCommands` and the mark-request ceiling; stopping the walk once the budget is full is deferred to a later
  checkpoint).
- **Randomized mapping identity:** `nextMappingToken()` is retained with a documented purpose — an opaque per-process
  runtime label used only as a mapping construction token; it is never serialized into DJSON, never revision-derived and
  never persisted. No persistent transaction id was introduced. TD-42 and TD-43 are retained.
- **Unicode evidence scope:** the R1 suites pin targeted UAX #29 and astral/UTF-16 cases; the official Unicode
  `GraphemeBreakTest` corpus is not vendored, fetched or executed in this repository, so no complete official-corpus
  verification is claimed.

---

## 7. Scope exclusions honoured

Not implemented in this patch: `insertText`, `deleteSelection`, `replaceSelection` mutation; paragraph splitting or merging;
mark mutation; non-identity transformation replay; undo/redo; history; UI integration; Developer Playground;
`DocumentPlatform` changes; DJSON specification changes.
