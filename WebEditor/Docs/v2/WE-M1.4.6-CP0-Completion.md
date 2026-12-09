# WE-M1.4.6 CP0 — Completion report

Revision: 1.2 | Date: 2026-12-08 | Status: **CP0-A and CP0-B architecturally accepted; CI entry gate satisfied; WP1-WP6 authorized and under way at this checkpoint** — WE-M1.4.6 itself was later **architecturally accepted and verification closed 2026-12-08**, completing WE-M1.4 (see `WE-M1.4.6-Completion.md` §13)

**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; normative
`Docs/Document_JSON_Specification_v2_r0.4.md`; profile `urn:djson:schema:v2:r0.4:profile:m1-flow`; schemaId
`urn:djson:schema:v2:r0.4:profile:m1-flow`. The pinned upstream contract, its fixtures and its expectations are unchanged.

**Repository baseline:** `4c7de7b0164c3e29fd8354861a94c6bc1eaeb8be` (WE-M1.4.5-R1 closure head, working tree clean).
**Authorized work at this checkpoint:** CP0-A (intermediate counting ceiling) and CP0-B (the WE-M1.4.6 integration plan).
Nothing else in WE-M1.4.6 was begun.

---

## 1. Disposition of the WE-M1.4.5-R1 closure review

The architect accepted the WE-M1.4.5-R1 closure patch on: C01 untracked merge-target provenance, C02 origin document ordering
and enumeration reconciliation, C03-B public mapping coordinate-space semantics, C03-C technical-debt reconciliation,
stage-local rebound protection, the internal `StageReplay` representation, the occurrence ledger and public mapping ownership,
atomic multi-command execution, and cumulative work accounting. **TD-55 and TD-64 are formally resolved** and receive their
final closure at this checkpoint. No additional standalone R1 closure or WE-M1.4.5-R2 milestone is required.

The architect's two independently verified Linux CI runs are recorded in repository documentation (`WE-M1.4.5-R1-Completion.md`
§14.4 and §14.5, and `migration-log-v2.md`):

| Run | Run number | Head | Conclusion | Jobs |
|---|---|---|---|---|
| `47953152922` | 63 | `da6988ea6cb805593ee86717b1f0b7640a3eb065` | **success** | engine `147096223380`, host `147096917673` |
| `47954286394` | 65 | `4c7de7b0164c3e29fd8354861a94c6bc1eaeb8be` | **success** | engine `147100144627`, host `147101046939` |

Both were re-confirmed from this environment through the GitHub Actions API (run listing plus per-job step status). Every
substantive step in both jobs succeeded; the only non-executed step is the conditional browser-diagnostic step, which is
skipped by design. Run 64 (`47954089909`, head `715c3673801ee1a84ee8ce005c5377cbd628f3b0`) is also success. The earlier
"outcome could not be read" blocker recorded in the closure entry is therefore **closed**, and the superseded run
`47932365430` (pre-closure head) is no longer the relevant evidence.

**At the time this revision was first written, no CI run existed for the CP head** — the CP0 commits were unpushed pending
architectural acceptance, so the toolchain workflow had not been triggered on them and the full pipeline was executed locally
instead (§5). **That statement is superseded:** the architect accepted CP0, the commits were pushed, and Linux CI run `48102963571`
(run 66) on the CP0 head `855c1ea1650ba5614c60c6332e1b8e09dfc5a460` has since concluded **success**. The run and job identifiers and
the step-level conclusions are recorded in **§9** below, which is also the mandatory entry gate for the WE-M1.4.6 implementation.

---

## 2. CP0-A — investigation result

The five questions the directive required, each answered against source:

