# WE-M1.4-P.2c-CP0 — Completion report

**Milestone:** WE-M1.4-P.2c-CP0 — Mandatory bridge closure and P.2c implementation plan
**Revision:** 1.3
**Date:** 2026-12-11 (the WE-M1.4-P.2c directive date; this report was written on 2026-12-12, and revision 1.3 records the
architectural acceptance that followed it)
**Acceptance head:** `ad80cd60afcd3205633e3c744e443023b20a5c88` — the head at which the architect formally accepted
WE-M1.4-P.2b, WE-M1.4-P.2b-R1 and this CP0 checkpoint (§14)
**Repository baseline:** `af95552c8b818e85b018f223f4625c1f5028b109`
**R1 implementation under correction:** `9cbba79cfab106bc8d04c5fbe0d56fe9658ff0b3`
**CP0 implementation commit:** `fc4252e3023b5678a4ef4dccec5d999a3e031c31`
**CP0 documentation commit:** `df726700ce4c7c3f7b4ad00033cb6effd6814ba0`
**CP0 CI follow-up commits:** `98840f872b46d8010f5929c8654c859ad7880def` (correction), `3bbeae8e957f63cb021f6ae8b4af951324cf0323` (record)
**Verified CI at entry:** run 95 (`48936681399`)
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
**Status:** **complete and architecturally accepted** — CP0-A, CP0-B and CP0-C closed with permanent regression evidence,
CP0-D plan authored, full verification pipeline green locally and on Linux CI on the CI follow-up head (run 97). It was
submitted for architectural review and **accepted at `ad80cd60afcd3205633e3c744e443023b20a5c88` (§14)**, which is the
gate that authorizes the P.2c selection-controller implementation. The implementation is **not** part of this checkpoint.

> **Revision 1.2** transcribes the CI follow-up run: run 97 (`48965473779`) on the follow-up head `3bbeae8e957f63cb021f6ae8b4af951324cf0323` concluded success, so the CP0 tree is green end to end on Linux CI.
> **Revision 1.1** recorded the CI follow-up correction in §9.1: the first CI run on the CP0 heads failed on an inherited
> Playground page race, which has been closed. Revision 1.0 was the initial CP0 submission.

## 1. Disposition and entry gate

The architect accepted the WE-M1.4-P.2b-R1 architecture and its principal corrections. **F01, F02, F04 and F05 are
accepted** subject to the documentation and diagnostic clarifications in §4. **F03 remains conditionally accepted**
pending the deterministic text-integrity closure delivered by CP0-A. **No separate P.2b-R2 milestone is required**, and
**final P.2b acceptance is not recorded here** — it is gated on CP0 review. **TD-67 remains closed** within its original
development-harness packaging scope.

| Gate item | Evidence |
|---|---|
| WE-M1.4-P.2b-R1 accepted as the reviewed baseline | `WE-M1.4-P.2b-R1-Completion.md` revision 1.1 (CP0-C corrections applied in place, §5) |
| Repository baseline is the verified CI head | `af95552c8b818e85b018f223f4625c1f5028b109` is the head of run 95 (`48936681399`), **success**, attempt 1, `ubuntu-24.04` |
| Accepted production engine unchanged | `WebEditor/wwwroot/js/engine/index.mjs` is **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, byte-identical to the accepted artifact and **absent from the CP0 diff** |
| Pinned upstream contract unchanged | `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; `npm run fixtures:verify` re-verified all 53 fixtures against their recorded upstream hashes |
| Only CP0 authorized | The CP0 diff touches `browser/src/bridge.ts`, `browser/tests/bridge.test.ts` and `playground/tests/host.test.ts` only — no engine, DJSON, DocumentPlatform, Razor, contenteditable, clipboard, formatting, history or production-integration file |
| Development tooling still isolated from default production publication | `npm run test:production-isolation`: `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404; `/js/engine/index.mjs` served |

**Scope exclusions honoured.** No contenteditable editing activation, no `insertText`/`deleteSelection`/`replaceSelection`
dispatch, no paragraph split or merge interaction, no formatting command, no clipboard mutation, no IME editing, no
history or undo/redo, no canonical engine change, no DJSON or DocumentPlatform change, no production-facing editor
integration. **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized.**

## 2. CP0-A — Deterministic text integrity

**The defect.** R1 established exact text integrity on two 32-bit rolling digests stored per run. Two polynomial digests
are **not** independent exact-equality proofs: collisions are *algebraically constructible*, not merely unlikely. For a
run of four consecutive UTF-16 units, a change `(δ0, δ1, δ2, δ3)` leaves both digests untouched whenever

```
31²·δ1 + 31·δ2 + δ3 = 0    and    131²·δ1 + 131·δ2 + δ3 = 0
```

which is satisfied by **δ = (0, k, −162k, 4061k) for any integer k** (961 − 5 022 + 4 061 = 0 and 17 161 − 21 222 + 4 061
= 0). Two instances are pinned in the regression suite:

