# WE-M1.4.4 — Mark Mutation (`setMarks`, `clearMarks`): Completion Report

**Directive revision:** WE-M1.4.4 — Mark Mutation Implementation Authorization, revision 1.0, **authorized with a
mandatory entry correction** to the accepted WE-M1.4.3-R1 structural result-node prediction.
**Date:** 2026-12-07
**Status:** **implementation complete, entry correction landed, submitted for architectural review.**
**Authorization:** authorized by the WE-M1.4.4 directive. WE-M1.4.3-R1 carries conditional architectural acceptance
now satisfied by that entry correction (`WE-M1.4.3-R1-Completion.md` §11). WE-M1.4.5 and every later checkpoint remain
**not authorized** until architectural acceptance of WE-M1.4.4.
**Predecessor:** WE-M1.4.3-R1 architectural closure (`2cfda280188d21a5531df23b5113021213bf058b`, CP01–CP03).
**Repository baseline:** `1614fa886e96082976f8215fa8d57c883b3c75d6`.
**Pinned upstream contract:** `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged; the
canonical validator, the `DocumentPlatform` specification and the DJSON profile are not modified).
**Entry-correction commit:** `a131166a93d02cf8298dd2e0721b5080388ca134` (2 files, +301 / −7).
**Implementation commit:** `a31fd7c768aa6592fd77fc83f734a96362384ed8` (13 files, +3,056 / −27).
**Documentation commit:** `ed71b1a61f4b24cc63d7a71549a82a4f4da9731b` (14 files, +1,303 / −40).
**CI evidence:** run `47698766658`, conclusion **success** (see §10).
**Successor:** WE-M1.4.5 (planned subject to acceptance of this checkpoint; **not authorized** by this revision).
**Corrective successor:** **WE-M1.4.4-R1 — Mark Mutation Corrective Hardening** (`WE-M1.4.4-R1-Completion.md`) is authorized
and implemented against this checkpoint. It closes five defects (F01 local partition coordinates, F02 bounded planning, F03 positive
mark authorization, F04 node prediction, F05 normalization materialization) without redesigning the architecture. Where this report
and that one disagree, **WE-M1.4.4-R1 is authoritative**; the affected passages below are marked **superseded at R1** rather than
silently rewritten, so the WE-M1.4.4 record stays reviewable.

---

## 1. Baseline re-verification

| Item | Expected | Actual | Status |
|---|---|---|---|
| Repository baseline | `1614fa886e96082976f8215fa8d57c883b3c75d6` | `git rev-parse HEAD` before this work = `1614fa886e96082976f8215fa8d57c883b3c75d6` | ✅ |
| Accepted structural implementation | `2cfda280188d21a5531df23b5113021213bf058b` | ancestor of the baseline (CP01–CP03 → R1 docs head → CI-evidence head `1614fa8`) | ✅ |
| Pinned DocumentPlatform contract | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` | unchanged; `DocumentPlatform` not touched | ✅ |
| Canonical profile | `urn:djson:schema:v2:r0.4:profile:m1-flow` | unchanged | ✅ |
| Engine bundle at the baseline | 351,000 bytes | 351,000 bytes (WE-M1.4.3-R1 published asset) | ✅ |
| TypeScript tests at the baseline | 1,577 (75 files) | 1,577 passed, 75 files | ✅ |
| .NET tests | 122 | 122 passed | ✅ |
| Upstream fixtures | 53 (19 accept / 34 refuse) | 19 accept / 34 refuse, provenance verified | ✅ |
| Prior verified Linux CI run | `47627556569`, conclusion success, head `62936f9f4ad6da032a348e6864877d7fda20a732` | carried forward as the accepted R1 evidence | ✅ |

**Discrepancies found at re-verification: none.**

---

## 2. The mandatory entry correction, as delivered

The accepted structural split prediction added the straddled run's mark growth as `1 + content[straddle].marks.length`,
which counts only immediate mark records and misses the nested canonical model records a mark carries (`Mark.value:
ColorValue`, and the equivalent for every payload-bearing kind). The prediction therefore under-counted the very tree it
bounds, so prediction and the binding canonical gate could disagree at the boundary — the drift CP03 exists to prevent.

The correction reuses the accepted gate walk instead of adding a counting definition:

```ts
// before
predicted += 1 + content[straddle].marks.length;
// after
predicted += countShapeNodes(content[straddle], 'InlineItem', countingLimits).modelNodes;
```

