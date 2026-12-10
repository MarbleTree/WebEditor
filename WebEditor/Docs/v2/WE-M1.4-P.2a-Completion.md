# WE-M1.4-P.2a — Completion report

**Milestone:** WE-M1.4-P.2a — Unicode offset mapping and coordinate conversion
**Revision:** 1.0
**Date:** 2026-12-10
**Status:** **complete** — the P.2 implementation plan is reconciled to revision 1.1, the corrected Unicode conversion
mathematics is implemented in the shared browser layer, mapping ownership and resource accounting are established, and both
conversion directions pass independently authored expected-value tables. **Submitted for architectural review.**
**Repository baseline:** `fcf85b94df5677da6c383be1f42f98749c94ed43`
**CP0 implementation:** `e55ec33c1807fc3b8c278e93bbbc174617668af2` — **accepted**
**Inherited verified CI:** run 86 (`48479025491`)
**Pinned upstream:** `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`

## 1. Disposition and entry gate

The architect accepted **WE-M1.4-P.2-CP0** on the submitted implementation and verification evidence, granted **final
architectural acceptance to WE-M1.4-P.1**, **closed WE-M1.4-P.1-R1**, accepted **C01–C03**, resolved **D-P01-02**, and
confirmed **TD-67 closed** within its original packaging scope. The P.2 implementation plan revision 1.0 was **approved subject
to the amendments in the P.2a directive**, which this milestone applied before writing any code. **WE-M1.4-P.2a is authorized.**
P.2b and P.2c require subsequent authorization; P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized.

| Gate item | Evidence |
|---|---|
| WE-M1.4 final architectural acceptance recorded | unchanged by P.2a; `WE-M1.4-Architecture.md` and the migration log already record it |
| WE-M1.4-P.1 final acceptance and R1 closure | recorded in §2 of this report, `ROADMAP.md` and the migration log; `WE-M1.4-P.1-R1-Completion.md` §4 carries the P.2a addendum |
| CP0 acceptance, C01–C03 accepted, D-P01-02 resolved | recorded in `WE-M1.4-P.2-CP0-Completion.md` §14 and ADR-012; P.2a builds on the CP0 shared browser module rather than beside it |
| Accepted production engine unchanged | `WebEditor/wwwroot/js/engine/index.mjs` is **389,556 bytes**, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`; no engine source, test, fixture, API or canonical contract file appears in the P.2a diff |
| Pinned upstream contract unchanged | `MarbleTree/DocumentPlatform@78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; `npm run fixtures:verify` re-verified all 53 fixtures against their recorded upstream hashes |
| Accepted verification baseline available | the CP0 baseline (2,352 TypeScript tests / 106 files) was re-run in full at P.2a head, §11 |
| Clean tree at the stated baseline | `HEAD == origin/master == fcf85b94df5677da6c383be1f42f98749c94ed43`, `git status --porcelain` empty |

**Starting SHA:** `fcf85b94df5677da6c383be1f42f98749c94ed43`.
**Resulting implementation SHA:** `a53366390908e3919c596fc0368e9b6822adbb2c` — the plan revision, the module, the two allowances
and all tests. **Documentation commit:** the commit containing this report and the governance updates; a commit cannot contain
its own SHA, so the documentation commit follows the implementation commit on `master`.

## 2. Plan revision 1.1 and the review decisions

`WE-M1.4-P.2-ImplementationPlan.md` is revised to **revision 1.1** before implementation, as the directive requires. The
revision adds a §0 that records the review's decisions, and corrects the parts of revision 1.0 the review amended.