| Pair | Digests | UTF-16 units | Code points | What it defeats |
|---|---|---|---|---|
| `'Aa U+0320 a'` ↔ `'Ab U+027E U+103E'` (k = 1) | both `[1579241146, 2722288224]` | 4 and 4 | 4 and 4 | a same-length text change that preserves the code-point count |
| `'Aa U+E077 U+0FD4'` ↔ `'An U+D83D U+DE0D'` (k = 13) | both `[1581001654, 2729715032]` | 4 and 4 | **4 and 3** | a change that also alters the Unicode coordinate mapping the index depends on |

The second pair is the coordinate-mapping case: equal UTF-16 length, **different code-point count**, so the surrogate-pair
offset map and the cumulative prefix would both have been built against a text the DOM no longer carries. U+E077 is a
private-use BMP code point — legal as a non-surrogate unit — which is what makes the construction possible at all.

**The replacement** (`browser/src/bridge.ts`):

| Requirement | Implementation | Anchor |
|---|---|---|
| Deterministic comparison, not a hash | `verifyText(record, run, work)` re-reads the authoritative canonical text for the run's occurrence and compares the live text node's `data` against it code unit by code unit | `bridge.ts:1464`–`:1496` |
| No duplicate authored-text model | Nothing per-run is retained but the UTF-16 length scalar; the canonical text exists only as the snapshot's own transient query outcome | `bridge.ts:1473`–`:1487` |
| No new canonical engine API | The read is `Snapshot.inlineContentOf(address)` — the **same published query surface the index was built from** | `bridge.ts:1475` |
| Comparison work reserved before performed | `reserve(work, run.textUnits)` before the comparison; the length gate is charged first and catches shortening and growth in constant time | `bridge.ts:1488`–`:1491` |
| Aggregate conversion allowance preserved | The reservation is against the same `ConversionWork` budget every other stage uses — no second allowance | `bridge.ts:1488` |
| Delegated canonical query work counted separately | `work.delegated += 1` for the snapshot read; it is never charged as a step | `bridge.ts:1476` |
| Unproved coordinates refused when the allowance is insufficient | A run longer than the remaining allowance returns `{ budget: true }` → `oversizeProjection`, never a partial scan and never a coordinate | `bridge.ts:1488`–`:1489` |
| Canonical snapshot preserved on every refusal | The comparison is read-only; the tampered DOM is left exactly as the test made it, and the snapshot's canonical serialization is compared before and after | `bridge.test.ts:2242`–`:2243` |

`RunIndex.digestA`/`digestB` and the `digestsOf` helper are **deleted**; `build()` no longer computes digests. The refusal
keeps the existing vocabulary: code `projectionStale`, reason
`'the projected text no longer matches the canonical text the index recorded: run-text-content-diverged'`. Three additional
fault names appeared where the canonical side itself no longer matches what the map was built from:
`run-canonical-content-unavailable`, `run-canonical-occurrence-unavailable` and `run-canonical-length-diverged`.

**Regression evidence** — 3 new tests in `browser/tests/bridge.test.ts` under `describe('WE-M1.4-P.2c-CP0-A deterministic
text integrity')`:

1. The retired scheme, re-created in the test file only to name what the comparison replaces, **collides** on both pairs,
   and the second pair changes the code-point count 4 → 3.
2. The bridge refuses each colliding pair **in both directions** (`mapDomPosition` and `mapLogicalPosition`), with the tampering
   preserved and the canonical snapshot unchanged.
3. The comparison's reservation is proven at the boundary: HELLO at `maxConversionSteps: 20` refuses with
   `oversizeProjection` / `conversionBudgetExceeded`, `steps 16` (performed), `limit 20`, `counted 21` (attempted); at 21 the
   same conversion succeeds. This is the exact-allowance / allowance-minus-one pair expressed from the insufficient side.

## 3. CP0-B — Structural integrity review

**What was reviewed.** The complete relevant structural path, not only the run-to-container relationship. The R1 checks
(`verifyRun`, `verifySlot`, `verifyAffordance`) compare a run against **its own container's** child slots. They therefore
already detected:

| Case | Caught by (pre-existing) |
|---|---|
| Child order changed inside a container | `run-child-order-diverged` / `container-slot-order-diverged` |
| A nested container removed from its supported parent | `outsideProjection` — `'the container is not a text-bearing projection target'` |
| A foreign child substituted at a recorded index | `container-child-foreign` |
| A projected node or the root detached | `outsideProjection`, or `'the projected root is no longer attached to the document'` |

They did **not** detect the case the directive names: **an entire owned flow container moved to a different structural
parent while remaining inside the projection root**, nor **sibling container reordering**. In both, every run-to-container
relationship the checks examine is still exactly as recorded — the container's own child list, its slots and its runs are
untouched — so a coordinate was published at an address the DOM no longer represents. Renderer-issued provenance was
correctly not treated as proof of current structural location; it proves which occurrence *created* a node.

**The mechanism** (`bridge.ts`):

