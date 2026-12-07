# WE-M1.4.4-R1 — Mark Mutation Corrective Hardening: Completion Report

**Directive revision:** WE-M1.4.4-R1 — Mark Mutation Corrective Hardening, revision 1.0, **authorized for implementation**.
**Date:** 2026-12-08
**Status:** **implementation complete, submitted for architectural review.** WE-M1.4.4 is **not** described as finally
accepted; it remains under architectural review together with this corrective revision.
**Scope:** F01–F05 only. The accepted transaction architecture, the canonical DJSON model as the only authoritative
representation, the full working-copy architecture, the coordinate-identity mapping and the eight inherited allowances are
**not redesigned**. WE-M1.4.5 was not started.
**Implementation under review:** `a31fd7c768aa6592fd77fc83f734a96362384ed8` (WE-M1.4.4).
**This patch's implementation commit:** `96c769c3844e4148ee6a6c1ba2cf932fa56b1247` (8 files, +2,140 / −226).
**Documentation commit:** `ae4b9db0570d6975c97358b23bddf32e5b8e1851` (13 files, +828 / −56).
**Repository baseline:** `6683dbc5311bc77028d3d567fb0bdb5c0e8d910a` (WE-M1.4.4 documentation and CI-evidence head).
**Pinned upstream contract:** `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (unchanged).
**CI evidence:** run `47762206593`, conclusion **success** (see §9.1).

---

## 1. Formal closure of WE-M1.4.3-R1

WE-M1.4.3-R1 is **formally accepted and closed** by this revision. Its closure condition — the mandatory nested mark-value
accounting entry correction — is satisfied by commit `a131166a93d02cf8298dd2e0721b5080388ca134`, which replaced the
structural split prediction's `1 + content[straddle].marks.length` with a `countShapeNodes` measurement of the whole
straddled subtree, and by the permanent suite `tests/m14-4-entry-nested-mark-nodes.test.ts` (16 tests). The architect
independently verified Linux CI run `47698766658`, conclusion **success**, for documentation head
`ed71b1a61f4b24cc63d7a71549a82a4f4da9731b`. No further standalone structural corrective milestone exists, and the
entry-correction regression suite is retained unchanged by this revision (it passes as 16 tests in §6).

---

## 2. Approved architectural decisions

| ID | Decision | Implementation |
|---|---|---|
| **AD-M01** | **Mark replacement.** `setMarks` performs **whole-record replacement**: where a run already carries the requested kind, that single record is replaced by the record the request describes; where it does not, the record is appended in request order. `clearMarks` performs **kind-only removal** — a removal request is operative only through its kind, so a payload attribute on a removal request is ignored rather than required. Unrelated marks are preserved verbatim in their own order. There is **no attribute-level merge and no toggle semantics**: `setMarks` never removes, `clearMarks` never sets. | `markMutation.ts` `markFromRequest` (a request describes one complete record, built from the request and never merged with the existing record) and `applyMarkOperation` (whole-record replace / kind-only remove). TD-56 retained. |
| **AD-M02** | **Non-text occurrences.** Atomic, opaque and other non-text occurrences inside a formatting selection are left **untouched**; formatting is applied only to supported ordinary text. A selection covering only non-text occurrences may commit as **no-change**. Success therefore does **not** imply that every selected occurrence was formatted. Protected **text** that would require modification is never silently skipped: such an operation refuses **atomically**. | The window walk applies to `type: 'text'` runs only; every other occurrence is preserved verbatim and charged as inspected. `markCommandProtectedRun` refuses rather than skips. TD-59 retained. |
| **AD-M03** | **Protected-content repair.** Existing warning-bearing and unsupported semantic content gets **conservative refusal** — ordinary formatting commands are **not document-repair operations**. Explicit repair operations remain deferred. | `resultingSetFault` (a resulting mark set that would carry a canonical error, a new or worsened warning, an unknown/extension payload, or a changed zero-length-run count refuses `transaction.resultInvalid` before any result structure exists). TD-57 retained. |
| **AD-M04** | **Mutation authorization.** Canonical **recognition does not establish mutation authorization**. An explicit formatting coverage list is authorized (F03 §5 below); deferred known kinds keep their existing meaning and are not given invented semantics. | `AUTHORIZED_MARK_TYPES`, `DEFERRED_MARK_TYPES` and `REVISION_FAMILY_MARK_TYPES` in `markMutation.ts`, replacing the use of `KNOWN_MARK_TYPES` as the mutation policy. TD-58 retained and reworded. |

---

## 3. F01 — Valid local slice coordinates (High)

**Defect.** The WE-M1.4.4 partition arithmetic derived the tail of a selected run from the **unclamped** selection range end
(`endOffset - runStart - selectedLength`). For a run lying wholly inside a multi-run selection that expression is negative
(the selection ends 2 code points before the run's own end), and the code relied on the out-of-range behaviour of the
code-point slicer to turn the negative length into an empty slice. The before/after lengths were therefore not coordinates
of the run they indexed.

**Correction.** One shared internal partition calculation, `partitionWindowRun(spanStart, spanEnd, startOffset, endOffset)`
(`markMutation.ts:562`), is used by **planning, node prediction and execution**. It clamps both selection coordinates into the
run's own span *before* subtracting, so every produced local offset is a coordinate of that run:

```ts
const selectionStart = Math.max(startOffset, spanStart);
const selectionEnd   = Math.min(endOffset,   spanEnd);
const before   = selectionStart - spanStart;
const selected = selectionEnd - selectionStart;
const after    = spanEnd - selectionEnd;
```

**Invariants, each proved by a permanent test** (`tests/m14-4-r1-partition.test.ts`, 15 tests):

| Invariant | Evidence |
|---|---|
| All local offsets nonnegative | `expect(before).toBeGreaterThanOrEqual(0)` and the same for `selected`/`after`, over every run of every fixture document in the suite |
| All local offsets within the source run's logical length | `before + selected + after === spanEnd - spanStart`, with `selected > 0` for every window run |
| Produced slice lengths sum to the original run length | asserted per run, and the resulting run count is `1 + (before > 0) + (after > 0)` — the same formula the planner charges (`producedRunCount`, `markMutation.ts:574`) |
| Concatenated produced text is exactly the original text | `expect(beforeText + selectedText + afterText).toBe(originalText)` for every run, including astral, combining and ZWJ sequences |
| No Unicode normalization | the same equality is asserted over `é` (composed), a combining `e`+U+0304 sequence and a ZWJ family sequence, where the concatenation must be byte-identical to the source |
| No new zero-length runs | a run whose selection covers it entirely produces **one** run; the suite asserts the resulting container's zero-length run count is unchanged |
| No dependence on out-of-range helper behaviour | the boundary cases (selection beginning before the run, ending after it, covering it entirely) are measured directly against the partition helper rather than inferred from a transaction |

**Regression cases:** selection spanning three runs and spanning five runs; the first, an interior and the last selected run
individually; selection beginning before an individual run and ending after it; entire-run selection; astral characters
(emoji and supplementary-plane letters, where UTF-16 offsets and code-point offsets differ); combining sequences and ZWJ
sequences; forward and backward selections; both `setMarks` and `clearMarks`; exact logical-text preservation and the
identity-coordinate mapping over every case.

---

## 4. F02 — Bounded mark planning (High)

**Defect.** WE-M1.4.4 materialized a replacement-plan entry and a resulting mark collection for **every** run in the affected
window, and only afterwards compared the window's size against the effective affected-occurrence allowance. A large selection
under a small allowance therefore allocated the oversized temporary structure it was supposed to refuse to allocate — the
refusal was correct but arrived after the work, which is exactly the pattern CP02 exists to prevent.

**Correction — planning order** (`planMarkMutation`, `markMutation.ts:682`):

1. **Boundaries by bounded search.** The window is located with two binary searches over the container's accepted
   prefix index (`firstSpanEndingAfter`, `firstSpanStartingAtOrAfter`), so boundary location is `O(log n)` in the container's
   run count rather than a scan of the whole container. A crossing guard clamps the tail boundary to the head boundary so
   the window is never negative.
2. **Lower bound before allocation.** The affected-window lower bound (origin occurrences + minimum produced runs) is
   compared against the effective allowance **before any plan entry exists**.
3. **Incremental charging.** The window walk charges one unit per origin occurrence inspected, per reconstructed run
   planned, and per normalization neighbour inspected, in the order the work would happen.
4. **Immediate stop.** As soon as the running total exceeds the allowance the walk returns a refusal — no further run is
   inspected and no further entry is created. Because every charge is one unit, a refusal reports exactly
   `allowance + 1` affected occurrences, which makes the boundary tests exact rather than approximate.
5. **Normalization candidates charged before their work.** The neighbour inspection that normalization would perform is
   charged during planning (`normalization candidates`), not during the normalization pass.
6. **Temporary allocation bounded too.** Planning materializes only metadata-only `PredictedRun` records; the mark collections
   themselves are materialized once, in execution, and are charged there. The work counters below are the evidence.
7. **Determinism preserved.** The binary searches select the first matching index; the walk is left-to-right; the same input
   produces the same plan and the same refusal figure.
8. **The accepted full working-copy architecture is unchanged** — no second editable model, no new public allowance.

**Bounded-work instrumentation** (the measurement tool's M06 section, `tools/measure-m1-4-4-mark-mutations.mjs`). The
engine reports, per refused transaction, the number of origin occurrences inspected, replacement-plan entries created,
planned reconstructed runs, mark-set materialization evidence and normalization candidates:

| Case | Allowance | Inspected | Entries | Planned runs | Collections | Candidates |
|---|---|---|---|---|---|---|
| Two runs at the end of a 600-run container | 5 | **2** | 2 | 2 | 2 | 1 |
| Twelve interior runs of a 600-run container | 26 | **12** | 12 | 12 | 12 | 2 |
| Whole 600-run container | 1,200 | **600** | 599 | 600 | 600 | 0 |

The first row is the decisive one: under an allowance of 5 the engine inspects **2** occurrences out of 600 and stops. The
work is a function of the allowance, not of the container.

**Required tests** (`tests/m14-4-r1-planning.test.ts`, 12 tests): exact affected-occurrence allowance (commits); one below
the required allowance (refuses, and the refusal figure is exactly `allowance + 1`); a very large selection under a small
allowance (refusal reported after 2 inspected occurrences, proving the stop is early); a small selection near the end of a
large container (commits, and the charge is the window's size, not the container's); many requested marks (14 authorized
kinds in one request); many existing marks (a run already carrying 12 marks); mixed changed and unchanged runs; protected-
content refusal; no-change operations (both commands, `commandsApplied: 0`, origin identity); **no result allocation on
predictable preflight refusal** — proved by asserting that the same allowance, applied as transaction settings, refuses the
command *and* refuses an unrelated snapshot-creating operation, so the refusal cannot have produced a result snapshot; and
failure atomicity (byte-identical origin, no mapping, no published result).

Timing measurements alone are explicitly **not** treated as evidence of bounded work; the counters above are the evidence.

---

## 5. F03 — Positive mark mutation authorization (Medium)

**Defect.** WE-M1.4.4 used the complete pinned `KNOWN_MARK_TYPES` collection (25 kinds) as the mutation-authorization
policy. Canonical recognition was being read as mutation authorization, which silently authorized mark families whose
partitioning, merging and contextual semantics had never been reviewed — in particular the revision family
(`comment`, `insertion`, `deletion`, `formatChange`).

**Correction — a distinct explicit vocabulary** (`markMutation.ts:189–197`):

| Authorization | Kinds |
|---|---|
| **Authorized (14)** | `bold`, `italic`, `underline`, `strike`, `subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link`, `style` |
| **Deferred known (11)** | `font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`, `deletion`, `formatChange` |
| **Refused** | `ext:` extension kinds and unknown names (unchanged: `transaction.markInvalid`) |

Both `setMarks` and `clearMarks` refuse a request naming a deferred kind with `transaction.markInvalid` and the
`transaction.markInvalid` diagnostic *"…is recognized by the pinned canonical model but is not an authorized mark kind for
this command"* — the refusal happens in request proof, **before** any protection or partition logic runs. Existing documents
carrying deferred kinds remain readable (the canonical reader is untouched), and their records are preserved during unrelated
operations where semantic preservation is established.

**Revision-family review (the reason for deferral).** A revision-family mark is attached to text whose meaning depends on
adjacency: splitting such a run into before/selected/after parts, or merging it with an equivalent neighbour, changes which
text the revision covers. Safety could not be established, so the family is handled in two ways: it is **not mutable**
(requests naming it refuse), and a run **carrying** it is added to the mark command's merge/partition barrier
(`carriesRevisionFamilyMark` → `markCommandProtectedRun`), so an unrelated formatting command cannot partition or merge that
run either. This is conservative protection, which the directive authorizes.

**Documented asymmetry (not silently expanded).** The accepted `protectedTextRun` predicate used by text and structural
commands treats any run carrying a `KNOWN_MARK_TYPES` kind as protected, so `font` and `language` runs are already protected
against text and structural mutation; the mark commands add only the revision-family barrier on top. Widening the shared
predicate was **not** performed — it would change accepted text/structural behaviour without architectural justification, so
the affected behaviour is documented here instead (TD-61).

Existing applicable rules are retained: per-kind payload validation (the pinned well-formedness rules for `color`,
`highlight`, `style`, `link`, `underline`, `strike`), registry reference validation, and warning-safety (`resultingSetFault`).

**Required tests** (`tests/m14-4-r1-authorization.test.ts`, 48 tests): every one of the 14 authorized kinds applied by
`setMarks` and removed by `clearMarks`; every one of the 11 deferred kinds refused by **both** commands with the mark-request
code and nothing published; existing deferred marks preserved across an unrelated authorized operation (a `font`-bearing run
keeps its `font` record verbatim when the same selection is set `bold`); revision-family content protection (a `comment`-
bearing run is neither partitioned nor merged by an authorized command, and a command that would partition it refuses);
unknown and extension content (never propagated, never discarded); supported nested mark values (`ColorValue`, `StyleValue`,
`LinkValue` carried as complete records); registry reference preservation (`style` references survive set/clear); warning
safety (a run already carrying a `color`+`highlight` conflict pair is protected, not repaired); failure atomicity.

---

## 6. F04 — Node prediction and normalization contract (Medium)

**Defect.** The WE-M1.4.4 prediction counted the reconstructed runs **before** local normalization, so it reported the
pre-normalization materialization bound as if it were the final result-node count. Normalization can only *reduce* the
final count, so the figure was a conservative upper bound that could refuse a document whose normalized result the inherited
canonical model allowance would have accepted.

**Correction — the prediction is exact over the final canonical result region.** The predicted figure is now computed
**after** the normalization window and merge groups are known:

```
predicted = originShape.modelNodes − originRegionNodes + resultRegionNodes
```

* `originRegionNodes` is measured over the container's **actual** runs in the affected window (head, interior, tail) using
  the accepted `countShapeNodes` helper — never over a conceptual result region.
* `resultRegionNodes` is measured over the **post-normalization** runs: the runs that will exist after `normalizationWindow`
  and `normalizationGroups` have folded the equivalent ones, again with `countShapeNodes`.
* The counting limits are the model limits with `maxNodes` raised to the node ceiling (`countingLimitsOf`), because
  `countShapeNodes` self-truncates at its own `maxNodes` and preflight counting must not truncate. **No divergent counting
  definition was created** — the same helper the canonical gate uses.

The refusal wording states the basis, and the tests assert it: *"the mark command is predicted to require N model nodes
after local normalization, more than the M the result model may hold … and the final canonical gate would have refused the
same result."*

**Three quantities are now distinguished explicitly:**

| Quantity | Bound | Where |
|---|---|---|
| Pre-normalization materialization bound | `maxAffectedOccurrences` — planned reconstructed runs and inspected origin occurrences | planning walk |
| Normalized canonical result-node count | the exact post-normalization `predicted` figure | prediction block |
| Effective inherited canonical model allowance | `resultModelLimitsOf(inherited, limits).maxNodes`, i.e. the inherited `maxNodes` narrowed by the transaction's `maxResultNodes` | the comparison, and again as the final gate |

`maxResultNodes` is **not redefined**: it remains the transaction allowance that narrows the inherited model allowance
(`execution.ts:318`), and the same narrowed limits are reused as the final canonical gate.

**Measured consequence.** For the 200-run partial-formatting selection the smallest applying `maxResultNodes` is now
**81**, where WE-M1.4.4 recorded **336** — a 255-node overestimate, because adjacent runs with equivalent metadata fold
into one. The affected-occurrence charge is unchanged at **259**, which is the correct home for that cost.

**Accepted conservative limitation (recorded as TD-62).** The prediction prices *nodes*, not the length of a run that
normalization merges. A merged run longer than `maxTextRunCodePoints` is therefore not refused by prediction; the final
canonical validator (which does enforce that limit) is the backstop. This is a documented conservative gap in the
*pre-normalization* bound, not a claim that final validation would accept the result, and it does not widen any inherited
constraint.

**Required tests** (`tests/m14-4-r1-nodes-normalization.test.ts`, 12 tests): reconstruction without normalization (the
prediction equals the gate's figure exactly); reconstruction followed by equivalent-run normalization (the prediction is the
**normalized** figure, and the pre-normalization figure is strictly larger — the difference is pinned); nested `ColorValue`
records counted; partial-run formatting; multiple existing marks; the exact inherited model allowance (at the allowance it
commits, one above it refuses); payload-node accounting through the transaction's `maxResultNodes` (with `tryOwn()` proving
the same allowance is enforced at snapshot creation, so the refusal cannot be an artefact of the command); the conservative
refusal wording; and the final canonical validation backstop.

---

## 7. F05 — Normalization materialization and performance claims (Medium)

**Defect.** The normalization window was bounded, but the accepted pairwise fold (`mergeTextRuns`) constructed intermediate
run records and **repeatedly concatenated text**: folding a chain of *n* equivalent runs re-materialized the accumulated
text at each step, so string materialization over a chain was quadratic in the chain's total length. The performance
documentation implied the opposite, and attributed the difference between total transaction latency and isolated working-copy
acquisition to acquisition alone.

**Correction.** The shared normalization path now **collects each merge group's text fragments and materializes the merged
run once** (`normalizeLocalRuns`, `textMutation.ts:356`; `normalizationWindow` and `normalizationGroups` are the exported
window/group facilities). Both the text-mutation path (`textMutation.ts`) and the mark-mutation path (`markMutation.ts:1233`)
call it. The pairwise fold `mergeTextRuns` became dead code once both paths switched to it and was **removed** — the
correction is therefore not merely a documentation change.

Preserved and re-proved: complete metadata equivalence (the full record deep-equal including every mark subtree); the existing
normalization window bounds; protected-content barriers; atomic and opaque barriers; zero-length barriers; unrelated pre-
existing run boundaries; existing affected-occurrence accounting; deterministic canonical output. No global normalization
was introduced.

**Materialization evidence** (M07 of the measurement tool):

| Chain | Runs before → after | Text preserved | Charge before → after |
|---|---|---|---|
| 600 equivalent runs, one marked | 601 → **599** | exact (`textPreserved: true`) | 2,182 → 2,182 units |
| 200 runs with alternating distinct metadata | 200 → **200** | exact | 690 → 690 units |

The second row is the important control: with no equivalent neighbours, nothing merges, so the pass cannot be assumed to
collapse every chain. The chain timing (3.4083 ms/op total transaction vs 1.2453 ms/op isolated working-copy acquisition) is
reported **with an explicit disclaimer that it is not a phase decomposition** — see §9.

**Documentation corrections.** The performance report no longer attributes the latency difference to working-copy acquisition
alone (the difference also includes planning, execution, normalization, mapping construction and the final canonical gate), and
no claim of linear or quadratic string-materialization performance is made from synthetic timing: the quadratic behaviour is
reported as a **structural property of the superseded pairwise fold** (re-materialization at each fold step), and the fix is
evidenced by the single-materialization code path and the run-count/text-preservation rows above, not by a curve fit.

---

## 8. Test coverage

| Suite | Tests |
|---|---|
| `tests/m14-4-r1-partition.test.ts` | 15 (F01) |
| `tests/m14-4-r1-authorization.test.ts` | 48 (F03) |
| `tests/m14-4-r1-planning.test.ts` | 12 (F02) |
| `tests/m14-4-r1-nodes-normalization.test.ts` | 12 (F04, F05) |
| **new** | **87** |

**Inherited suites are preserved unchanged** except for **one individually documented assertion correction**:

* `tests/m14-4-mark-formatting.test.ts` — the test *"every bare kind the pinned draft writes as a name is accepted without
  a payload"* previously proved that all 19 bare kinds (including `font`, `language`, `comment`, `insertion`, …) are applied
  by `setMarks`. That assertion encoded the F03 defect, so it is split: the 8 authorized bare kinds are still applied
  unchanged, and the 11 deferred kinds now refuse **both** commands with `transaction.markInvalid` and nothing published.
  Architectural justification: AD-M04. The reader-side half of the original claim (those kinds are recognized, and a document
  carrying them stays readable) is now proved by the deferred-content tests in the authorization suite, so no coverage is
  weakened.

Counts: **1,800 TypeScript tests across 84 files** (1,713 across 80 at the baseline, plus 87 new across 4 new files) and
**122 .NET tests**. The accepted structural entry-correction suite (16 tests) and all exact inherited model, wire and
diagnostic constraints pass unchanged.

---

## 9. Verification

| Step | Command | Result |
|---|---|---|
| Strict TypeScript | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript suite | `vitest run` | **1,800 passed / 84 files**, exit 0 |
| Upstream fixtures | `npm run fixtures:verify` | 53 fixtures, **19 accept / 34 refuse**, provenance verified |
| Canonical byte stability | fixture + suite assertions | canonical output identical on re-serialization |
| Production build | `npm run build` | `index.mjs` **367,650 bytes**, SHA-256 `f078e0ddb3627b965d3e78329aa6f8a675b34803a0512a42a5d2200b320b07b5` |
| Playwright | `npm run test:e2e` | 2 passed |
| Live Blazor interop | `npm run test:blazor` | 2 passed |
| .NET | `dotnet restore` / `build` / `publish -o dist-verification` / `test WebEditor.slnx` | **122 passed**, published asset hash matches the build output |
| Targeted measurements | `node tools/measure-m1-4-4-mark-mutations.mjs` | exit 0 against the published bundle (M01–M07, §10) |
| Linux CI | `WE-M toolchain verification` for the pushed head | run `47762206593`, **conclusion success** (details in §9.1) |

Node `v26.14.0`. The bundle grew from 364,772 bytes (WE-M1.4.4) to **367,650 bytes** (+2,878 bytes) for the authorization
vocabulary, the bounded planning instrumentation and the single-materialization normalization path. Removing the dead `mergeTextRuns`
path did not change the bundle at all, which is independent evidence that it was already unreachable from the entry graph.

### 9.1 Commit and CI evidence

| Item | Value |
|---|---|
| Implementation commit | `96c769c3844e4148ee6a6c1ba2cf932fa56b1247` — 8 files, +2,140 / −226: `markMutation.ts`, `textMutation.ts`, the four new R1 suites, the corrected bare-kind sweep in `m14-4-mark-formatting.test.ts`, and the measurement tool |
| Documentation commit | `ae4b9db0570d6975c97358b23bddf32e5b8e1851` — 13 files, +828 / −56: this report, `WE-M1.4.4-MarkMutationPlan.md`, `WE-M1.4-CommandCoverage.md`, `WE-M1.4-TransactionContract.md`, `WE-M1.4-PositionMappingContract.md`, `ADR-011`, `ENGINE_API.md`, `WE-SECURITY-REGISTER.md`, `WE-TECHNICAL-DEBT.md`, `WE-M1.4-Performance-Baseline.md` §18, `WE-M1.4.4-Completion.md`, `ROADMAP.md` and `migration-log-v2.md` |
| Push | `6683dbc5311bc77028d3d567fb0bdb5c0e8d910a..ae4b9db0570d6975c97358b23bddf32e5b8e1851` on `master` — the implementation and documentation commits travelled together, so one run verifies both |
| Carried-forward CI | run `47698766658`, conclusion **success**, head `ed71b1a61f4b24cc63d7a71549a82a4f4da9731b` (the WE-M1.4.4 documentation head this patch builds on, independently verified by the architect) |
| This patch's CI run | run `47762206593` (run number 56) of `WE-M toolchain verification` (`.github/workflows/we-m1-toolchain.yml`), event `push`, head `ae4b9db0570d6975c97358b23bddf32e5b8e1851`, **conclusion success**, started 2026-12-07T06:14:24Z and completed 2026-12-07T06:17:16Z, both jobs on `ubuntu-24.04`. Engine job `146439066217`: every substantive step success — checkout, Node toolchain pin, `npm ci`, strict TypeScript type check, engine build with Blazor asset publication, upstream fixture provenance, Vitest unit tests, Chromium install, Playwright browser smoke tests, live Blazor host browser interop test; the conditional `Upload browser failure diagnostics` step is `skipped` because no step failed. Host job `146439639359`: every step success — engine bundle published into the Blazor asset root, .NET toolchain report, restore, build, publish with the generated engine asset verified present in the publish output, and the .NET test step (xUnit, bUnit, Blazor JS interop) |
| CI-evidence commit | this row and the migration-log CI bullet are recorded by a follow-up documentation-only commit, mirroring `1614fa886e96082976f8215fa8d57c883b3c75d6` for WE-M1.4.3-R1 and `6683dbc5311bc77028d3d567fb0bdb5c0e8d910a` for WE-M1.4.4; that follow-up commit's own run is not recorded here |

---

## 10. Measurements

All rows are from `tools/measure-m1-4-4-mark-mutations.mjs` against the published 367,650-byte bundle. **Total transaction
latency** and **isolated working-copy acquisition** are reported as separate columns; they are **not** a phase decomposition
(see §11.3).

| Case | Total (ms/op) | Acquisition (ms/op) | Charge |
|---|---|---|---|
| Small document, whole-run `setMarks` | 0.2794 | 0.0810 | 4 affected / 10 result nodes |
| Long single run, partial partition | 0.1955 | 0.0702 | 4 affected / 10 result nodes |
| 1,200-run container, whole-container selection | 5.4960 | 2.3471 | 2,400 affected / 6,000 result nodes |
| 200-run partial formatting | 0.9878 | 0.4172 | 259 affected / **81** result nodes |
| Nested mark value (`color` + `ColorValue`) | 0.1272 | 0.0348 | 4 affected / 11 result nodes |
| 600-run equivalent chain, `setMarks` (no-change) | 1.3015 | 1.2251 | 0 applied |
| 600-run equivalent chain, `clearMarks` | 3.2108 | 1.2251 | applied |

Budget refusals (smallest applying allowance, measured by bisection): bare mark over one run **4** affected / **10** result
nodes; `color` and `highlight` with a nested `ColorValue` **4** / **11**; whole-run colour **2** / **10**; long-run partition
**4** / **10**; many-run selection **259** affected / **81** result nodes.

**Corrected measurement.** The WE-M1.4.4 tool's **bounded normalization chain** row (container `pN`) used selection offsets 600–602,
which land on an unmarked run of its generated document: that row marked previously unmarked runs and its `clearMarks` answered
`no-change`, so neither column exercised the equivalent-run merge it was meant to price. The offsets are now derived from the run
generator (`startOffsetOf`, giving 1090–1092 for the 301st run), which is why `setMarks` now reports `no-change` (the mark is already
present) while `clearMarks` does the merge. The 200-run partial-formatting row is a different shape and was always valid; its
result-node figure is what changed under F04 (336 → 81). Figures in the table above are from one run of the tool; a second run of
the same 367,650-byte bundle is recorded in `milestones/WE-M1.4-Performance-Baseline.md` §18.1, where the same shapes differ by a few
percent (for example the chain `clearMarks` at 3.0081 against 3.2108 ms/op here), which is run-to-run variation on this machine and
nothing more.

---

## 11. Ambiguities reported, limitations retained, and what is **not** claimed

1. **`maxTextRunCodePoints` is not priced by prediction** (TD-62). A normalization merge that produces a run longer than the
   inherited limit is refused by the final canonical gate, not by prediction. Reported rather than papered over with a
   length-based estimate that would duplicate the validator's rule.
2. **Planning instrumentation counts mark-set materialization evidence**, not allocated arrays: planning materializes
   metadata-only plan entries, and the mark arrays themselves are built once in execution and charged there. The counters
   distinguish the two so the evidence is not overstated.
3. **The revision-family barrier is mark-command-local** (TD-61). Text and structural commands keep the accepted
   `protectedTextRun` predicate. Widening it would change accepted behaviour and was not authorized by this revision.
4. **Deferred kinds remain readable but not mutable** (TD-58, reworded). An existing `font`/`language`/revision-family mark
   is preserved by unrelated operations where semantic preservation is established; it cannot be set or cleared.
5. **No claim of a phase decomposition.** The acquisition column is one measured phase; the difference between the total and
   that column includes planning, execution, normalization, mapping construction and the final canonical gate, and is
   reported as such rather than attributed to any single phase.
6. **No claim of linear string materialization from timing.** The quadratic property attributed to the superseded pairwise
   fold is a structural reading of that code path; the correction is evidenced by the single-materialization path and the
   run-count/text-preservation rows.
7. **Planning work figures are not a public surface** (TD-63). The work counters appear in the refusal reason's prose and in
   the measurement tool only; a successful transaction reports no planning-work figures, and no public work-report API was
   authorized by this revision. The bounded-work evidence therefore comes from the refusal figures and the measurement tool.
8. **Retained deferred work:** TD-42 (full working-copy elision), TD-52 (compact structural mapping), TD-55, TD-56, TD-57,
   TD-58, TD-59, TD-60, plus the new TD-61, TD-62 and TD-63.
9. **WE-M1.4.5 remains not authorized.** Neither WE-M1.4.4 nor WE-M1.4.4-R1 is described as finally accepted.

---

## 12. Exit gate

| Gate | Evidence |
|---|---|
| 1. All local partition coordinates valid | F01 §3: clamped shared partition calculation, 15 invariant tests including negative-tail reproduction |
| 2. Logical text preservation established | concatenation equality per run, astral/combining/ZWJ cases, `textPreserved: true` in M07 |
| 3. Planning work and temporary allocation demonstrably bounded | F02 §4: binary-search boundaries, lower bound before allocation, work counters (2 of 600 inspected under allowance 5) |
| 4. Explicit mark mutation authorization enforced | F03 §5: 14 authorized / 11 deferred / extension+unknown refused, 48 tests, both commands |
| 5. Protected-content and warning-safety guarantees intact | AD-M02/AD-M03, revision-family barrier, conflict-pair protection, 48 + 12 tests |
| 6. Node prediction and normalization contracts accurate | F04 §6: exact post-normalization prediction (336 → 81), three quantities distinguished, TD-62 documented |
| 7. Coordinate-identity mapping remains correct | identity-coordinate mapping asserted over every F01 case; no-change returns origin identity |
| 8. All required verification passes | §9: tsc clean, 1,800/84, 122 .NET, 53 fixtures 19/34 with provenance, build+publish hash, Playwright, Blazor, measurements, plus Linux CI run `47762206593` conclusion **success** for the pushed head |
| 9. Documentation accurate | 13 documents updated; the six "all 25 pinned kinds" claims corrected; performance attribution corrected |