| # | Question | Finding |
|---|---|---|
| 1 | Effective maximum working-copy allowance | The origin snapshot's node allowance. `transactionLimitsOf` inherits it and clamps **down only** (`src/transactions/limits.ts:83`; clamping at `:126-131`) |
| 2 | Relationship to `MODEL_NODE_CEILING` | `MODEL_NODE_CEILING = 100000000` (`src/validation/limits.ts:30`). `rejectInvalidModelSettings` validates `maxNodes` **inclusively** against it (`src/validation/limits.ts:169`), so an allowance **exactly equal** to the counting boundary is a legal configuration and the inheritance chain preserves it |
| 3 | Can supported mutation sequences reach the ambiguous boundary? | **Yes.** `workingCopyModelLimitsOf` (`src/transactions/execution.ts:321-331`) narrows the counting allowance to `min(inherited, maxWorkingCopyNodes)`, so the `modelLimits` handed to `createWorkingView` always satisfy `maxNodes === maxWorkingCopyNodes`: the counting allowance and the comparison allowance coincide exactly |
| 4 | Can counting terminate without exposing an exceeded or incomplete count? | **Yes, and it did.** The gate truncates by refusing to descend once a counter reaches its allowance, so the tally is capped at that allowance, and no signal existed that it had stopped early. Both the model-node counter and the preserved payload-node counter could do this independently |
| 5 | Can a later command conceal such an intermediate violation? | **Yes.** The working view is rebuilt after every applied non-final command (`src/transactions/execution.ts:1140`); a shrinking command can bring an oversized intermediate model back inside the allowance before publication, so deferring detection to the mandatory final canonical validation is not sufficient |

**Conclusion: no source-level unreachability proof exists. The counting mechanism was corrected narrowly.**

---

## 3. CP0-A — the correction

Three production files — 86 insertions and 30 deletions — with no public entry point, signature, allowance key, diagnostic
code, status or record shape changed.

| File | Change |
|---|---|
| `WebEditor/EditorEngine/src/validation/model-shape.ts` | `ShapeTally` gains `modelCountIncomplete` and `payloadCountIncomplete`. `runShapeGate`'s `limitFault` takes a `side` (`'model'` or `'payload'`) and sets the matching flag **before** the limit-report latch, so all **10** truncation sites are labelled — payload at `:280`, `:568`, `:687`, `:715`; model at `:307`, `:314`, `:437`, `:490`, `:515`, `:602`. The gate return and `countShapeNodes` surface both flags |
| `WebEditor/EditorEngine/src/transactions/structuralMutation.ts` | `countingLimitsOf(modelLimits, countingCeiling = MODEL_NODE_CEILING)` — still **raise-only**, so no caller can lower a real allowance through it; default behaviour is unchanged |
| `WebEditor/EditorEngine/src/transactions/workingState.ts` | `WorkingViewOutcome` gains `countIncomplete`. `createWorkingView` takes an optional `countingCeiling`, computes `countingBoundary = countingCeiling > maxNodes ? countingCeiling : maxNodes + 1` (`:276`), counts under `countingLimitsOf(modelLimits, countingBoundary)`, and refuses when the tally exceeds the allowance **or** stopped early (`:280`). With the default ceiling the boundary sits at `MODEL_NODE_CEILING`, or at `MODEL_NODE_CEILING + 1` when the allowance already equals that ceiling, so the comparison is never made at the number a capped count produces. A refusal whose count stopped early appends: *"The count stopped at its own boundary, so the figure above is a lower bound and the model is larger still."* |

**What the correction deliberately does not do.** It does not reject legitimate exactly-at-limit models (the boundary is one
above the comparison allowance, not at equality). It does not widen any inherited allowance (`countingLimitsOf` is raise-only
and the boundary is derived from the allowance and the contract's counting ceiling, never from a caller-supplied allowance;
the boundary may reach `MODEL_NODE_CEILING + 1`, which is the counting domain's overflow probe and not a wider resource
allowance - the public model allowance stays `maxNodes`, which is what the refusal is charged against). It does not change the upstream DJSON specification.
It leaves the two structural growth predictions (`structuralMutation.ts:888-890` and `:1165-1170`) unchanged, because each
adds only nodes the walk already charged and their tallies provably cannot reach the boundary. It does **not** move the gate
earlier: TD-65 stays open, and an oversized intermediate model is still materialized once before refusal.

---

## 4. Counting-boundary evidence

All figures below are **measured** output from the engine's own traversals, obtained with a small configurable counting
boundary. No 100-million-node document was allocated anywhere.

### 4.1 Fixture baselines

| Fixture | Walked structures | Canonical model nodes | Preserved payload nodes |
|---|---|---|---|
| two plain paragraphs | 6 | 7 | 0 |
| one bold run | 8 | 9 | 0 |
| one hex-colour run | 8 | 10 | 0 |
| one theme-colour run | 8 | 10 | 0 |
| two colour runs | 10 | 13 | 0 |
| inline `customField` array of *N* numbers | 6 | 7 | *N* + 2 |

The walk/model gap (6 against 7, 10 against 13) is F04's counting-domain difference, re-confirmed rather than assumed.

### 4.2 `countShapeNodes` at the boundary

