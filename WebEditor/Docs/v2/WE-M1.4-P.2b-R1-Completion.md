# WE-M1.4-P.2b-R1 Completion Report

**Directive:** WE-M1.4-P.2b-R1 — Coordinate Bridge Correctness and Resource Closure (revision 1.0, authorized)
**Repository baseline:** `f01fdbdf5f29467a7fbe58c91226757b89cea8a8`
**P.2b implementation under correction:** `78891d67012dc4997c8c116fbdd650e8dc421941`
**R1 implementation commit:** `9cbba79cfab106bc8d04c5fbe0d56fe9658ff0b3`
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
**Date:** 2026-12-10 (the WE-M1.4-P.2b-R1 directive date; this report was written on 2026-12-12)
**Revision:** 1.1 — the WE-M1.4-P.2c directive's **CP0-C** items 1, 2, 4, 5, 6 and 7 are applied **in place** below and
marked `[CP0-C]`. R1's F01–F05 dispositions are unchanged; two limitations and one open question are **superseded** by
CP0-A and CP0-B and are marked as such rather than deleted, so the R1 record stays readable as what R1 actually did.
**Status:** R1 implementation complete and submitted for architectural review. Final P.2b acceptance is **not** recorded
here; it awaits that review. The WE-M1.4-P.2c directive records P.2b acceptance as **conditional**, pending CP0 review.

---

## 1. Entry gate

