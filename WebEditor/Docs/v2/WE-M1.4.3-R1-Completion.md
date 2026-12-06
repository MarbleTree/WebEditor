# WE-M1.4.3-R1 — Structural Mutation Corrective Hardening: Completion Record

**Status:** Implemented and verified locally; **conditionally accepted at the architectural review, subject to the mandatory
entry correction recorded in §11 — that correction is now satisfied**, so WE-M1.4.3-R1 is accepted and WE-M1.4.4 proceeded on
that basis. No additional standalone structural corrective milestone was required.

**Repository baseline (R1):** `9c8e4ff7821fb1efab233b83f81b5ef3331affc4` — the commit preceding the R1 implementation
commit. An earlier revision of this report recorded `9c8e4ff7821fb1efab233b83f81b5ef331affc4`, which is 39 characters and
resolves to no object; the value is corrected here and in §9. The same revision recorded `534f785e921db4da43d8ff2add18c0f531f3cf14`
as the implementation under review, which is the **WE-M1.4.3** implementation commit, not the R1 one.
**Implementation under review (R1):** `25d308b8c6d083421ffbbb843f77307dea3f2395`
**Repository baseline (R1 architectural closure patch):** `036c25dfb63509675b505c3263e90157e2365d2d`
**Closure implementation under review:** `2cfda280188d21a5531df23b5113021213bf058b` (recorded in §9.1)
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (MarbleTree/DocumentPlatform, corpus `djson-v2-m2`, spec `djson-r0.4`, profile `m1-flow`)

---

## 1. Architectural disposition

The architect approved the core structural mutation architecture, paragraph split and merge semantics, authored
identity preservation, zero-length occurrence partitioning, the no-normalization policy and single-command structural
position mapping, and requested a focused corrective patch covering F01–F03. Every architectural decision from the
WE-M1.4.3 implementation authorization is retained; nothing in this patch changes split or merge semantics, the
mapping rules, the identity rules or the reference rules.

The architect accepted **F01** (explicit inline relocation safety) as implemented, including the positive relocation policy
authorizing semantically safe `text`, `lineBreak` and `tab` occurrences and the conservative refusal of advanced, protected,
opaque, extension, unknown, deferred and reserved inline content for this milestone. **F02** and **F03** required localized
closure corrections, recorded as CP01, CP02 and CP03 in §3, §4 and §10. No separate R2 milestone was created and WE-M1.4.4
was not started.

---

## 2. F01 — Explicit inline relocation safety

**Root cause.** The implementation used a negative filter, `relocatableOccurrence()`, which refused only `opaque` and
`ext:`-prefixed inline types. Refusing two kinds does not establish positive semantic authorization for the remaining
kinds: canonical acceptance is a statement about representation, not about whether moving an occurrence into a different
paragraph preserves its contextual semantics.

**Implemented correction.** The negative filter is replaced by a positive authorization, `relocationAuthorized()`,
derived from the pinned canonical model and validator. The authorization is a coverage matrix (recorded in the module
header) that distinguishes canonically accepted kinds, authorized whole-occurrence relocation, preserved-but-unsupported
kinds, deferred and reserved kinds, unknown and extension kinds, known kinds carrying opaque or unknown metadata, and
warning-bearing or context-sensitive mark sets. The check runs during planning, before the corresponding result
collections are materialized, for both the split tail and the merge concatenation.

**Actual supported relocation coverage.**

| Inline kind or shape | Canonical status | Whole-occurrence relocation |
|---|---|---|
| `text` with no carrier bag and a semantically safe mark set | accepted | **authorized** |
| `lineBreak`, `tab` with no carrier bag | accepted | **authorized** |
| `text` whose mark set is opaque, unknown (`ext:`/not in `KNOWN_MARK_TYPES`) or unsafe (color plus highlight) | accepted | refused (also protected) |
| any inline item carrying a carrier bag (`x`) or a mark carrying a carrier bag | accepted | refused |
| `image` | accepted only with a non-empty `image.resourceId` resolving to an image resource | **refused** — every accepted image therefore carries a paragraph-level reference edge, so its contextual semantics are not established |
| `noteRef` | accepted, deferred upstream | refused |
| `field`, `bookmark`, `symbol`, `math`, `contentControl` | accepted, reserved upstream | refused |
| `opaque` with a well-formed `kind` | accepted | refused |
| `ext:`-prefixed kind | accepted with a warning | refused |
| unknown non-extension kind (e.g. `widget`) | accepted with `validation.inlineTypeUnknown` warning | refused |
| zero-length occurrence before the split offset | accepted | not relocated — it stays in the head paragraph, so the relocation policy is not consulted for it |
| zero-length occurrence at or after the split offset | accepted | **relocated to the tail** like any other moved occurrence, so it stays subject to `relocationAuthorized()`: a zero-length `text`, `lineBreak` or `tab` barrier is authorized, a zero-length occurrence of an unauthorized kind refuses |