`countShapeNodes` is the internal helper the canonical gate itself uses (`src/validation/model-shape.ts`), so prediction
and gate stay in one accounting domain. The canonical validator was not changed, and no separate counting definition was
created. Payload-node accounting needed no separate change: the helper's `modelNodes` figure is the whole queried subtree in
the gate's domain, which is the quantity `maxResultNodes` bounds.

Regression evidence — `tests/m14-4-entry-nested-mark-nodes.test.ts` (16 tests): unmarked text-run partition; a run carrying
multiple simple marks; a run carrying a supported colour mark with a `ColorValue` record; other authorized marks carrying
nested canonical model records; shared mark-object references counted by occurrence rather than by object identity; the exact
effective result-node allowance minus one, at the allowance and plus one; predictable refusal before result allocation; and
failure atomicity. Measured consequence: a bare mark over one run requires **10** result nodes, a `color` or `highlight` mark
with a nested `ColorValue` requires **11**, and a `link` mark — which carries no nested model record — stays at **10**. A
`1 + marks.length` count would have predicted 10 for the colour case and been contradicted by the gate.

WE-M1.4.3-R1's closure condition is therefore satisfied; no additional standalone structural corrective milestone was
created.

---

## 3. What was implemented

| File | Change |
|---|---|
| `src/transactions/markMutation.ts` | **new, 1,094 lines.** The whole formatting edit in one module: planning, resource accounting, mutation execution and local run normalization, mirroring the accepted layout of `textMutation.ts` and `structuralMutation.ts`. Internal — reached only from `applyTransaction`; it never publishes a snapshot and returns either a refusal or a record of what ran. Its header carries the authoritative coverage matrix and the allowance table, so the code and `WE-M1.4-CommandCoverage.md` §14 cannot drift. |
| `src/transactions/execution.ts` | mark dispatch at the same step where text and structural mutations run; the collapsed-selection refusal for mark commands; the result-model `ModelLimits` passed to the mark handler. |
| `src/transactions/mapping.ts` | **the `mark` step case in `applySteps`.** Without it every position of a mark-mutated container replayed as `unmappable` — a real gap in the accepted mapping layer, found while building the mapping suite and closed in the replay rather than by special-casing mark transactions. |
| `src/transactions/textMutation.ts` | the accepted CP0 protection predicates and the bounded normalization window facilities exported for reuse (no new predicate). |
| `src/validation/validator.ts` | `isColorWellFormed` exported for reuse so the mark request proof applies the pinned colour rule rather than a second one. |
| `tests/m14-4-*.test.ts` | five new permanent suites (§5). |
| `tests/m14-1-r1-*.test.ts` | seven individually corrected inherited assertions (§5). |
| `tools/measure-m1-4-4-mark-mutations.mjs` | new targeted measurement tool (§8). |

No new command kind, allowance, option, diagnostic code, public entry point, registry write path or lifecycle stage was
added. The canonical DJSON model remains the only authoritative representation: there is no parallel formatting model, no
run-style cache and no intermediate snapshot publication.

---

## 4. Semantics as delivered

### 4.1 Coverage

Noncollapsed selections inside **one** supported text-bearing container — `paragraph`, `heading`, `code`, exactly the set
`classifyBlockType` reports as text-bearing. Every other container kind refuses `selection.containerNotTextBearing`; a
cross-container selection refuses `transaction.crossContainerUnsupported`; a collapsed mark command refuses
`selection.selectionInvalid` (pending typing marks remain deferred). ~~All 25 pinned `KNOWN_MARK_TYPES` kinds are supported~~
**superseded at R1 (F03 / AD-M04):** canonical recognition is not mutation authorization. WE-M1.4.4 accepted all 25 recognized
kinds; WE-M1.4.4-R1 authorizes **14** of them for mutation — `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`,
`code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link`, `style` — and defers the other **11** (`font`, `fontSize`,
`letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange`), which both
commands now refuse with `transaction.markInvalid` while remaining readable and preserved. Of the authorized set, 6 are payload-validated
(`underline`, `strike`, `link`, `color`, `highlight`, `style`) and 8 are bare and must carry no payload attribute; `description`
is accepted on every kind; `ext:` and unknown names refuse `transaction.markInvalid`. The current matrix is `WE-M1.4-CommandCoverage.md`
§15.

### 4.2 `setMarks`