| Requirement | Implementation | Anchor |
|---|---|---|
| Generation-scoped observation | `startProjectionObserver(outcome.root)` runs **after** the index is built, so the DOM changes the authorized render made are out of scope | `bridge.ts:1555`–`:1563`, called from `attach()` at `:415` |
| Synchronous draining, not callback delivery | `verifyStructuralMutations` calls `takeRecords()` — synchronous — immediately before each success return | `bridge.ts:1586`–`:1603`, called at `:647`, `:841`, `:961` |
| Pending mutations detected before capture | The drain runs before a coordinate is published in both directions, so a change made since publication is found at conversion time | `bridge.ts:647` (DOM→logical), `:841` and `:961` (logical→DOM) |
| Conservative invalidation | Any record at all sets a sticky `mutationDetected` flag; the generation stays refused until the next projection replaces it, and the verdict is generation-qualified rather than a record count that can run out | `bridge.ts:1590`–`:1602` |
| Never import mutated DOM content | The drain reads only the *existence* of records; no record content is used, no DOM text is read into the snapshot, nothing is repaired | `bridge.ts:1593`–`:1602` |
| Observers released on replacement and disposal | `stopProjectionObserver()` disconnects and clears the flag from `attach()` (`:395`) and `detach()` (`:420`) | `bridge.ts:1566`–`:1572` |
| Accepted snapshot preserved during recovery | An authorized `attach()` with a freshly rendered projection clears the verdict and conversion succeeds again | `bridge.test.ts:2361`–`:2379` |

Observed scope is `childList` and `characterData` on the root's whole subtree. Presentation attributes are deliberately
**not** observed: an attribute cannot change which node sits where, so it cannot change a coordinate. The playground host
writes only to the container the root sits in (`playground/src/host.ts:975`, `:978`, `:1106`), which is outside the observed
root, so authorized host work costs nothing.

**Refusal vocabulary.** Code `projectionStale`, reason `'the projection changed after this generation was published:
projection-mutation-detected'`, composed by the existing `divergence()` helper. A drain with more pending records than the
remaining allowance routes to `oversizeProjection` — an unproved coordinate is never published, and unaffordability is never
reported as damage.

**Regression evidence** — 8 new tests under `describe('WE-M1.4-P.2c-CP0-B structural integrity')`:

| # | Case | Result |
|---|---|---|
| 1 | Owned container moved to a different structural parent inside the root (THREE, paragraph → root) | drain refusal; an **independent** `MutationObserver` witness asserts `callbacksDelivered === 0`, proving synchronous discovery |
| 2 | Verdict is generation-scoped and sticky | a second conversion with no further mutation is still refused |
| 3 | Sibling container reordering (THREE, third paragraph before first) | drain refusal |
| 4 | Nested-container relocation (QUOTE, paragraph out of the blockquote) | refused by the **pre-existing** narrower `outsideProjection` check — recorded so the report does not over-claim the drain |
| 5 | Boundary change inside a container (ADJACENT run-wrapper swap) | refused by the pre-existing `run-child-order-diverged` in both directions, again with the narrower name kept |
| 6 | Authorized re-projection, and `detach()` + re-`attach()` | not an unexpected change; a new generation clears the verdict |
| 7 | Drain cost boundary | HELLO at the exact allowance 21 succeeds while unchanged; a path-preserving child-list change (a stray `div` appended to the section) makes the same request refuse with `steps 21`, `limit 21`, `counted 22` |
| 8 | Change outside the projection root | does **not** invalidate the projection |

Cases 4 and 5 are recorded as **already covered**, with the refusal each case actually produces asserted rather than the
refusal the mechanism was expected to produce. The drain is placed **before** the defensive final gate at each success
return, so narrower inherited fault names still fire first.

## 4. CP0-C — Diagnostic and accounting reconciliation