A protected text run is never relocated whole under the implemented policy; the conservative refusal is documented as
future work rather than treated as an automatic equivalence class. No extension-specific semantic policy was introduced,
and the accepted CP0 predicates `markSetSemanticallySafe()` and `protectedTextRun()` are reused rather than duplicated.

**Validator-refused shapes recorded instead of unreachable fixtures.** An `opaque` item without `kind` is refused by the
pinned validator (`validation.opaqueIncomplete`), and an inline item carrying marks on a non-text kind is refused
(`validation.inlineMarkUnsupported`); neither can reach an accepted snapshot, so no mutation fixture is invented for them.

---

## 3. F02 / CP01 — Bounded structural address enumeration

**Root cause.** `idBearingSubtreeCount()` recursively counted a complete subtree before its caller compared the total
against `maxAddressCorrections`. Oversized correction-record allocation was already prevented, but enumeration itself
was not stopped inside an oversized subtree.

**Implemented correction (R1, F02).** An iterative, remaining-budget-aware traversal, `idBearingSubtreeCountWithin(value,
kind, remaining)`, using an explicit `SubtreeFrame` stack. It terminates as soon as the next occurrence would exceed the
allowance, allocates no structural path and no correction record during preflight, and preserves the deterministic
traversal order and the accepted address-correction representation on success. Every required descendant correction is
charged.

**Closure correction (CP01).** The R1 traversal was only half bounded: it stopped at the allowance but expanded each
collection **eagerly**, pushing every child of a collection onto the stack before examining the first one. A wide subtree
could therefore allocate one traversal frame per sibling, and inspect that many child entries, before the visited-count
allowance was exceeded — so the visited count could not prove that enumeration work or temporary traversal allocation was
bounded. The stack now holds **cursor frames** `{value, kind, entered, containerIndex, cursor}`: `nextIdBearingChild(frame)`
peeks the top frame and advances one child at a time, descending only into the child it is about to process. No child
collection is ever enqueued wholesale, child enumeration is bounded by the allowance as well as processed occurrences are,
and pending frames track nesting depth rather than collection width.

**Instrumentation.** The walk returns a work record — processed occurrences, child entries inspected, traversal frames
created, peak pending traversal frames — and the refusal reason reports all four plus the fact that 0 correction records
were materialized. The permanent tests and the measurement tool read the figures back out of that reason rather than
modelling them. **The visited count alone is explicitly not evidence of an enumeration bound**; the earlier revision of
this report claimed it was, and that claim is corrected here.

**Measured evidence** (node v26.14.0, bundle 351,000 bytes; latency rows in §7):

| Shape | allowance 1 | allowance 8 | allowance 64 | allowance 1,024 | corrections needed | widest collection |
|---|---|---|---|---|---|---|
| wide sibling run (4,002 nodes) | visited 2, child entries 0, frames 2, **peak pending 1** | visited 9, child entries 0, frames 9, peak pending 1 | visited 65, child entries 0, frames 65, peak pending 1 | visited 1,025, child entries 0, frames 1,025, peak pending 1 | 1,999 | 2,000 entries |
| single large following subtree (table 200 × 3, 2,008 nodes) | visited 2, child entries 1, frames 2, **peak pending 2** | visited 9, child entries 8, frames 9, peak pending 4 | visited 65, child entries 64, frames 65, peak pending 4 | visited 1,025, child entries 1,024, frames 1,025, peak pending 4 | 1,401 | 200 entries |

`visited = allowance + 1` and `correction records = 0` in every refusing case. On the 2,000-paragraph run the widest
collection holds 2,000 entries yet only **1** frame is ever pending, and on the 200-row table subtree only **2** at allowance
1 (4 once the walk descends into cells) — the eager version would have held 2,000 and 200 respectively. No structural path
and no correction record is allocated during preflight, and no snapshot or mapping is published on refusal.

TD-52 stays open for a possible compact mapping representation; that representation is not implemented.

---

## 4. F03 / CP02 / CP03 — Complete resource accounting and exact result-node prediction

**Root cause.** The affected-occurrence charge counted inline occurrences and reconstructed runs but omitted the created
tail paragraph record, and the R1 correction still omitted the **retained origin** paragraph. Separately, result-node growth
was predicted against `Snapshot.structuralNodeCount()`, a counting domain narrower than the one the accepted canonical
validation enforces, so the prediction could under-charge and the refusal came from the backstop instead of the preflight.

**Finalized accounting rules (CP02).**

