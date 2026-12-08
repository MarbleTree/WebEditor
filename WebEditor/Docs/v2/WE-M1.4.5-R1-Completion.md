# WE-M1.4.5-R1 — Mapping composition and transaction safety hardening: completion report

Revision: 1.2 | Date: 2026-12-08 | Scope: WebEditor v2 engine, `src/transactions`

Authority: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.
Repository baseline: `3ee5ed2adb7ce3050f796c47f03f104c7e288fa8` (WE-M1.4.5 documentation and CI evidence).
Implementation under review: `e729f53a63f18827cbb5b5113734d5d028991cde`.
Pre-implementation plan: `WE-M1.4.5-R1-MappingPlan.md` (written before the code, as the directive requires).

Closure patch (revision 1.1, §14): baseline `9aef9c4eb0bcd1190b2690beded9afa65b9b096c`, implementation commit
`01a19469c028a114032b5cf75158c3294439e34d`, same pinned upstream. The closure patch is **C01–C03 only**; it changes
no architectural decision and adds no command, handle, or public record shape.

Revision 1.2 (§15) records two post-closure amendments made under the WE-M1.4.6 CP0 checkpoint: the architect-verified
Linux CI evidence for the closure and baseline heads, and the **CP0-A** correction to the intermediate counting ceiling
that §14.3 A previously reported as an inconclusive corner. Neither amendment changes an architectural decision.

This report describes **WE-M1.4.5-R1**, the corrective hardening of the already-approved WE-M1.4.5 architecture. It
implements findings **F01–F05** and changes no architectural decision: one private canonical working model,
transaction-local derived working views, origin-coordinate command ownership, supplied-order execution, atomic
final publication, no intermediate public snapshots, actual-transformation mapping, and the accepted no-change and
content-restoring semantics all remain exactly as approved.

**WE-M1.4.5 is not described here as finally accepted.** WE-M1.4.5-R1 is *ready for architectural review* against
§12 below; WE-M1.4.6 remains **unauthorized** pending that acceptance.

---

## 1. Formal closure of WE-M1.4.4-R1

WE-M1.4.4-R1 is **formally accepted and closed**. The architect accepted F01–F05 in their core implementation and
architecture, accepted the mandatory entry corrections **C01** (shared revision-family protection) and **C02**
(documentation reconciliation) on the implementation record and reported verification, and independently verified
Linux CI run **`47862815377`** (conclusion **success**) for documentation head
`a86682543dbe8af5902836609a9a881ad500ac85`. No standalone WE-M1.4.4-R2 milestone exists. The carried-forward
accepted evidence for the WE-M1.4.5 baseline remains Linux CI run **`47762206593`** (conclusion **success**, head
`ae4b9db0570d6975c97358b23bddf32e5b8e1851`), which the architect independently verified.

C01 and C02 are recorded as landed in `WE-TECHNICAL-DEBT.md` §21 and in `WE-M1.4.4-R1-Completion.md`; TD-61 is
resolved by C01 and stays resolved.

---

## 2. Findings at a glance

| Finding | Priority | Root cause in one line | Correction |
|---|---|---|---|
| F01 | High | `ReplayState.rebound` was set by a stage and never cleared, so `replayThrough` suppressed the correction groups of **every later** stage | The flag is scoped to the stage that rebound the container; later stages correct normally |
| F02 | High | Publication qualified intermediate-stage paths with the origin or result snapshot identity, which the transaction never established | Ordered **stage-relative** internal replay records (`StageReplay`) plus per-address snapshot ownership decided by an occurrence ledger; `MappingStepRecord.container` becomes `SnapshotAddress \| null` |
| F03 | Medium | Net-correction membership was decided by path-key membership, which does not establish that the path ever named an **origin** occurrence | A transaction-local **occurrence ledger** tracks `originPath`, `current`, `retired` and `enumerated` per occurrence; only genuine, surviving, enumerated origins are published |
| F04 | Medium | `createWorkingView` bounded the intermediate state with `walkStructure`, a structural domain narrower than the accepted canonical model-node count | The structural walk stays as a cheap first bound, then the accepted `countShapeNodes` gate and the inherited run-length rule are applied to the actual working model |
| F05 | Medium | No-change mark commands charged zero affected occurrences; the mapping-step allowance was checked only after the primitive ran; the reported charge prose did not match the implementation | A no-change command pays for the planning work it actually did; a proved-changing command refuses an exhausted mapping-step allowance **before** materializing; the refusal text reports the **remaining** allowance |

---

## 3. F01 — Stage-local structural rebound

**Root cause.** `replayStep` sets `ReplayState.rebound` when a split or merge moves a position into another
container (a split's created tail occupies the path the next sibling held before the split, so that stage's own
correction group would otherwise shift the position twice). `replayThrough` then suppressed correction groups
while `state.rebound` was true — and because the flag was never cleared, a position rebound by command *n* kept
its corrections suppressed for commands *n+1*, *n+2*, … A position an earlier command moved into a created tail
therefore silently skipped the address shifts a later command produced.

**Correction.** `replayThrough` (`src/transactions/mapping.ts:451-476`) clears `state.rebound` at the top of each
stage iteration and captures what that stage did in a local `rebounded`. Suppression is therefore exactly
stage-local: the group anchored to the rebounding stage is skipped, every later group is applied. `replayStep`'s
split and merge cases are unchanged, so the protection against applying **one** stage's correction twice is
preserved, as are simultaneous correction-group semantics, the position/address replay distinction, affinity
semantics and caret validity. The same corrected `replayThrough` serves public mapping and subsequent-command
resolution, because both call the same function. Mappings are still never derived from a canonical diff.

**Actual implemented guarantee.** A rebound protects a position from one stage's corrections and from nothing else.
A later structural transformation may move or correct the rebound position normally, and a later text command
resolves against the corrected current-state address.

**Regression evidence.** `tests/m14-5-r1-rebound.test.ts` (**13 tests**): split B then split an earlier paragraph A
shifting B's created tail, and a subsequent text command targeting an original position now residing in that shifted
tail; split rebound followed by merge-induced address shifts; merge rebound followed by split-induced shifts and by
another merge-induced shift; multiple successive structural corrections after a rebound; a rebound followed by
text insertion, deletion and replacement; upstream and downstream affinity at split boundaries; forward, backward
and logically collapsed selections; nested paragraph containers; the final public position and selection mapping;
subsequent command execution; and failure atomicity. The directive's sharpening requirement is met by the case in
which the incorrectly mapped paragraph **would also have accepted the offset**: the assertion proves the corrected
replay targets the intended content rather than merely avoiding a refusal, and the unfixed replay would have
mutated unrelated content silently.

**Remaining limitation.** None specific to F01. The general compact-mapping limitation stays at TD-52.

---

## 4. F02 — Stage-relative mapping records and snapshot ownership (TD-64 resolved)

**Root cause.** The publication path stamped each intermediate command's container path with either the origin
snapshot identity or the final result snapshot identity. A path that is valid at an intermediate stage is not
necessarily a valid address in either published snapshot, so the record claimed an address the transaction had
never established. TD-64 recorded exactly this staleness and proposed re-qualification as later work; it is resolved
here.

**Correction — the representation, documented before implementation** (`WE-M1.4.5-R1-MappingPlan.md` §1–§3). Four
coordinate spaces are now distinct:

| Space | Owner | Where it appears |
|---|---|---|
| Origin-qualified address | The caller's origin snapshot | `MappingStepRecord.container` when the occurrence stood in the origin; `AddressCorrection.origin` |
| Stage-relative **pre**-transformation path | The engine | `StageStepRecord.container`, `StageCorrection.origin` (internal) |
| Stage-relative **post**-transformation path | The engine | `StageStepRecord.targetContainer`, `StageCorrection.result` (internal) |
| Final result-qualified address | The published result snapshot | `MappingStepRecord.targetContainer`, `AddressCorrection.result` |

`publishMapping` now takes an engine-owned, frozen `StageReplay` (`src/transactions/types.ts:253-277`,
`src/transactions/mapping.ts:287-316` supplies `legacyStage()` so a single-command mapping keeps its exact
accepted behaviour — for one stage the PRE-space *is* the origin and the POST-space *is* the result). The ordered
actual transformation records and the stage-relative coordinates needed for replay are both preserved; internal
replay data never escapes through the public API, and no transaction-local working-view token is exposed.