| # | Item | Correction |
|---|---|---|
| 1 | Unsupported collision-probability claim | Removed from `WE-M1.4-P.2b-R1-Completion.md` §5 and from its §13 limitation **L-R1-02**, and from `WE-TECHNICAL-DEBT.md` revision 1.31's restatement. Replaced with the deterministic-comparison statement and the explicit lattice δ = (0, k, −162k, 4061k) that constructs a collision. **Q-R1-02** (whether to strengthen the digest) is marked **resolved by CP0-A**: the question was moot, because no digest strength is an exact-equality proof. |
| 2 | Consumed steps vs worst-case reservation | The charged inventory in `WE-M1.4-P.2b-R1-Completion.md` §3 and the bridge header now state that `steps` is work **actually consumed**, and that a multi-step reservation (offset-map search, canonical text comparison, mutation drain) is capacity held *before* the work, with the unused part returned rather than reported as spent. The offset-map row reads "worst case reserved before the search, actual charged after"; the comparison row reads "1 per UTF-16 code unit, reserved in full before the comparison starts". |
| 3 | Attempted vs performed work in budget-refusal metadata | Implemented in code: `ConversionWork.attempted` records the amount a failed `charge`/`reserve` needed (`bridge.ts:1342`, `:1355`), and `overBudget` reports `steps: work.steps` (performed) with `counted: work.steps + work.attempted + extra` (attempted) — `bridge.ts:1369`–`:1372`. `BridgeRefusal.steps`/`counted` documentation at `bridge.ts:209`–`:216` names the distinction. Evidence: `steps 16` / `counted 21` (CP0-A test 3) and `steps 21` / `counted 22` (CP0-B test 7). |
| 4 | Refusal-bound example matrix vs actual fixtures | The R1 §6 matrix attributed ZWJ's measurements to SURROGATE. Corrected in place to the four fixtures the tests actually assert (§4.1 below). |
| 5 | Historical CI run 90 head attribution | Run 90 (`48678142834`) head is **`f01fdbdf5f29467a7fbe58c91226757b89cea8a8`** — the P.2b **documentation** commit, which is the R1 repository baseline. The P.2b **implementation** head `78891d67012dc4997c8c116fbdd650e8dc421941` is run **89** (`48673608674`). R1 §12 attributed run 90 to the implementation head; corrected. |
| 6 | Run 95 and its actual head | Recorded: run 95 (`48936681399`), head `af95552c8b818e85b018f223f4625c1f5028b109`, **success**, attempt 1, `ubuntu-24.04`, workflow *WE-M1 toolchain verification*. It is the CP0 entry gate's verified CI. |
| 7 | Temporary index-construction collections vs the source | R1 §4 listed per-container `slotEntries`/`prefixEntries` **staging** as temporary. In the source those tables are **retained** `ContainerIndex` fields (`slots`, `prefix`) and are charged as the `child-slot-entry` and `cumulative-prefix-entry` kinds of the accepted six-kind inventory. The genuinely temporary collections are now listed correctly (§4.2 below). The accepted six-kind retained-index inventory is **unchanged**, and **no further configurable resource allowance was introduced**. |

### 4.1 The refusal-bound matrix, as the fixtures actually are

| Fixture | Input | Refusal | Bounds | `boundScale` |
|---|---|---|---|---|
| `SURROGATE` `'A U+1F60D B'` (4 UTF-16 units, 3 code points, pair at UTF-16 offsets 1–2) | DOM offset 2 | `invalidPosition` | 1 / 3 | `utf16-run-relative` |
| `SURROGATE` | DOM offsets 1 and 3 | **succeed** → logical 1 and 2 | — | — |
| `ZWJ` `'U+1F60D U+200D U+1F60D'` (5 UTF-16 units, 3 code points, **one** grapheme cluster) | DOM offset 1 | `invalidPosition` | 0 / 2 | `utf16-run-relative` |
| `ZWJ` | DOM offsets 2 and 3 | `positionUnmappable` | 0 / 3 | `codepoint-container-relative` |
| `ZWJ` | DOM offset 4 | `invalidPosition` | 3 / 5 | `utf16-run-relative` |
| `COMBINING` `'e U+0300 x'` (3 code points, 2 clusters) | logical offset 1 | `positionUnmappable` | 0 / 2 | `codepoint-container-relative` |
| `HELLO` `'Hello'` (5 UTF-16 units) | DOM offset 9 | `invalidPosition` | 0 / 5, `limit = 5` | `utf16-run-relative` |

The R1 text had `offset 5 → bounds 0/4 with limit = 5` and `offset 1 → bounds 0/2` under SURROGATE; offset 1 is *addressable*
in SURROGATE and the `limit = 5` figure belongs to HELLO. The `0/3 codepoint-container-relative` and `3/5` figures belong to
ZWJ, not SURROGATE. No bound value changed — only the fixture each figure is measured on.

### 4.2 Temporary-construction inventory, as the source actually is

| Collection | Bound | Release |
|---|---|---|
| the renderer's `addressableRecords()` array | one entry per addressable node, so ≤ `maxProjectedNodes` | when `build()` returns |
| the per-container grouping map (`groups`) | one entry per addressable container | when `build()` returns |
| the child-lookup map (`childOf`) and the per-container child-index array (`childIndexByOccurrence`) | one entry per child of one container | per container iteration |
| the ancestor-walk path array of one conversion | one entry per hop, and hops are charged against `maxConversionSteps` | when the conversion returns |
| the inline-content outcome one conversion reads for one container (CP0-A) | that container's own occurrence list, which the renderer already bounded when it projected the container | when the conversion returns |
| the mutation-record array one drain returns (CP0-B) | one record per DOM change recorded since the generation was published | when the conversion returns |

`ContainerIndex.slots` and `ContainerIndex.prefix` are **retained**, charged entries — not staging.

### 4.3 Measured cost after CP0

The R1 §6 step figures **do not move**. `verifyText` charged `1 + text units` while it scanned DOM text into two digests, and it charges the same `1 + text units` now that it compares DOM text against canonical text code unit by code unit; CP0-B's drain costs **0 steps when no mutation is pending**. What CP0 changes is the **delegated** count — one additional canonical query per verified run — reported separately precisely because it is not charged against `maxConversionSteps`. Paths that never touch a text run (container boundaries, the empty affordance, non-text occurrences) gain nothing.