| Allowance | What it charges after the closure patch |
|---|---|
| `maxAffectedOccurrences` | **split:** `content.length + createdRuns + 2` — every origin inline occurrence read, each reconstructed straddling run, and the two paragraph records involved: the **retained original** and the **created tail**. **merge:** `firstBlock.content.length + secondBlock.content.length + 2` — every inline occurrence of both paragraphs plus the **retained first** and the **retired second**. `createdRuns` is 2 when a text run straddles the boundary and 0 otherwise, so an empty-paragraph split charges 2, a split inside one run charges 5, a boundary split of a three-run paragraph charges 5, a merge of two empty paragraphs charges 2 and a merge of two single-run paragraphs charges 4. |
| `maxStructuralChanges` | the structural nodes the command changes (three for either command); unchanged, and kept **separate** from the occurrence charge. The two allowances measure **different resource dimensions** — occurrences read or materialized versus structural edits — and may overlap on the same nodes; neither is a proxy for the other and neither was redefined. |
| `maxAddressCorrections` | every corrected ID-bearing address, enumerated by the CP01 bounded walk; unchanged representation. |
| `maxResultNodes` | the model nodes the published result requires, counted in the **canonical gate's own domain** (below) and predicted before allocation. |
| `maxWorkingCopyNodes` | the private working copy, charged before it is allocated (unchanged). |
| inherited model, wire and diagnostic allowances | carried exactly from the origin snapshot; a transaction allowance may tighten but never widen them. |

**Early lower-bound check (CP02).** For a split, `content.length + 2` is a lower bound on the charge that holds wherever
the boundary falls, so it is checked **before** the occurrence partition is scanned: an oversized inline collection is
refused without any scanning. The exact charge `content.length + createdRuns + 2` is taken once the straddling-run condition
is established. For a merge the exact charge is taken before the relocation scan.

**Exact result-node prediction (CP03).** Three node-counting domains exist in the engine, and the R1 prediction used the
wrong one: `walkStructure` / `Snapshot.structuralNodeCount()` counts document, section, block, inline, mark, list-item,
row and cell nodes; `checkModelShape`'s `modelNodes` counter is a **strict superset** that also counts `meta`, `settings`,
the styles catalog, `format`, `layout`, `indent`, `spacing`, length and colour value records and registry entries; and
`validateDocument`'s content walk is a subset of the first. The **binding** allowance is the second. Rather than define a
third rule, `checkModelShape` was refactored into an internal `runShapeGate(...)` and `countShapeNodes(value, kind,
limits): ShapeTally` was exported from `src/validation/model-shape.ts` as the **shared internal helper** used by both the
gate and the prediction. The upstream canonical validator is unchanged and no divergent counting definition exists. Two
implementation details keep the figure exact: the prediction counts under an unbounded node allowance (`countingLimitsOf`),
because the gate caps its own tally at `limits.maxNodes` when it trips and a capped tally would under-charge a merge; and
`subtreeNodes()` returns 0 for an absent `format` or `layout` record, because counting the root of a null record would
over-charge a split by two.

**What the accepted walk counts (source evidence, not assertion alone).** `format`, `layout` and registry records **are**
separate nodes under the gate domain and are **not** counted by `walkStructure`. `tests/m14-3-r1-cp03-node-prediction.test.ts`
pins the subtree contributions directly — a `layout` subtree is 3 gate nodes, a `format` subtree with `indent` and
`spacing` is 6, a registry subtree is 3 — while the structural walk count of the same document is unchanged, and pins that
a split whose tail copies a `format` record requires 21 gate nodes where the walk domain would have predicted 12.

**Proof obligation, met for every required case.** For each shape the smallest `maxResultNodes` at which the command
applies equals the predicted requirement, so requirement − 1 refuses in preflight, the requirement applies, and requirement
+ 1 applies. Measured boundaries (requirement, with the structural-walk count for contrast): empty-paragraph split 7 (walk
5), split inside one text run 9 (walk 6), three-run boundary split 10 (walk 8), merge of two single-run paragraphs 6 (walk
6), merge retiring a paragraph with a `layout` record 9 (walk 6), split whose tail copies a `format` record 21 (walk 6). The
permanent suite additionally covers an unmarked straddling run, a straddling run carrying multiple marks, paragraph
formatting and layout copies, paragraphs nested in blockquote, table-cell and list-item containers, documents with applicable
registry records, and custom inherited model constraints. Final canonical validation remains the authoritative backstop:
the preflight prediction agrees with it, and the gate still refuses any result it exceeds.

---

## 5. Regression preservation and assertion changes

The inherited suite stayed green except for assertions that encoded behaviour this work determined to be semantically
unsafe, previously under-charged, or measured in the wrong accounting domain. Each change is documented in place:

1. `tests/m14-3-split-block.test.ts` — a split whose tail would relocate a `bookmark` occurrence now expects
   `refused` / `transaction.resultInvalid` with no snapshot and no mapping. Justification: F01 establishes that a
   reserved kind's contextual semantics are not established, so the previously authorized relocation is refused.
2. `tests/m14-3-structural-atomicity.test.ts` — two `maxAffectedOccurrences` boundaries moved by one (3 → 4 and 2 → 3)
   by F03, and three more moved by one again by CP02 (5 → 6, 5 → 6 and 4 → 5) because the finalized charge also counts
   the retained origin paragraph. Justification: the charge **rule** was finalized, not relaxed — every boundary is still
   probed at the exact allowance and at one beyond it.
3. `tests/m14-3-structural-atomicity.test.ts` — three result-node tests now measure the requirement in the canonical
   gate's domain instead of the structural-walk domain. Justification: CP03 establishes the gate as the binding allowance,
   so the tests assert the same boundary in the domain the engine enforces rather than the one it does not.
4. `tests/m14-3-r1-resource-accounting.test.ts` — six charge assertions updated to the finalized formulas, and the
   result-node describe renamed to state that the prediction agrees with the canonical gate. Justification: as (2) and (3).

No unrelated assertion was weakened: every changed assertion still probes an exact boundary together with its one-below
refusal, and no assertion was removed — the count of assertions in the affected files only grew.

**Counts after the closure patch:** 1,577 TypeScript tests across 75 files (1,488 inherited at the WE-M1.4.3 head + 89 new
across four new permanent suites) and 122 .NET tests, all passing.

| New permanent suite | Tests | Evidence |
|---|---|---|
| `tests/m14-3-r1-inline-relocation.test.ts` | 26 | F01 coverage matrix, refusal of every unsupported kind in split and merge, protected-run preservation, tolerated warning preservation, failure atomicity |
| `tests/m14-3-r1-address-enumeration.test.ts` | 21 | CP01 exact correction allowance and one beyond, very wide single subtree with a small allowance, deep nested subtree, wide-and-deep combined shape, split and merge, the full work record (processed occurrences, child entries inspected, traversal frames created, peak pending traversal frames), 0 correction records on preflight refusal, deterministic successful correction order, no published snapshot or mapping on refusal |
| `tests/m14-3-r1-resource-accounting.test.ts` | 24 | CP02 occurrence charges for every required shape at the exact allowance and one below, early refusal of oversized inline collections before any scan, failure atomicity, inherited constraints, canonical backstop |
| `tests/m14-3-r1-cp03-node-prediction.test.ts` | 18 | CP03 prediction triples (requirement − 1 refuses in preflight, requirement applies, requirement + 1 applies) for every required case, source evidence that `format`, `layout` and registry subtrees are gate nodes and not walk nodes, custom inherited model constraints, atomicity |

---

## 6. Verification actually executed

| Step | Result |
|---|---|
| Strict TypeScript check (`npm run typecheck`) | clean (`tsc -p tsconfig.json`, 0 diagnostics) |
| Full TypeScript suite (`npm run test:unit`) | 75 files, 1,577 tests, 0 failures |
| Upstream fixtures | 53 fixtures, 19 accept / 34 refuse, disposition unchanged |
| Fixture provenance (`npm run fixtures:verify`) | verified against upstream `78975aab…`; 54 files recorded, 54 present, every committed fixture matches its recorded upstream SHA-256 |
| Production build and asset publication (`npm run build`) | `WebEditor/wwwroot/js/engine/index.mjs`, 351,000 bytes (348,038 at the R1 head before the closure patch, +2,962 bytes, +0.85 %) |
| Asset SHA-256 | `3605ef49f233ca90b0e8adacb39886b6bf85f34215bda9654c3188e942c7f548`, identical for the bundle, the published asset and the asset in the .NET publish output |
| Playwright browser smoke tests (`npm run test:e2e`) | 2 passed |
| Live Blazor interoperability (`npm run test:blazor`) | 2 passed; served asset hash identical to the bundle built this run |
| .NET restore / build / publish | restore up to date; build 0 warnings 0 errors; `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` carries `dist-verification/wwwroot/js/engine/index.mjs` at 351,000 bytes |
| .NET tests (`dotnet test WebEditor.slnx`) | Failed 0, Passed 122, Skipped 0, Total 122 |
| Canonical byte stability | pinned by the existing canonical suites inside the full TypeScript run |
| Targeted structural measurements | `session-state/m143-r1-cp01-measure.txt` (see §7) |
| Linux CI | run `47627556569` (run number 52) conclusion **success** for the pushed closure head `62936f9f4ad6da032a348e6864877d7fda20a732`; recorded in §9.1 below |

