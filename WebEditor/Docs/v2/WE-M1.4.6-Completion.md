# WE-M1.4.6 — Integration and Verification: completion report

Revision: 1.6 | Date: 2026-12-08 | Status: **architecturally accepted and verification closed; WE-M1.4 formally complete within its authorized scope**

| Field | Value |
|---|---|
| Authorized baseline | `855c1ea1650ba5614c60c6332e1b8e09dfc5a460` (the CP0 head) |
| Pinned upstream | `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` |
| CP0 entry gate | Linux CI run `48102963571` (run 66) on the authorized baseline — conclusion **`success`** |
| Milestone head | `2b336653d018e8cb6db165790d30393ec0432ce6` — the implementation and WP6 documentation commit. Everything after it on `master` is a documentation-only CI-evidence or wording entry, so no branch-tip SHA is quoted as "current"; the last recorded CI run is 74 on `19d57748427097e38201e904cc9bc881f655cb3f` |
| Milestone CI | Linux CI runs `48186839645` (run 67, the principal implementation evidence), `48187861946` (run 68) and `48190781706` (run 74, the reviewed documentation head) — all **`success`** |
| Architectural acceptance | **accepted 2026-12-08** — reviewed head `19d57748427097e38201e904cc9bc881f655cb3f`, implementation head `2b336653d018e8cb6db165790d30393ec0432ce6`. WE-M1.4.6 architectural acceptance **and** verification closure are granted, and **WE-M1.4 is formally complete within its authorized scope**. No WE-M1.4.6-R1 or further corrective checkpoint is required (§13) |
| Nature of the milestone | verification and consolidation. No capability was added; one substantive defect was found and fixed (AD-I02) |

---

## 1. Disposition and authority

The authorization accepted CP0-A, approved `WE-M1.4.6-IntegrationPlan.md` revision 1.0 with amendments O01-O04 and
AD-I01-AD-I04, gave WE-M1.4.5-R1 architectural acceptance with TD-55 and TD-64 formally resolved, and authorized
WP1-WP6 on condition that CI run `48102963571` — `in_progress` at the time of the review — concluded successfully.

That condition was checked before any WP work: the run completed with conclusion **`success`** (see §7.3), so the
authorization's fallback path ("if CI exposes a substantive implementation defect, report and resolve it before
proceeding") did not apply, WE-M1.4.5-R1's verification closure was recorded, and WP1-WP6 proceeded in the planned order.

The packages were executed in the plan's order with one recorded deviation: WP2 landed before WP1, because the
independently specified command results WP2 needed were the reference the WP1 surface audit had to be written against.
Both are complete; the deviation is recorded in `migration-log-v2.md`.

---

## 2. WP1 — Public API consolidation

`tests/m14-6-public-api-audit.test.ts` — **57 tests** at commit `19b8ef7fd6660602230ca2fd970920bd68818530`.

**Finding: no production change was required.** The exported surface already equalled the surface `ENGINE_API.md` and
ADR-011 describe, so WP1 landed as a pinned audit rather than a diff.

| Audit area | What is proved |
|---|---|
| Exported surface | the engine entry point exports exactly the accepted names; the transaction layer exports exactly its four entry points plus its layer record; no transaction internal is reachable from either surface; the layer inventory marks the transaction layer implemented and the deferred layers deferred; the surface offers no capability the milestone did not authorize |
| Command vocabulary | the seven authorized kinds (`insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`) are the whole vocabulary — each passes a vocabulary proof, eight unauthorized kinds refuse before anything runs, and a field outside the vocabulary is refused rather than tolerated |
| Transaction options | the caller's option record is neither mutated nor retained behind the outcome; an option field outside the accepted set is refused, not ignored; a malformed allowance record is refused rather than defaulted; a supplied allowance narrows the snapshot allowance and **cannot widen it** |
| Result contracts | `applied` publishes a snapshot, a mapping and the applied count; an empty command list and a provably empty text edit are committed no-change outcomes decided **before any copy**; a semantic refusal publishes nothing and names its code; a validation fault answers `invalid`, not `refused`; an unproven snapshot is refused before its content is read |
| Ownership | origin and result are owned snapshots; a JSON round-trip of a snapshot or a mapping is not owned and cannot run a transaction; a hand-written mapping record is refused; a position from another snapshot is refused rather than rebased |
| Stage offsets and addresses | a step acting on an origin occurrence carries an origin-qualified container; a split names its created tail by the result snapshot; a later command addressing a shifted sibling still names the occurrence, not the position; no published address is fabricated — every address resolves in the snapshot that names it; created content is named only as a split target, never as a step container; a later command records the stage offset rather than the caller offset |
| Determinism and immutability | serializing one published snapshot twice answers the same text; the same transaction run twice answers the same canonical text; the mapping record, its lists, and every step, address and path inside it are frozen |