| Branch-matrix case | Steps | Delegated calls |
|---|---|---|
| DOM: interior of a text node (`HELLO`) | 21 | 2 |
| DOM: a container boundary after the last child (`HELLO`) | 7 | 1 |
| logical: an interior offset of a text run (`HELLO`) | 22 | 2 |
| logical: a container end boundary (`HELLO`) | 11 | 1 |
| logical: the empty container's only offset (`EMPTY`) | 10 | 1 |
| logical: an offset in a nested supported container (`QUOTE`) | 24 | 2 |
| logical: an offset that needs a wide child-slot scan (`MANY12`) | 33 | 1 |

Every figure above is asserted by the existing branch matrix, whose `steps` values were **not** changed by CP0 and whose `delegated` values were.

## 5. CP0-D — P.2c implementation plan

`WE-M1.4-P.2c-ImplementationPlan.md` (new, revision 1.0) addresses **WP1–WP7** of the P.2c directive: the projection-integrity
lifecycle, event ownership, selection ownership, affinity policy, navigation coverage, resource accounting, verification
strategy, and a practical long-text-run strategy that does **not** consist of raising `maxConversionSteps`.
`WE-M1.4-P.2-ImplementationPlan.md` is revised to **1.3** with a header pointer recording that the P.2c plan is the authority
for P.2c planning, and that nothing in the P.2 plan's §§0–13 is rewritten.

**The plan is submitted for architectural review together with these CP0 corrections. Selection-controller implementation
requires CP0 architectural acceptance and has not begun.**

## 6. Changed inherited assertions

Every changed inherited assertion is listed with its reason. No assertion was weakened; each was retargeted to corrected
accounting.

| File | Assertion | Change | Reason |
|---|---|---|---|
| `browser/tests/bridge.test.ts` | branch-matrix success loop `delegatedCalls` | `1` → per-branch `delegated` | `verifyText`'s canonical re-read through `Snapshot.inlineContentOf` is a **delegated engine call**, counted separately from steps exactly as CP0-A requires |
| `browser/tests/bridge.test.ts` | branch-matrix refusal loop `delegatedCalls` | `direction === 'logical' ? 1 : 0` → per-branch `refusalDelegated` | the same delegated read occurs on the refusal path, and the count differs by branch rather than only by direction |
| `browser/tests/bridge.test.ts` | four single-site `delegatedCalls` assertions | `1` → `2` and `0` → `1` | same cause, at sites outside the matrix loops |
| `playground/tests/host.test.ts` | probe `delegatedCalls` | `1` → `2` | the live probe conversion now performs one delegated canonical read in addition to its `resolvePosition` call |

**Steps, entry counts, bounds, refusal codes and refusal kinds are unchanged** — CP0-A replaced a digest computation with a
comparison under the same charge model (1 + 1 per UTF-16 code unit), and CP0-B's drain costs zero when no record is pending,
which is why the 23-row branch matrix and the six-kind inventory still pass at their inherited figures. Each changed site
carries an inline comment naming the reason.

**One inherited behaviour and one inherited test synchronisation were changed, and no inherited assertion with them.**
The Playground page's `RunAsync` now serialises command chains behind a semaphore and captures the export and detach
download fields inside that gate (§9.1). WE-M1.4-P.2b-R1's inherited F06 case now waits for the diagnostics envelope
through a new `clickCommandAwaitingKind` helper instead of waiting for any report change. The 50 inherited Playground
cases and every assertion in them are unchanged; the affected evidence is R1's F06 diagnostic-allowance case, which drives
208 open clicks and then reads the diagnostics command, and which is now guaranteed to observe the diagnostics envelope.

## 7. Verification

| Layer | Result |
|---|---|
| `npm run typecheck` | clean |
| `npx vitest run browser/tests/bridge.test.ts` | **92 passed** (81 inherited + 11 new) |
| `npm run test:unit` | **2,532 passed / 108 files** (2,521 inherited + 11 new) |
| `npm run fixtures:verify` | 53 fixtures provenance-verified (19 accept / 34 refuse) |
| `npm run build` | engine unchanged, 389,556 bytes |
| `npm run publish:playground` | browser and playground assets regenerated |
| `npm run test:playground` | **50 passed** |
| `npm run test:e2e` | **4 passed** |
| `npm run test:blazor` | **9 passed** |
| `npm run test:production-isolation` | all development routes 404, engine asset served |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed, 0 failed** |

Inherited baseline preserved exactly: 2,521 TypeScript tests across 108 files, 130 .NET tests, 53 pinned upstream fixtures,
64 canonical byte-stability tests, 68 revision-family protection tests, 77 multi-command R1 and closure tests, 24 CP0-A
counting-boundary tests, 4 engine Playwright tests, 9 live Blazor interop tests, 50 Playground Playwright tests. **All new
tests are additive.**

## 8. Artifact identities