---

## 7. Targeted structural measurements (node v26.14.0, bundle 351,000 bytes)

Total transaction latency and isolated phases are reported separately; the totals below are `applyTransaction` end to
end, and the phase rows price individual phases through the public API so the total can be attributed with evidence rather
than guessed.

| Shape | split ms/op | merge ms/op | nodes | growth | corrections |
|---|---|---|---|---|---|
| small paragraph (338 B) | 0.8192 | 0.7021 | 8 | 8 → 10 | 2 / 1 |
| wide sibling run, 2,000 paragraphs (153,899 B) | 189.1382 | 188.0103 | 4,002 | 4,002 → 4,004 | 1,999 / 1,998 |
| run-heavy paragraph, 1,200 runs (36,325 B) | 23.6750 | 23.1160 | 1,205 | 1,205 → 1,207 | 1 / 0 |
| deeply nested parents, 12 levels (2,688 B) | 3.9803 | 3.6887 | 62 | 62 → 64 | 12 / 11 |

Structural growth and correction counts are unchanged from the WE-M1.4.3 and R1 measurements; only latency moved, and
this run is node v26.14.0 against §16 of the performance baseline's node v24.22.1, so the totals are **not** comparable
across sections. On the same node version the WE-M1.4.3 run read 162.7388 ms/op for the wide shape against 189.1382 here;
the difference is the closure patch's gate-domain prediction plus run-to-run variance, and it is reported rather than smoothed
over.

Wide-shape phases: origin load and snapshot creation 119.8017 ms/op, canonical validation of the result model 19.5269
ms/op, result snapshot publication 85.6414 ms/op, `mapPosition` through the published mapping 0.0089 ms/op. The default
allowances refuse the wide and run-heavy shapes (1,999 corrections and 1,204 occurrences against the inherited 1,024),
so the applying rows are priced with widened allowances only.

**Refusal attribution, measured rather than asserted.** An earlier revision of this report attributed the residual refusal
latency to "the working copy and validation setup" without pricing that phase in isolation. The working copy is now priced
directly, through the same public route the engine uses internally (canonical print, then the accepted reader), next to a
refusal that happens before any copy is taken:

| Shape | refusal at allowance 1 | refusal at allowance 1,024 | working-copy acquisition alone | refusal before any working copy |
|---|---|---|---|---|
| wide sibling run (4,002 nodes) | 85.0015 | 85.1816 | 71.0512 | 0.0419 |
| single large following subtree (2,008 nodes) | 37.3797 | 37.2421 | 29.6433 | 0.0398 |
| deeply nested parents (46 nodes, 1 correction needed) | 2.4123 (applies) | 2.6349 (applies) | 0.8384 | 0.0767 |

What these rows support: on the wide shape, 71.05 of the 85.00 ms/op is working-copy acquisition, so everything after the
copy exists — semantic validation, planning, the gate-domain prediction and the bounded enumeration — is about 13.95 ms/op;
the difference between allowance 1 and allowance 1,024 is 0.18 ms/op (0.2 %), which isolates enumeration work from the rest;
and a refusal raised before any copy is taken costs 0.04 ms/op, so the copy, not the enumeration, dominates the refusal path.
What they do not support: any browser-performance claim, any cross-node-version comparison, and any claim that the result-node
prediction is free — it walks the origin in the gate's domain, so it adds O(origin nodes) to the preflight, which is the honest
cost of predicting in the same domain as the gate (limitation 7 below).

**Charge and requirement boundaries** are probed through the public allowances rather than restated: for each of six shapes
the tool reports the smallest `maxAffectedOccurrences` and the smallest `maxResultNodes` at which the command applies, and
the engine's own refusal reason at one below. The measured values are the ones in §4 — charges 2 / 5 / 5 / 4 / 4 / 5 and
requirements 7 / 9 / 10 / 6 / 9 / 21 — and each one-below refusal names the figure the engine used.

---

## 8. Remaining limitations

1. Whole-occurrence relocation is authorized only for `text`, `lineBreak` and `tab` with established semantic safety.
   Relocating images, deferred and reserved kinds, opaque and extension kinds, or protected runs is future work; the
   refusal is conservative and documented, not an oversight.
2. Structural address corrections remain a full explicit enumeration representation. TD-52 stays open for a compact
   prefix transformation; enumeration is bounded but the published correction set is still one record per corrected
   address.
3. The reference model stays registry-scoped (TD-51). "Inbound references to a paragraph identity" has no representation
   in the pinned contract; the implemented refusal covers the representable case (block-level `styleId` and resource
   edges of the retired paragraph) and the canonical backstop still refuses a result whose registry edges break.