No public API expansion was introduced anywhere in the milestone.

---

## 3. WP2 — Integrated command verification

`tests/m14-6-integrated-commands.test.ts` — **21 tests** at commit `abfd62614dbd2d77071beb8a096b339816d4c03f`.

Per AD-I01 every case below carries an independently authored expectation — literal canonical document content, logical
text, formatting, authored occurrence identities, structural addresses, mapped positions and refusal codes — and the engine's
own single-command resolution is never the sole oracle.

| Area | Cases |
|---|---|
| Each authorized command individually | `insertText` inserts a grapheme cluster and leaves every other container alone; a multi-code-point flag counts as two grapheme clusters; `deleteSelection` removes across a formatting boundary; `replaceSelection` substitutes text and keeps the untouched run's formatting; `splitBlock` authors the tail identity where the caller asked and keeps the marked run in the tail; `mergeBlocks` retains the first identity, retires the second and keeps both runs; `setMarks` replaces one kind and preserves every other mark verbatim; `clearMarks` removes the named kind and lets local normalization join the runs |
| Protected content | a run carrying a revision-family mark is protected from a mark change, and the same run is protected from a text edit |
| Supported nesting | a list item's paragraph, a blockquote's paragraph and a table cell's paragraph each take an insertion through the same entry point |
| Mixed families | several structural transformations followed by a text and a mark mutation (the transaction AD-I01 requires); a mark family and a text family composing on one container |
| Refusal and atomicity | a command addressed at a container an earlier command retired refuses the whole transaction; a mapped selection an earlier split pushed across a container boundary refuses; a malformed command refuses the whole list without executing a prefix; a refusal after an applied prefix publishes nothing; an unauthorized command kind refuses without executing a prefix |
| No-change | an empty insertion is a no-change that hands back the origin snapshot and an empty mapping |
| Live vocabulary | each supported kind executes rather than reporting an unavailable primitive; `mergeBlocks` executes on adjacent compatible paragraphs |

Unrelated content is asserted unchanged in every case. The existing coverage and refusal matrix is preserved: the
77-test R1 and closure suites and the 68 revision-family protection tests all still pass unchanged.

---

## 4. WP3 — Mapping integration

`tests/m14-6-mapping-integration.test.ts` — **32 tests** at commit `d90e7f6a656516246f89d24da69f3c15f420b164`.

| Lifecycle area | Result |
|---|---|
| Origin → ordered actual transformations → final result | a mixed transaction publishes its steps in execution order and produces the independently specified document; it publishes exactly the occurrence that moved, once; an origin caret reaches the independently specified result caret; a transaction that moves no occurrence publishes no corrections |
| Multiple structural rebounds | four stages run in the supplied order and publish one mapping; the final document is the independently specified one; a caret inside an occurrence two earlier commands moved still maps; a later command naming a displaced origin address reaches the occurrence that address named |
| Created and retired provenance | content a command created is never published as a net correction; content a command retired is never published as a surviving correction; a retired occurrence maps into the surviving one; each published correction names the same authored occurrence on both sides |
| Ordering (AD-I02) | a heterogeneous standard document publishes corrections in traversal order; an extension block carrying `items` and `blocks` publishes `items` corrections first; one carrying `rows` and `blocks` publishes `rows` corrections first; an ancestor occurrence is published before every occurrence below it; a net correction only ever names a structural occurrence |
| Selection affinity | forward and backward selections keep their anchor/focus roles; endpoints that cross a split land in the right containers; a logically collapsed selection maps to one caret; a caret at an insertion boundary follows its own affinity; an explicit affinity override relabels the mapped caret without replaying it; an unsupported override refuses rather than being ignored |
| Immutability and fabrication | published mapping records cannot be written through; a fabricated record is refused; a mapping round-tripped through JSON is refused; a position belonging to another snapshot is refused rather than rebased; a position from the result side is refused; the origin snapshot is unchanged by the transaction and its mapping |

### The ordering defect AD-I02 found

The publication sort compared **container names**, which agrees with canonical traversal order for every standard block
kind — a table's `columns` then `rows` is already alphabetical in traversal order — but reverses for an `ext:` block, the
only block kind the accepted validator lets carry more than one child container. For `items`/`blocks` and `rows`/`blocks`
the name order ranked the nested `blocks` container first, while traversal order ranks it last.