Applies or updates only the explicitly requested kinds: the record is updated in place where the run already carries that
kind and appended in request order where it does not, and every other mark of the run is preserved verbatim in its own order.
Partial-run selections reconstruct only the necessary text-run partitions; the original logical text is preserved exactly, with
no Unicode normalization. A request must satisfy the pinned payload rule for its kind, because it describes the whole record
the engine leaves behind. Unsupported kinds, invalid values, duplicate requested kinds and combinations that would introduce a
canonical error or a new or worsened warning refuse before any result structure exists. No registry definition is created or
modified, and there is no implicit toggle: `setMarks` never removes a mark.

### 4.3 `clearMarks`

Removes only the explicitly requested kinds, **proved by kind only** — a removal request is operative only through its kind,
so a payload attribute is ignored rather than required (requiring one would make a `color` or `link` mark unclearable without
reading its value back, and the shared `MarkRequest` record is fully defaulted by normalization). Unrelated formatting and
applicable metadata are preserved. Clearing an absent mark reconstructs nothing, and a command with no canonical effect returns
the **origin snapshot identity** with `commandsApplied: 0` and no mapping step, under the accepted no-change contract. `clearMarks`
is never "clear all formatting".

### 4.4 Protected content and warnings

The accepted CP0 predicates decide, unchanged. A text run carrying its own `x`/`unknown` payload, a mark carrying a carrier
or payload bag, an unknown or extension mark type, or a simultaneous `color` + `highlight` pair may only be kept whole and
untouched: a command that would change its mark set refuses `transaction.resultInvalid`, and a command that provably changes
nothing keeps it verbatim, so protected occurrences survive untouched rather than being refused wholesale. Unknown and extension
mark payloads are never propagated and unsupported semantic attachments are never discarded. Ordinary `text` runs are the only
occurrences a mark command marks; `lineBreak`, `tab`, `image`, `field`, `bookmark`, `noteRef`, `formula`, `symbol`,
`contentControl`, `math`, `av:`/`ext:` kinds and `opaque` are preserved verbatim and receive no mark, so a selection covering
only such occurrences commits as a no-change. Tolerated zero-length runs are never selected by a half-open interval, never merge
participants and never re-created; no path in the module builds an empty run. A command that would change the number of zero-length
runs in a container refuses `transaction.resultInvalid` rather than adding or removing a tolerated `validation.textEmpty` warning.

**Added at R1 (AD-M04 / TD-61):** the four revision-family kinds (`comment`, `insertion`, `deletion`, `formatChange`) additionally
act as a partition and merge barrier **for the mark commands only**, because their contextual semantics are not established here.
The accepted `protectedTextRun` predicate was deliberately not widened, so text and structural commands treat a `font` or `language`
run exactly as before; the asymmetry is recorded as technical debt rather than hidden.

**Superseded by the WE-M1.4.5 mandatory entry correction C01.** The barrier is no longer mark-command-local: `src/transactions/protection.ts`
ownes one shared predicate `protectedMutationRun()` — ordinary protected content **or** a revision-family mark — consumed by the
text, structural and mark primitives alike, so revision-family content is protected from every mutation primitive while `font`
and `language` runs remain ordinary editable content. TD-61 is resolved at commit `336e154`; see `WE-M1.4.4-R1-Completion.md` §13.1
and `WE-TECHNICAL-DEBT.md` §21.

### 4.5 Local normalization

Only runs this command created or reconstructed may fold, and only against an immediate equivalent neighbour, where equivalence
is the full record deep-equal including every mark subtree. No global normalization is performed; protected, opaque, atomic and
zero-length occurrences are barriers, so the pass cannot absorb an unbounded run chain. Every inspected and materialized
occurrence is charged.

**Corrected at R1 (F05):** the window is `[first created − 1, last created + 1]` clamped to the container, and each merge group's
text fragments are collected and materialized **once** by the shared `normalizeLocalRuns` helper — the removed `mergeTextRuns` path
used to build intermediate run records and re-concatenate text per pair. The equivalence, barrier and accounting rules above are
unchanged; only the materialization strategy changed.

### 4.6 Position and mapping

Mark mutation changes no logical text offset and no structural address, so the published mapping is an identity-coordinate
mapping bound to the exact origin and result snapshots, carrying one `mark` step:

```ts
{ kind: 'mark', container: containerAddress, startOffset, endOffset,
  removedLength: 0, insertedLength: 0, targetContainer: null, affinity: plan.affinity }
```