| Probe | Allowance | Returned | Flags |
|---|---|---|---|
| plain @ 7 | 7 | 7 | none — exact |
| plain @ 6 | 6 | 6 | `modelCountIncomplete` — capped |
| payload7 @ 9 | 9 | 9 | none — exact |
| payload7 @ 8 | 8 | 8 | `payloadCountIncomplete`, and `modelCountIncomplete` **false** |
| payload9 @ 11 | 11 | 11 | none — exact |
| payload9 @ 10 | 10 | 10 | `payloadCountIncomplete` |

The payload/model pair proves the two signals are **independent**: a payload-truncated count does not imply a model-truncated
count.

### 4.3 `createWorkingView` with a pinned counting ceiling

| Probe | Allowance | Ceiling | Outcome | Tally | `countIncomplete` |
|---|---|---|---|---|---|
| plain @ 7 @ 7 | 7 | 7 | accepted | 7 | false |
| twoColour @ 13 @ 13 | 13 | 13 | accepted | 13 | false |
| twoColour @ 12 @ 12 | 12 | 12 | refused | 13 | false — exceeded, count complete |
| twoColour @ 11 @ 11 | 11 | 11 | refused | **12 capped** | **true** — the case the closure patch could not distinguish |
| payload7 @ 9 @ 9 | 9 | 9 | accepted | 9 | false |
| payload8 @ 9 @ 9 | 9 | 9 | refused | 10 | false |
| payload9 @ 9 @ 9 | 9 | 9 | refused | **10 capped** | **true** |
| payload9 @ 9 @ `MODEL_NODE_CEILING` | 9 | ceiling | refused | 11 | false — the real ceiling path still reports its true size |
| payload9 @ 8 @ 8 | 8 | 8 | refused | 9 capped | true |

### 4.4 Public-API behaviour

| Scenario | Outcome |
|---|---|
| Origin state already over the working-copy allowance | refused by the canonical gate on the private copy, at `validation.limit-exceeded` (`SHAPE_LIMIT_CODE`), with the gate's own truncation path named in the reason (`meta` for the model domain, the payload path for the payload domain) — **no ambiguity at this site**, because that gate refuses on truncation |
| Origin fits, an intermediate state exceeds | refused by the working-view gate with `transaction.budgetExceeded`, message naming the allowance and the walked-structure count, plus the lower-bound sentence when the count stopped early |
| Working copy too small for the origin content | refused **before any copy is allocated** with `transaction.workingCopyUnavailable` (twoColour at allowance 10, since the pre-copy bound is walk + 1 = 11) |
| Growth followed by shrinkage (`setMarks` colour → `clearMarks` colour) | **refused at the growth step**, before the shrinking command runs — the concealment path CP0-A exists to close |
| Independent final-result allowance | a result over `maxResultNodes` still refuses; `insertText` surfaces it as `validation.limit-exceeded` (it has no node prediction), `setMarks` and structural commands surface `transaction.budgetExceeded` from their prediction |
| Failure atomicity | a refusal reports `commandsApplied: 0` and publishes no result snapshot and no mapping — the refusal builder in `execution.ts:161-167` hard-codes 0, and the loop counter incremented at `:1132` is discarded by the view rebuild at `:1140`, so a partially executed transaction never reports partial application |
| Legitimate exactly-at-allowance models | still accepted (plain @ 7 @ 7, twoColour @ 13 @ 13, payload7 @ 9 @ 9) |

### 4.5 `countingLimitsOf` invariant

`countingLimitsOf(defaultModelLimits(), 9).maxNodes === 1000000`, **not** 9 — the helper is raise-only. A small pinned
counting ceiling therefore takes effect only when `modelLimits.maxNodes` is also small, which is exactly what production
does. The arithmetic at the real ceiling is pinned directly: at `maxNodes === MODEL_NODE_CEILING` the boundary is
`MODEL_NODE_CEILING + 1`, so a capped tally (`MODEL_NODE_CEILING`) and an exceeded tally are different numbers.

---

## 5. Verification pipeline

Every stage executed on the CP0 head. All exit 0.