The fix is narrow and does not redefine document order: a single shared `compareDocumentOrder(first, second)` plus the
`CHILD_CONTAINERS` vocabulary in `src/traversal/types.ts`, used by `src/transactions/execution.ts` and delegated to by
`src/selection/story.ts`, so publication order and traversal order cannot drift apart again. Registry, metadata and
preserved payload paths are excluded from the comparison — a net correction only ever names a structural occurrence.

---

## 5. WP4 — Browser module and Blazor interoperability

Commit `45e319085b15966e16e17b66900bf5259a927634`. The compiled production bundle is exercised through the real browser
boundary and the live Blazor host, with independently specified expectations (AD-I03).

| Harness | Coverage |
|---|---|
| `e2e/engine/transaction-runtime.spec.ts` (2 tests) | the compiled module runs the transaction and mapping contract in a browser; the served module is byte-identical to the published bundle |
| `e2e/blazor/transaction-verification.spec.ts` (7 tests) | canonical DJSON loading, owned snapshot creation and byte-stable canonical output; `insertText` edits one container and maps a caret past the insertion; `setMarks` divides the run and leaves caret positions alone; `splitBlock` authors the tail identity and corrects the displaced sibling; a mixed transaction runs structural, text and mark commands atomically and maps a selection; a refusal is typed, publishes nothing and leaves the origin intact; JSON round-tripped snapshots and mappings are refused instead of adopted as owned engine objects |
| `wwwroot/js/engine-interop/verification.mjs` + `Components/EngineInterop.razor` | the Blazor host imports the compiled module through JS interop and keeps JavaScript engine ownership across the boundary |
| `WebEditor.Tests/EngineInteropTests.cs` (4 tests) | the published asset's identity, and that the engine and verification modules are each imported exactly once |
| `tools/run-blazor-interop.mjs` | drives the live host and now blocks on the SHA-256 of **both** served assets |

Served-asset identity measured in the run behind this report:

| Served asset | Size | SHA-256 |
|---|---|---|
| `/js/engine.mjs` | 389,556 chars | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| `/js/engine-interop/verification.mjs` | 14,568 chars | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

The browser-independent engine architecture is preserved: nothing in the engine imports a browser or host API. No
production editing UI, rendering architecture or Developer Playground was introduced. The fact that the verification harness
is served from the production asset root is recorded as **TD-67**.

---

## 6. WP5 — Consolidated resource and performance baseline

`WE-M1.4-Performance-Baseline.md` §21, produced by `tools/measure-m1-4-6-consolidated.mjs` against the built WE-M1.4.6
bundle at commit `fcbeafaec9390498a786bf1507aa37b78265409c`.

Provenance is stated in the section: node v26.14.0 on Windows 10.0.26142, x64, one unloaded process per scenario, 200 ms
warmup and 20 ms probe, iteration count derived from a 1,200 ms budget, single runs. Machine load is the dominant source of
variance — the same scenario measured 2.4-3.5× slower under contention — so the rows are order-of-magnitude evidence, and
no statistical significance is claimed.

| Kind | Rows |
|---|---|
| `elapsed` | 20,000-unit container edit (2.3993 ms/op, touched-occurrence charge 4); 600-sibling `splitBlock` (17.7496 ms/op, 599 published corrections); three splits plus `setMarks` (37.6461 ms/op); repeated public position and selection mapping (0.0038 / 0.0302 ms/op across widths, 0.1112 / 0.2599 ms/op at a 30-step address); wide-document correction publication; early and late refusals (0.0079 ms/op refused vs 0.4256 ms/op applied); no-change planning (0.1341 ms/op, decided before any copy); the CP0-A gate rows (applied 0.2114, refused one node below 0.0483, capped-count refusal 0.1361, intermediate peak with a shrinking second command 0.1108) |
| `proxy` | the charge figures — 1,794 corrections charged while 599 net records are published, and the allowance bisection charges 13 (model) / 10 (payload) / 11 (intermediate peak) — are labelled as charges, not latencies |

Applied and refused transactions are separated in every row. The retained costs are named with their evidence: TD-42
(2.3993 ms/op), TD-52 (1,794 charged vs 599 published, 1,209 working-copy nodes), TD-62, TD-63, TD-65 and TD-66.
Mapping cost is flat in sibling width and scales with address depth. No optimization was attempted.