**Public contract amendment (documented, minimal).** `MappingStepRecord.container` is now
`SnapshotAddress | null`. A step whose container was **created and retired inside the same transaction** has no
name in either published snapshot, and publishing a plausible-but-unestablished address would be the defect F02
names. Compatibility impact: TypeScript callers that read `step.container.path` must now handle `null`; the field
was already nullable for `targetContainer`, so this is the same shape convention, and no other public record,
method, allowance or type changed. Three rejected alternatives are recorded in the plan: rewriting every internal
path into final-result coordinates (loses the stage information replay needs), publishing an unqualified path
(claims no ownership at all), and adding a public stage-address type (a new public surface the directive did not
authorize).

**Actual implemented guarantee.** Every externally exposed `SnapshotAddress` satisfies its documented snapshot
ownership: origin-qualified when the occurrence has an origin address, result-qualified when it is content this
transaction created that survives into the result, and `null` when it was created and retired inside the transaction.
Mapping ownership remains bound to the exact origin and result snapshots.

**Regression evidence.** `tests/m14-5-r1-records.test.ts` (**17 tests**, F02 and F03 together): a later command
acting on a container shifted by an earlier command; a later command acting on a split-created tail through a
legitimately mapped origin position; a split-created tail shifting again before publication; a previously moved
container later retired; a stage-relative path that does not exist in the origin; one that does not exist in the
final result; one that happens to name **unrelated** content in the origin or result (the sharpest case — the
address is well-formed and wrong); public mapping address ownership; internal mapping immutability; no working-view
token leakage; single-command compatibility; and deterministic canonical output.

**Remaining limitation.** The stage records are retained in full for the life of the mapping, so a long transaction
retains O(commands) internal stage records. That is the compact-representation limitation already registered as
**TD-52**, now extended in §23 as **TD-66**.

---

## 5. F03 — Net address-correction provenance

**Root cause.** Tracked-address composition decided whether a correction became a net origin→result entry by
**path-key membership**. A path is a location, not an occurrence: a split-created tail can occupy a path an origin
occurrence once held, and an occurrence that was enumerated and later retired by a merge can still look like a
surviving origin→result pair.