| Stage | Command | Result |
|---|---|---|
| Typecheck | `tsc -p tsconfig.json --noEmit` | clean, no diagnostics |
| Unit suite | `vitest run` | **2,056 tests across 95 files**, 0 failures (baseline 2,032 / 94, plus 24 CP0-A regressions in one new file) |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | **53 fixtures**, 19 accept / 34 refuse, every `PROVENANCE.json` hash verified |
| Canonical byte stability | `canonical-envelope`, `canonical-writer`, `selection-canonical-stability`, `fixtures-conformance` | **4 files / 64 tests** |
| Revision-family protection | `tests/m14-4-r1-c01-revision-protection.test.ts` | **68 tests** |
| R1 and closure regressions | `m14-5-r1-intermediate` (12), `m14-5-r1-closure` (18), `m14-5-r1-rebound` (13), `m14-5-r1-records` (17), `m14-5-r1-accounting` (17) | **77 tests** |
| CP0-A regressions | `tests/m14-6-cp0a-counting-boundary.test.ts` | **24 tests** |
| Build | `vite build` | `dist/webeditor-engine.esm.js` 389.52 kB, 54 modules |
| Publish | `node tools/publish-to-blazor.mjs` | `WebEditor/wwwroot/js/engine/index.mjs` **389,527 bytes**, byte-identical to `dist/` |
| Browser | `playwright test` | **2 passed** (Chromium installed for this run) |
| Live Blazor interop | `node tools/run-blazor-interop.mjs` | **2 passed**, host live after 9 s, served asset 389,527 chars with the same SHA-256 as the bundle built in the same run |
| Host | `dotnet test WebEditor.slnx` (SDK 11.0.100, net10.0) | **122 passed**, 0 failed, 0 skipped, 29 s |

The unit suite was run four times during CP0. Three runs reported 95 files / 2,056 tests with 0 failures; one run reported
a single failure in `tests/m13-r1-selection-budgets.test.ts` after 5.4 s for that file. That file passes in isolation on
five consecutive runs and passes in every other full run, and it exercises the M1.3-R1 enumeration allowances rather than
the counting mechanism changed here. It is recorded as a pre-existing timing sensitivity under a 95-worker concurrent run,
not as a CP0 regression; no CP0 change touches it.

### Bundle identity

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `WebEditor/EditorEngine/dist/webeditor-engine.esm.js` | 389,527 | `cdc23689d08e8ff11d867043f7b23f497a9491097cfba456407a38c6cbbd13fb` |
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,527 | `cdc23689d08e8ff11d867043f7b23f497a9491097cfba456407a38c6cbbd13fb` |

Growth over the closure patch's 388,837 bytes is **+690 bytes (+0.18 %)** — the two tally flags, the `side` parameter, the
boundary arithmetic and the appended refusal sentence. Both paths are gitignored (`.gitignore:371` and `:377`), so bundle
identity is reported here rather than committed.

### Commits

| Commit | Content |
|---|---|
| `5013ea58ee8e75cea4d5240c1569aaa3e67bc70b` | **implementation** — the three production files plus `tests/m14-6-cp0a-counting-boundary.test.ts` (4 files, 531 insertions, 30 deletions; production files alone: 86 insertions, 30 deletions) |
| `5cf869734af5f0a0e0fab16b3fef801787f16aed` | **documentation** — the amended `WE-M1.4.5-R1-Completion.md`, `WE-TECHNICAL-DEBT.md`, `WE-SECURITY-REGISTER.md`, `ENGINE_API.md`, `adr/ADR-011-TransactionsAndPositionMapping.md` and `ROADMAP.md`, plus this report and `WE-M1.4.6-IntegrationPlan.md` (8 files, 771 insertions, 47 deletions) |
| the following commit | the appended `migration-log-v2.md` entry (revision 1.25) and the commit-SHA table in this report |

Git reported CRLF→LF normalization warnings on the edited sources; `.gitattributes` pins `text eol=lf` for these paths, so
the committed blobs are LF and the diff is the intended surgical change (verified with `git show --stat`).

### Did CP0 require production code changes?

**Yes.** CP0-A is **not** a documentation-and-tests-only checkpoint: three production files changed, and the correction is
required because the ambiguous configuration is legal and reachable (§2 items 2-5). The documentation deliverables and the
24-test regression suite accompany that correction rather than replacing it.

---

## 6. Documentation delivered at CP0