Bundle growth is decomposed rather than attributed to one milestone: 388,157 (WE-M1.4.5-R1) → 388,837 (closure patch,
+680) → 389,527 (CP0-A, +690) → **389,556** (this milestone's ordering correction, +29) — +1,399 bytes, +0.36 %.

---

## 7. Verification pipeline

Every figure below was measured in the run that produced this report, at head `343e8d8bf6eaf29bada861f12cc69f52086b6fca`
with only documentation changed since, on node v26.14.0 and .NET SDK 11.0.100.

| Step | Command | Exit | Result |
|---|---|---|---|
| Strict TypeScript check | `tsc -p tsconfig.json --noEmit` | 0 | no diagnostics |
| Complete TypeScript regression suite | `vitest run` | 0 | **99 files / 2,181 tests** |
| Fixture provenance | `node tools/verify-fixture-provenance.mjs` | 0 | **53 fixtures**, 19 accept / 34 refuse |
| Canonical byte-stability | `vitest run byte-stability` | 0 | 4 files / **64 tests** |
| Revision-family protection | `vitest run revision-family` | 0 | **68 tests** |
| R1 and closure suites | `vitest run m14-5-r1 m14-5-closure` | 0 | 5 files / **77 tests** |
| WE-M1.4.6 integration suites | `vitest run m14-6` | 0 | 5 files / **149 tests** |
| Production build | `vite build` | 0 | 389.55 kB |
| Asset publication | `node tools/publish-to-blazor.mjs` | 0 | **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Playwright (engine) | `playwright test` | 0 | **4 tests** across 3 specs |
| Live Blazor interop | `node tools/run-blazor-interop.mjs` | 0 | **9 tests** across 2 specs, both served assets identity-verified |
| .NET restore / build / publish | `dotnet restore`, `dotnet build WebEditor.slnx -c Release`, `dotnet publish WebEditor/WebEditor.csproj -c Release` | 0 / 0 / 0 | 0 warnings, 0 errors; the generated engine asset is in the publish output at the same size and hash |
| .NET tests | `dotnet test WebEditor.slnx` | 0 | **123 passed / 0 failed / 0 skipped** (24 s) |

### 7.1 Regression preservation

| Required baseline | Measured |
|---|---|
| 2,056 TypeScript tests across 95 files | **2,181 across 99** — the four new files are `m14-6-public-api-audit`, `m14-6-integrated-commands`, `m14-6-mapping-integration`, `m14-6-o02-counting-consumers`; no inherited test was weakened |
| 122 .NET tests | **123** — the extra test is the WP4 interop test in `EngineInteropTests.cs`; the difference is reported rather than reconciled silently |
| 53 pinned upstream fixtures | 53 |
| 64 canonical byte-stability tests | 64 |
| 68 revision-family protection tests | 68 |
| 77 multi-command R1 and closure tests | 77 |
| 24 CP0-A counting-boundary tests | 24 |

### 7.2 Commits

| Commit | Content |
|---|---|
| `1af4cbf59cc3298dc686b210ca75907fa24cc65a` | O01 counting comments, O02 consumer audit and regressions, O03 fixture hoist |
| `abfd62614dbd2d77071beb8a096b339816d4c03f` | WP2 integrated command verification |
| `19b8ef7fd6660602230ca2fd970920bd68818530` | WP1 public API audit |
| `5cf3596a5182c35b7531916051f424bd63a06fc2` | CP0 acceptance and the CI entry gate recorded |
| `d90e7f6a656516246f89d24da69f3c15f420b164` | WP3 mapping integration and the AD-I02 ordering correction |
| `45e319085b15966e16e17b66900bf5259a927634` | WP4 browser and Blazor interoperability |
| `fcbeafaec9390498a786bf1507aa37b78265409c` | WP5 consolidated performance baseline |
| `343e8d8bf6eaf29bada861f12cc69f52086b6fca` | O03 verification-harness worker cap |
| `2b336653d018e8cb6db165790d30393ec0432ce6` | WP6 documentation reconciliation and this completion report (`migration-log-v2.md` revision 1.27) |
| `9cf0b4654f55c2e0485322051f9efe9c63a2594b` | the CI-evidence entry (`migration-log-v2.md` revision 1.28) |
| `85cfc9952bb3f901dbbf064a582d8297f8c0f0f2` | the readiness-gate mapping (§10.1) |
| *(the entries that follow)* | documentation-only accuracy corrections to this report and the migration log — head references, the checkpoint table and this log's own entry. No production file is touched, and the tail is not enumerated by SHA for the reason given in §7.3 |

### 7.3 CI identifiers and conclusions

| Run | Number | Head | Conclusion |
|---|---|---|---|
| `47953152922` | 63 | `da6988ea6cb805593ee86717b1f0b7640a3eb065` | `success` |
| `47954286394` | 65 | `4c7de7b0164c3e29fd8354861a94c6bc1eaeb8be` | `success` |
| `48102963571` | 66 | `855c1ea1650ba5614c60c6332e1b8e09dfc5a460` | `success` — jobs `engine` `147606935070` and `host` `147607819172`, every substantive step success |
| `48186839645` | 67 | `2b336653d018e8cb6db165790d30393ec0432ce6` (implementation plus WP6 documentation) | `success` — jobs `engine` `147904013620` and `host` `147905088605`, every substantive step success |
| `48187861946` | 68 | `9cf0b4654f55c2e0485322051f9efe9c63a2594b` (the CI-evidence documentation entry) | `success` — jobs `engine` `147907572221` and `host` `147908506121`, every substantive step success |
| `48190781706` | 74 | `19d57748427097e38201e904cc9bc881f655cb3f` (the reviewed documentation head at acceptance) | `success` — the architect's own independent read; the run re-executes the same pipeline over unchanged engine code |

Run 67 is the milestone's own CI evidence: workflow **WE-M1 toolchain verification** (`.github/workflows/we-m1-toolchain.yml`,
workflow id `434924582`), `master` push, attempt 1, created 2026-12-08T23:27:21Z, completed 2026-12-08T23:30:32Z, both jobs
on `ubuntu-24.04`. Run 68 repeats the same workflow on the documentation-only commit that records run 67, created
2026-12-08T23:33:43Z and completed 2026-12-08T23:36:42Z; no further CI record was transcribed at the time of that entry, since
each CI-evidence entry is itself a documentation-only commit. For the same reason no branch-tip SHA is quoted anywhere in this
report as "current" — the act of recording the tip moves it.