The baseline was inspected before any edit. WE-M1.4 final architectural acceptance, the documentation-only milestone closure, the accepted production engine, the pinned upstream contract and the accepted verification baseline are all present at `f01fdbdf5f29467a7fbe58c91226757b89cea8a8`, which is the actual P.2b-R1 starting SHA (it is later than the reviewed engine baseline `19d57748427097e38201e904cc9bc881f655cb3f`, which remains the engine's accepted state).

The accepted architecture is unchanged: the engine-owned canonical DJSON snapshot remains the sole authoritative document state, and the DOM remains a presentation projection. C03 and C04 remain accepted; TD-67 remains closed within its original packaging scope. C01 and C02 are corrected here.

## 2. Disposition summary

| Finding | Disposition |
|---|---|
| F01 — cumulative conversion-work allowance | Enforced by one pre-reserved budget per conversion |
| F02 — aggregate index accounting | Six-kind inventory, one aggregate allowance |
| F03 — projection integrity | Bounded verification in both directions, divergence refused |
| F04 — refusal-bound coordinates | Corrected, with an explicit scale discriminator |
| F05 — construction-refusal semantics | Original typed refusal preserved |

All five corrections are confined to `browser/src/bridge.ts`, `browser/src/offsetMap.ts` and the development probe surface in `playground/src/host.ts`. No canonical engine, DocumentPlatform or DJSON change was made, and no new canonical engine API was introduced.

## 3. F01 — one conversion-work budget

**Mechanism.** A `ConversionWork` counter is created per public conversion (`mapDomPosition`, `mapLogicalPosition`) with `remaining = maxConversionSteps`. Every charged operation **reserves capacity before performing the work**: `reserve(work, n)` refuses with `oversizeProjection` / `conversionBudgetExceeded` when `n > remaining`, so an expensive operation is never performed and only afterwards discovered to have exceeded the allowance. A zero remaining allowance is representable internally — `remaining` is a plain counter and is never substituted with the configured default.

**Charged inventory** (declared in the bridge header and applied uniformly in both directions):

| Operation | Charge |
|---|---|
| Provenance lookup of one node | 1 |
| Projected-root attachment check | 1 |
| Ancestor traversal | 1 per hop, reserved per hop |
| Container lookup | 1 |
| Run lookup | 1 |
| Each structural integrity check | 1 |
| Text-divergence scan | **reserved** 1 per UTF-16 code unit up front; **actual** 1 step per code unit, charged only as the scan really runs |
| Child-slot resolution | 1 per slot |
| Cumulative-prefix read | 1 per read |
| Offset-map comparison | worst case reserved before the search, actual charged after |

**[CP0-C item 2 — actual versus reserved.]** The `Charge` column above mixes two quantities, and the distinction matters
whenever these figures are read as a cost model. **Reserved** amounts are the conservative worst case subtracted *before*
an operation runs (the ancestor hop, the text scan, the offset-map search); they are what the refusal decision is made
against, and they can exceed the work ultimately performed. **Actual** amounts are the steps charged as each comparison is
really executed (provenance, root attachment, container and run lookup, each integrity check, each child slot, each prefix
read). A refusal therefore reports both numbers: `steps` is the work actually performed before the refusal, `counted` is
the performed work plus the refused reservation. Under R1 the two were conflated in this table; the distinction is enforced
in code by CP0-C item 3 (`ConversionWork.attempted`), with HELLO at allowance 20 giving `steps: 16`, `counted: 21`,
`limit: 20` and allowance 21 succeeding.

Constant-time operations (scalar comparisons, arithmetic, property reads, object allocation) are excluded under that documented policy. Canonical engine calls are never steps: they remain counted separately as `delegatedCalls`, and the allowance is **not** described as a bound on canonical engine work or wall-clock latency.

**Offset-map allowance.** `OffsetMap.toCodePoint(utf16Offset, budget?)` and `toUtf16(codePointOffset, budget?)` now take the *remaining* allowance, computed before the reservation is subtracted, and narrow their binary search with `searchLimit(budget)` — the caller may tighten the limit but never widen it. A zero allowance therefore costs zero comparisons.

**Defensive gate.** A final gate is still applied: no successful result is published whose charged work exceeds the allowance.

**Measured cost.** *(R1 measurements. **Unchanged by CP0** — see `WE-M1.4-P.2c-CP0-Completion.md` §4.3: `verifyText` charges the same `1 + text units` whether those units are a digest scan or a deterministic comparison against canonical text, and CP0-B's drain costs 0 steps when no mutation is pending. What CP0 changes is `delegatedCalls`, which grows by one per verified run: HELLO@2 DOM→logical is 21 steps with 2 delegated calls and logical→DOM is 22 steps with 2.)* The fixed overhead of a text-node conversion is now 21 steps (provenance 1, root attachment 1, three ancestor hops, container lookup 1, run lookup 1, `verifyRun` 8, `verifyText` 1, offset-map reservation 8); the DOM→logical child-slot path costs 11 steps at a container boundary and 7 at a container end; the logical→DOM path costs 22 steps for HELLO@2 and 11 for HELLO@5. A 40-occurrence wide container costs 89 steps for a container-end conversion.

## 4. F02 — complete aggregate index accounting

**Retained inventory (six kinds), charged before each append:**

| Kind | Counted as |
|---|---|
| Container records | 1 per flow container |
| Retained node associations | 1 per addressable projected node |
| Text-run records | 1 per text run |
| Pair-index elements | 1 per supplementary pair in that run's map |
| Child-slot entries | 1 per projected child of a container |
| Cumulative-prefix entries | 1 per occurrence plus 1 terminal entry |

Identity asserted in tests: `entriesUsed = containers + addressableNodes + slotEntries + prefixEntries + runs + pairIndexEntries`, i.e. per container `1 + addressableNodes + childNodes + (occurrences + 1)`, plus `1 + pairCount` per text run. This is an equivalent-or-stronger bound over the previous four-kind inventory, and it covers non-text occurrences and terminal prefix entries. Node associations remain charged even where their DOM node was already charged against `maxProjectedNodes`.

Measured inventories: HELLO 8, EMPTY 5, SURROGATE 9, ZWJ 10, COMBINING 8, ADJACENT 13, STRUCTURAL_INLINE 17, ATOMIC 15, SIX_RUNS 33, MANY12 27, MANY40 83, THREE 24, QUOTE 8, THREE_PAIRS 21; the Playground host document reports 16.

**One allowance.** `maxBridgeIndexEntries` remains the single aggregate index allowance per projection generation; a governance test asserts that exactly one allowance key matches `/Bridge|Index/`. No second configurable index allowance was introduced.

**Temporary construction domain (separately proven).** The renderer's grouping and child-lookup collections are bounded by `maxProjectedNodes` and released at the end of the same projection build:

| Collection | Bound | Release |
|---|---|---|
| `groups` (one entry per projected child) | ≤ `maxProjectedNodes` | end of `build` |
| `childOf` (one entry per projected node) | ≤ `maxProjectedNodes` | end of `build` |
| `childIndexByOccurrence` (one entry per inline occurrence) | ≤ `maxBridgeIndexEntries`, charged as the `inline-occurrence-index-entry` kind | end of `build` |
| the ancestor-walk path array of one conversion | ≤ that node's depth | end of the conversion |

**[CP0-C item 7 — corrected inventory.]** Revision 1.0 of this report listed per-container `slotEntries`/`prefixEntries`
staging as temporary construction. That was wrong: in the source, `slots` and `prefix` are **retained** `ContainerIndex`
fields, charged as the `child-slot-entry` and `cumulative-prefix-entry` kinds of the six-kind retained inventory above. They
are not part of the temporary domain, and listing them there double-counted them. The genuinely temporary collections are
the four rows above; CP0 adds two more — the canonical inline-content outcome read by the deterministic text comparison,
and the drained mutation-record array — both released at the end of the same conversion.

The retained-index entry count is presented as an entry count, not as an exact heap-memory measurement.

**Refusal before allocation.** The slot and prefix tables are appended one charged entry at a time, so an oversized projection is refused before the oversized retained allocation completes; `indexSummary()` then reports `countedEntries` (the work attempted) with `entriesUsed = 0`. THREE at `maxBridgeIndexEntries: 23` refuses with `aggregateIndexBudgetExceeded`, `countedEntries = 24`; at 24 it succeeds with `entriesUsed = 24`. Read-only rendering is preserved on index refusal.

## 5. F03 — projection integrity

**Policy.** Before any coordinate is converted, the relevant projected structure is re-verified against the index that recorded it. Verified in every conversion: active snapshot and projection generation; actual renderer-issued node identity (the private stamp, never a DOM attribute); expected container and inline occurrence; expected parent and wrapper relationship; child-slot identity and ordering; text-node coordinate consistency; empty-affordance structure; and validity of the returned DOM offset. Root ancestry and child count alone are not trusted.

**Checks and their bounded cost:**

| Check | Charge on success | Fault name |
|---|---|---|
| `verifyRun` (run identity, parent, slot, child ordering, text parent, wrapper child count, text identity) | 8 | `run-node-identity-diverged`, `run-parent-diverged`, `run-slot-diverged`, `run-child-order-diverged`, `run-text-parent-diverged`, `run-wrapper-child-count-diverged`, `run-text-identity-diverged` |
| `verifyText` (length then content digests) | 1 + 1 per UTF-16 code unit | `run-text-length-diverged`, `run-text-content-diverged` |
| `verifySlot` (child identity, stamp, slot identity) | 3 (5 for the caret affordance slot) | `container-child-missing`, `container-child-foreign`, `container-slot-order-diverged` |
| `verifyAffordance` (identity, parent, child count) | 3 | `caret-affordance-diverged`, `caret-affordance-parent-diverged`, `caret-affordance-children-diverged` |
| Projected-root attachment | 1 | `'the projected root is no longer attached to the document'` |
| Container child-list vs child-slot table | 1 | `'the projected container no longer matches its child-slot table'` |

`verifySlot` runs only for the two children abutting a resolved boundary, so integrity scanning is explicitly bounded and accounted for. Budget exhaustion *inside* an integrity check is routed to `oversizeProjection`, never reported as damage.

**[CP0-C — superseded by CP0-A.]** Under CP0-A the `verifyText` row above reads: `verifyText` (length, then a deterministic
content comparison against the canonical text re-read through `Snapshot.inlineContentOf`) | **1 step + 1 delegated engine
call** | `run-text-length-diverged`, `run-text-content-diverged`, plus the new `run-canonical-content-unavailable`,
`run-canonical-occurrence-unavailable` and `run-canonical-length-diverged`. The per-code-unit charge is gone, because the
comparison is no longer a rolling scan over the run; the canonical read is charged as a delegated call, separately from the
conversion allowance. CP0-B adds one further row: `verifyStructuralMutations` (drain of pending mutation records) | 1 per
drained record, 0 when none is pending | `projection-mutation-detected`, reported as `projectionStale`.

**Text divergence without a retained duplicate.** *(R1's description; the mechanism it describes was retired by CP0-A.)* Two independent 32-bit rolling digests (`Math.imul(d, 31)` from seed `0x9e3779b9`, `Math.imul(d, 131)` from seed `0x85ebca6b`) were computed over the canonical text at build time and stored as scalars on the run record. At conversion the live text node's `data` was read **transiently** — length first, then both digests after reserving one step per UTF-16 code unit — and compared. This detected shortening, same-length replacement and surrogate-pair redistribution while preserving UTF-16 length, without retaining a duplicate authored-text model. A run longer than the remaining allowance was refused *unproved* (`oversizeProjection`), never reported as damage.

**[CP0-A replacement.]** The digests were not an exact-equality proof: the pair is two polynomial hashes over 32-bit
rings, and collisions are algebraically constructible — the offset quadruple δ = (0, k, −162k, 4061k) leaves both digests
unchanged for any k, since 961k − 31·162k + 4061k = 0 and 17161k − 131·162k + 4061k = 0. CP0-A therefore replaced the pair
with a **deterministic comparison**: the live text node's `data` is compared, length then content, against the authoritative
canonical text obtained through the already-published snapshot query surface `Snapshot.inlineContentOf(address)`. No duplicate
authored-text model is retained (the canonical text is read per comparison and released), no new canonical engine API was
introduced, the comparison work is reserved before it is performed, the aggregate conversion allowance is unchanged, the
delegated canonical read is counted separately as `delegatedCalls`, unproved coordinates are refused when the allowance is
insufficient, and the canonical snapshot is preserved on every refusal. The collision and its detection are regression-tested
in both forms: a same-length text change (`'Aa\u0320a'` ↔ `'Ab\u027E\u103E'`, k = 1, 4 UTF-16 units and 4 code points each,
both digesting to `[1579241146, 2722288224]`) and a change affecting Unicode coordinate mapping (`'Aa\uE077\u0FD4'` ↔
`'An\uD83D\uDE0D'`, k = 13, 4 UTF-16 units each but 4 versus 3 code points, both digesting to
`[1581001654, 2729715032]`). The second construction is possible because U+E077 is a private-use BMP scalar value, so it is a
legal non-surrogate UTF-16 unit that the retired scheme treated as an ordinary unit.

**Divergence is refused, never repaired.** All integrity failures return `projectionStale` with the fault name appended to the reason. Canonical content is never reconstructed from the DOM. No interaction recovery, native selection restoration or editing handler was added in R1. The canonical snapshot is never modified by a refused conversion (asserted by comparing the snapshot's canonical serialization before and after each adversarial test).

**Limitations.** Integrity verification is *relevant-path* verification: it proves the path a conversion depends on, not the whole projection. Asynchronous observation is not relied upon anywhere: the synchronous conversion path is protected by the checks above.

**[CP0-C item 1 — removed claim.]** Revision 1.0 asserted that "two independent 32-bit digests give a collision probability of 1 − 2⁻⁶⁴ per run check". That figure was unsupported: it assumes the two hashes behave like independent uniform random functions over the input distribution the bridge actually sees, which was never proved, and it invites a false sense of exactness. The claim is removed. The digests' real weakness is not probabilistic but algebraic — see the CP0-A paragraph above — and CP0-A removes the reliance on hashing altogether.

## 6. F04 — refusal bounds and scale

For a surrogate pair starting at UTF-16 offset `s` inside a run: lower addressable boundary `s`, invalid interior `s + 1`, upper addressable boundary `s + 2`. The previous upper bound of `pairStart + 1` was the invalid interior and is corrected.

Every refusal now carries a `boundScale` discriminator:

| Scale | Meaning |
|---|---|
| `utf16-run-relative` | UTF-16 code units from the start of one projected text run (the DOM text-node offset space) |
| `codepoint-run-relative` | Unicode code points from the start of one projected text run (the offset map's output space) |
| `codepoint-container-relative` | Unicode code points from the start of one flow container (the engine's logical and grapheme space) |
| `dom-child-index` | A child index within one projected container element |

**[CP0-C item 4 — fixture-accurate matrix.]** Revision 1.0 attributed the ZWJ fixture's measurements to SURROGATE, mixing two fixtures into one row. The figures below are stated per fixture, from the branch table in `browser/tests/bridge.test.ts`; no bound value changed, only the fixture each figure belongs to.

| Fixture | Probe | Result |
|---|---|---|
| SURROGATE `'A\u{1F60D}B'` (4 UTF-16 units, 3 code points, pair at UTF-16 offsets 1–2) | offset 1 | succeeds at logical 1 |
| | offset 3 | succeeds at logical 2 |
| | offset 2 (cluster interior) | `invalidPosition` bounds 1/3 `utf16-run-relative` |
| ZWJ `'\u200d'`-wrapped double emoji (5 units, 3 code points, one cluster) | offset 1 | bounds 0/2 `utf16-run-relative` |
| | offsets 2 and 3 | `positionUnmappable` bounds 0/3 `codepoint-container-relative` |
| | offset 4 | bounds 3/5 `utf16-run-relative` |
| COMBINING `'e\u0300x'` | logical offset 1 | `positionUnmappable` bounds 0/2 `codepoint-container-relative` |
| HELLO `'Hello'` | UTF-16 offset 9 | `invalidPosition` bounds 0/5 `utf16-run-relative`, `limit = 5` |

Grapheme-interior refusals remain `positionUnmappable` with a distinct sub-reason; no coordinate is silently converted or relabelled.

## 7. F05 — construction-refusal semantics

`CoordinateBridge.unavailable` no longer flattens every failure to `oversizeProjection`:

| Condition | Refusal |
|---|---|
| No index has yet been established | `positionUnmappable` + `coordinate-index-not-established`, with `indexSummary().code = null` |
| Index construction refused | the construction's own typed code + `coordinate-index-unavailable:<construction reason>` |
| Stale projection / diverged structure | `projectionStale` |
| Foreign or unmappable coordinate | `outsideProjection` / `positionUnmappable` |

A real build-time refusal is exercised: with an unstamped child inside the paragraph, `indexSummary()` reports `available = false`, `code = projectionStale`, `reason = unstamped-child-in-container`, and a subsequent conversion returns `projectionStale` + `coordinate-index-unavailable:unstamped-child-in-container` — resource exhaustion, staleness, invalid coordinate infrastructure and unsupported mapping stay distinct. Aggregate overflow keeps `oversizeProjection` + `aggregateIndexBudgetExceeded`.

## 8. Architectural question resolutions

Recorded as directed:

- Prefix and child-slot entries are included in aggregate index accounting.
- Node associations remain separately charged.
- Temporary construction uses a separately proven bound derived from `maxProjectedNodes`.
- Grapheme-interior refusal remains `positionUnmappable` with a distinct sub-reason.
- The development coordinate probe remains available alongside the future selection inspector.
- InteractionContract **B-04** is rewritten (revision 1.6) to require exact caret validation through `resolvePosition` with refusal without relocation; the previous wording is preserved in the revision record.
- The P.2b completion report's description of `moveCursor` is corrected: cursor navigation **computes** a new position and does not mutate the canonical document; it is not used by the probe because it does not *answer* whether a supplied coordinate is a caret.

## 9. Verification

| Layer | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run test:unit` | **2,521 passed / 108 files** (2,488 inherited + 33 new) |
| `npm run fixtures:verify` | 53 fixtures provenance-verified (19 accept / 34 refuse) |
| `npm run build` | engine unchanged, 389,556 bytes |
| `npm run publish:playground` | browser and playground assets regenerated |
| `npm run test:playground` | **50 passed** (46 inherited + 4 new) |
| `npm run test:e2e` | 4 passed |
| `npm run test:blazor` | 9 passed |
| `npm run test:production-isolation` | all development routes 404, engine asset served |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** |

**Independent resource-boundary evidence (F01).** A 23-row branch table pins exact step counts for both directions across text nodes, wrappers, container boundaries, empty affordances, atomic boundaries and nested containers (values in §3). For every branch, allowance = measured steps succeeds and allowance = measured steps − 1 refuses with `oversizeProjection` / `conversionBudgetExceeded`, `steps` equal to the allowance and `limit` equal to the allowance. This is the directive's exact-allowance / allowance-plus-one pair expressed from the sufficient side: the **minimum sufficient** allowance succeeds, and an allowance **one unit short** of the required work refuses — equivalently, a conversion whose work is one unit larger than the allowance never publishes a coordinate. Bounded execution is proven independently of the steps counter in two ways: (a) a 40-occurrence wide container at `maxConversionSteps: 64` refuses with `oversizeProjection` steps 64 — the scan never reaches slot 39 — while at the default allowance the same tampered document instead refuses with `projectionStale` `container-child-foreign`, i.e. the refusal *kind* changes with the allowance; (b) a run longer than the remaining allowance is refused unproved rather than reported as damage.

**Independent index-boundary evidence (F02).** An 11-row inventory table pins the six-kind counts for empty paragraphs, BMP-only text, supplementary Unicode text, many text runs, many line breaks and tabs, mixed text and non-text occurrences, and nested containers. Exact allowance succeeds with the pinned `entriesUsed`; allowance − 1 refuses with `aggregateIndexBudgetExceeded` and `countedEntries` equal to the pinned inventory.

**Adversarial DOM regression evidence (F03).** All ten directed modifications are covered in both applicable directions, with the canonical snapshot proven unchanged after each refusal:

| # | Modification | Refusal |
|---|---|---|
| 1 | Owned text node moved into another owned wrapper | `run-text-parent-diverged` (both directions) |
| 2 | Owned wrapper moved into another container | `run-parent-diverged`; the source container's boundary reports the child-slot-table mismatch |
| 3 | Owned siblings reordered, child count unchanged | `run-child-order-diverged` / `container-slot-order-diverged` |
| 4 | Owned child replaced by a foreign child, child count unchanged | `container-child-foreign` |
| 5 | Owned text node shortened | `run-text-length-diverged` |
| 6 | Text replaced with different text of the same UTF-16 length | `run-text-content-diverged` |
| 7 | Surrogate-pair distribution changed at the same UTF-16 length | `run-text-content-diverged` |
| 8 | Child inserted into an empty caret affordance | `caret-affordance-children-diverged` |
| 9 | Projected node or root detached | `outsideProjection` (node), child-slot-table mismatch (container boundary), `'the projected root is no longer attached to the document'` (root) |
| 10 | Non-text child adjacent to a requested element boundary modified | `container-child-foreign` / `container-slot-order-diverged` |

**Real-browser verification.** Four new Playwright tests drive the published Playground page: a text node moved into another wrapper is refused in both directions with `run-text-parent-diverged`; same-length text replacement is refused with `run-text-content-diverged`; a detached projected child is refused with the child-slot-table mismatch; and the refusal-bound scale contract is asserted in the live page. The existing grapheme and surrogate browser tests now also assert `boundScale`.

## 10. Changed inherited assertions

Every changed inherited assertion is listed with its reason (no assertion was weakened; each was retargeted to the corrected accounting or corrected bound):

| File | Assertion | Change | Reason |
|---|---|---|---|
| `bridge.test.ts` | THREE_PAIRS inventory comment | 14 → 21 | six-kind inventory adds slot and prefix entries |
| `bridge.test.ts` | surrogate `upperBound` | 2 → 3 | F04: the upper addressable boundary is `pairStart + 2`, not the invalid interior |
| `bridge.test.ts` | `pair.upperBound` | `pairStart + 1` → `pairStart + 2` | same F04 correction in the pair-boundary test |
| `bridge.test.ts` | EMPTY affordance `entriesUsed` | 3 → 5 | the affordance's child-slot entry and terminal prefix entry are now counted |
| `bridge.test.ts` | repeated-projection shape | `[1,1,3,0,5]` → `[1,1,3,0,8]` | slot and prefix entries added to the reported inventory |
| `bridge.test.ts` | THREE_PAIRS allowance tests | 14/13 → 21/20, `countedEntries` 14 → 21 | corrected aggregate inventory |
| `bridge.test.ts` | HELLO conversion-budget tests | 7/6 → 21/20 | integrity checks and the reserved offset-map search are now charged |
| `bridge.test.ts` | SURROGATE conversion-budget tests | 8/7 → 22/21 | as above, plus the map's reserved worst case |
| `bridge.test.ts` | session `entriesUsed` | 5 → 8 | corrected aggregate inventory for the session's projection |
| `host.test.ts` | `indexEntriesUsed` | 10 → 16 | corrected aggregate inventory for the Playground document |
| `host.test.ts` | surrogate `upperBound` | 2 → 3 | F04 correction surfaced through the probe |

New assertions added alongside them: `indexSlotEntries`, `indexPrefixEntries` and `boundScale` in the probe report, and an inventory-identity assertion tying the six kinds to `entriesUsed`.

## 11. Artifact identities

| Artifact | Bytes | SHA-256 | Disposition |
|---|---|---|---|
| Canonical engine | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged** |
| Browser module | 72,213 | `6e68507aab56bd221f6ef0bc42ba55b42873c7368911c97dacb841e91aba7db7` | changed (was 63,450 / `c5bfea66…`) |
| Playground module | 31,338 | `4a297659f2c488c003d6fc95ce54f944bbd73e1856f57349cbd33e5408b27b7b` | changed (was 31,067 / `1041a40a…`) |
| Verification harness | 14,568 | `d96ca5ed…` | unchanged |

Shared browser-module runtime identity is preserved (the browser module remains the single shared runtime for the Playground and verification harness), default-production isolation remains verified, and the accepted canonical engine artifact is byte-identical to the accepted baseline. The three published `wwwroot/js/{engine,browser,playground}/index.mjs` assets are gitignored and regenerated by CI, so the published artifacts are verified from the CI build rather than from the commit.

## 12. CI

| Run | Head | Conclusion |
|---|---|---|
| 89 (`48673608674`) | `78891d67012dc4997c8c116fbdd650e8dc421941` (P.2b implementation) | **success** — the inherited baseline this R1 preserves |
| 90 (`48678142834`) | `f01fdbdf5f29467a7fbe58c91226757b89cea8a8` (the P.2b documentation commit, i.e. this R1's repository baseline) | **success** |
| 91 (`48927469710`) | `9cbba79cfab106bc8d04c5fbe0d56fe9658ff0b3` (R1 implementation) | **success** — WE-M1 toolchain verification on Linux, attempt 1 |
| 92 (`48933179464`) | `c7e5dad9f2463260362640c08131505538aff96d` (this report and the governance reconciliation) | **success** — documentation-only commit; the same pipeline re-verifies the engine, fixtures, unit suites, Playwright layers and production isolation from source |
| 93 (`48933880504`) | `bba70f940dc72d94fe0cbb07b5b42227c71e46e3` (the commit transcribing run 92) | **success** |
| 94 (`48935859022`) | `df51027420360b4d7ed3b65990e1248b4148fa16` (the commit dating the R1 records by the R1 directive date) | **success** |
| 95 (`48936681399`) | `af95552c8b818e85b018f223f4625c1f5028b109` (the WE-M1.4-P.2c directive and the governance records preceding CP0) | **success** — WE-M1 toolchain verification on `ubuntu-24.04`, attempt 1; the verified CI head named by the P.2c directive |

The documentation commit that carries this report is pushed immediately after the implementation commit, and **its own CI run
is transcribed by a follow-up documentation commit** — the same practice used for WE-M1.4-P.1 — because a run cannot record
its own identifier before it has concluded. Run 92 is recorded here by that follow-up commit, whose head is the R1
documentation head; runs 93 and 94 are recorded by the commits that follow them. **All four R1-era runs (91, 92, 93 and
94) concluded success on `ubuntu-24.04`, attempt 1**, and the current repository head is the head of run 94.

**[CP0-C items 5 and 6 — corrected attribution.]** Revision 1.0 attributed run 90 to the P.2b **implementation** head
`78891d67012dc4997c8c116fbdd650e8dc421941`. That is wrong: run 90 (`48678142834`) ran on `f01fdbdf5f29467a7fbe58c91226757b89cea8a8`,
the P.2b **documentation** commit that is this R1's repository baseline. The implementation head's run is **89**
(`48673608674`). Both rows are corrected above. Run 95 is recorded here as the verified CI run the WE-M1.4-P.2c directive
names; it ran on the P.2c directive's own repository baseline, not on any R1 commit.

## 13. Remaining limitations

- **L-R1-01** — Integrity verification is relevant-path verification. A DOM change in a subtree no conversion depends on is not detected. No whole-projection digest is retained (that would be a duplicate authored-text model, which R1 excludes).
- **L-R1-02** — *(superseded by CP0-A)* Text-divergence detection was probabilistic, and a deliberately constructed collision could evade it. CP0-A replaces the digest pair with a deterministic comparison against the canonical text, so the limitation no longer applies; the collision is now a regression test rather than a residual risk.
- **L-R1-03** — A run longer than the remaining allowance is refused *unproved* (`oversizeProjection`) rather than verified, so a damaged very long run can present as a budget refusal.
- **L-R1-04** — *(superseded by CP0-B)* No mutation observer or generation-invalidation strategy was installed; divergence was detected only at conversion time. CP0-B installs a `MutationObserver` over the projection root and drains it **synchronously** (`takeRecords()`) before coordinate-sensitive operations and before each success return, with a sticky generation-qualified invalidation flag, so divergence is detected without relying on callback delivery.
- **L-R1-05** — The bridge still performs no interaction recovery: a diverged projection requires the host to re-project. Recovery, native selection restoration and editing handlers remain out of R1 scope.

## 14. Open architectural questions

- **Q-R1-01** — Should the projection generation be invalidated eagerly (observer or render-time stamp) so that divergence is reported before a conversion is attempted, or is conversion-time detection sufficient for the Playground?
- **Q-R1-02** — *(resolved by CP0-A)* Neither branch of the question was taken: no stronger digest was adopted, because the question itself presumed that hashing was the right instrument. The digests are removed and replaced by deterministic comparison against the authoritative canonical text.
- **Q-R1-03** — Should `maxConversionSteps` remain a single allowance shared by traversal and offset-map work, or should the offset-map reservation be a distinct sub-allowance for clearer diagnosis?
- **Q-R1-04** — Should the future selection inspector reuse the probe's refusal vocabulary verbatim, or should it introduce an inspector-specific diagnostic envelope now that `boundScale` exists?

## 15. Exit gate

1. F01–F05 addressed — yes (§3–§7).
2. Aggregate conversion work enforced before charged work is performed — yes, with a final defensive gate.
3. Complete retained index bounded — yes, six kinds against one allowance.
4. Relevant projection divergence refused in both directions — yes, with adversarial evidence.
5. Refusal bounds and construction-refusal semantics accurate — yes.
6. Independent expected-value and adversarial regression tests pass — yes.
7. Published browser artifacts verified — yes (§11, CI-regenerated).
8. Inherited and new verification passes locally and on Linux CI — yes (§9, §12).
9. Shared runtime identity and production isolation verified — yes.
10. Accepted canonical engine unchanged — yes.
11. Implementation and documentation committed and pushed — implementation `9cbba79cfab106bc8d04c5fbe0d56fe9658ff0b3`; this report and the governance reconciliation follow in `c7e5dad9f2463260362640c08131505538aff96d`, with the CI transcription in `bba70f940dc72d94fe0cbb07b5b42227c71e46e3` and the record dating in `df51027420360b4d7ed3b65990e1248b4148fa16`.

WE-M1.4-P.2b-R1 is submitted for architectural review. P.2c is **not** started.

**Revision 1.1 disposition.** The WE-M1.4-P.2c directive accepts F01, F02, F04 and F05 subject to the documentation and
diagnostic clarifications applied in this revision, and accepts **F03 conditionally**, pending deterministic text-integrity
closure — which CP0-A then provides. **Final P.2b acceptance is still not recorded here**; it is conditional on CP0 review,
and the CP0 corrections are recorded in `WE-M1.4-P.2c-CP0-Completion.md`.