| Decision | Where it is recorded | What it constrains |
|---|---|---|
| AD-S01 node provenance | plan §0, §2, §3 | root containment is not ownership; renderer-issued provenance bound to node, container and generation |
| AD-S02 selection lifecycle | plan §0, §5.2 | refused replacement keeps selection and handles; same-snapshot refresh keeps selection and regenerates handles; unrelated replacement clears it; `mapSelection` requires a legitimate transaction mapping |
| AD-S03 asynchronous event attribution | plan §0, §6 | same-task suppression is insufficient; bounded attribution to the expected native selection and owning generation; deferred to P.2c |
| AD-S04 independent verification | plan §0, §8 | both directions need independently authored expected-value tables; round-trip equality is secondary |
| Q-P2-01 exact conversion, no snapping | plan §0, §4.1, §4.2, CC-01/CC-02 | illegal grapheme-interior caret placement is refused |
| Q-P2-02 unambiguous element child boundaries only | plan §0, §4.1 | ambiguous container boundaries are refused, not guessed |
| Q-P2-03 eager per-generation index | plan §0, §7 | a refused index makes selection unavailable without invalidating the read-only projection |
| Q-P2-04 single-container Playground selection | plan §0, §5.2 SL-05 | the canonical selection model is not narrowed |
| Q-P2-05 explicit affinity at the bridge boundary | plan §0, §5.2 SL-04 | downstream default only at the interaction boundary; engine-produced and restored affinity preserved |
| Q-P2-06 `maxBridgeIndexEntries`, `maxConversionSteps` | plan §0, §7.1 | selection endpoint count is a fixed invariant, not an allowance |
| Q-P2-07 preserve both endpoints and affinities | plan §0, §5.2 SL-03 | focus affinity chooses the DOM representation of a logically collapsed selection |
| Q-P2-08 read-only navigation in P.2c | plan §0, §9 | Left/Right, Shift+Left/Right, logical Home/End; vertical and PageUp/PageDown deferred |

Corrections applied to revision 1.0's content:

| Correction | Revision 1.0 | Revision 1.1 |
|---|---|---|
| §4.2 inverse formula | compared a code-point offset against UTF-16 pair-start offsets | `p[i] = s[i] - i`; `codePointOffset(u) = u - count(s[i] < u)`; `utf16Offset(c) = c + count(p[i] < c)`; **both comparisons strict**; surrogate-interior rejection precedes the forward formula |
| §4.2 worked example | inverse offsets for `A😀B` implied a different set | **0, 1, 3, 4** (offset 2 is the surrogate interior and is refused) |
| Line-break example | boundary after a line break stated as offset 1 | **logical offset 2** in `a` + lineBreak + `b` |
| CC-06 | suggested adjacent runs might not share a boundary | adjacent runs **share a logical boundary** regardless of text or formatting differences |
| §8.1 supplementary-plane row | expected the wrong UTF-16 offsets | corrected to the strict-comparison results |
| §8.3 inherited baseline | 2,321 tests / 104 files | **2,352 tests / 106 files**, the actual CP0 baseline |
| §4.3 test path | `offset-map.test.ts` | `offsetMap.test.ts`, matching the house camelCase convention (`uriPolicy.ts`, `codes.ts`) |
| §9 authorization | open questions | Q-P2-01…Q-P2-08 resolved; P.2a authorized, P.2b/P.2c pending subsequent authorization |

## 3. The corrected mathematical contract

Implemented exactly as the directive states it. Let `s[i]` be the UTF-16 start offset of surrogate pair `i` (zero-based).

| Rule | Statement |
|---|---|
| Derived pair scale | `p[i] = s[i] - i` — the code-point start offset of pair `i`. **No second array is stored**; the binary search derives `p[i]` from `s[i]` and `i` at each probe |
| Forward | for a valid UTF-16 boundary `u`: `codePointOffset(u) = u - count(s[i] < u)` |
| Inverse | for a valid code-point boundary `c`: `utf16Offset(c) = c + count(p[i] < c)` |
| Strictness | both comparisons are **strict**. A non-strict comparison in either direction shifts every boundary at or after a pair by one |
| Interior rejection | a UTF-16 offset lying **between the two code units of a pair** is rejected *before* the subtraction. Without the text, the module derives `k = count(s[i] < u)` and tests `k ≥ 1 && s[k-1] === u - 1` |

The directive's fixture `A😀B` (UTF-16 length 4, code-point length 3, one pair at `s[0] = 1`, so `p[0] = 1`):

| UTF-16 offset | Result | Steps |
|---:|---|---:|
| 0 | code-point 0 | 1 |
| 1 | code-point 1 (after `A`, before the high surrogate — a **valid** boundary) | 1 |
| 2 | **refused**, `surrogateInterior`, `pairStart: 1` | 1 |
| 3 | code-point 2 (after the low surrogate) | 1 |
| 4 | code-point 3 (after `B`) | 1 |