Run 74 is the architect's own independent verification of the reviewed documentation head `19d5774…`, conclusion `success`. The
architect's acceptance directive states the rule that settles the recursion: **an endless sequence of documentation commits
recording CI results for previous documentation-only commits is not to be created.** The recorded set is therefore runs 66
(the CP0 entry gate), 67 (the principal implementation evidence), 68 and 74 (documentation heads), and the closure documentation
this section now sits in is deliberately not given its own CI row.

| Job | Job id | Conclusion | Steps that ran |
|---|---|---|---|
| `engine` | `147904013620` | **success** | toolchain pin and version record; `npm ci`; **TypeScript strict type check**; **Editor engine build** (publishes the Blazor asset); **upstream fixture provenance verification**; **Vitest unit tests**; Chromium install; **Playwright browser smoke tests**; **live Blazor host browser interop test** |
| `host` | `147905088605` | **success** | checkout and toolchain pin; `npm ci`; **publish the engine bundle into the Blazor asset root**; .NET toolchain version; **restore**; **build .NET host**; **publish .NET host and verify the generated engine asset is in the publish output**; **.NET tests** (xUnit, bUnit, Blazor JS interop) |

The only non-executed step in either job is `Upload browser failure diagnostics`, skipped by design when no browser failure
artifact exists. No substantive step failed, so exit-gate row 8 is closed by CI as well as by the local pipeline.

---

## 8. Observations O01-O04

| Observation | Reconciliation |
|---|---|
| **O01 counting documentation** | `WE-TECHNICAL-DEBT.md` §25 now states the real boundary expression, `countingCeiling > maxNodes ? countingCeiling : maxNodes + 1`, and says explicitly that the boundary is an internal counting limit and **not** an allowance. The stale comment claiming that structural traversal alone proves the whole model is small enough to count is removed from `workingState.ts`. Structural occurrences, canonical model nodes and preserved payload nodes are named as three distinct counting domains. The completion report's illustrative formula is reconciled with the implementation. TD-65 keeps its exact bounded-materialization limitation |
| **O02 existing counting consumers** | every `countShapeNodes` consumer is audited in §25: the working-view gate (the only site that reads the incompleteness flags), the structural split prediction (`structuralMutation.ts:893-895`), the structural merge prediction (`:1170-1174`), the mark mutation prediction (`markMutation.ts:995-996`) and the nested formatting and mark-value counting. The two reasons an incomplete count cannot reach a resource-safety decision at the prediction sites are recorded (the site count is taken immediately after the working-view gate; the tally allowance is at least `MODEL_NODE_CEILING` while the comparison allowance is clamped to at most it), and 15 regressions in `m14-6-o02-counting-consumers.test.ts` pin the behaviour. No correct prediction mechanism was redesigned |
| **O03 intermittent regression failure** | settled to a mechanism, not a rerun: vitest 5.1.2 with `isolate: true` spawns one fork per test file (99 at this head), heavy forks peak above the 384 MB container limit, and under pressure a fork dies with exit code 134 — which surfaces as one failed file with **no assertion failure**, varying only by scheduling. The fix is `test.maxWorkers: 8` in `vitest.config.ts` (a documented harness adjustment; `poolOptions.forks.maxForks` is rejected by the installed schema with TS2769), plus hoisting the 65,537-run selection-ceiling fixture to describe scope so it is built once. Every resource and correctness assertion is preserved. Four consecutive full-suite runs passed after the change; the historical exit-134 instance is inferred from the reproducible mechanism, and that inference is stated rather than presented as a captured log |
| **O04 governance** | implementation completion, architectural acceptance and verification closure are kept distinct throughout. The report was written while WE-M1.4.6 was implementation-complete only; §13 now records the architect's acceptance and verification closure as separate later events, and §12 shows the three states side by side |