| Document | Change |
|---|---|
| `WE-M1.4.5-R1-Completion.md` | revision 1.1 → **1.2**; §14.3 A ceiling prose updated to the corrected mechanism; the "one inconclusive corner, reported rather than patched" paragraph replaced; §14.4 CI row replaced with both verified runs and job IDs; §14.5 exit-gate rows 4/6/7 updated; §14.6 acceptance rewritten as **conditional on CP0-A only**, with the architect-accepted items listed and TD-55/TD-64 formally resolved; new **§15** (investigation, correction, counting-boundary evidence, regression suite, CP0 verification, remaining limitations) |
| `WE-TECHNICAL-DEBT.md` | revision 1.21 → **1.23**; TD-55 and TD-64 given final closure; TD-65 reconciled with CP0-A and **retained open**; §24's ceiling paragraph corrected where it asserted no narrow correction exists; C03A row updated; new **§25** |
| `WE-SECURITY-REGISTER.md` | revision 1.21 → **1.22**; SEC-08's engine half extended with the counting-distinguishability guarantee; revision 1.21's superseded reasoning explicitly corrected |
| `ENGINE_API.md` | revision 1.16 → **1.17**; the header's stale command-kind names corrected to the seven kinds as they are in code; §9.4 working-copy allowance paragraph extended; new revision note |
| `adr/ADR-011-TransactionsAndPositionMapping.md` | status records WE-M1.4.5-R1 **finally accepted and closed** at CP0; the C03A row corrected; new **WE-M1.4.6 CP0 amendments** section |
| `ROADMAP.md` | revision 1.14 → **1.15**; WE-M1.4.5-R1 and its closure patch finally accepted; WE-M1.4.6 CP0 recorded as authorized and delivered; the WE-M1.4.6 implementation row kept **not yet authorized** |
| `migration-log-v2.md` | revision 1.24 → **1.25**, one appended entry (historical entries not edited) |
| `WE-M1.4.6-IntegrationPlan.md` | **new** — CP0-B, WP1-WP6, plan only |
| `WE-M1.4.6-CP0-Completion.md` | **new** — this report |

---

## 7. Remaining limitations

1. **TD-65 stays open.** The intermediate gate still runs at view rebuild, so an oversized intermediate model is still
   materialized once before it is refused. CP0-A made the *count* trustworthy; it did not move the check ahead of the
   materialization it bounds. TD-65 is explicitly **not** exempted from intermediate resource safety by this correction.
2. **No pre-materialization shape-growth prediction exists.** TD-62 keeps the per-command prediction a lower bound; moving
   the intermediate check earlier requires a checkpoint authorized to add that prediction.
3. **Payload byte allowances are not enforced by the intermediate pass.** `maxInlineExtensionBytes` and `maxResourceInlineBytes`
   are enforced by the validator at snapshot creation. That remains safe because supported mutations cannot grow payload
   bytes (`relocationAuthorized` refuses to relocate `ext:` or non-authorized inline kinds and any carrier-bag-bearing item or
   mark; a mark command creates no payload of its own), so intermediate payload bytes are a subset of what the origin snapshot
   already carried.
4. **The counting boundary is internal and configurable only through model limits.** The test mechanism pins a small
   `modelLimits.maxNodes` together with a small `countingCeiling`; there is no new public option, by design.
5. **No CI run for the CP0 head.** The commits are unpushed pending acceptance; CI evidence for CP0 is the local pipeline
   above plus the two architect-verified runs for the accepted closure heads.
6. **TD-42, TD-52, TD-62, TD-63 and TD-66 are retained unchanged.** CP0-A changes no acquisition route, no mapping
   representation and no charge model.
7. **WE-M1.5-relevant gaps identified but not implemented:** no history or undo/redo; no inverse mapping — `mapPosition`
   and `mapSelection` map origin → result only and cannot answer "where did this come from"; the occurrence ledger is
   transaction-local and discarded at publication, so it cannot serve as cross-transaction provenance; and the stage records
   retained for a published mapping's lifetime (TD-66) are the nearest existing structure to a history record but must not be
   repurposed without an architectural decision.
8. **WP1-WP6 remain unimplemented.** This checkpoint delivers the plan and the CP0-A correction only.

---

## 8. Architectural checkpoint

CP0-A and CP0-B are complete and were submitted for architectural review. WE-M1.4.5-R1 final acceptance was recorded as
conditional only on CP0-A, which is delivered. **The architect has since accepted CP0** (see §9): CP0-A's counting-distinguishability
architecture is accepted, CP0-B revision 1.0 is approved subject to the O01-O04 and AD-I01-AD-I04 amendments, WE-M1.4.5-R1 receives
architectural acceptance, and the WE-M1.4.6 integration implementation (WP1-WP6) is authorized on a successful CI conclusion for
the CP0 head. **WE-M1.5 and WE-M1.6 remain unauthorized.**