**Correction.** `execution.ts` keeps a transaction-local **occurrence ledger** (`interface Occurrence`,
`src/transactions/execution.ts:433-438`) with four facts per occurrence: `originPath` (null when the occurrence was
created by this transaction), `current` (the path in the space that exists right now — stage-relative while the
transaction runs, a result path once the snapshot is built), `retired` (a merge removed it) and `enumerated`
(some stage's correction group named it). `createdInsideTransaction` decides whether a key names a location inside
a container this transaction created, which is what stops a created occurrence from ever being published as if it
had an origin address. Publication (`src/transactions/execution.ts:1206-1220`) emits a net entry only for an
occurrence that is **enumerated, has a genuine origin address, and was not retired**, in first-encounter order.

**Actual implemented guarantee.** No newly created occurrence is published as if it had an origin address; no retired
occurrence is published as a surviving origin→result correction; the provenance of surviving original occurrences
is preserved; the accepted handling of identity corrections is preserved; corrections that are simultaneous within a
stage stay simultaneous; the actual per-stage corrections stay available to replay even when they never appear in the
net list; **all** actual correction-enumeration work is charged (the allowance is paid against occurrences visited,
not records published); and correction ordering stays deterministic. No second editable model and no authored
identity fields were introduced.

**Regression evidence.** The provenance half of `tests/m14-5-r1-records.test.ts`: a split-created tail shifted by a
later split; a split at the last origin paragraph followed by a later structural shift; an origin path reused by a
created occurrence; a previously corrected origin occurrence subsequently retired by a merge; multiple adjacent
sibling shifts; nested descendant corrections; a net identity correction; a correction group containing both created
and surviving original occurrences; the cumulative correction allowance being distinct from the net published
correction count; and exact origin and result ownership. Instrumented corroboration is R03 in
`tools/measure-m1-4-5-r1.mjs`: for three published sets, **every** published entry names the *same authored
occurrence* in both snapshots, with **0** entries naming no occurrence in one snapshot and **0** naming different
occurrences — resolved by `engine.resolveAddress` and id comparison, not by path shape.

**TD-55 re-confirmed resolved.** Ordered replay and correction composition are now established with stage-local
rebound and stage-relative records, so the WE-M1.4.3-R1 guard limitation stays resolved and its wording is updated in
the register.

---

## 6. F04 — Intermediate canonical model and materialization bounds

**Root cause.** `createWorkingView` enforced the working-copy allowance with `walkStructure`, which counts
document/section/block/inline/mark/list-item/table **structures**. The accepted canonical counting definition
counts **model nodes** — every model object, including the required `meta` record, paragraph `format`/`layout`
records, nested `ColorValue`/`LengthValue` records and registry entries. Measured on the same documents: a plain
two-paragraph fixture walks 6 structures but holds 7 model nodes; a colour partition of a plain run holds 11 model
nodes where the walk counts 9. Structural traversal accounting is therefore a **strictly narrower** bound, and an
intermediate state could exceed the inherited allowance while passing it.

**Correction.** `src/transactions/workingState.ts:218-319` now applies three gates in order, each reusing an
accepted mechanism rather than inventing one:
1. the structural walk stays as the cheap first bound (its refusal message is unchanged);
2. the accepted shape gate `countShapeNodes(model, 'Document', limits)` enforces the **complete canonical model-node
   allowance** for every intermediate state (`:252-258`), with payload nodes reported alongside;
3. the inherited per-run text-length rule is scanned over the working model (`:264-299`), so an intermediate state
   holding a run longer than the inherited `maxTextRunCodePoints` refuses before another command runs against it.

The exact inherited model, wire and diagnostic constraints are preserved, indexes are built only after the gates
pass, and the final canonical validation remains a mandatory backstop. A later command cannot conceal an
intermediate semantic or resource violation: the view is rebuilt and re-gated between commands. No intermediate
owned snapshot and no parallel editable model were introduced. The distinction between **final result-node**
allowances (`maxResultNodes`) and **intermediate working-copy** allowances (`maxWorkingCopyNodes`) is preserved;
both default to the origin-node allowance.

**Conservative bound documented.** The working-copy bound is still derived from the origin's structural node count
plus one (TD-42), so it remains conservative in *kind*; what changed is the **domain** in which it is measured.
The gate runs when the working view is rebuilt — that is, **after** a command materialized its result and before the
next command runs — so the oversized intermediate state is materialized once and then refused; predictable refusal
before the corresponding oversized materialization is established for the *next* command, not for the command that
produced the growth. This is registered as **TD-65** rather than claimed away.

**Regression evidence.** `tests/m14-5-r1-intermediate.test.ts` (**12 tests**): intermediate growth from nested mark-value
records; a structural occurrence count that fits while the complete canonical node count exceeds the allowance (the
measured 6-walk / 7-node and 9-walk / 11-node domains make this case constructible); intermediate growth followed by
a shrinking command; the exact intermediate allowance and one node beyond it; text growth across multiple commands;
normalization producing an oversized text run; an intermediate inherited-constraint violation followed by a
potentially repairing command; the final result allowance being independently enforced; predictable refusal before
oversized allocation where established; and failure atomicity. The refusal code is the shape gate's own
`validation.limit-exceeded`, which subsumes the older working-copy wording — recorded as an inherited assertion
change in §8.

**TD-62 retained** for the applicable final-result prediction optimization; it is **not** used as an exemption from
intermediate-state safety.

---

## 7. F05 — Cumulative work accounting

### A. No-change planning work

**Root cause.** A mark command that ended in no-change charged zero affected occurrences even though it had inspected
every selected run and materialized the temporary mark collections `resultingSetFault` needs. A transaction of
repeated no-change commands therefore bypassed the cumulative affected-occurrence allowance while still doing
chargeable work.

**Correction.** `src/transactions/markMutation.ts:1305-1307` charges the planning work a no-change command actually
did — the origin occurrences inspected in the affected window — before returning the no-change plan. The charge
formula is unchanged for applied commands: **1 per origin occurrence inspected in the affected window + 1 per
produced run + 1 per normalization boundary-neighbour candidate** (neighbours counted only when runs were actually
created and only when the neighbour index is a text run). `markCollections` is reported in the planning counters but
is **not** independently charged, because those collections are the already-charged origin occurrences' own mark
records — this is the reconciliation C02 required, and the contract now says so explicitly.

Preserved: `commandsApplied` counts actual canonical changes; a no-change command publishes no mapping step; an
entirely no-change transaction retains origin snapshot identity; caret-proven empty edits keep their fast path and
charge nothing (they inspect nothing beyond the caret). No hypothetical reconstruction that never occurs is charged.

### B. Mapping-step preflight

**Root cause.** The mapping-step allowance was checked after the mutation primitive had already executed, so a
command proved to change canonical content still materialized a result it could not publish.

**Correction.** Each primitive now refuses a spent mapping-step allowance **before** materializing, but only when its
completed plan **proves** a canonical change: `markMutation.ts:1313-1315` (before rebuilding any run),
`textMutation.ts:1040-1058` (after the caret-proven fast path, before rebuilding the affected window), and
`structuralMutation.ts:934-939` for split (before materializing either result paragraph) and `:1199-1204` for merge
(before materializing the combined paragraph). All carry `transaction.budgetExceeded`. The transaction-level check
remains as the backstop behind them. A legitimate no-change command is **not** rejected merely because the remaining
mapping-step allowance is zero — it publishes no step, so it pays none.

### C. Accounting reconciliation

The refusal prose now reports the **remaining** allowance rather than the configured total, which is what the
implementation actually compares against (`… already covers N inline occurrences … more than the M the affected-occurrence
allowance permits …`, where M is what is left). Counters and the reported boundary measurements describe actual
implementation behaviour; no new public allowance key was introduced and none was widened.

**Actual implemented guarantee.** A command that performs chargeable planning work cannot bypass the cumulative
affected-occurrence allowance by returning no-change. Measured: three no-change mark commands over a three-run window
charge **9** and keep the origin snapshot; twenty no-change commands over the same window charge **60**.

**Regression evidence.** `tests/m14-5-r1-accounting.test.ts` (**17 tests**): repeated no-change mark commands; repeated
no-change commands on a large affected window; mixed applied and no-change commands; the cumulative allowance exhausted
by actual planning work; a no-change command with zero remaining mapping-step allowance (applies); a changed command
with zero remaining mapping-step allowance (refuses before materializing); predictable mapping-budget refusal before
materialization; repeated work on the same occurrence; correction work exceeding the allowance despite a smaller net
correction list; the exact cumulative allowance boundaries; and failure atomicity.

**Remaining limitation.** There is still no public per-transaction work report (TD-63, unchanged): the figures are
provable from refusal prose and from the measurement tool, and a successful transaction does not return its counters.

---

## 8. Test coverage

| Suite | Tests | Covers |
|---|---|---|
| `tests/m14-5-r1-rebound.test.ts` | 13 | F01 stage-local rebound, the required silent-mis-targeting proof, affinity, selections, nesting, atomicity |
| `tests/m14-5-r1-records.test.ts` | 17 | F02 stage-relative records, snapshot ownership, immutability, token leakage, single-command compatibility; F03 occurrence provenance |
| `tests/m14-5-r1-intermediate.test.ts` | 12 | F04 intermediate canonical model-node and run-length bounds, boundaries, backstop, atomicity |
| `tests/m14-5-r1-accounting.test.ts` | 17 | F05 A no-change planning charge, F05 B mapping-step preflight, F05 C formula and boundary reporting |

Baseline preserved and extended: **1,955 tests across 89 files → 2,014 tests across 93 files**, 0 failures. The
**122** .NET tests, **53** pinned upstream fixtures, the **64** canonical byte-stability tests and the **68**-test
C01 revision-family protection suite all pass unchanged. All seven authorized mutation commands keep their existing
single-command behaviour.

**Inherited assertion changes — individually justified.** Six assertions in two files changed, all because they encoded
a superseded contract:

| File | Count | Justification |
|---|---|---|
| `tests/m14-5-atomicity.test.ts` | 3 | Two working-copy boundary pairs move from 9/10 to 10/11 and their refusal text from "more structures" to "more canonical model nodes", because F04 re-states the bound in the accepted model-node domain (the four-paragraph peak holds 11 model nodes where its walk counted 10). The third now expects the primitive's preflight text "already spent the whole mapping-step allowance" instead of the transaction-level text, because F05-B refuses at an earlier, more specific point; the guarantee (nothing published) is unchanged. |
| `tests/m14-5-mapping.test.ts` | 3 | The `pathOf` helper and two ownership assertions handle `MappingStepRecord.container` being `SnapshotAddress \| null`, the F02 contract amendment. The asserted ownership itself is unchanged: origin-qualified where the occurrence has an origin address. |

No other inherited assertion changed, and no unrelated test was weakened.

---

## 9. Verification

| Stage | Command | Result |
|---|---|---|
| Strict TypeScript | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript regression | `vitest run` | exit 0, **Test Files 93 passed (93) / Tests 2,014 passed (2,014)** in 16.6 s |
| Upstream fixtures | `tools/verify-fixture-provenance.mjs` | exit 0, 54 files recorded/present, **53 fixtures, 19 accept / 34 refuse**, every committed fixture matching its recorded upstream SHA-256 against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical byte stability | targeted `fixtures-conformance`, `canonical-envelope`, `canonical-writer`, `selection-canonical-stability` | exit 0, **4 files / 64 tests** |
| Production build and asset publication | `vite build` + `tools/publish-to-blazor.mjs` | exit 0, `dist/webeditor-engine.esm.js` **388,157 bytes** (gzip 83,832 bytes, **+5,761 / +1.51 %** over the 382,396-byte WE-M1.4.5 bundle), 54 modules |
| Playwright | `playwright test` | exit 0, **2 passed** (`e2e/engine/module-loading.spec.ts`, `e2e/engine/selection-runtime.spec.ts`) |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | host `dotnet run --profile http` at `http://localhost:5190`, answering after 20 s (the harness now waits up to five minutes for the host build), served asset **388,157** characters with SHA-256 `398b032027f2c317e9f4ca7e2750e25cf3c95d90f33fd986f19efc68a79103a6` identical to the bundle built in the same run, **2/2** specs in `e2e/blazor/interop.spec.ts` |
| .NET restore / build | `dotnet restore WebEditor.slnx`, `dotnet build WebEditor.slnx` | exit 0, `Build succeeded. 0 Warning(s) 0 Error(s)` (net10.0) |
| .NET publish | `dotnet publish WebEditor/WebEditor.csproj -c Release` | exit 0, `bin/Release/net10.0/publish/` with the generated engine asset present |
| .NET tests | `dotnet test WebEditor.Tests/WebEditor.Tests.csproj` | exit 0, **Total 122 / Passed 122 / Failed 0 / Skipped 0** in 29 s |
| Asset identity | hash comparison | `dist/webeditor-engine.esm.js` and `WebEditor/wwwroot/js/engine/index.mjs` both **388,157 bytes** with SHA-256 `398b032027f2c317e9f4ca7e2750e25cf3c95d90f33fd986f19efc68a79103a6` |
| Linux CI | `WE-M1 toolchain verification` on the pushed `master` head | run **`47932365430`** (run number 61) conclusion **success**, both jobs success — see §9.1 |

### 9.1 Commit and CI evidence

Six commits sit on `master` on top of the WE-M1.4.5 baseline `3ee5ed2adb7ce3050f796c47f03f104c7e288fa8`, all dated 2026-12-07, pushed together so one CI run verifies all of them:

| Commit | Content |
|---|---|
| `8ad6f461e86ec3ba547726dd3286bd363bf2bba6` | `WE-M1.4.5-R1-MappingPlan.md`, `types.ts`, `mapping.ts`, `execution.ts` — stage-relative records, stage-local rebound, occurrence ledger (F01/F02/F03); 4 files, +602 / −128 |
| `d490c6a68bbac8988399fdc52cc913e3a27aff5e` | `workingState.ts`, `markMutation.ts`, `textMutation.ts`, `structuralMutation.ts` — intermediate canonical bounds and cumulative work accounting (F04/F05); 4 files, +132 / −12 |
| `5fc4668999d4bb79344cc01ad084c9f198e25c14` | `tests/m14-5-r1-{rebound,records,intermediate,accounting}.test.ts` (+1 407 / −11 including the six superseded assertions in `m14-5-atomicity.test.ts` / `m14-5-mapping.test.ts`) |
| `7d6eff47b38079a2d8dfa335cefb732edfca2947` | `tools/measure-m1-4-5-r1.mjs` (R01–R08, +659) |
| `93fd102bd61db181884c6f7a6deb2585f76100ee` | this report, the contracts, registers, API, roadmap and migration log (13 files, +763 / −37) |
| `930b3594c99bbdebd52feb9cfc7e2833ebe7ced8` | `tools/run-blazor-interop.mjs` (+13 / −6) — the live-interop harness wait, no production change |

**Linux CI.** The first run over the pushed documentation head `93fd102bd61db181884c6f7a6deb2585f76100ee` was **`47928522356`** (run number 60), conclusion **failure**. It failed at one step only: `Live Blazor host browser interop test` in the engine job (job `147010289589`), which reported `the Blazor host never answered at http://localhost:5190/engine-interop` after 60 one-second probes while `dotnet run` was still compiling the host (`Building…` appears 20 s into the step and the build had not finished when the wait expired). The type check, build, fixture provenance, 93-file / 2 014-test Vitest run and Playwright steps had all succeeded, so no engine behaviour was implicated; the defect was the harness's fixed 60-second patience against a cold host build on a fresh runner. Commit `930b3594c99bbdebd52feb9cfc7e2833ebe7ced8` widens that wait to five minutes (overridable with `BLAZOR_HOST_WAIT_MS`) and makes the tool report how long the host actually took to answer.

The run over that corrected head is **`47932365430`** (run number 61, `.github/workflows/we-m1-toolchain.yml`, event `push`, `run_attempt` 1), conclusion **success**, `ubuntu-24.04`:

| Job | Steps |
|---|---|
| engine `147023866803` | started 22:17:03, completed 22:18:34 — `TypeScript strict type check`, `Editor engine build (publishes the Blazor asset)`, `Verify upstream fixture provenance`, `Vitest unit tests` (22:17:17 → 22:17:50, `Test Files 93 passed (93) / Tests 2014 passed (2014)`), `Install Chromium for Playwright`, `Playwright browser smoke tests` and `Live Blazor host browser interop test` (22:18:04 → 22:18:32, `host is live after 25 s`, served asset 388 157 chars with SHA-256 `398b032027f2c317e9f4ca7e2750e25cf3c95d90f33fd986f19efc68a79103a6` identical to the bundle built in the same run, `2 passed (2.2s)`) all `success`; the conditional `Upload browser failure diagnostics` step `skipped` |
| host `147024869016` | started 22:18:37, completed 22:20:10 — `Restore .NET dependencies`, `Build .NET host`, `Publish .NET host and verify the generated engine asset is in the publish output` and `.NET tests (xUnit, bUnit, Blazor JS interop)` (22:19:44 → 22:20:07) all `success` |

The carried-forward accepted evidence for the baseline this corrective builds on is Linux CI run **`47862815377`**
(conclusion **success**, head `a86682543dbe8af5902836609a9a881ad500ac85`), which the architect independently verified,
and behind that run **`47762206593`** (head `ae4b9db0570d6975c97358b23bddf32e5b8e1851`).

---

## 10. Measurements

`tools/measure-m1-4-5-r1.mjs` (R01–R08) runs against the **published** bundle (node v26.14.0, 388,157 bytes). Full
rows are in `milestones/WE-M1.4-Performance-Baseline.md` §20. The **allowance-boundary rows are the source-level
evidence of bounded work**; the timings are corroboration only, as the directive requires.

| Probe | Instrumented evidence |
|---|---|
| R01 multiple structural rebounds and correction stages | four commands, two structural stages: stage correction charge **8**, structural-change charge **8**, mapping steps **4**, net address corrections **4** (the charge exceeds the published count, which is F03's requirement) |
| R02 public repeated mapping over the composed mapping | `mapPosition` ×1000 = **3.8312 ms/op**, `mapSelection` ×1000 = **10.6158 ms/op**; ownership origin/result, engine-owned true |
| R03 net correction composition and provenance | three sets: charge 8 / 4 published, charge 9 / 3 published, charge 5 / 5 published; **every** published entry names the same authored occurrence in both snapshots, 0 name no occurrence in one snapshot, 0 name different occurrences |
| R04 intermediate canonical shape accounting | colour pair applies at a working-copy allowance of **12 model nodes** and refuses at **11**, where the structural walk alone visited only **10** structures; the no-nested-value bold pair boundary is **11** |
| R05 repeated no-change planning | three no-change mark commands charge **9** and keep the origin snapshot; twenty charge **60**; the mapping-step boundary for the same list is the public floor **1** because no step is published |
| R06 predictable mapping-step refusal before materialization | second proved-changing command with the allowance spent refuses `transaction.budgetExceeded` with the preflight text; the same list with an allowance of two applies 2 steps; a no-change second command with the allowance spent still applies 1 command |
| R07 early versus late refusal | early refusal (protected target, command 1) `transaction.resultInvalid`; late refusal (three commands executed, allowance trips) `transaction.budgetExceeded`; **both publish nothing** |
| R08 small, wide and deeply nested mixed transactions | small mixed: charges affected 13 / structural 5 / steps 3 / corrections 2 / workingCopyNodes 16; wide 600-paragraph: corrections charged **1190** with **590** net records and workingCopyNodes **1211**; many-run: charged corrections **1** with 0 net; deeply nested 12 levels: workingCopyNodes **61** |

Phase proxies (working-copy print/re-read, current-state derivation, final validation, snapshot construction) are
reported as separate rows and are never presented as transaction totals.

---

## 11. Limitations, debt and what is **not** claimed

**Resolved:** TD-64 (stage-relative records with per-address snapshot ownership) and TD-55 (ordered replay and
correction composition, re-confirmed against the corrected rebound lifecycle). Both receive **final closure only after**
the C01–C03 provenance and ordering checks in §14 pass architectural review; the closure patch records **conditional**
acceptance, not final acceptance.

**Retained unchanged:** TD-42 (the deferred owned-model copy; the working-copy bound is still `origin structural
node count + 1`, now measured in the canonical model-node domain), TD-52 (compact structural address mapping; extended
by the stage-record retention noted in F02), TD-62 (final-result node prediction stays a lower bound), TD-63 (no public
per-transaction work report).

**New debt (WE-TECHNICAL-DEBT.md §23):** TD-65 — the intermediate shape gate runs when the working view is rebuilt,
so an oversized intermediate state is materialized once before the refusal rather than being predicted before
materialization; TD-66 — the stage-relative replay records are retained in full for the mapping's lifetime, so a long
transaction holds O(commands) internal stage records. **Closure-patch wording correction (§14, C03C):** TD-66's storage
description covers **both** retained per-command stage step records **and** retained per-stage correction records — the
mapping retains the ordered `StageReplay` groups *and* the per-stage correction records that feed the net list, so the
retention is O(commands + correction records), not O(commands) alone.

**Not claimed.** WE-M1.4.5-R1 does not claim architectural acceptance (that review is the next step); it does not
implement revision tracking, annotation authoring, repair operations, transaction-local target handles, cross-container
deletion/replacement/formatting, advanced inline relocation, pending typing marks, inverse mapping, history or
undo/redo, collaborative editing/CRDT/OT, an incremental working-state index redesign, compact structural mapping
optimization, the Developer Playground, production UI integration, or any DocumentPlatform/DJSON specification change.
A command still cannot name a container this transaction created; a caller reaches newly created content through a
subsequent transaction.

---

## 12. Exit gate

| # | Condition | Evidence |
|---|---|---|
| 1 | Structural rebound protection is stage-local | `replayThrough` clears the flag per stage; `tests/m14-5-r1-rebound.test.ts` 13 tests |
| 2 | Ordered replay remains correct after multiple structural transformations | R01 (two structural stages, charge 8 vs 4 net), rebound suite |
| 3 | Subsequent commands cannot silently target unrelated content | rebound suite's accepting-offset case; records suite's "path names unrelated content" case |
| 4 | Public snapshot-qualified addresses are semantically valid | publication ledger; records suite ownership tests; R03 provenance audit |
| 5 | Internal stage-relative replay information is accurate and owned | frozen `StageReplay`, `legacyStage()` compatibility, immutability and leakage tests |
| 6 | Net correction provenance distinguishes original, created and retired occurrences | `Occurrence` ledger; records suite; R03 |
| 7 | Intermediate canonical model constraints are enforced | `workingState.ts` shape gate + run-length scan; intermediate suite; R04 boundary 12 vs 10 |
| 8 | Cumulative allowances reflect actual applicable work | F05 A/C; accounting suite; R05 (9 and 60), R01/R08 charge-vs-net rows |
| 9 | Predictable resource refusals occur before corresponding oversized materialization where established | F05 B preflight in all three primitives; R06; the intermediate gate's ordering is disclosed as TD-65 |
| 10 | Existing atomicity, no-change and determinism guarantees remain intact | R07 both refusals publish nothing; no-change keeps origin snapshot identity; determinism tests in records and accounting suites |
| 11 | All required verification passes | §9 table, all stages exit 0 |
| 12 | Documentation accurately describes the implementation | §13 document list, with the C02-style corrections to charge prose, bound domain and record nullability |

---

## 13. Documentation

Created: `WE-M1.4.5-R1-MappingPlan.md` (before implementation), `WE-M1.4.5-R1-Completion.md` (this report).
Updated: `WE-M1.4.5-MultiCommandPlan.md` (R1 amendments), `WE-M1.4.5-Completion.md` (the TD-64 limitation is now
resolved and points here), `WE-M1.4-TransactionContract.md` (nullable step container, stage-relative internal records,
provenance rule, intermediate bounds, no-change charge, mapping-step preflight), `WE-M1.4-CommandCoverage.md`,
`WE-M1.4-PositionMappingContract.md` (stage-local replay, ownership of published addresses), `adr/ADR-011-TransactionsAndPositionMapping.md`,
`ENGINE_API.md`, `WE-SECURITY-REGISTER.md` (the F01 silent-mis-targeting integrity entry and the F04 intermediate
bounds), `WE-TECHNICAL-DEBT.md` (revision 1.21: TD-64 and TD-55 resolved, TD-42/TD-52/TD-62/TD-63 retained, §23 with
TD-65/TD-66), `milestones/WE-M1.4-Performance-Baseline.md` (§20 R1 rows), `ROADMAP.md` (R1 status, WE-M1.4.6
unauthorized), `migration-log-v2.md` (the `MappingStepRecord.container` contract amendment), and the formal WE-M1.4.4-R1
closure record.

---

## 14. WE-M1.4.5-R1 closure patch (C01, C02, C03)

### 14.0 Disposition

The architect records **conditional architectural acceptance** of WE-M1.4.5-R1 on 2026-12-08. The core R1 architecture
is approved, and the following decisions are accepted as written: stage-local structural rebound protection; ordered
internal `StageReplay` records; separation of stage-relative paths from snapshot-qualified addresses; the transaction-local
occurrence provenance ledger; nullable `MappingStepRecord.container`; complete intermediate canonical model-node
accounting; intermediate inherited text-run length enforcement; cumulative no-change planning charges; mapping-step
preflight before predictable reconstruction; and the existing atomicity and no-change semantics. The configurable
five-minute Blazor host startup wait is approved. **No standalone WE-M1.4.5-R2 is required.** Linux CI run
**`47932365430`** (conclusion success, head `930b3594c99bbdebd52feb9cfc7e2833ebe7ced8`) was independently verified by
the architect.

This section is the authorized work: **the R1 closure patch only**. Final architectural acceptance of WE-M1.4.5-R1 is
**not** recorded here — it awaits review of C01–C03 — and **WE-M1.4.6 was not begun** and remains unauthorized.

Closure baseline `9aef9c4eb0bcd1190b2690beded9afa65b9b096c`; pinned upstream unchanged
(`78975aabd08a42ba13f0040e03e40c9b61fbcd0d`). Implementation commit **`01a19469c028a114032b5cf75158c3294439e34d`**
(`src/transactions/execution.ts`, `tests/m14-5-r1-closure.test.ts`, `tests/m14-5-records.test.ts`; 3 files, +449 / −11).
A separate documentation commit follows.

### 14.1 C01 — untracked merge-target provenance (Medium)

**The identified failure scenario is confirmed, not disproved.** A temporary probe suite (removed after use) ran a
single-command `mergeBlocks` over two original paragraphs that no earlier command had shifted or enumerated, and the
published step reported `merge sections:0/blocks:0>-` — no retired target address at all — even though both paragraphs
are genuine origin occurrences. `git show 8ad6f46^:WebEditor/EditorEngine/src/transactions/execution.ts` shows the
pre-R1 code published that merge's retired `targetContainer` as `origin.snapshotAddress(...)`; the ledger-based
publication path introduced by F03 therefore **regressed** ordinary single-command merge mapping rather than exposing a
pre-existing gap.

Source-level cause: `preStage` is built only from ledger entries, and the ledger is populated **lazily** — an entry
exists for an occurrence only once a correction group has enumerated it or a split has created it. The retirement path
read `targetOccurrence = preStage.get(retiredKey) ?? null`, and publication emits a merge target address only when
`entry.target` is non-null, so an original paragraph that had never entered the ledger produced no address.

Fix, in the merge retirement block: the target's provenance is established **before** it is retired. When the occupant
is absent from the ledger, a record is synthesised with `originPath: stageStep.targetContainer` — sound because an
occupant absent from the ledger has never been moved by any stage of this transaction, so its stage-relative path **is**
its origin path — and with `originPath: null` when `createdInsideTransaction(preStage, retiredKey)` shows the occupant
was created inside the transaction. The synthesised record carries `retired: true, enumerated: true` and is pushed to the
same ledger, so retirement and net-correction exclusion semantics are unchanged.

| Requirement | Evidence |
|---|---|
| Preserve the origin-qualified `targetContainer` for a merge-retired original paragraph | synthesised `originPath` = the stage-relative path, which equals the origin path for a never-moved occupant; closure suite asserts the step's `container` is origin-qualified and resolves to the authored occurrence |
| Do not publish a fabricated origin address for a created occurrence | `createdInsideTransaction` gate; closure suite merges a split-created tail and asserts `container === null` |
| Preserve the accepted null behaviour for an occurrence with no legitimate published address | the `?? null` read and the non-null publication guard are both retained; only the *legitimate* case gained an address |
| Preserve retirement and net-correction exclusion semantics | `retired: true` on the synthesised record; the net filter still excludes retired and untracked entries; closure suite asserts the retired target is absent from `addressCorrections` |
| Preserve internal stage-relative replay | the synthesised record holds a stage-relative `current`; `StageReplay` construction is untouched |
| Preserve single-command mapping compatibility | the restored address is exactly what the accepted pre-R1 behaviour published; no public shape changed |
| Do not introduce another authoritative document model | the fix reads the existing ledger and the existing stage step; no new model, index or snapshot |

Regression cases (all in `tests/m14-5-r1-closure.test.ts`): single-command merge of two untracked original paragraphs;
merge after text-only commands; merge after an unrelated structural command; merge of an original paragraph previously
shifted and enumerated; the target address resolving to the correct authored occurrence in the origin snapshot; the
retired target excluded from surviving net corrections; no working-view token leakage; correct public position and
selection mapping through the step; and failure atomicity (a refused merge publishes nothing and keeps snapshot identity).

### 14.2 C02 — net-correction ordering and enumeration reconciliation (Medium)

**Ordering decision: the accepted public ordering guarantee is preserved, not amended.** The accepted single-command
behaviour (WE-M1.4.3, TD-52) emits address corrections in **origin document order** — a consequence of the
`structuralMutation.ts` affected-occurrence traversal (split at 1004–1016, merge at 1223–1235), which walks the model in
document order. The multi-command net list emitted **first-encounter** order instead, so the two paths disagreed on a
publicly observable property. The closure patch reconciles them by **sorting the published net list by origin document
path** (`compareStructuralPaths`, applied to the `surviving` list before publication) rather than by amending the contract
to first-encounter order. No ordering amendment is proposed for architectural review, and no public ordering semantics
were silently changed: the change moves the multi-command list **onto** the already-accepted single-command guarantee.

Sorting the net list is safe because replay never reads it — internal replay consumes the frozen per-stage `StageReplay`
groups, so ordering is presentation-only. The sort is a **total** order: two ledger occurrences can never share an origin
path, since each origin path names one authored occurrence.

**Enumeration marking:** the correction-to-ledger loop previously did `if (preStage.has(key)) { continue; }`, which
left an existing entry unmarked when a later correction group reached it. It now does
`const tracked = preStage.get(key); if (tracked !== undefined) { tracked.enumerated = true; continue; }`. Today no
observable behaviour changes — only split-created entries carry `enumerated: false`, and those also carry
`originPath: null`, so the net filter already excluded them — but the invariant the filter relies on is now actually
maintained rather than incidentally true.

Preserved: simultaneous per-stage correction semantics (the simultaneous remap block is untouched); created/retired
occurrence exclusion; identity corrections; and cumulative correction charges, which are accumulated as corrections are
generated and are independent of the final net list (the charge still exceeds the published count).

**Individually justified assertion amendment:** `tests/m14-5-r1-records.test.ts` (the multi-stage net-order case)
asserted first-encounter order, which is the behaviour the reconciliation corrects. It now asserts origin document
order, with a comment naming C02. No other inherited assertion changed and no assertion was weakened.

Targeted regressions added: a later paragraph split before an earlier paragraph split; multiple correction stages
encountered in non-document order; nested descendant corrections (paragraphs inside a list item under a block);
deterministic net ordering across repeated runs; an existing ledger entry subsequently enumerated; and correct origin/result
occurrence provenance for every published record.

### 14.3 C03 — resource-bound and public mapping contract reconciliation (Medium)

#### A. Intermediate counting guarantees

The complete intermediate canonical model-node and text-run gates remain approved. **No additional correctness defect
was found, and no code was changed for C03A.** The reviewed domains and their exact semantics:

| Domain | What is enforced at each working-view rebuild (`workingState.ts` `createWorkingView`) |
|---|---|
| Complete model-node counting domain | `walkStructure(model, maxNodes, token)` — a structural walk with cycle detection, bounded by the working-copy allowance |
| Preserved payload-node counting domain | `countShapeNodes(model, 'Document', countingLimitsOf(modelLimits, countingBoundary))`, refused when `countIncomplete || tally.modelNodes > maxNodes || tally.payloadNodes > maxNodes` — so **both** model nodes and preserved payload nodes are counted in the canonical domain, not the structural-structure domain |
| Inherited model constraint | the origin's `maxTextRunCodePoints` scan, with a cheap UTF-16 pre-test before code-point measurement |
| Content/reference bounds | the origin's content and reference index allowances |

`countingLimitsOf` (`structuralMutation.ts:715`) raises the shape gate's `maxNodes` to `MODEL_NODE_CEILING =
100000000` (`validation/limits.ts:30`), which is what makes the tally a **complete** count rather than an allowance-bounded
one. `countShapeNodes` **truncates rather than fails** at its ceiling: `runShapeGate` does
`if (modelNodes >= limits.maxNodes) { limitFault(...); continue; }` (`model-shape.ts:306`, payload at `:279`,
`PAYLOAD_DEPTH_BOUND = 256` at `:177`), and `countShapeNodes` discards the fault through a silent sink. So a returned
tally is **capped at its ceiling**, and truncation is recognised as "at least this many", never as an exact count.

The distinction between inherited model constraints and working-copy size allowances is preserved: the inherited
allowances come from the origin model (`countingLimitsOf`), while `maxWorkingCopyNodes` and `maxResultNodes` are
transaction allowances **clamped to the origin allowance** (`transactions/limits.ts:126-131`, ceilings at `:153-162`).
Because a clamped allowance is ≤ `MODEL_NODE_CEILING`, a truncated tally always **exceeds** a below-ceiling allowance, so
the gate still refuses.

**The equality corner was reported here at revision 1.1 and is now closed.** Revision 1.1 reported that an allowance
exactly equal to the counting boundary would make a truncated tally **equal** rather than exceed it, leaving an
exactly-at-limit model and an oversized one indistinguishable, and deferred refusal to the final canonical validation.
That reasoning was incomplete: a later command can shrink the intermediate state, so the final validation cannot be
relied on to report an intermediate violation. The CP0-A correction (§15) makes the counting boundary strictly
**above** the allowance the figure is compared with and surfaces an explicit incomplete-count signal, so the two cases
are distinguishable at the rebuild that produced them. The revision 1.1 wording is kept above as the historical record.

**Not claimed.** A structural walk alone does **not** prove a complete canonical model or payload bound — the
completeness comes from `countShapeNodes` over the canonical model/payload domains with the ceiling-raised allowance, and
the walk contributes cycle detection and the cheap pre-bound. Full intermediate canonical validation is **not** claimed
and is **not** performed: the gate enforces the counting domains and the inherited per-run text-length constraint, and
does **not** enforce the payload byte allowances (`maxInlineExtensionBytes` 65536, `maxResourceInlineBytes` 51200, enforced
only in `validation/validator.ts:1207` and `:2185`). Those inherited payload byte allowances are safe at intermediate
states because supported mutations cannot grow payload bytes: `relocationAuthorized` (`structuralMutation.ts:404-421`)
refuses any `ext:` or non-authorized inline kind, any item carrying a carrier bag, and any mark carrying a carrier bag
or a non-empty `styleId`; and `markMutation.ts:1083-1088` states a mark command "creates no payload of its own" and
charges the payload counter only as a lower bound.

**Source-level evidence that a later command cannot conceal an intermediate violation of the applicable enforced
constraints:** (1) each primitive prices its growth against the **current** working model *before* materializing —
`structuralMutation.ts:889` (split), `:1166` (merge), `markMutation.ts:996` (mark); (2) after every applied non-final
command the working view is **rebuilt over the model that command produced** (`execution.ts:1139-1147`), re-applying all
four bounds to that intermediate state, so no command's output escapes inspection before the next command reads it;
(3) the final result is separately bounded by `maxResultNodes` and canonical-validated (`execution.ts:1172-1183`);
(4) failure atomicity discards the working copy, so an inspected-and-refused intermediate can never be published.
No intermediate owned snapshots were added.

#### B. Public mapping semantics

The nullable `MappingStepRecord.container` amendment is approved. The four coordinate spaces are now explicit in
`ENGINE_API.md` §9.5, `WE-M1.4-PositionMappingContract.md` §21 and `adr/ADR-011` :

| Concept | Space |
|---|---|
| Occurrence identity | an origin- or result-qualified `SnapshotAddress` (`container`, `addressCorrections[].origin/result`) |
| Execution-stage offsets | offsets in the state as it stood at that stage of execution, carried on public step records |
| Internal stage-relative replay coordinates | paths and offsets relative to the stage that produced them, reachable only through the engine-owned frozen `StageReplay` |
| Fully resolved public mapped positions | the positions `mapPosition` / `mapSelection` return against a named snapshot |

**Normative rule:** a public step's execution-stage offset is **not** necessarily a valid position offset in the snapshot
identified by that step's `container` address. Public step records must **not** be presented as directly replayable
snapshot positions; a caller obtains valid positions for a snapshot only by calling `mapPosition` / `mapSelection`. History
and inverse mapping remain unauthorized and were not added.

#### C. Technical debt wording

TD-42, TD-52, TD-62 and TD-63 are retained. TD-65 is retained with its exact bounded-materialization limitation
(deferred pre-materialization prediction, conditional on the existing primitive-level allowances continuing to bound
actual materialization — see §14.3 A). **TD-66's storage description is corrected** to name **both** retained per-command
stage step records **and** retained per-stage correction records, so the retention is O(commands + correction records).
TD-55 and TD-64 receive **final closure only after** the remaining provenance and ordering checks pass architectural
review; they are recorded as *conditionally* closed, not finally closed.

### 14.4 Closure verification

| Stage | Command | Result |
|---|---|---|
| Strict TypeScript | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript regression | `vitest run` | exit 0, **Test Files 94 passed (94) / Tests 2,032 passed (2,032)**, 0 failures (2,014 across 93 files before the patch, +18 closure regressions in one new file) |
| Closure regressions | `vitest run tests/m14-5-r1-closure.test.ts` | exit 0, **18 passed** (11 C01, 7 C02) |
| Upstream fixtures | `tools/verify-fixture-provenance.mjs` | exit 0, 54 files recorded/present, **53 fixtures, 19 accept / 34 refuse**, every fixture matching its recorded upstream SHA-256 against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical byte stability | `fixtures-conformance`, `canonical-envelope`, `canonical-writer`, `selection-canonical-stability` | exit 0, **4 files / 64 tests** |
| Revision-family protection | `m14-4-r1-c01-revision-protection` | exit 0, **68 tests** |
| Production build | `vite build` | exit 0, `dist/webeditor-engine.esm.js` **388,837 bytes** (gzip 84.68 kB, 54 modules) — **+680 bytes / +0.18 %** over R1's 388,157 |
| Asset publication | `tools/publish-to-blazor.mjs` | exit 0, `WebEditor/wwwroot/js/engine/index.mjs` **388,837 bytes**, SHA-256 `4907e3737bd03737766599ed3114047633e76f55a0b986a0e730980ed44c384b`, byte-identical to `dist/` |
| Playwright | `playwright test` | exit 0, **2 passed** |
| .NET build | `dotnet build WebEditor.slnx` | exit 0, `Build succeeded. 0 Warning(s) 0 Error(s)` (net10.0) |
| .NET tests | `dotnet test WebEditor.Tests` | exit 0, **122 passed / 0 failed / 0 skipped** |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | exit 0, host live after **2 s** (the approved five-minute wait), served asset **388,837** chars with SHA-256 `4907e3737bd03737766599ed3114047633e76f55a0b986a0e730980ed44c384b` identical to the bundle built in the same run, **2/2** specs |
| Linux CI | `git push origin master` → `WE-M1 toolchain verification` on the pushed head | the closure commits **were pushed** (`9aef9c4..da6988e`, then `da6988e..715c367`). The architect independently verified both runs and they are re-confirmed here against the GitHub Actions API: run **`47953152922`** (run number **63**, head `da6988ea6cb805593ee86717b1f0b7640a3eb065`) conclusion **success** — engine job **`147096223380`**, host job **`147096917673`**, every substantive step success, the conditional browser-diagnostic step skipped; and run **`47954286394`** (run number **65**, head `4c7de7b0164c3e29fd8354861a94c6bc1eaeb8be`, the `master` tip after the follow-up documentation commit) conclusion **success** — engine job **`147100144627`**, host job **`147101046939`**, every substantive step success including the publish step that asserts the generated engine asset is present, and the `.NET tests` step. The earlier wording in this row said the outcome "could not be read from this environment"; that blocker was an API-surface failure in the reporting session and is now resolved, so the runs are recorded as verified. The previously verified run **`47932365430`** belongs to the pre-closure head `930b3594c99bbdebd52feb9cfc7e2833ebe7ced8` |

A new comprehensive performance baseline was **not** required: the closure patch adds one ledger synthesis on the merge
retirement path, one boolean assignment on an already-executed branch, and one sort over an already-enumerated list, all
O(n log n) in the number of occurrences rather than a new traversal. Targeted measurement confirmed the bundle delta
(+680 bytes, +0.18 %) and the live-interop asset round-trip; no execution-cost change material enough to re-baseline.

### 14.5 Closure exit gate

| # | Condition | Evidence |
|---|---|---|
| 1 | Untracked original merge-target provenance is correct | §14.1 fix; probe before/after (`>-` → `>sections:0/blocks:1`); 11 C01 regressions |
| 2 | Public mapping ordering is established and documented | origin document order preserved as the accepted guarantee; `compareStructuralPaths` sort; contract §21, `ENGINE_API.md` §9.5, ADR-011 |
| 3 | Net-correction enumeration and provenance are verified | `tracked.enumerated = true` marking; created/retired exclusion retained; provenance regressions |
| 4 | Intermediate counting guarantees are accurately established | §14.3 A domains table, ceiling-truncation semantics, "not claimed" statements, evidence chain; the equality corner reported at revision 1.1 is closed by the CP0-A correction in §15 |
| 5 | Public step-address and stage-offset semantics are explicit | four-space table plus the normative non-replayability rule in three documents |
| 6 | Existing regression guarantees remain intact | 2,032 / 94 files at closure, 122 .NET, 53 fixtures, 64 byte-stability, 68 revision-family, all R1 suites; one assertion amended and justified |
| 7 | The full verification pipeline passes | §14.4, every local stage exit 0, and the pushed closure heads carry **verified** Linux CI runs `47953152922` (63) and `47954286394` (65), both conclusion **success** |

### 14.6 Remaining limitations

- The **ceiling-equality detection-latency corner** in the intermediate gate (§14.3 A) was reported, not fixed, at
  revision 1.1. It is **closed by the CP0-A correction recorded in §15**: the counting boundary is now strictly above
  the allowance the figure is compared with, and an incomplete count is reported as its own signal rather than absorbed
  into a figure that happens to equal the allowance.
- TD-42, TD-52, TD-62, TD-63 and TD-65 are retained; TD-66 is retained with its corrected storage description; TD-55
  and TD-64 are **conditionally** closed pending final review.
- **Final architectural acceptance of WE-M1.4.5-R1 is recorded as conditional on CP0-A only.** The architect accepted
  C01 (untracked merge-target provenance), C02 (origin document ordering and enumeration reconciliation), C03-B (public
  mapping coordinate-space semantics), C03-C (technical-debt reconciliation), stage-local rebound protection, the internal
  `StageReplay` representation, the occurrence ledger and public mapping ownership, atomic multi-command execution and
  cumulative work accounting, and formally resolved **TD-55** and **TD-64**. The document-order decision and the ceiling
  limitation are no longer open questions; the ceiling limitation is closed by §15. **WE-M1.4.6 CP0** (the §15 investigation
  and `WE-M1.4.6-IntegrationPlan.md`) is authorized; the WE-M1.4.6 **implementation** remains unauthorized until the
  architect closes WE-M1.4.5-R1 on acceptance of this CP0.
- Unchanged scope exclusions: no new commands, transaction-local handles, cross-container editing, advanced relocation,
  revision authoring, repair operations, history, undo/redo, inverse mapping, collaboration, compact mapping optimization,
  incremental index redesign, Developer Playground, production UI integration, or upstream DocumentPlatform/DJSON changes.

---

## 15. CP0 amendment (WE-M1.4.6 CP0-A): the intermediate counting ceiling

This section is the CP0-A deliverable of the WE-M1.4.6 CP0 checkpoint. It closes the one limitation §14.3 A reported
as inconclusive. It changes no architectural decision, adds no command, handle or public record shape, widens no
allowance, and does not touch the upstream DJSON specification.

### 15.1 Investigation

| # | Question | Established answer |
|---|---|---|
| 1 | Effective maximum working-copy allowance | The **origin snapshot's** node allowance. `transactionLimitsOf` inherits it and clamps only **downward** (`transactions/limits.ts:83`, `:126-131`), so no transaction can raise it above what the snapshot carries |
| 2 | Relationship to `MODEL_NODE_CEILING` | They can be **equal**. `rejectInvalidModelSettings` validates `maxNodes` **inclusively** against `MODEL_NODE_CEILING = 100000000` (`validation/limits.ts:169`), so an allowance exactly at the counting boundary is a legal, contract-approved configuration rather than an out-of-range one |
| 3 | Can supported mutation sequences reach the ambiguous boundary? | **Yes, as a configuration.** `workingCopyModelLimitsOf` (`execution.ts:321-331`) narrows the limits handed to the gate to `min(inherited, maxWorkingCopyNodes)`, so the `modelLimits` the gate counts under and the `maxNodes` the figure is compared with are the **same number**. At an allowance of `MODEL_NODE_CEILING` both equal the ceiling, and the greater-than comparison is then made at the boundary a capped count produces |
| 4 | Can counting terminate without exposing an exceeded or incomplete count? | **Yes, before the correction.** `runShapeGate` truncates at `limits.maxNodes` (`model-shape.ts:307`, payload at `:280`) and reported at most one finding through a latch; `countShapeNodes` discarded it through `SILENT_SHAPE_SINK` (`:752`). No signal existed distinguishing an exact count from a capped one |
| 5 | Could a later command conceal such an intermediate violation? | **Yes.** The working view is rebuilt and re-measured after each changing command (`execution.ts:1140`), so a shrinking command can bring the published result back inside the allowance. The mandatory final canonical validation therefore cannot be relied on to report an intermediate violation — it can only see the final state |

Because the ambiguous configuration is legal and reachable, and because concealment is possible, a source-level
proof of unreachability was **not** available. The directive's alternative applies: the counting mechanism is corrected
narrowly.

### 15.2 Correction

Three files, no public API change:

| File | Change | Guarantee |
|---|---|---|
| `src/validation/model-shape.ts` | `ShapeTally` gains `modelCountIncomplete` (`:196`) and `payloadCountIncomplete` (`:198`); `runShapeGate` tracks both (`:216-217`); `limitFault` takes a `side: 'model' \| 'payload'` argument and sets the matching flag **before** the report latch (`:230-247`); all **ten** truncation sites are labelled — payload at `:280`, `:568`, `:687`, `:715`, model at `:307`, `:314`, `:437`, `:490`, `:515`, `:602`; the gate return (`:744`) and `countShapeNodes` return (`:775-780`) surface both flags | A bounded count reports **whether it stopped early**, per counter, independently of which finding the latch chose to report |
| `src/transactions/structuralMutation.ts` | `countingLimitsOf` takes an explicit `countingCeiling` (`:715`) defaulting to `MODEL_NODE_CEILING`, and still only ever **raises** `maxNodes` | The counting allowance stays a counting mechanism; no inherited allowance is widened and existing call sites are unchanged |
| `src/transactions/workingState.ts` | `WorkingViewOutcome` gains `countIncomplete` (`:67`); `createWorkingView` takes `countingCeiling` (`:228`); the boundary is `countingCeiling > maxNodes ? countingCeiling : maxNodes + 1` (`:271`); the count is taken under `countingLimitsOf(modelLimits, countingBoundary)` (`:272`); refusal is `countIncomplete \|\| modelNodes > maxNodes \|\| payloadNodes > maxNodes` (`:275`), with a lower-bound note appended only when the count was incomplete (`:276`) | The boundary the count is taken under is **strictly above** the allowance the figure is compared with, and an incomplete count is refused on its own signal. Exactly-at-limit models still apply |

The mechanism is the directive's first option — an internal exceeded-limit signal — combined with a boundary that
cannot coincide with the comparison. Legitimate exactly-at-limit acceptance is preserved: at an allowance of *n* the
count is taken under *n + 1*, so a model of exactly *n* nodes is counted completely and accepted.

### 15.3 Counting-boundary evidence

Measured through the engine's own traversals against small configurable boundaries — no 100-million-node document is
allocated anywhere in the suite.

| Probe | Result |
|---|---|
| `countShapeNodes` over a two-paragraph model (7 canonical model nodes) at allowance 7 | `modelNodes = 7`, both flags **false** — exact at the allowance |
| the same model at allowance 6 | `modelNodes = 6`, `modelCountIncomplete = true` — capped, and distinguishable from the row above |
| a preserved-payload model at payload allowance 9 | `payloadNodes = 9`, both flags **false** |
| the same model at payload allowance 8 | `payloadNodes = 8`, `payloadCountIncomplete = true`, `modelCountIncomplete = **false**` — the two signals are independent |
| `createWorkingView` with `modelLimits.maxNodes === allowance` at the ambiguous configuration (allowance = boundary) | refused with the **true** figure (13 against an allowance of 12) and `countIncomplete = false`; at allowance 11 the capped figure 12 is reported with `countIncomplete = true` and the lower-bound note |
| `createWorkingView` at the real `MODEL_NODE_CEILING` | `countingBoundary = maxNodes + 1`, so the comparison is never made at the boundary the tally is produced at — an arithmetic property asserted directly in the suite rather than by allocating a ceiling-sized model |
| `countingLimitsOf` invariants | never lowers any limit field; leaves every non-node field untouched; a pinned small ceiling only takes effect when `modelLimits.maxNodes` is also small, which is exactly what production does |

### 15.4 Regression suite

`tests/m14-6-cp0a-counting-boundary.test.ts` — **24 tests**, exit 0.

| Requirement | Coverage |
|---|---|
| Exact model-node allowance | counted completely, both flags false, accepted |
| Model-node allowance plus one | refused with the true figure, no lower-bound note |
| Exact preserved payload-node allowance | counted completely, accepted |
| Preserved payload-node allowance plus one | refused on the payload signal, model signal untouched |
| Incomplete or capped counting | both flags surfaced by `countShapeNodes`; the lower-bound note appears only for an incomplete count |
| Intermediate growth followed by shrinkage | `[setMarks, clearMarks]` over the same range peaks at 11 canonical nodes against an allowance of 10 and refuses, although the published result would have returned to the origin's 7 |
| Refusal before a later command executes | the refusal is raised while rebuilding the view for command 2; `commandsApplied` is **0** and nothing is published |
| Independent final-result allowance | `maxResultNodes` below the result size refuses (`validation.limit-exceeded`) while the same transaction applies at the exact size, with `maxWorkingCopyNodes` held constant |
| Failure atomicity | every refusal case asserts `snapshot === null`, `mapping === null` and the origin's canonical text unchanged |
| Preservation of legitimate exactly-at-limit acceptance | allowance 7 for a 7-node model, allowance 13 for the two-colour model, allowance 9 for the payload model, and `maxResultNodes` 13 all **apply** |

Two additional refusal sites are recorded rather than conflated: an origin state already over the working-copy allowance
is caught by the canonical gate on the private copy (`"the model exceeds the configured node budget…"`,
`"a preserved payload is larger or deeper than the configured allowance permits…"`), and a working copy too small for
the origin content is refused **before any copy is allocated** with `transaction.workingCopyUnavailable`. Both gates
refuse on truncation, so neither carries the ambiguity.

### 15.5 CP0 verification

| Stage | Command | Result |
|---|---|---|
| Strict TypeScript | `tsc -p tsconfig.json --noEmit` | exit 0, no diagnostics |
| Full TypeScript regression | `vitest run` | exit 0, **Test Files 95 passed (95) / Tests 2,056 passed (2,056)**, 0 failures (2,032 across 94 files at the baseline, +24 CP0-A regressions in one new file) |
| CP0-A regressions | `vitest run tests/m14-6-cp0a-counting-boundary.test.ts` | exit 0, **24 passed** |
| WE-M1.4.5-R1 intermediate suite | `vitest run tests/m14-5-r1-intermediate.test.ts` | exit 0, unchanged — every F04 refusal message still matches, including `"13 canonical model nodes and 0 preserved payload nodes against an allowance of 12, where the structural walk alone visited only 11 structures"` |
| Upstream fixtures | `tools/verify-fixture-provenance.mjs` | exit 0, **53 fixtures, 19 accept / 34 refuse**, every fixture matching its recorded upstream SHA-256 against `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| Canonical byte stability | `fixtures-conformance` (7) + `canonical-envelope` (21) + `canonical-writer` (16) + `selection-canonical-stability` (20) | exit 0, **4 files / 64 tests** |
| Revision-family protection | `m14-4-r1-c01-revision-protection` | exit 0, **68 tests** |
| Production build | `vite build` | exit 0, `dist/webeditor-engine.esm.js` **389,527 bytes** — **+690 bytes / +0.18 %** over the closure patch's 388,837 |
| Asset publication | `tools/publish-to-blazor.mjs` | exit 0, `WebEditor/wwwroot/js/engine/index.mjs` **389,527 bytes**, SHA-256 `cdc23689d08e8ff11d867043f7b23f497a9491097cfba456407a38c6cbbd13fb`, byte-identical to `dist/` |
| Playwright | `playwright test` | exit 0, **2 passed** |
| .NET build and tests | `dotnet test WebEditor.slnx` (SDK 11.0.100, net10.0) | exit 0, **122 passed / 0 failed / 0 skipped** |
| Live Blazor interoperability | `tools/run-blazor-interop.mjs` | exit 0, host live after **9 s**, served asset **389,527** chars with SHA-256 `cdc23689d08e8ff11d867043f7b23f497a9491097cfba456407a38c6cbbd13fb` identical to the bundle built in the same run, **2/2** specs |
| Linux CI | runs `47953152922` (63, head `da6988ea…`) and `47954286394` (65, head `4c7de7b0…`) | both conclusion **success**, read back from the GitHub Actions API with engine jobs `147096223380` / `147100144627` and host jobs `147096917673` / `147101046939`; every substantive step success, the conditional browser-diagnostic step skipped. **No CI run exists for the CP0-A head** — the CP0 commits are local pending architectural review of this CP0 |

### 15.6 CP0-A remaining limitations

- The correction is a **counting** guarantee, not full intermediate canonical validation. The gate still does not enforce
  the inherited payload byte allowances (`maxInlineExtensionBytes`, `maxResourceInlineBytes`), for the reason §14.3 A
  records: supported mutations cannot grow payload bytes.
- TD-65 remains open and unchanged in scope: bounded temporary materialization before refusal. CP0-A is **not** an
  exemption from intermediate resource safety and does not close TD-65 — it removes the ambiguity in the count that
  TD-65's deferred prediction would otherwise have to rely on.
- The counting boundary is one node above the comparison allowance, so a model exactly at the boundary is counted
  completely and then refused on its own figure; no legitimate exactly-at-limit model is rejected.
- No CI run is recorded for the CP0-A head, because the CP0 commits are not pushed until the architect accepts this
  checkpoint. Every stage above was executed locally against the CP0-A tree with exit 0.