Anchor and focus roles, logical offsets, affinity and selection direction are preserved; caret validity is recomputed through
the accepted result-snapshot mechanisms; no implicit position normalization is performed. A changed formatting result owns a
distinct result snapshot, which is how the identity-coordinate mapping over a changed snapshot is distinguished from a no-change
transaction returning the original snapshot.

---

## 5. Test coverage

| Suite | Tests |
|---|---|
| `tests/m14-4-entry-nested-mark-nodes.test.ts` | 16 — the entry correction |
| `tests/m14-4-mark-formatting.test.ts` | 45 — entire-run and partial-run formatting, formatting across multiple ordinary runs, adding supported marks, updating existing supported marks, removing explicitly requested marks, preservation of unrelated marks, no-change setting and clearing, supported mark-value records, conflicting and unsupported marks, invalid mark requests |
| `tests/m14-4-mark-protection.test.ts` | 21 — protected text runs, unknown and extension mark payloads, warning-bearing mark sets, opaque and atomic inline boundaries, zero-length occurrence preservation, no new empty runs, no new or worsened canonical warnings, preservation of unrelated registry entries and references |
| `tests/m14-4-mark-mapping.test.ts` | 23 — forward and backward selections, grapheme-safe endpoints, combining-character and ZWJ interior refusal, collapsed-selection and cross-container refusal, identity-coordinate mapping, exact origin/result ownership, original-snapshot identity on no-change |
| `tests/m14-4-mark-budget.test.ts` | 31 — every applicable allowance at its boundary and beyond, nested mark-value node accounting, long selections and many-run documents, bounded normalization, exact inherited constraints, canonical validation failure, no published result or mapping on refusal, byte-identical origin after success and refusal, deterministic canonical output |

**136 new tests.** The inherited **1,577 TypeScript tests across 75 files** and all **122 .NET tests** are preserved.

**Superseded at R1:** WE-M1.4.4-R1 adds four permanent suites — `tests/m14-4-r1-partition.test.ts` (15), `tests/m14-4-r1-authorization.test.ts`
(48), `tests/m14-4-r1-planning.test.ts` (12) and `tests/m14-4-r1-nodes-normalization.test.ts` (12), **87 new tests** — and corrects
one further inherited assertion in `tests/m14-4-mark-formatting.test.ts`, the bare-kind sweep that had authorized all 25 recognized
kinds (justified in place, §4.1 above). The suite is now **1,800 tests across 84 files**; see `WE-M1.4.4-R1-Completion.md` §8.

**Inherited assertion corrections (7, in 4 files, each justified in place):** `tests/m14-1-r1-caller-capture.test.ts` (2),
`tests/m14-1-r1-deep-ownership.test.ts` (2), `tests/m14-1-r1-null-validation.test.ts` (2) and
`tests/m14-1-r1-resource-budget.test.ts` (1) asserted `transaction.primitiveUnavailable` for mark commands, because at WE-M1.4.1
and WE-M1.4.2 there was no mark primitive. That boundary no longer exists, so those assertions now expect the code the
implemented proof actually returns (`transaction.markInvalid`) while keeping the property each test exists to pin — that a
nested colour accessor is read exactly once by the caller-data capture and that the stored copy is what the mark-semantics
proof then reads, and that a 1,024-entry mark list is normalized in full rather than refused as oversized. No test was weakened:
the status assertion is unchanged in every case, and the read-count assertions are unchanged.

---

## 6. Verification pipeline (local, Windows, Node v26.14.0 / .NET 10)