| Artifact | Bytes | SHA-256 | Disposition |
|---|---|---|---|
| Canonical engine | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, byte-identical to the accepted artifact |
| Browser module | 73,959 | `548cca9540949b9c89785fe74fd9e171d88990277f42da26fb6fe337649f74af` | changed (was 72,213 / `6e68507aab56bd221f6ef0bc42ba55b42873c7368911c97dacb841e91aba7db7`) — CP0-A/CP0-B/CP0-C code |
| Playground module | 31,338 | `4a297659f2c488c003d6fc95ce54f944bbd73e1856f57349cbd33e5408b27b7b` | **unchanged** — CP0 adds no Playground surface |
| Verification harness | 14,568 | `d96ca5ed…` | unchanged |

Shared browser-module runtime identity is preserved (the browser module remains the single shared runtime for the Playground
and the verification harness), and default-production isolation remains verified. The three published
`wwwroot/js/{engine,browser,playground}/index.mjs` assets are gitignored and regenerated by CI, so published artifacts are
verified from the CI build rather than from the commit.

## 9. CI

| Run | Head | Conclusion |
|---|---|---|
| 89 (`48673608674`) | `78891d67012dc4997c8c116fbdd650e8dc421941` (P.2b implementation) | success — **corrected attribution** (R1 §12 named this run 90) |
| 90 (`48678142834`) | `f01fdbdf5f29467a7fbe58c91226757b89cea8a8` (P.2b documentation commit = the R1 baseline) | success |
| 91–94 | `9cbba79…`, `c7e5dad…`, `bba70f9…`, `df51027…` | success (R1 implementation, report, transcription and dating commits) |
| 95 (`48936681399`) | `af95552c8b818e85b018f223f4625c1f5028b109` | **success**, attempt 1 — the CP0 entry gate's verified CI and the repository baseline |
| CP0 implementation | `fc4252e3023b5678a4ef4dccec5d999a3e031c31` | pushed in the same push as the documentation commit, so it has **no run of its own** — run 96 verifies the combined head |
| CP0 documentation | `df726700ce4c7c3f7b4ad00033cb6effd6814ba0` | **failure**, attempt 1 — Linux CI run 96 (`48957123908`): the `engine` job succeeded, the `host` job failed at the Playground browser integration step, and the default-production isolation step was therefore skipped (see §9.1) |
| CP0 CI correction | `98840f872b46d8010f5929c8654c859ad7880def` | pushed in the same push as the record commit, so it has **no run of its own** — run 97 verifies the combined head |
| CP0 CI record | `3bbeae8e957f63cb021f6ae8b4af951324cf0323` | **success**, attempt 1 — Linux CI run 97 (`48965473779`): the `engine` job succeeded and the `host` job succeeded including the Playground browser integration step that failed in run 96 and the default-production isolation step that run 96 skipped |
| CP0 CI transcription | (this revision's commit) | left unrecorded by convention — a run cannot record its own identifier before it concludes |

Both CP0 commits were pushed together, so run 96 is the single run that verifies the CP0 tree end to end: the implementation commit's code and tests plus the documentation and governance reconciliation on top of it. **Run 96 did not pass**, and the cause is recorded below.

### 9.1 CI follow-up correction — Playground command ordering

Run 96 failed one case out of 50: WE-M1.4-P.2b-R1's inherited F06 case *"the diagnostic window fills to its record allowance with every field capped"*, at `e2e/playground/playground.spec.ts:877`, where the report kind was `outcome` where `diagnostics` was expected.

The cause was a **Playground page and harness race, not a bridge defect**. Two things combine. First, `RunAsync` in `Components/PlaygroundPanel.razor` awaited the interop command call and then assigned the report, and Blazor does not serialise `@onclick` handlers, so the case's 208 rapid `openSupplied` clicks leave command chains in flight whose reports can land after a later command has reported. Second, the case polls the status strip's `diagnosticRecords` until it reaches the 200 allowance, but that count **saturates before the last nine of those clicks have published their reports**, so the `diagnostics` control is clicked while earlier chains are still landing — and the inherited `clickCommand` helper waits only for the report text to *change*, so it can return one of those queued open envelopes, whose kind is `outcome` because every `openSupplied` envelope is an outcome envelope carrying its own refusal inside it.

Serialising the page alone did **not** close it: with the page gate in place the case still failed in two of three local full-suite runs, because the queued open envelopes still land *after* the diagnostics click and a wait for "any change" still observes one of them. The correction therefore has two parts.

1. **Page:** `RunAsync` now holds a `SemaphoreSlim(1, 1)` gate for its whole duration, so command chains complete in click order and the report a developer sees is the report of the control they clicked last rather than whichever chain finished last. The export and detach download capture moved inside the same gate so `_lastResult` cannot belong to another command when the download fields are read.
2. **Harness:** the F06 case now waits for the diagnostics envelope itself through a new `clickCommandAwaitingKind` helper, which polls the report's **top-level** `kind` (nested records inside an outcome envelope have their own `kind` fields, so only the top level is read). The inherited `expect(listed.kind).toBe('diagnostics')` assertion is unchanged and still runs.

No inherited **assertion** was changed; one inherited test's synchronisation was corrected, with the reason above. The change is confined to the dev-tooling-only component (compiled only with `WebEditorDevTooling=true`) and the Playground spec file, so the canonical engine, the browser layer, the Playground module and the default production publication are untouched.

Re-verification after the correction: the full Playground suite **50 passed on three consecutive runs** (it failed on two of three runs before the harness part of the fix), and `dotnet test WebEditor.slnx` with `WebEditorDevTooling=true` **130 passed**. The remaining layers are unaffected by a change to a Razor component and a spec file and were re-run in full anyway before the follow-up push (typecheck, 2,532 unit tests, 53 fixtures, engine build, 4 engine Playwright tests, 9 live interop tests, production isolation).

Linux CI then confirmed the correction: run 97 (`48965473779`) on head `3bbeae8e957f63cb021f6ae8b4af951324cf0323` concluded **success** on `ubuntu-24.04` attempt 1, with the `engine` job green and the `host` job green through the Playground browser integration step (which had failed in run 96) and the default-production isolation step (which run 96 had skipped).

## 10. Remaining limitations

- **L-CP0-01** — Integrity verification remains **relevant-path** verification for the R1 checks. The CP0-B drain closes the
  structural-relocation gap for changes inside the projection root, but a change to a subtree no conversion depends on is
  still not examined by the R1 path checks; the drain makes it *visible* rather than *analysed*.
- **L-CP0-02** — The drain is **all-or-nothing per conversion**: a projection with more pending mutation records than the
  remaining allowance refuses as budget exhaustion rather than partially draining. Conservative, but it means a burst of
  unrelated DOM edits presents as `oversizeProjection` on the first conversion after it.
- **L-CP0-03** — A run longer than the remaining allowance is still refused *unproved* rather than verified, so a damaged
  very long run can present as a budget refusal. CP0-A did not change this; it changed *what* the proof is when afforded.
- **L-CP0-04** — The canonical text comparison costs one delegated engine call per conversion that reaches a run. It is
  counted separately and bounded, but it is real per-conversion work; the P.2c plan's generation-scoped validity rule (§
  WP1 of the plan) is what keeps repeated caret movement on an unchanged projection from re-paying it.