| Code-point offset | UTF-16 offset |
|---:|---:|
| 0 | 0 |
| 1 | 1 |
| 2 | 3 |
| 3 | 4 |

The inverse expected offsets are therefore **0, 1, 3, 4**, as the directive states.

## 4. Representation and ownership design

The module is `WebEditor/EditorEngine/browser/src/offsetMap.ts`, part of the shared browser layer, and is re-exported from
`browser/src/index.ts` so the Playground and the standalone browser verification consume the same single definition (D-P01-02).

| Requirement | Implementation | Anchor |
|---|---|---|
| Sparse surrogate-pair index | one `Int32Array` of pair-start offsets, held only in the closure of `buildMap` | `offsetMap.ts:151` `buildMap` |
| Private backing storage | the typed array is never a property of the published object and never crosses a closure boundary; `Object.getOwnPropertyNames(map)` is asserted to be exactly the nine published members | `offsetMap.ts:171`–`:186` |
| No reliance on `Object.freeze` for array immutability | the array is not reachable, so freezing it would be irrelevant; the published object is separately frozen | `offsetMap.ts:188` `Object.freeze(map)` |
| No caller-writable index records | each conversion returns a fresh literal `{ ok, offset, steps }` (plus `pairStart` on an interior refusal); no record is shared or retained | `offsetMap.ts:176` `countBelow` |
| BMP-only identity conversion | when the scan finds no pair, the map is built with `index: null`, `isIdentity: true`, `indexBytes: 0`, and both conversions answer `offset` with `steps: 0` | `offsetMap.ts:143`–`:151` |
| Explicit rejection of invalid offsets | `notAnInteger`, `outOfRange`, `surrogateInterior` — each a typed refusal with the reason and the relevant bound | `offsetMap.ts:176`–`:185` |
| Empty strings | `''` is a valid run: code-point length 0, one boundary (0) in both directions, identity path | `offsetMap.ts:120`–`:143` |
| Malformed UTF-16 | refused with `{ reason: 'malformedText', unitIndex, unit }` rather than indexed, matching the canonical text contract (`json.invalidUnicode`, `transaction.textInvalid`) which refuses unpaired surrogates at the canonical boundary | `offsetMap.ts:129`–`:137` |
| No normalization, no grapheme segmentation | the module compares code units only; it never calls `normalize`, `Intl.Segmenter`, or a regex with `u`/`v` flags | verified by the ownership and DOM-trap tests, and by the absence of any such call |
| No DOM dependency | proven twice: the test file runs in the plain Node environment where `document` is absent, and a second test replaces every DOM global with a throwing getter and asserts none is read | `offsetMap.test.ts:662`, `:670` |
| Not a secondary document model | the module retains only offsets — never the text. `utf16Length` and `codePointLength` are numbers; no string is stored | `offsetMap.ts:171`–`:188` |

## 5. Index-construction accounting

`maxBridgeIndexEntries` counts **index entries**, defined in plan §7.1 as one 4-byte element of a pair-start list (P.2a) or
one run record in a projection-wide index (P.2b, which must charge the run entries as well).

| Rule | Implementation |
|---|---|
| Reserve before allocation | the counting pass returns the pair count; `pairs > maxBridgeIndexEntries` is refused **before** `new Int32Array(pairs)` runs, so an oversized index is never allocated | 
| No unbounded temporary list | the counting pass holds only two scalars (`pairs`, `cursor`); there is no intermediate array whose size is discovered after the fact |
| Bounded counting pass then bounded construction pass | two scans of the same string, each bounded by `maxProjectedTextCodeUnits`, which is checked **first** |
| Construction work is measured, not charged against the conversion gate | `constructionUnits` counts **accounted text units across the construction passes** — `utf16Length` on the identity path and `2 × utf16Length` on the pair path, because the pair path scans the same text twice — and is published for diagnostics. It is an accounting figure over those passes, not a census of the character reads an implementation happens to perform |
| Storage is reported | `indexBytes = 4 × pairs` |
| Gate order is normative | `maxProjectedTextCodeUnits` then `maxBridgeIndexEntries` — an index cannot be built for text the projection was not allowed to project (plan §7.1, RA-01) |

## 6. Conversion-work accounting

`maxConversionSteps` bounds **one** coordinate conversion — the comparisons performed against an index during that conversion.
It does not bound construction.