| Step | Command | Result |
|---|---|---|
| Strict TypeScript check | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript suite | `vitest run` | exit 0, **Test Files 80 passed (80) / Tests 1,713 passed (1,713)**, 0 failures = 1,577 inherited + 136 new |
| Mark suites in isolation | entry 16, formatting 45, protection 21, mapping 23, budget 31 | 136 passed |
| Upstream fixtures and provenance | `tools/verify-fixture-provenance.mjs` | exit 0, **53 fixtures, 19 accept / 34 refuse**, 54 files recorded/present, every committed fixture matches its recorded upstream SHA-256 |
| Canonical byte-stability | `tests/fixtures-conformance.test.ts`, `tests/canonical-writer.test.ts`, `tests/selection-canonical-stability.test.ts` | green inside the 1,713; every accepted fixture retains a byte-stable canonical round trip |
| Production build and asset publication | `npm run build` (`vite build` + `tools/publish-to-blazor.mjs`) | exit 0, `dist/webeditor-engine.esm.js` **364,772 bytes** (gzip 79.73 kB), published to `WebEditor/wwwroot/js/engine/index.mjs` **364,772 bytes** |
| Asset identity | `Get-FileHash` of bundle, published asset and publish output | SHA-256 `e0533f2431a3f521f41bd584e52cf49c62a85c99585efdd3a54d0e0c57344f2f` identical in all three |
| Playwright | `playwright test` | exit 0, **2 passed** (`module-loading`, `selection-runtime`) |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | exit 0, live host serving `/js/engine/index.mjs` (364,772 chars) with the same SHA-256, **2 passed** (normal and delayed import) |
| .NET restore / build | `dotnet restore`, `dotnet build` | exit 0, `0 Warning(s) 0 Error(s)` |
| .NET publish | `dotnet publish -c Release` | exit 0, engine asset present in the publish output with the same SHA-256 |
| .NET tests | `dotnet test` (repo root, `WebEditor.Tests`) | exit 0, **Total 122 / Passed 122 / Failed 0 / Skipped 0** |
| Mark-mutation measurements | `tools/measure-m1-4-4-mark-mutations.mjs` | exit 0, recorded in `milestones/WE-M1.4-Performance-Baseline.md` §17 |
| Linux CI | `WE-M toolchain verification` workflow, pushed head `ed71b1a61f4b24cc63d7a71549a82a4f4da9731b` | run `47698766658`, **conclusion success** (engine job `146237725454`, host job `146238164257`; recorded in §10) |

Bundle growth: **364,772 bytes**, +13,772 bytes / **+3.92 %** over the 351,000-byte WE-M1.4.3-R1 bundle (348,038 at the
WE-M1.4.3-R1 head before its closure patch, 346,044 at WE-M1.4.3, 328,929 at the CP0 head).

This table is the WE-M1.4.4 pipeline record and is kept as submitted. The pipeline was re-run in full for WE-M1.4.4-R1, at **1,800
TypeScript tests across 84 files** and a **367,650-byte** bundle; that evidence is `WE-M1.4.4-R1-Completion.md` §9 and §10.

---

## 7. Targeted mark-mutation measurements

Full rows are recorded in `milestones/WE-M1.4-Performance-Baseline.md` §17. The headline figures:

| Shape | `setMarks` ms/op | `clearMarks` ms/op | working-copy acquisition alone |
|---|---|---|---|
| small document, one 6-code-point run (251 B) | 0.2660 | 0.0977 | 0.0516 |
| long run, 1,200 code points, one run (1,445 B) | 0.1873 | 0.0773 | 0.0573 |
| many-run paragraph, 1,200 runs (36,309 B) | 5.2901 | 2.4474 | 2.3331 |
| run-heavy partial formatting, 200 runs (6,109 B) | 0.9847 | 0.4132 | 0.3985 |
| nested mark value with `ColorValue` (251 B) | 0.1068 | 0.0512 | 0.0273 |
| bounded normalization chain, 600 runs (18,053 B) | 3.1141 | 1.2490 | 1.1948 |

Total transaction latency is reported separately from isolated phase timings. On the many-run shape the applying total is
5.2901 ms/op against 2.3331 ms/op for acquisition alone, so about 2.96 ms/op is **the rest of the transaction lifecycle** — selection
validation and coordinate resolution, planning, prediction, reconstruction, local normalization, mapping and snapshot construction,
and the final canonical gate — and not any single named phase. A collapsed-selection refusal costs 0.0050 ms/op on the same 36 KB
document — refused before any copy is taken, so its cost does not scale with the document. Exact charges: 4 affected occurrences and
10 result nodes for a bare mark over one run; **11** result nodes for a colour mark with a nested `ColorValue` (the entry correction's
evidence); 10 for a `link` mark, which carries no nested model record; 259 occurrences and ~~336 result nodes~~ **81 result nodes
superseded at R1 (F04)** for a 200-run selection — WE-M1.4.4 priced the pre-normalization materialization bound, while R1 prices the
result region after local normalization, and the occurrence charge stays 259 because the planner still performs the same work. Every
row refuses at one unit below its own figure with `transaction.budgetExceeded`, and the refusal reason names the figure. A run of 1,200
code points costs the same 4 occurrences as a run of 6, so the charge measures occurrences, not text length. A 1,200-run selection
charges 2,400 affected occurrences and refuses at the default `maxAffectedOccurrences` ceiling of 1,024; it applies once the
allowance is widened within its ceiling. The bounded-normalization-chain row in the table above addressed offsets 600..602, which
did not cover the marked run, so it did not exercise normalization; `WE-M1.4-Performance-Baseline.md` §18.1 measures the same shape
at the corrected offsets 1090..1092.