- **L-CP0-05** — No interaction recovery, native selection ownership or restoration, and no editing handler exists. The
  drain invalidates; it does not recover. Those remain P.2c obligations gated on CP0 acceptance.

## 11. Open architectural questions

- **Q-CP0-01** — Is the CP0-B drain the accepted projection-integrity mechanism for P.2c, or should P.2c replace it with
  renderer-issued generation stamping at projection commit plus a narrower invalidation surface?
- **Q-CP0-02** — Should the drain's per-record charge be folded into the existing conversion allowance (as implemented) or
  reported as its own line in the P.2c accounting report, given that it is discovery work rather than conversion work?
- **Q-CP0-03** — Does the delegated canonical read per text comparison change the approved default `maxConversionSteps`
  4,096 in practice for long runs, or is the generation-scoped validity rule sufficient that no allowance moves?
- **Q-CP0-04** — Should `projection-mutation-detected` remain a `projectionStale` sub-reason, or be promoted to a distinct
  code now that P.2c must distinguish "invalidated, recoverable by re-projection" from "damaged"?

## 12. Governance reconciliation

| Document | Revision | What changed |
|---|---|---|
| `WE-M1.4-P.2b-R1-Completion.md` | 1.0 → **1.1** | All seven CP0-C items applied **in place** and marked `[CP0-C]`; **L-R1-02** and **L-R1-04** marked superseded, **Q-R1-02** marked resolved by CP0-B; the measured-cost paragraph now states that CP0 leaves step counts unchanged and grows delegated calls |
| `milestones/WE-M1.4-P-InteractionContract.md` | 1.6 → **1.7** | New **§18**: deterministic integrity, structural relocation, attempted-versus-performed work, and the proposed **non-normative** boundary-affinity rule (candidate **B-19**) for P.2c review; authorization statement that only CP0 is authorized |
| `milestones/WE-M1.4-P-RenderingCoverage.md` | 1.6 → **1.7** | New **§17**: supersession table over the §16 integrity rows and the planned interaction coverage dimension |
| `milestones/WE-M1.4-P-VerificationPlan.md` | 1.6 → **1.7** | New **§14**: CP0 verification obligations and evidence, the current counts, every changed inherited assertion with its reason, and the remaining P.2c gaps; two §13.4 rows marked superseded |
| `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md` | 1.5 → **1.6** | New **“Status after WE-M1.4-P.2c-CP0”** section: the accepted consequences now include generation-scoped projection validity, and the ADR remains a decision record rather than a status log |
| `ROADMAP.md` | 1.25 → **1.27** | The P bullet records CP0 and the P.2c plan, with **P.2b acceptance remaining conditional** and P.2c implementation gated on CP0 acceptance; 1.27 corrects the CI record for run 96's failure and the follow-up correction |
| `migration-log-v2.md` | — | New dated **WE-M1.4-P.2c-CP0** entry with baseline, heads, dispositions, verification, changed inherited assertions, review agenda and acceptance status |
| `WE-TECHNICAL-DEBT.md` | 1.31 → **1.33** | Revision 1.32 adds a revision paragraph and a **TD-67 re-verification addendum** (fifth re-verification, browser artifact 72 213 → 73 959 bytes, Playground byte-identical to R1); revision 1.33 records the CI follow-up correction. **No new debt item**, and R1's digest-collision caveat is now closed rather than deferred |
| `WE-M1.4-P.2-ImplementationPlan.md` | 1.2 → **1.3** | Header points at `WE-M1.4-P.2c-ImplementationPlan.md` as the authority for P.2c; no plan content rewritten |
| `WE-M1.4-P.2c-ImplementationPlan.md` | **new, 1.0** | The CP0-D deliverable: WP1–WP7, resource accounting, long-run strategy, PR-01…PR-06 proposed decisions, L-P2c/Q-P2c records |