| Rule | Implementation |
|---|---|
| Step definition | one comparison against an index element. `countBelow` increments a counter at each probe and refuses when it exceeds the allowance, so a refusal reports `steps = maxSteps + 1` and the caller's `limit` |
| Worst case is bounded by the index ceiling | a ceiling-sized index (**100,000** elements — the ceiling, not one past it) needs at most `ceil(log2(100000)) = 17` comparisons; the default 4,096 leaves a margin of 241×, and a test asserts `17 < 4096` rather than trusting the arithmetic |
| Identity maps cost nothing | a BMP-only run converts with `steps: 0`, so the conversion gate cannot make ordinary BMP selection unavailable |
| Refusal is explicit | `{ ok: false, reason: 'conversionBudgetExceeded', steps, limit }` — the work it would have cost is reported, and no partial offset is returned |
| Not a proxy for interaction latency | the plan keeps the interaction-processing interval in P.4; P.2a makes no timing claim |

## 7. The two approved allowances

| Allowance | Default | Ceiling | Key location |
|---|---:|---:|---|
| `maxBridgeIndexEntries` | 20,000 | 100,000 | `limits.ts` interface, `PRESENTATION_ALLOWANCE_KEYS`, `DEFAULT_ALLOWANCES`, `PRESENTATION_CEILINGS` |
| `maxConversionSteps` | 4,096 | 65,536 | same four places |

They join the existing presentation allowances, so they travel through the **same ownership and provenance mechanism** C01
established: the session's resolved record is reused by `WeakSet` identity, and an externally supplied record — including one
whose accessors answer a different number on each read — is sampled **once** and rebuilt as an owned frozen record. A test
asserts that a getter returning 2 then 100,000 yields `limit: 2` with exactly one read.

Every pre-existing default, ceiling and supported minimum is untouched, including the CP0 C03 `maxInteropResponseBytes` floor
of 4,096 bytes. `maxSelectionEndpoints` is **not** introduced: a selection has exactly two endpoints, and no configuration can
make a third legal (Q-P2-06).

## 8. Independent expected-value evidence

The directive requires independently authored expected-value tables in both directions, and forbids using the production
binary search to compute its own expected results. Both are provided.

| Evidence | What it is |
|---|---|
| Authored forward tables | for each of 14 fixtures, a hand-written array giving the expected code-point offset (or the exact refusal) at **every** UTF-16 boundary |
| Authored inverse tables | for each fixture, a hand-written array giving the expected UTF-16 offset (or refusal) at **every** code-point boundary |
| Independent reference | `referenceScales` walks the string **linearly one code unit at a time**, counting pairs as it goes, and records the scale of every boundary in a plain array — a different algorithm from the binary search |
| Generated differential corpus | 24 generated runs mixing ASCII, BMP non-ASCII, supplementary characters, combining marks, ZWJ sequences and variation selectors, each compared against the reference at every boundary in both directions |
| Directive worked example | the `A😀B` table asserted literally, forward and inverse, plus a test that the inverse never compares a code-point offset against a UTF-16 pair start |

Coverage required by the directive, all present: empty string; ASCII; BMP non-ASCII; one supplementary character; supplementary
characters at the beginning and at the end; consecutive supplementary characters; supplementary characters separated by BMP
text; combining-mark sequences; emoji ZWJ sequences; variation selectors; every valid boundary in the fixtures; every
surrogate-interior boundary; negative, fractional, non-finite and out-of-range offsets; malformed UTF-16 consistent with the
canonical text contract; exact index allowance and allowance-plus-one; exact conversion allowance and allowance-plus-one;
attempts to modify owned mapping data.

Round-trip equality is asserted but explicitly labelled supplementary. **No grapheme correctness is claimed** — the module
converts code points, and the plan records grapheme-boundary validation as a P.2b bridge concern.

## 9. Test counts