---

## 9. Amendments AD-I01-AD-I04

| Amendment | Evidence |
|---|---|
| **AD-I01 independent expectations** | WP2's 21 cases and WP3's 32 cases carry authored literal expectations for canonical content, logical text, formatting, occurrence identities, structural addresses, position and selection mappings, refusal codes and origin preservation; at least one transaction contains multiple structural transformations followed by text and mark mutation; unrelated content is asserted unchanged; the engine's own single-command resolution is retained as a secondary check only |
| **AD-I02 structural ordering** | §4 above: the real supported child-container and ID-bearing occurrence vocabulary is compared, `ext:` containers included, registry/metadata/payload paths excluded; the discrepancy was resolved narrowly in favour of the accepted traversal order |
| **AD-I03 actual browser and Blazor verification** | §5 above: 4 Playwright engine tests, 9 live-host tests, both served assets hash-verified, engine ownership preserved, JSON round-tripped records refused |
| **AD-I04 history architecture undecided** | the plan's WE-M1.5 section states forward-only mapping as the current fact and lists per-command snapshots, per-command inverses, transaction-level snapshot history and a persistent structural log as **candidate** designs, designating none as required; nothing was implemented |

---

## 10. WE-M1.4 exit gate — complete, with actual evidence

All fourteen rows are closed below, and the architect's WE-M1.4.6 acceptance confirms the gate as a whole: **WE-M1.4 is formally
complete within its authorized scope**.

| # | Gate | Closed by | Evidence in this milestone |
|---|---|---|---|
| 1 | Every authorized command implemented with explicit scope and refusal behaviour | WP2 — all seven individually exercised against independently specified results, unauthorized kinds refused |
| 2 | All changed result snapshots produced through the accepted validation and construction path | WP2 — every `applied` result passes the mandatory final canonical validation |
| 3 | Failed transactions leave the origin unchanged and publish no partial results | WP2 atomicity rows (malformed command, refusal after an applied prefix, retired-container address, cross-boundary selection) |
| 4 | Position and selection mappings transaction-bound, immutable, deterministic | WP3 immutability and fabrication rows; WP1 frozen-record rows |
| 5 | Multi-command coordinate semantics implemented and tested | WP3 items 1-8 including four-stage rebounds and displaced origin addresses |
| 6 | Canonical identity, references, formatting and opaque content preserved | WP2 identity/formatting rows plus the 64 byte-stability tests and 68 revision-family protection tests |
| 7 | No-change transactions preserve original snapshot identity | WP2 and WP1 no-change rows, decided before any copy |
| 8 | All inherited and new verification suites pass | §7 — 2,181 TypeScript tests, 123 .NET tests, 53 fixtures, 64 byte-stability, 68 protection, 77 R1/closure, 149 WE-M1.4.6 |
| 9 | Resource behaviour and performance documented | WP5 §21 with `elapsed`/`proxy` labelling and retained TD evidence |
| 10 | No WE-M1.5 functionality introduced | WP3 boundary; no history, undo/redo, inverse mapping or command log exists, and the WP1 surface audit proves none is exported |
| 11 | The completion report accurately reflects the implementation | every figure in this report was measured in the run that produced it |
| 12 | The public API is exactly the documented API, with no unnecessary expansion | WP1 — 57 audit tests, no production change needed |
| 13 | The compiled module is verified through the real browser and Blazor boundary, with asset identity proven | WP4 — 4 + 9 browser tests, served sizes and SHA-256 hashes recorded |
| 14 | Every intermediate working state is bounded, and the bound is distinguishable at its own boundary | CP0-A plus the WP5 gate rows and the O02 consumer audit |