The CI transcription commit (revision 1.2) records run 97 in §9, §9.1 and §13 and adds it to the migration-log CP0 entry. It bumps no governance revision number, matching the R1 precedent where the run 93/94 transcription commit amended the records in place.

**The conditional P.2b acceptance is recorded accurately everywhere it appears**: the R1 review accepted the P.2b *architecture* and authorized F01–F05, and **final P.2b implementation acceptance is still pending CP0 architectural review**. No document records final P.2b acceptance.

## 13. Exit gate

| # | Gate | Status |
|---|---|---|
| 1 | Deterministic text integrity established | **yes** — §2, with a constructed collision and a deterministic detection proof in both directions |
| 2 | Relevant structural relocation behaviour verified and corrected where necessary | **yes** — §3; relocation and reordering closed by the drain, two cases recorded as already covered by narrower checks |
| 3 | Diagnostic and accounting documentation reconciled | **yes** — §4, all seven items |
| 4 | P.2c implementation plan addresses WP1–WP7 | **yes** — `WE-M1.4-P.2c-ImplementationPlan.md` |
| 5 | Long-run interaction limitation has a practical proposed resolution | **yes** — plan WP1/WP4: generation-scoped validity plus synchronous draining, so an unchanged projection pays no repeated whole-text scan; `maxConversionSteps` is **not** raised |
| 6 | All inherited and new verification passes locally and on Linux CI | **yes** — §7, re-run in full after the §9.1 correction; on Linux CI the baseline passes (run 95), the CP0 heads' first run (96) **failed** on the inherited Playground page race, and the follow-up head is green end to end (run 97, `48965473779`) |
| 7 | Canonical engine unchanged | **yes** — §8 |
| 8 | Development tooling isolated from default production publication | **yes** — §1 and §7 |
| 9 | Implementation and documentation committed and pushed | **yes** — implementation `fc4252e3023b5678a4ef4dccec5d999a3e031c31`, documentation commit follows it on `master` |

**WE-M1.4-P.2c-CP0 is submitted for architectural review.** Final P.2b acceptance is **not** recorded **at this
checkpoint**. The P.2c selection-controller implementation is **not** started and requires CP0 acceptance first. P.3, P.4,
WE-M1.5 and WE-M1.6 remain unauthorized.

*(The statements above are the CP0 checkpoint's own exit state. §14 records what changed afterwards when the review
completed.)*

---

## 14. Architectural acceptance (revision 1.3)

The CP0 architectural review completed. The architect **formally accepted WE-M1.4-P.2b, WE-M1.4-P.2b-R1 and
WE-M1.4-P.2c-CP0** at repository head `ad80cd60afcd3205633e3c744e443023b20a5c88`, together with the Playground
command-ordering correction and the Linux CI verification on runs 97 (`48965473779`) and 98 (`48966555630`).

| Consequence | Record |
|---|---|
| The acceptance that was **conditional pending the CP0 review** is closed: P.2b and P.2b-R1 are finally accepted, so the conditional wording is retired everywhere it appeared. | `migration-log-v2.md`, `ROADMAP.md` |
| No further corrective milestone is required — no additional CP0, no P.2b-R2. | `WE-M1.4-P.2c-ImplementationPlan.md` §14.1 |
| The P.2c implementation (WP0, then WP1–WP7) is authorized, dated 2026-12-12, with mandatory amendments **A01–A06**. | `WE-M1.4-P.2c-ImplementationPlan.md` §14 |
| The CP0 mechanisms accepted here — deterministic text integrity, the synchronous mutation drain, the generation-scoped verification memo and the attempted-versus-performed accounting — are the mechanisms P.2c is built on, unchanged. | `WE-M1.4-P.2c-Completion.md` |
| P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized. | unchanged |

Nothing in this report is retracted by the acceptance. The exit gate above was satisfied as written, and the review that
followed is what §14 records.