| Suite | Baseline (CP0) | After P.2a | Delta |
|---|---:|---:|---|
| TypeScript (`npx vitest run`) | 2,352 tests / 106 files | **2,425 tests / 107 files** | +73 tests in 1 new file |
| `browser/tests/offsetMap.test.ts` | — | **69** | new file |
| `browser/tests/limits.test.ts` | 25 | **29** | +4 (derived-index allowance defaults and ceilings, key-list membership, exact ceiling and ceiling-plus-one) |
| `.NET` | 130 | 130 | unchanged |
| Pinned upstream fixtures | 53 (19 accept / 34 refuse) | 53 | unchanged |
| Canonical byte-stability | 64 | 64 | unchanged |
| Revision-family protection | 68 | 68 | unchanged |
| Multi-command R1 and closure | 77 | 77 | unchanged |
| CP0-A counting-boundary | 24 | 24 | unchanged |
| Engine Playwright | 4 | 4 | unchanged |
| Live Blazor interop | 9 | 9 | unchanged |
| Playground Playwright | 36 | 36 | unchanged |

**Changed inherited assertion — one, with reason.** `browser/tests/limits.test.ts` holds an `ALL_KEYS` array used by the
allowance-inventory test, which asserts `PRESENTATION_ALLOWANCE_KEYS` **by equality**. Two new approved keys necessarily change
that expectation, so `ALL_KEYS` now lists `maxBridgeIndexEntries` and `maxConversionSteps` with a comment naming the milestone
that added them. The expectation change is a consequence of the approved allowance set growing, not a relaxation: the same file's
loop tests ("an override may narrow any gate", "a ceiling value is accepted", "ceiling plus one is refused") now cover the two
new keys automatically, and no existing key's default, ceiling or minimum moved. No other inherited assertion was changed, and
no engine, fixture or canonical-contract test was touched.

## 10. Artifact identities

Reported separately, as the directive requires. The browser and Playground artifacts are generated and gitignored; CI regenerates
them with `npm run publish:playground` before running the Playground suite, so these are the identities the local verification
consumed.

| Artifact | Bytes | SHA-256 | Change |
|---|---:|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged** — the accepted canonical engine artifact |
| `WebEditor/wwwroot/js/browser/index.mjs` | 36,340 | `6758975dbdfeda63f0e550494d11c401a73d5455fe85854b7b0004bb03f221e1` | was 33,073 at CP0 (**+3,267 B**, the offset map and the two allowance entries) |
| `WebEditor/wwwroot/js/playground/index.mjs` | 22,723 | `476010af2c45fb40c937f7e8baafa19f084ac62d9d8b6b57778e373aaa430662` | **byte-identical to the CP0 artifact** — the Playground imports the shared browser module and embeds no copy of the new code, which is the artifact-level proof of D-P01-02 holding after P.2a |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | unchanged |

The Playground artifact being byte-identical while the browser artifact grows is the expected signature of correct module
sharing: new shared-layer code changes only the shared artifact.

## 11. Verification and CI

| Command | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run` | **2,425 passed / 107 files**, 0 failures |
| `npm run publish:playground` | exit 0, artifacts as in §10 |
| `npm run test:playground` | **36 passed**, against a real `dotnet run` host with each served asset hash-compared to disk |
| `npm run test:e2e` | 4 passed |
| `npm run test:blazor` | 9 passed |
| `npm run fixtures:verify` | 53 fixtures verified, 19 accept / 34 refuse |
| `npm run test:production-isolation` | exit 0 — `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all 404; `/js/engine/index.mjs` served |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** |

Workflow `WE-M1 toolchain verification` on `ubuntu-24.04`:

| Run | Head | Conclusion |
|---|---|---|
| 86 (`48479025491`) | `fcf85b94df5677da6c383be1f42f98749c94ed43` | **success** — the inherited CP0 baseline P.2a started from |
| 87 (`48497132294`) | `a53366390908e3919c596fc0368e9b6822adbb2c` | **success** — both jobs green on `ubuntu-24.04` |

In run 87 the `engine` job ran the strict TypeScript check, the engine build, upstream fixture provenance, the Vitest unit
suite, the Playwright browser smoke tests and the live Blazor host interop test; the `host` job published the engine, browser
and Playground artifacts, built and published the development host, ran the .NET tests, ran the Playground browser integration
tests and ran the default-production isolation step. Every step in both jobs concluded `success`; the browser-failure diagnostics
upload step is `skipped`, which is the workflow's normal indication that no browser test failed.

## 12. Note on CI evidence

