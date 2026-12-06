# WE-M1.4.3-R1 — Structural Mutation Corrective Hardening: Completion Record

**Status:** Implemented and verified locally; submitted for architectural review. WE-M1.4.3 is **not**
described as finally accepted until that review is complete. WE-M1.4.4 remains unauthorized.

**Repository baseline:** `9c8e4ff7821fb1efab233b83f81b5ef331affc4`
**Implementation under review:** `534f785e921db4da43d8ff2add18c0f531f3cf14`
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d` (MarbleTree/DocumentPlatform, corpus `djson-v2-m2`, spec `djson-r0.4`, profile `m1-flow`)

---

## 1. Architectural disposition

The architect approved the core structural mutation architecture, paragraph split and merge semantics, authored
identity preservation, zero-length occurrence partitioning, the no-normalization policy and single-command structural
position mapping, and requested a focused corrective patch covering F01–F03. Every architectural decision from the
WE-M1.4.3 implementation authorization is retained; nothing in this patch changes split or merge semantics, the
mapping rules, the identity rules or the reference rules.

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
| zero-length text barrier | accepted | preserved by the AD-S01 partition (not relocated as content) |

A protected text run is never relocated whole under the implemented policy; the conservative refusal is documented as
future work rather than treated as an automatic equivalence class. No extension-specific semantic policy was introduced,
and the accepted CP0 predicates `markSetSemanticallySafe()` and `protectedTextRun()` are reused rather than duplicated.

**Validator-refused shapes recorded instead of unreachable fixtures.** An `opaque` item without `kind` is refused by the
pinned validator (`validation.opaqueIncomplete`), and an inline item carrying marks on a non-text kind is refused
(`validation.inlineMarkUnsupported`); neither can reach an accepted snapshot, so no mutation fixture is invented for them.

---

## 3. F02 — Bounded structural address enumeration

**Root cause.** `idBearingSubtreeCount()` recursively counted a complete subtree before its caller compared the total
against `maxAddressCorrections`. Oversized correction-record allocation was already prevented, but enumeration itself
was not stopped inside an oversized subtree.

**Implemented correction.** An iterative, remaining-budget-aware traversal, `idBearingSubtreeCountWithin(value, kind,
remaining)`, using an explicit `SubtreeFrame` stack. It terminates as soon as the next occurrence would exceed the
allowance, allocates no structural path and no correction record during preflight, and preserves the deterministic
traversal order and the accepted address-correction representation on success. Every required descendant correction is
charged. The refusal reason reports the number of ID-bearing occurrences the walk visited, which is exactly
allowance + 1, so the evidence distinguishes "enumeration terminated at the allowance" from "the refusal happened to be
fast".

**Instrumented evidence.** Permanent tests assert the visited count in the refusal reason for a 30-sibling wide
collection, a 10-row × 3-cell table subtree, a single large following subtree, an 8-level nested subtree and a small
allowance against a large subtree, for both commands. The measurements report the same property for a 2,000-paragraph
run and a 200-row table subtree: allowance 1, 8, 64 and 1024 each report visited = allowance + 1, and the refusal
latency at allowance 1 (19.52 ms/op) is within 1 % of the latency at allowance 1024 (19.74 ms/op) on a 4,002-node
document, so the residual cost is the working copy and validation setup, not enumeration.

TD-52 stays open for a possible compact mapping representation; that representation is not implemented.

---

## 4. F03 — Complete resource accounting

**Root cause.** The affected-occurrence charge counted inline occurrences and reconstructed runs but omitted the created
tail paragraph record, so the accepted resource table and the implementation disagreed. Result-node growth was not
predicted before the result structures were allocated.

**Implemented correction and accounting rules.**

| Allowance | What it charges after this patch |
|---|---|
| `maxAffectedOccurrences` | every origin inline occurrence the command reads, plus every occurrence it creates: the reconstructed straddling run and the created tail paragraph record. Split inside one run therefore charges 1 origin run + 2 reconstructed halves + 1 tail record = 4; an empty-paragraph split charges 1; a merge charges every occurrence of both paragraphs (an empty pair charges 0). |
| `maxStructuralChanges` | the structural nodes the command changes (three for either command); unchanged. |
| `maxAddressCorrections` | every corrected ID-bearing address, enumerated by the bounded walk of F02; unchanged representation. |
| `maxResultNodes` | the accepted canonical walk of the published result. Predicted before allocation: origin walk count + 1 created paragraph + (reconstructed run + every mark that run carries) for a straddling split, +1 for a boundary split, +1 for an empty-paragraph split, −1 for a merge. Marks are counted because the accepted `walkStructure` counts mark nodes; a straddling run's marks are shared by both halves. |
| `maxWorkingCopyNodes` | the private working copy, charged before it is allocated (unchanged). |
| inherited model, wire and diagnostic allowances | carried exactly from the origin snapshot; a transaction allowance may tighten but never widen them (CP03/CP01). |

No allowance was silently redefined. Preflight uses the accepted canonical node-accounting rules; no divergent counting
definition was introduced. At the exact allowance the accepted canonical validation path still owns the refusal
(`validation.shapeLimit`), so final canonical validation remains mandatory and is the backstop rather than a substitute
for preflight.

**Regression evidence.** `tests/m14-3-r1-resource-accounting.test.ts` pins the occurrence charge at its boundary for
empty and nonempty splits and merges, a split inside a formatted run, a three-run boundary split, a merge of one empty
paragraph and a merge of two empty paragraphs; pins exact result-node growth including a marked straddling run (growth
4 = paragraph + run + 2 marks) and copied paragraph formatting (growth 2, no extra canonical node); pins preflight
refusal with `transaction.budgetExceeded` one node below the prediction for both commands, the canonical backstop at the
exact allowance, custom inherited constraints (`maxNodes` 64, `maxBlockDepth` 24, `maxDiagnostics` 16) reported exactly
on the result, allowance tightening, and byte-identical origins after every accounting refusal.

---

## 5. Regression preservation and assertion changes

The inherited suite stayed green except for three assertions that encoded behavior this patch determined to be
semantically unsafe or previously under-charged. Each change is documented in place:

1. `tests/m14-3-split-block.test.ts` — a split whose tail would relocate a `bookmark` occurrence now expects
   `refused` / `transaction.resultInvalid` with no snapshot and no mapping. Justification: F01 establishes that a
   reserved kind's contextual semantics are not established, so the previously authorized relocation is refused.
2. `tests/m14-3-structural-atomicity.test.ts` — two `maxAffectedOccurrences` boundaries moved by one (3 → 4 and 2 → 3).
   Justification: F03 charges the created tail paragraph record, which the previous charge omitted.

No unrelated assertion was weakened.

**Counts after this patch:** 1,543 TypeScript tests across 74 files (1,488 inherited + 55 new across three new
permanent suites) and 122 .NET tests, all passing.

| New permanent suite | Tests | Evidence |
|---|---|---|
| `tests/m14-3-r1-inline-relocation.test.ts` | 26 | F01 coverage matrix, refusal of every unsupported kind in split and merge, protected-run preservation, tolerated warning preservation, failure atomicity |
| `tests/m14-3-r1-address-enumeration.test.ts` | 14 | F02 exact allowance boundary, one beyond, wide siblings, single large subtree, deep nesting, visited-count instrumentation, published correction order |
| `tests/m14-3-r1-resource-accounting.test.ts` | 15 | F03 occurrence charges, result-node growth, preflight refusal, canonical backstop, inherited constraints, atomicity |

---

## 6. Verification actually executed

| Step | Result |
|---|---|
| Strict TypeScript check (`npm run typecheck`) | clean |
| Full TypeScript suite (`npm run test:unit`) | 74 files, 1,543 tests, 0 failures |
| Upstream fixtures | 53 fixtures, 19 accept / 34 refuse, disposition unchanged |
| Fixture provenance (`npm run fixtures:verify`) | verified against upstream `78975aab…`; 54 files recorded, 54 present, every committed fixture matches its recorded upstream SHA-256 |
| Production build and asset publication (`npm run build`) | `WebEditor/wwwroot/js/engine/index.mjs`, 348,038 bytes (previous 346,044, +1,994 bytes, +0.58 %) |
| Asset SHA-256 | `ecd475dd03517a9fa5ab70576968d1b7f46bbca41570222fdd8f31e1bd84a7a7` |
| Playwright browser smoke tests (`npm run test:e2e`) | 2 passed |
| Live Blazor interoperability (`npm run test:blazor`) | 2 passed; served asset hash identical to the bundle built this run |
| .NET restore / build / publish | restore up to date; build 0 warnings 0 errors; `dist-verification/wwwroot/js/engine/index.mjs` present in the publish output |
| .NET tests (`dotnet test WebEditor.slnx`) | Failed 0, Passed 122, Skipped 0 |
| Canonical byte stability | pinned by the existing canonical suites inside the full TypeScript run |
| Targeted structural measurements | `session-state/m143-r1-perf.txt` (see §7) |
| Linux CI | recorded in §9 below |

---

## 7. Targeted structural measurements (node v24.22.1, bundle 348,038 bytes)

Total transaction latency and isolated phases are reported separately; the totals below are `applyTransaction` end to
end, and the phase rows price individual phases through the public API so the total can be attributed rather than
guessed.

| Shape | split ms/op | merge ms/op | nodes | growth | corrections |
|---|---|---|---|---|---|
| small paragraph (338 B) | 0.2272 | 0.1399 | 8 | 8 → 10 | 2 / 1 |
| wide sibling run, 2,000 paragraphs (153,899 B) | 45.5515 | 45.1875 | 4,002 | 4,002 → 4,004 | 1,999 / 1,998 |
| run-heavy paragraph, 1,200 runs (36,325 B) | 5.8735 | 5.8441 | 1,205 | 1,205 → 1,207 | 1 / 0 |
| deeply nested parents, 12 levels (2,688 B) | 1.0593 | 1.0619 | 62 | 62 → 64 | 12 / 11 |

Wide-shape phases: origin load and snapshot creation 30.4332 ms/op, canonical validation of the result model 5.3595
ms/op, result snapshot publication 21.977 ms/op, `mapPosition` through the published mapping 0.0022 ms/op. The default
allowances refuse the wide and run-heavy shapes (1,999 corrections and 1,200 occurrences against the inherited 1,024),
so the applying rows are priced with widened allowances only.

Large-subtree refusal measurements (F02): the 2,000-paragraph run refuses at allowance 1 in 19.5223 ms/op and at
allowance 1,024 in 19.7378 ms/op; the 200-row × 3-cell table subtree (2,008 nodes) refuses at allowance 1 in 8.3174
ms/op and at allowance 1,024 in 8.3585 ms/op. In every case the refusal reason reports visited = allowance + 1, which is
the bounded-enumeration evidence; the latency difference isolates the residual working-copy and validation cost from
enumeration.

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

---

## 9. CI and commit evidence

Prior verified evidence (unchanged by this patch): Linux CI run `47574172255`, conclusion success, for the
documentation head `244f6cefb87e8acb9ae63e426d4b273e63ee2001`, independently verified by the architect; and run
`47574775347`, conclusion success, for the CI-evidence commit `9c8e4ff7821fb1efab233b83f81b5ef331affc4`.

This patch's commits and CI runs are recorded here once observed:

- Implementation commit: `25d308b8c6d083421ffbbb843f77307dea3f2395` (`structuralMutation.ts`, the three new R1 suites, the two updated inherited suites, the measurement tool)
- Documentation commit: `f980c46cc10667a83f9708a7e65c5e754475450e` (this commit; the repository head at the time of writing)
- CI run for the pushed head: **`47587904110`** (run number 50, workflow `WE-M1 toolchain verification`, `.github/workflows/we-m1-toolchain.yml`), event `push` to `master`, **conclusion success**, for repository head `f980c46cc10667a83f9708a7e65c5e754475450e`. The single push carried both commits, so this run verifies the implementation head `25d308b…` as an ancestor of the pushed head; no separate run exists for the implementation head alone. Job **engine** `145887194118` on `ubuntu-24.04`: every step success — checkout, pinned Node toolchain, `npm ci`, TypeScript strict type check, editor engine build publishing the Blazor asset, upstream fixture provenance, Vitest unit tests, Chromium install, Playwright browser smoke tests, live Blazor host browser interop test. Job **host** `145887516455` on `ubuntu-24.04`: every step success — engine bundle published into the Blazor asset root, .NET restore, .NET host build, publish with the generated engine asset verified in the publish output, .NET test suite (xUnit, bUnit, Blazor JS interop).
- CI run for the documentation head: `47587904110` (the same run, since the documentation head is the pushed head). The follow-up commit below that records this evidence triggers the next run of the same workflow.