### 10.1 The authorization's 11-item readiness gate

The WE-M1.4.6 authorization (§17) lists eleven conditions for readiness. Each is mapped to the evidence in this report:

| # | Readiness condition | Where this report evidences it |
|---|---|---|
| 1 | CP0 CI passes and WE-M1.4.5-R1 verification closure is recorded | §1 and §7.3 — run `48102963571` (66) conclusion `success`, closure recorded in `WE-M1.4.6-CP0-Completion.md` §9 and `migration-log-v2.md` |
| 2 | All six work packages complete | §2-§6 and the delivery table in `WE-M1.4.6-IntegrationPlan.md` revision 1.2 |
| 3 | O01-O04 reconciled | §8 |
| 4 | AD-I01-AD-I04 satisfied | §9 |
| 5 | The complete public transaction API audited | §2 — 57 audit tests, exported surface pinned literally |
| 6 | Integrated command and mapping correctness independently verified | §3 and §4 — 21 + 32 tests with authored expectations, per AD-I01 |
| 7 | Actual compiled-module and live Blazor transaction verification passes | §5 — 4 Playwright + 9 live-host tests, both served assets hash-verified |
| 8 | The consolidated performance baseline is complete | §6 — §21 of the performance baseline with `elapsed`/`proxy` labelling |
| 9 | All required regression and CI verification passes | §7 (local pipeline, exit codes and counts) and §7.3 (CI runs 67, 68 and 74, all `success`) |
| 10 | The 14-item WE-M1.4 exit gate supported by actual evidence | §10 above |
| 11 | Remaining limitations accurately documented | §11 |

The architect reviewed this head against that gate and accepted it, so all eleven conditions are closed rather than merely
evidenced: CP0 CI passed and WE-M1.4.5-R1 verification closure was recorded (run 66), all six work packages are complete,
O01-O04 are reconciled, AD-I01-AD-I04 are satisfied, the public API is audited, integrated command and mapping correctness is
independently verified, the compiled-module and live Blazor verification passes, the consolidated performance baseline is complete,
all regression and CI verification passes, the 14-item exit gate is supported, and the limitations are accurate.

---

## 11. Remaining limitations

**Correctness defects: none open.** The only substantive defect this milestone found — the publication ordering discrepancy
for extension blocks — is fixed and pinned by regressions.

**Deferred optimization (retained, with evidence):** TD-42, TD-52, TD-62, TD-63, TD-65 and TD-66, each carrying its §21
figures in `WE-TECHNICAL-DEBT.md` §26. The architect retains all six and authorizes **no performance optimization at this time**.
TD-55, TD-61 and TD-64 are resolved.

**Deployment-readiness requirement (accepted, tracked as TD-67).** TD-67 — the live interoperability verification harness served
from the host's production asset root — is accepted as **temporary development-infrastructure packaging debt**, not an engine
defect. It carries a forward obligation that is not engine work and was not performed here: **before production deployment, the
verification page and its associated assets must be excluded from the published output or appropriately restricted.** That requirement
is tracked in `WE-TECHNICAL-DEBT.md` §26 as a deployment-readiness item for a later checkpoint authorized to separate verification
assets from published host output.

**Accepted dependency to revisit.** The architect records a condition on the O02 counting-consumer safety proof: it holds because
each prediction site counts a **validated private working state** immediately after that state has passed the working-view gate.
If a future architecture ever lets a consumer count a state that has not passed that gate, the proof no longer applies and must be
re-established rather than assumed. `tests/m14-6-o02-counting-consumers.test.ts` (15 tests) pins the current guarantee.

**Measurement limitations:** the §21 rows are single unloaded runs on one machine; contention moves them by 2.4-3.5×, so
they support order-of-magnitude conclusions only, and the charge figures are proxies rather than latencies.

**Reconciliation to note:** the .NET suite is 123 tests where the authorization's baseline said 122; the difference is the
WP4 interop test and is reported explicitly.

**Limitations relevant to WE-M1.5 (identified, not implemented):** the engine maps forward only — a published mapping
answers "where did this origin coordinate land?" and nothing answers "where did this come from?"; the occurrence ledger is
transaction-local and discarded at publication, so it is not a cross-transaction provenance record; the stage records a
published mapping retains (TD-66) are scoped to that mapping's lifetime and are not a history store. What WE-M1.5 should do
about that remains an open architectural question — per-command snapshots, per-command inverses, transaction-level snapshot
history and a persistent structural log are all live candidates, and none is designated as required.