The implementation head is CI-confirmed: run 87 (`48497132294`) concluded `success` for `a53366390908e3919c596fc0368e9b6822adbb2c`
at 2026-12-10T07:40:36Z. The documentation commit that carries this report follows it; by the convention recorded throughout
this log, a documentation-only commit does not transcribe its own CI run, and the workflow is unchanged by documentation, so
that run exercises the same verification pipeline against the same source. **No CI conclusion is asserted for a head that has
not been observed.**

## 13. Remaining limitations and risks

| # | Limitation | Assessment |
|---|---|---|
| L-P2a-01 | The map is **per-run**, not projection-wide | by design; the directive assigns projection-wide integration to P.2b. `maxBridgeIndexEntries` is therefore charged only for pair entries in P.2a, and plan §7.1 states that P.2b must additionally charge run records |
| L-P2a-02 | No DOM position bridge exists | P.2a is DOM-free by scope exclusion. Nothing in this milestone maps a DOM node or text-node offset to a logical position |
| L-P2a-03 | No empty-paragraph caret affordance, no node provenance integration | P.2b scope; AD-S01 is recorded in the plan, not implemented |
| L-P2a-04 | Code-point conversion is **not** grapheme validation | the module deliberately performs no segmentation; a caret inside a ZWJ emoji sequence is a legal code-point boundary and is accepted. Refusing illegal grapheme-interior placement (Q-P2-01) is a bridge-level rule that P.2b must enforce using this module's output, not something P.2a claims |
| L-P2a-05 | The interaction vocabulary is unchanged | `browser/src/codes.ts` gains nothing, because InteractionContract §13 forbids pre-declaring codes no published path can emit and P.2a publishes no DOM path. The bridge in P.2b will publish `playground.invalidPosition` when a real path can emit it |
| L-P2a-06 | `maxConversionSteps` bounds comparisons, not wall-clock work | the plan keeps the interaction-processing interval in P.4; no performance claim is made here |
| L-P2a-07 | The generated differential corpus is seeded, not exhaustive | it is supplementary to the authored tables; the tables are the evidence, and the corpus covers a fixed 24-seed set rather than all strings |
| L-P2a-08 | The Playground suite does not exercise the offset map directly | P.2a adds no browser-facing control that consumes it, so the real-browser Playground specs cannot call it. The module is verified by the unit suite and by the shared-module identity spec; a real-browser conversion assertion becomes available in P.2b, when a bridge path exists that can emit one |

## 14. Exit gate

| Directive §10 item | Status |
|---|---|
| P.2 implementation plan reconciled with all architectural decisions | **met** — revision 1.1, §0 records AD-S01…AD-S04 and Q-P2-01…Q-P2-08, and the corrected mathematics and tables are in §4.2 and §8.1 |
| Corrected Unicode conversion mathematics implemented | **met** — §3, `offsetMap.ts`, with strict comparisons in both directions and interior rejection before the forward formula |
| Mapping ownership and resource accounting established | **met** — §4 and §5/§6: closure-private `Int32Array`, frozen published object, reserve-before-allocate, measured construction, bounded per-conversion steps |
| Independent conversion expectations pass in both directions | **met** — §8: 14 fixtures × 2 directions of hand-authored tables, a linear-walk reference, and a generated corpus |
| Full inherited and new verification passes locally and on Linux CI | **met** — locally in full (§11) and on `ubuntu-24.04` in run 87 (`48497132294`), both jobs green |
| Shared browser-module identity and production isolation remain verified | **met** — the Playground artifact is byte-identical to CP0 while the browser artifact grows, and all six isolation exclusions still answer 404 while the engine asset is served |
| Accepted canonical engine unchanged | **met** — 389,556 bytes / `ab2cf4e5…`, and no engine file is in the diff |
| Implementation and documentation committed and pushed | implementation pushed at `a533663…`; this report and the governance updates follow it on `master` |
| Submit WE-M1.4-P.2a for architectural review | **done** — this report is the submission |

**WE-M1.4-P.2b was not started.** There is no DOM position bridge, no DOM node provenance integration, no projection-wide
selection index, no empty-paragraph caret affordance, no native selection controller, no `selectionchange`, pointer or keyboard
listener, no editing event handler, no interactive document mutation, no clipboard, formatting or structural editing, no history
or undo/redo, no new engine API, and no canonical engine, DocumentPlatform or DJSON change in the P.2a diff.