4. Structural mapping replay is approved for single-command transactions only. Ordered composition of structural
   transformations and address corrections is WE-M1.4.5's work and is not implemented here.
5. The working copy is still a full private copy of the origin model; the wide-shape origin-load cost above is inherited
   (TD-42) and is not addressed by this patch.
6. No result or mapping is published on any refusal, and the origin snapshot stays byte-identical; this is pinned, not
   asserted as a claim.
7. The result-node prediction costs a walk of the origin in the canonical gate's domain, so preflight work is now
   O(origin model nodes) rather than O(allowance) for that one step. This is the deliberate price of CP03's requirement
   that the prediction agree with the gate: an exact prediction cannot be cheaper than counting what the gate counts.
   The gate's own tally is capped at its node allowance, so the prediction counts under an unbounded node allowance
   instead, which means a document far above the allowance is counted in full during preflight; the §7 wide-shape rows
   quantify the consequence.
8. The measurement tool prices phases through the public API, not through instrumentation inside the engine, so phase rows
   do not sum to the transaction total; they bound where the time is, they do not decompose it exactly.

---

## 9. CI and commit evidence

Prior verified evidence (unchanged by this patch): Linux CI run `47574172255`, conclusion success, for the
WE-M1.4.3 documentation head `244f6cefb87e8acb9ae63e426d4b273e63ee2001`, independently verified by the architect; and run
`47574775347`, conclusion success, for the CI-evidence commit `9c8e4ff7821fb1efab233b83f81b5ef3331affc4`.

Commit identity was itself a defect in the earlier revision of this report, and is corrected here. The repository baseline
for R1 is `9c8e4ff7821fb1efab233b83f81b5ef3331affc4`; the earlier revision recorded it as
`9c8e4ff7821fb1efab233b83f81b5ef331affc4`, which `git rev-parse` rejects as "short for object id", and it recorded
`534f785e921db4da43d8ff2add18c0f531f3cf14` as R1's implementation commit when that is the **WE-M1.4.3** implementation
commit. R1's own commits are `25d308b8c6d083421ffbbb843f77307dea3f2395` (implementation) and
`f980c46cc10667a83f9708a7e65c5e754475450e` (documentation head), and the repository head from which the closure work in
§10 starts is `036c25dfb63509675b505c3263e90157e2365d2d`, the CI-evidence commit above.

R1's commits and CI runs, as observed:

- Implementation commit: `25d308b8c6d083421ffbbb843f77307dea3f2395` (`structuralMutation.ts`, the three new R1 suites, the two updated inherited suites, the measurement tool)
- Documentation commit: `f980c46cc10667a83f9708a7e65c5e754475450e` (this commit; the repository head at the time of writing)
- CI run for the pushed head: **`47587904110`** (run number 50, workflow `WE-M1 toolchain verification`, `.github/workflows/we-m1-toolchain.yml`), event `push` to `master`, **conclusion success**, for repository head `f980c46cc10667a83f9708a7e65c5e754475450e`. The single push carried both commits, so this run verifies the implementation head `25d308b…` as an ancestor of the pushed head; no separate run exists for the implementation head alone. Job **engine** `145887194118` on `ubuntu-24.04`: every step success — checkout, pinned Node toolchain, `npm ci`, TypeScript strict type check, editor engine build publishing the Blazor asset, upstream fixture provenance, Vitest unit tests, Chromium install, Playwright browser smoke tests, live Blazor host browser interop test. Job **host** `145887516455` on `ubuntu-24.04`: every step success — engine bundle published into the Blazor asset root, .NET restore, .NET host build, publish with the generated engine asset verified in the publish output, .NET test suite (xUnit, bUnit, Blazor JS interop).
- CI run for the documentation head: `47587904110` (the same run, since the documentation head is the pushed head). The
  follow-up commit below that records this evidence triggers the next run of the same workflow.

### 9.1 R1 architectural closure evidence (CP01 / CP02 / CP03)

All four items below are observed values, not projections; §10 maps the work to the exit gate.

- Closure baseline: `036c25dfb63509675b505c3263e90157e2365d2d` (the repository head from which the closure work starts).
- Closure implementation commit: `2cfda280188d21a5531df23b5113021213bf058b` — `src/transactions/structuralMutation.ts`,
  `src/validation/model-shape.ts`, `src/transactions/execution.ts`, the new `tests/m14-3-r1-cp03-node-prediction.test.ts`,
  the updated `tests/m14-3-r1-address-enumeration.test.ts`, `tests/m14-3-r1-resource-accounting.test.ts` and
  `tests/m14-3-structural-atomicity.test.ts`, and `tools/measure-m1-4-3-structural-mutations.mjs` (8 files, +1,215 / −197).