---

## 8. Architectural ambiguities reported, not invented

1. **Supplied vs defaulted mark attributes are indistinguishable.** `normalizeMarkRequest` fully defaults `MarkRequest`, so
   the engine cannot tell a supplied attribute from a defaulted one. The implemented policy is whole-record replacement for
   `setMarks` and kind-only removal for `clearMarks`; no merge rule was invented. Recorded as **TD-56**.
2. **Atomic and opaque occurrences inside a selection.** The directive asks for an explicit policy. Implemented: they are
   left verbatim and unmarked rather than refused, because leaving an occurrence untouched is not a modification, and
   conservative refusal is authorized only where the operation would require modifying or interpreting unsupported content.
   Consequence for callers: success does not guarantee whole-selection coverage. Recorded as **TD-59**.
3. **A protected run can never be repaired.** A run carrying a simultaneous `color` + `highlight` pair is warning-bearing
   yet protected, so the engine can detect a tolerated warning it is forbidden to remove. Conservative refusal is implemented;
   the repair rule is left to a later checkpoint. Recorded as **TD-57**.
4. **Bare revision-family marks.** `comment`, `insertion`, `deletion` and `formatChange` are canonically valid as bare kinds
   but carry no revision semantics here. Recorded as **TD-58**.

A fifth finding was a gap rather than an ambiguity: the accepted mapping layer had no `mark` step case, so mark results made
every position `unmappable`. It was closed in `applySteps` and pinned by the mapping suite.

---

## 9. Limitations and deferred work

- **TD-42 stays open and applies to mark commands too:** the working copy is still acquired by printing the origin and
  re-reading it, which is the dominant measured phase for mark commands as it is for text and structural commands. The
  deferred owned-model copy optimization was not introduced.
- **TD-52 stays open:** no compact structural mapping representation was implemented; mark mutation itself publishes no
  address corrections, so this is unaffected rather than improved.
- **TD-55 / ordered composition:** a mark mapping answers origin positions for the single command that produced it.
  Multi-command execution and ordered composition of mark steps with text or structural steps remain WE-M1.4.5.
- Cross-container formatting, pending typing marks, automatic registry creation or modification, new structural mutation
  kinds, advanced inline relocation, history and undo/redo, Developer Playground and production UI integration, and any
  `DocumentPlatform` or DJSON specification change remain out of scope.
- The measurements are engine-through-public-API numbers on synthetic documents on Node v26.14.0 on Windows. No claim is
  made about browser-side latency, selection rendering or UI responsiveness, and the tool's heap deltas are noisy (several
  negative, because the garbage collector ran inside the sample) and are recorded rather than interpreted.
- Unicode evidence scope is unchanged: targeted UAX #29, astral and UTF-16 cases plus combining-mark and ZWJ cases; the
  official Unicode `GraphemeBreakTest` corpus is still not vendored, fetched or executed anywhere in this repository.

---

## 10. Commit and CI evidence