---

## 9. CP0 acceptance and the CI entry gate (revision 1.1)

### 9.1 Governance — three distinct states

Per observation O04, the three states are recorded separately and are not conflated anywhere in repository documentation:

| State | WE-M1.4.5-R1 | WE-M1.4.6 CP0 | WE-M1.4.6 |
|---|---|---|---|
| **Implementation complete** | complete at the closure head `4c7de7b0…` | complete at `5013ea58…` (implementation), `5cf86973…` (documentation), `855c1ea1…` (migration log) | in progress — WP1 committed, WP2 committed, WP3-WP6 outstanding |
| **Architecturally accepted** | **accepted 2026-12-08** (conditional acceptance recorded earlier; unconditional acceptance recorded at CP0 acceptance) | **accepted 2026-12-08** — CP0-A accepted, CP0-B revision 1.0 approved with amendments | **not accepted** — awaiting the WE-M1.4.6 architectural review |
| **Verification closed** | **closed 2026-12-08** by the successful conclusion of CI run `48102963571` on the CP0 head | closed — the local pipeline (§5) plus run 66 | not closed |

The architect's disposition: CP0-A's explicit `modelCountIncomplete` / `payloadCountIncomplete` signals, the raised internal
counting boundary and the intermediate refusal mechanism satisfy the required counting-distinguishability architecture; **TD-55
and TD-64 are formally resolved**; no additional standalone CP0 correction and no WE-M1.4.5-R2 milestone is required.

### 9.2 The mandatory CI entry gate

The architect retrieved Linux CI run `48102963571` while its status was still `in_progress`. The gate required confirming a
**successful** conclusion before WP1-WP6 began. It was re-read from this environment through the GitHub Actions API (run record
plus per-job step status):

| Field | Value |
|---|---|
| Run id | `48102963571` |
| Run number | **66** |
| Workflow | **WE-M1 toolchain verification** (`.github/workflows/we-m1-toolchain.yml`, workflow id `434924582`) |
| Head | `855c1ea1650ba5614c60c6332e1b8e09dfc5a460` (the authorized WE-M1.4.6 baseline) |
| Attempt event | `master` branch push, run attempt 1, actor `MarbleTree`, title "WE-M1.4.6 CP0: migration log entry and commit identifiers" |
| Created / completed | 2026-12-08T16:12:10Z → 2026-12-08T16:14:54Z |
| Status | `completed` |
| **Conclusion** | **`success`** |

| Job | Job id | Conclusion | Steps that ran |
|---|---|---|---|
| `engine` | `147606935070` | **success** | toolchain pin and version record; `npm ci`; **TypeScript strict type check**; **Editor engine build** (which publishes the Blazor asset); **upstream fixture provenance verification**; **Vitest unit tests**; Chromium install for Playwright; **Playwright browser smoke tests**; **live Blazor host browser interop test** |
| `host` | `147607819172` | **success** | checkout and toolchain pin; `npm ci`; **publish the engine bundle into the Blazor asset root**; .NET toolchain version; **restore .NET dependencies**; **build .NET host**; **publish .NET host and verify the generated engine asset is in the publish output**; **.NET tests** (xUnit, bUnit, Blazor JS interop) |

The only non-executed step in either job is `Upload browser failure diagnostics`, which is skipped by design when no browser
failure artifact exists. **No substantive step failed, so no substantive implementation defect was exposed at the gate** and the
directive's fallback path ("report and resolve before proceeding") does not apply.

### 9.3 Consequences recorded

1. **WE-M1.4.5-R1 verification closure is recorded** — the milestone's implementation, architectural acceptance and verification
closure are all now satisfied, and no WE-M1.4.5-R2 exists.
2. **CP0 acceptance is recorded** — no further CP0 architectural review is required.
3. **WP1-WP6 proceed directly** on the authorized baseline `855c1ea1650ba5614c60c6332e1b8e09dfc5a460`, in the planned order,
   under the amendments O01-O04 and AD-I01-AD-I04.
4. **WE-M1.4.6 itself is not described as accepted anywhere** — at this checkpoint its own architectural review was still outstanding,
   and the WE-M1.4 final acceptance was subject to that review. *(Recorded as of CP0; superseded 2026-12-08, when WE-M1.4.6 was
   architecturally accepted and verification closed and WE-M1.4 was declared formally complete — see `WE-M1.4.6-Completion.md` §13.)*