- Closure documentation commit: `62936f9f4ad6da032a348e6864877d7fda20a732` — this report plus the corrected contracts,
  performance baseline, technical-debt register, security register, roadmap, migration log and structural plan (11 files,
  +453 / −154).
- CI run for the closure head: **`47627556569`** (run number 52, workflow `WE-M1 toolchain verification`,
  `.github/workflows/we-m1-toolchain.yml`), event `push` to `master` carrying both closure commits, **conclusion
  success**, for repository head `62936f9f4ad6da032a348e6864877d7fda20a732`. Because the single push carried the
  implementation and documentation commits together, this run verifies `2cfda28…` as an ancestor of the pushed head;
  no separate run exists for the implementation head alone. Job **engine** `146012382909` on `ubuntu-24.04`: every
  substantive step success — checkout, pinned Node toolchain, `npm ci`, TypeScript strict type check, editor engine build
  publishing the Blazor asset, upstream fixture provenance, Vitest unit tests, Chromium install, Playwright browser smoke
  tests, live Blazor host browser interop test (the conditional browser-failure-diagnostics upload step is skipped, as no
  step failed). Job **host** `146012770892` on `ubuntu-24.04`: every step success — engine bundle published into the Blazor
  asset root, .NET restore, .NET host build, publish with the generated engine asset verified in the publish output, .NET
  test suite (xUnit, bUnit, Blazor JS interop).
- The follow-up commit that records this CI evidence triggers the next run of the same workflow; that run is not claimed
  here.

---

## 10. R1 architectural closure record (CP01 / CP02 / CP03)

This section records the closure corrections against the six exit-gate conditions. F01 is unchanged by this work: the
accepted explicit inline relocation policy, its refusal classes, and its coverage are exactly as §2 describes, and no
relocation coverage was expanded.

**1. Enumeration work and temporary traversal allocation are demonstrably bounded.** The preflight scan uses collection-index
cursor frames, so it never materialises a child collection: measured peak pending frames are 1 for the 2,000-paragraph
sibling run and 2–4 for the 200-row × 3-cell table subtree, against widest collections of 2,000 and 200 entries respectively
(§3, §7). Child entries inspected are bounded by the allowance (0 for the flat shape, allowance + 1 for the nested one), and
correction records materialised during a refusal are 0 in every probed case. The five work figures are reported in the
refusal reason, so the bound is observable at runtime and not only in review.

**2. Affected origin and created paragraph occurrences are charged correctly.** The finalized rules are
`content.length + createdRuns + 2` for split and `firstBlock.content.length + secondBlock.content.length + 2` for merge,
with the two extra occurrences being the retained and the created (split) or retired (merge) paragraph. Measured charges:
empty split 2, one-run split 5, three-run boundary split 5, merge of two empty paragraphs 2, merge of two single-run
paragraphs 4, merge retiring a layout 4, split copying a format 5 (§4). The structural-change allowance remains a separate
dimension, and the early lower bound refuses oversized inline collections before any relocation scan (§4).

**3. Result-node prediction agrees with canonical accounting.** The prediction counts in the canonical gate's domain through
the shared `countShapeNodes` helper extracted from `model-shape.ts`, under an unbounded node allowance so the prediction is
not itself capped by the gate's cap. Measured gate-domain requirements are 7 / 9 / 10 / 6 / 9 / 21 for the six §4 shapes,
against `structuralNodeCount()` differences of 5 / 6 / 8 / 6 / 6 / 6, and the boundary probes show refusal at requirement − 1
naming the engine's own figure, success at the requirement, and success at requirement + 1 (§4). Format, layout and registry
subtrees count as 6, 3 and 3 gate nodes; the walk's domain counts them as 0, 0 and 1.

**4. Existing relocation, structural and mapping guarantees remain intact.** The F01 suite is unchanged at 26 tests, the
structural atomicity suite at 36, and the §5 assertion changes are confined to the affected-occurrence and result-node
allowances. No published snapshot or mapping appears on any refusal, and the origin snapshot stays byte-identical.

**5. Required verification passes.** Strict type check 0 diagnostics; 75 files / 1,577 tests / 0 failures; 53 upstream
fixtures with provenance verification; canonical byte-stability verification; production build and asset publication at
351,000 bytes with SHA-256 `3605ef49f233ca90b0e8adacb39886b6bf85f34215bda9654c3188e942c7f548`; Playwright 2 tests; live
Blazor interop 2 tests; .NET restore, build, publish and 122 tests with 0 failures; the targeted measurement tool runs to
completion with exit 0 (§6, §7); and Linux CI run `47627556569` for the pushed closure head completed with **conclusion
success** on `ubuntu-24.04` (§9.1).