---

## 12. Architectural checkpoint

Per O04, the three states are recorded separately:

| State | WE-M1.4.5-R1 | WE-M1.4.6 CP0 | WE-M1.4.6 |
|---|---|---|---|
| Implementation complete | complete at `4c7de7b0…` | complete at `5013ea58…` / `5cf86973…` / `855c1ea1…` | **complete** — WP1-WP6 delivered, all six work packages and all eight amendments reconciled |
| Architecturally accepted | accepted 2026-12-08 | accepted 2026-12-08 | **accepted 2026-12-08** at reviewed head `19d5774…`, implementation head `2b33665…` |
| Verification closed | closed 2026-12-08 by CI run 66 | closed | **closed 2026-12-08** — CI runs 67 (implementation) and 74 (reviewed documentation head) both `success`, alongside the local pipeline |

**WE-M1.4 is formally complete within its authorized scope.** The complete transaction engine — the seven authorized commands,
two-level resource bounding with distinguishable counting, atomic multi-command execution, forward position and selection mapping
with ordered net corrections, and the compiled-module and Blazor interoperability boundary — is accepted. WE-M1.4 final acceptance
is no longer subject to review; **WE-M1.4.6-R1 and any further corrective checkpoint are not required.**

---

## 13. Architectural acceptance record

**Date:** 2026-12-08 | **Disposition:** accepted | **Reviewed repository head:** `19d57748427097e38201e904cc9bc881f655cb3f` |
**Implementation head:** `2b336653d018e8cb6db165790d30393ec0432ce6` | **Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`

The architect formally accepts WE-M1.4.6 WP1-WP6, the O01-O04 reconciliation, the AD-I01-AD-I04 implementation, the shared
canonical document-order comparator, the actual compiled-module and live Blazor transaction verification, the consolidated resource
and performance baseline, and the complete WE-M1.4 transaction engine. **WE-M1.4.6 architectural acceptance and verification closure
are granted in the same review**, and WE-M1.4 is formally complete within its authorized scope.

| Accepted decision | Consequence |
|---|---|
| The shared canonical document-order comparator (`compareDocumentOrder` with `CHILD_CONTAINERS`) | Approved as **the** shared ordering definition for structural correction publication and selection-story ordering. Any future ordering must go through it rather than beside it |
| The WP2-before-WP1 sequencing deviation | Accepted. The plan's order is a review order, not a dependency order |
| The Vitest worker limit (`test.maxWorkers: 8`) and the fixture-construction hoist | Accepted as a verification-harness adjustment. **All underlying resource and correctness assertions remain preserved**, and the four new WE-M1.4.6 suites and the amended `m13-r1-selection-budgets` file are the evidence |
| The historical intermittent-failure attribution | Remains an **inference** supported by the reproduced worker-memory-pressure mechanism, not a captured log. It is recorded as such in §8 and in `WE-TECHNICAL-DEBT.md` |
| The counting-consumer safety proof | Accepted, with the condition recorded in §11: it depends on validated private working states and must be revisited if future architecture bypasses that guarantee |
| History architecture | **Still undecided.** Forward-only mapping is the accepted current fact; no history design is pre-committed (AD-I04) |
| Technical debt | TD-42, TD-52, TD-62, TD-63, TD-65 and TD-66 retained; TD-55, TD-61 and TD-64 resolved; TD-67 accepted as temporary development-infrastructure packaging debt with the §11 deployment-readiness requirement. **No performance optimization is authorized at this time** |
| CI evidence | Runs 66, 67, 68 and 74 are the accepted set. **No endless sequence of documentation commits recording CI results for previous documentation-only commits is to be created** |

**Authorized work for this closure was documentation only:** this report, `ROADMAP.md`, the migration-log acceptance entry, and the
applicable ADR-011, `ENGINE_API.md` and technical-debt status records. **Engine behaviour was not modified and the production bundle
was not regenerated for documentation closure** — the published asset remains 389,556 bytes at SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, identical to the artifact every measurement and browser test in
this report used. No further architectural review is required for these documentation-only updates.

**Next milestone.** Awaiting the product owner's and architect's next directive. **WE-M1.4-P Developer Playground remains proposed;
WE-M1.5 History and Undo/Redo and WE-M1.6 Rendering and Editing Integration remain unauthorized.** None of them was begun.