| Item | Value |
|---|---|
| Entry-correction commit | `a131166a93d02cf8298dd2e0721b5080388ca134` — `structuralMutation.ts` prediction line plus the new 16-test suite |
| Implementation commit | `a31fd7c768aa6592fd77fc83f734a96362384ed8` — 13 files, +3,056 / −27 |
| Documentation commit | `ed71b1a61f4b24cc63d7a71549a82a4f4da9731b` — 14 files, +1,303 / −40: the contracts, coverage matrix, plan, registers, this report and `tools/measure-m1-4-4-mark-mutations.mjs` |
| Carried-forward CI | run `47627556569`, conclusion success, head `62936f9f4ad6da032a348e6864877d7fda20a732` (the accepted WE-M1.4.3-R1 evidence) |
| This checkpoint's CI run | run `47698766658` (run number 54) of `WE-M toolchain verification` (`.github/workflows/we-m1-toolchain.yml`), event `push`, head `ed71b1a61f4b24cc63d7a71549a82a4f4da9731b`, **conclusion success**, completed 2026-12-06T20:39:51Z on `ubuntu-24.04`. Engine job `146237725454`: every substantive step success — checkout, Node toolchain pin, `npm ci`, strict TypeScript type check, engine build with Blazor asset publication, upstream fixture provenance, Vitest unit tests, Chromium install, Playwright browser smoke tests, live Blazor host browser interop test; the conditional `Upload browser failure diagnostics` step is `skipped` because no step failed. Host job `146238164257`: every step success — engine bundle published into the Blazor asset root, .NET toolchain report, restore, build, publish with the generated engine asset verified present in the publish output, and the .NET test step (xUnit, bUnit, Blazor JS interop). The single push `1614fa8..ed71b1a` carried the entry-correction, implementation and documentation commits together, so this one run verifies all three. |
| CI-evidence commit | this row set and the migration-log CI bullet are recorded by the follow-up documentation-only commit, mirroring `1614fa886e96082976f8215fa8d57c883b3c75d6` for WE-M1.4.3-R1; that commit's own run is not recorded here |

## 11. Exit gate

| # | Condition | Disposition |
|---|---|---|
| 1 | Structural nested-mark accounting entry correction passes | ✅ `a131166`, 16 tests; measured 10 vs 11 node requirement |
| 2 | Both mark commands satisfy their authorized scope | ✅ §4.1–§4.3 against the published matrix; 136 tests |
| 3 | Logical text content and position offsets are preserved | ✅ identity-coordinate mapping, 0 inserted code points, 0 address corrections |
| 4 | Protected-content and warning-safety policies are enforced | ✅ accepted CP0 predicates reused; protection suite; zero-length and warning preservation |
| 5 | Local normalization is correct and bounded | ✅ created/reconstructed runs only, full-record equivalence, barriers, charged neighbours |
| 6 | Complete resource accounting is established | ✅ §9 of the plan; every allowance charged before the allocation it bounds; measured charges |
| 7 | Snapshot ownership and failure atomicity remain intact | ✅ origin snapshot identity on no-change, owned result snapshot on change, byte-identical origin after success and refusal, nothing published on refusal |
| 8 | All required verification passes | ✅ §6 table, plus Linux CI run `47698766658` conclusion success for the pushed head |
| 9 | Documentation accurately describes the implemented guarantees | ✅ `WE-M1.4.4-MarkMutationPlan.md`, `WE-M1.4-CommandCoverage.md` §14, `WE-M1.4-TransactionContract.md` §17, `WE-M1.4-PositionMappingContract.md` §17, `ADR-011` amendments, `ENGINE_API.md` 1.13, `WE-M1.4.3-R1-Completion.md` §11, `WE-M1.4-Performance-Baseline.md` §17, `ROADMAP.md` 1.10, `WE-SECURITY-REGISTER.md` 1.17, `WE-TECHNICAL-DEBT.md` 1.18, `migration-log-v2.md` |

**Disposition after WE-M1.4.4-R1:** conditions 1, 3, 4, 7 and 9 hold as recorded. Conditions 2, 5, 6 and 8 were re-opened by the
R1 directive — the 25-kind coverage in condition 2 was too permissive (F03), the node prediction in condition 6 priced a pre-normalization
bound (F04), planning work and temporary allocation were not bounded before the final allowance check (F02), local slice coordinates
could go negative across runs (F01), and the normalization materialization and the performance attribution behind condition 8 were
inaccurate (F05). All five are closed in `WE-M1.4.4-R1-Completion.md`, which is the report to review for this checkpoint's guarantees.

**Recommendation for architectural review:** submit WE-M1.4.4 for acceptance against the nine exit-gate conditions. Priority
order for the reviewer: (1) whether the entry correction satisfies WE-M1.4.3-R1's closure condition without reopening the
structural milestone; (2) whether whole-record replacement plus kind-only removal is the right reading of the mark semantics
given that supplied and defaulted attributes are indistinguishable (ambiguity 1); (3) whether partial marking — rather than
refusal — is the right policy for atomic and opaque occurrences inside a selection (ambiguity 2); (4) whether the unrepairable
protected run is acceptable as a permanent consequence or should be scheduled as its own corrective item (ambiguity 3); (5)
whether the `applySteps` `mark` case is an acceptable change to the accepted mapping layer. WE-M1.4.5 remains **not authorized**
pending that acceptance.