**6. Documentation accurately describes the implemented guarantees.** The corrections required by the directive were applied:
the visited-count claim is replaced by the five work figures (§3, §7, and performance baseline §16.4); the refusal-latency
attribution is replaced by isolated phase measurements (§7); the zero-length occurrence wording distinguishes an occurrence
that stays in the original paragraph from one relocated into the tail, the latter being subject to the approved relocation
policy (plan §12 and AD-S01, §2 coverage table); the atomic-boundary wording no longer suggests a representable integer
position inside a one-unit atomic occurrence (plan §12); and the baseline SHA is corrected (§9).

**Retained and unchanged:** TD-52 remains open — corrections are still a sparse absolute-position map, and no compact prefix
representation was implemented. TD-53 is narrowed rather than closed. TD-42 (full private working copy) is untouched. No
new mutation commands, no reference rewriting, no run normalization, no mark mutation, no multi-command execution, no
history/undo/redo, no Developer Playground or UI integration, and no DocumentPlatform or DJSON specification change.

**WE-M1.4.4 remains unauthorized** pending acceptance of this closure record, and no R2 milestone was created. The
conditional acceptance was later granted with one mandatory entry correction, which was implemented and verified as recorded
in §11; WE-M1.4.4 then proceeded directly, without a separate corrective milestone.

## 11. Mandatory entry correction — nested mark-value node accounting

The architectural review accepted this record conditionally and required one correction to the CP03 result-node prediction
before WE-M1.4.4 could begin. The correction is implemented, verified and committed as `a131166a93d02cf8298dd2e0721b5080388ca134`
on top of the accepted closure implementation `2cfda280188d21a5531df23b5113021213bf058b`.

**The defect.** The split prediction charged a partitioned text run as:

```ts
predicted += 1 + content[straddle].marks.length;
```

That counts the created inline record and one node per mark record, but a mark may carry a **nested canonical model record** —
`Mark.value` is a `ColorValue`, and the gate's own traversal counts it. A split of a coloured run was therefore under-predicted
by one node per colour-bearing mark, so a transaction whose true requirement sat above `maxResultNodes` could pass the preflight
and only be caught later by the canonical gate, which is exactly the late refusal CP03 exists to prevent.

**The correction.** The prediction now reuses the accepted shared helper over the whole subtree the tail copies:

```ts
predicted += countShapeNodes(content[straddle], 'InlineItem', countingLimits).modelNodes;
```

The canonical validator was not changed and no second counting definition was introduced — the same `countShapeNodes` traversal
in `src/validation/model-shape.ts` that the binding gate uses counts the inline record, each mark record, and every nested model
record a mark carries. Payload-node accounting on the mark path was verified against the same helper: the mark path carries no
separate payload counter, and the `format`/`layout` subtree copies continue to be counted from their actual values through
`subtreeNodes`, so a record carrying no value still costs nothing.

**Regression evidence** — `tests/m14-4-entry-nested-mark-nodes.test.ts`, 16 tests:

| Required case | Coverage |
|---|---|
| Unmarked text-run partition | a split of an unmarked run predicts the inline copy as 1 node |
| Text run carrying multiple simple marks | a run carrying three bare marks predicts the full inline subtree |
| Text run carrying a supported colour mark with a `ColorValue` record | the colour mark predicts 2 nodes (mark + `ColorValue`), and the whole-run requirement rises from 10 to 11 |
| Other authorized marks carrying nested canonical model records | the theme-reference colour form and `highlight` are counted the same way; a `link` mark, which carries no nested model record, costs 1 |
| Shared mark-object references | two runs sharing one mark object are charged **by occurrence**, not by object identity |
| Allowance minus one / at / plus one | the effective result-node allowance is probed at requirement − 1 (applies), at the allowance (applies) and at allowance + 1 (refuses `transaction.budgetExceeded`) |
| Predictable refusal before result allocation | the refusal is raised from the plan, with no tail paragraph, no reconstructed run and no mapping built |
| Failure atomicity | nothing is published on the refusal and the origin snapshot stays byte-identical |

**Verification of the correction.** Strict type check 0 diagnostics; full TypeScript suite **76 files / 1,593 tests / 0 failures**
(the 1,577 inherited tests preserved unchanged, 16 added); the correction alone did not move any inherited assertion, because
no inherited fixture carried a coloured run across a split boundary at a result-node allowance boundary.

**Consequence for WE-M1.4.4.** The mark primitive's own result-node prediction uses the same helper from the start — a bare
mark costs 1 node per reconstructed run, a colour mark costs 2 — which the measurement tool confirms: a bare mark requires 10
nodes where a hex or theme colour requires 11, and a `link` mark stays at 10. See `WE-M1.4.4-Completion.md` §7.
