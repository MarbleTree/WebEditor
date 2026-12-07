# WE-M1.4.5-R1 — Mapping composition and transaction safety hardening: completion report

Revision: 1.0 | Date: 2026-12-07 | Scope: WebEditor v2 engine, `src/transactions`

Authority: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`.
Repository baseline: `3ee5ed2adb7ce3050f796c47f03f104c7e288fa8` (WE-M1.4.5 documentation and CI evidence).
Implementation under review: `e729f53a63f18827cbb5b5113734d5d028991cde`.
Pre-implementation plan: `WE-M1.4.5-R1-MappingPlan.md` (written before the code, as the directive requires).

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
correction composition, re-confirmed against the corrected rebound lifecycle).

**Retained unchanged:** TD-42 (the deferred owned-model copy; the working-copy bound is still `origin structural
node count + 1`, now measured in the canonical model-node domain), TD-52 (compact structural address mapping; extended
by the stage-record retention noted in F02), TD-62 (final-result node prediction stays a lower bound), TD-63 (no public
per-transaction work report).

**New debt (WE-TECHNICAL-DEBT.md §23):** TD-65 — the intermediate shape gate runs when the working view is rebuilt,
so an oversized intermediate state is materialized once before the refusal rather than being predicted before
materialization; TD-66 — the stage-relative replay records are retained in full for the mapping's lifetime, so a long
transaction holds O(commands) internal stage records.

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
