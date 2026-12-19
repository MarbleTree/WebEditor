# WE-M1.4-P.4.2a-R1 Priority 2 — Navigation architecture closure: completion record

**Revision:** 1.4 (1.1 carried the R1-FINAL record itself; 1.2 adds only the Linux CI run 149 evidence for the final-correction documentation head; 1.3 adds **§18 — the readback equivalence closure**, which completes F-P42a-05 by deciding visual-line equivalence from rendered geometry; **1.4 records the Project Lead's formal acceptance of the milestone on 2026-12-18**)
**Date:** 2026-12-18
**Authority:** Project Lead / Architect. The directive authorized implementation only, and this record did not claim acceptance when it was written; **the Project Lead has since formally accepted the milestone and its whole R1 corrective delivery on 2026-12-18** (§19).
**Directive:** `Docs/v2/milestones/WE-M1.4-P.4.2a-R1-Priority2-Directive.md` (revision 1.0, authorized 2026-12-16), plus the **R1-FINAL final-correction directive** (three outstanding acceptance findings, authorized without a document path)
**Baseline:** `0200a3f9c0ffde18e907ab641586db5b6f3c3247` — confirmed as the repository head at WP0, clean working tree on `master`
**Baseline CI:** run 140 (`49964455804`), successful

**Status:** **delivered, locally verified and formally accepted.** The record covers the **R1-FINAL** final correction round (§17) and the readback equivalence closure (§18). All five findings **F-P42a-01 … F-P42a-05** are closed, and the Project Lead accepted **WE-M1.4-P.4.2a** and this corrective delivery on **2026-12-18** at acceptance head **`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, verified by Linux CI run **152 (`50411384013`)**. **No subsequent milestone is authorized by this directive.**

**Priority 1 provenance, recorded as required:** WE-M1.4-P.4.2a-R1 **Priority 1** (F-P42a-02, the preferred horizontal caret position lifecycle) was **manually verified by the product owner and formally accepted by the Project Lead on 2026-12-16**. Its 14 unit cases and 9 real-browser cases are the protected baseline of directive §9.1 and were re-run after every stage of this work.

---

## 1. Baseline and delivered commit identities

| Item | Identity |
|---|---|
| Baseline head | `0200a3f9c0ffde18e907ab641586db5b6f3c3247` |
| Baseline CI | run 140 (`49964455804`), successful |
| Code, test and tooling head | `cd5754a13f0fac0d9e671498b4c83d37600acaf6` — the launch-profile correction to both verification runners, which is the head Linux CI run 142 is green on |
| Documentation head | `a11a4e831972a1f045deb6b3ec9a79dac4d5f620` — the commit carrying this record and the reconciled contracts; its own CI run 141 failed on the tooling defect §13.1 explains |
| Final-correction code and test head | `2215b3bce5c4547d8704a5634c480c8bf6b9adf4` — the **R1-FINAL** implementation commit: the three outstanding acceptance findings in `browser/src/navigation.ts` and `browser/src/selection.ts` with their 7 unit regressions, green on Linux CI run **148** |
| Final-correction documentation head | `d5986e71c363a86cc294b7a066ad179d814a0cfd` — the commit carrying this record at revision 1.1 and the reconciled contracts, green on Linux CI run **149 (`50379910041`)** |
| Readback equivalence closure — baseline | `0e4a6ae31a2753b96db729aeb1c0d35004a8b009`, the repository head at which the closure instruction was issued |
| Readback equivalence closure implementation head | `803958d630e236c3dab6c0b6f638ddc088f610bf` — the geometry-based visual-line decision in `browser/src/navigation.ts` and `browser/src/selection.ts` with its 4 unit regressions and the two new performance columns (§18) |
| Acceptance head | `51a8d064aa3973e963f5fd93b6e06badc06f2c9b` — the documentation head the Project Lead names as the accepted head, green on Linux CI run **152 (`50411384013`)** on the first attempt (§19) |
| Repository head at delivery | the record-only commit that appends the run 149 evidence above. The last commit changing code, tests or tooling is `2215b3bce5c4547d8704a5634c480c8bf6b9adf4`; the Priority 2 documentation and evidence commits are `a11a4e8`, `7440302`, `21a01fe`, `c41ba31`, `4bc6eec`, `dfcd50d` and `d5986e7`, all pushed to `origin/master` on branch `master` |

Intermediate commits, in implementation-stage order (each carries the `Co-authored-by: Copilot` trailer):

| Stage | Commit | Scope |
|---|---|---|
| B/C/D | `5ed4283` | destination validation, geometry release, resource accounting (WP1, WP2, WP3) |
| E | `d5261b6` | native selection publication verification (WP4 / F-P42a-05) |
| F | `568c204` | destination-membership and exhaustion unit regressions |
| G | `3b24bb9` | reconciled performance evidence (WP5 §8.1–8.2) |
| — | `cd07b54` | verification host ownership in `tools/run-playground.mjs` (TD-71) |
| — | `19de2cc` | served-browser regressions and the opt-in host-assembly escape hatch |
| — | `b7fd6a8` | caret box for a childless element, and the R2 served-browser cases |
| — | `eb15a45` | destination membership measured from the affinity's character (Firefox soft wrap) |
| — | `4adcf1d` | the live Blazor interop run owns its verification host (TD-71) |
| — | `fd22660` | `PLAYGROUND_PLAYWRIGHT_ARGS` pass-through, so narrowed runs keep host ownership |
| — | `a11a4e8` | this completion record and the contract reconciliation |
| — | `cd5754a` | `--no-launch-profile` in both verification runners, so the isolated verification ports actually bind (TD-71, §13.1) |
| — | `7440302` | the Linux CI evidence for runs 141 and 142 |
| — | `21a01fe` | the Linux CI evidence for run 143 |
| — | `c41ba31` | the Linux CI evidence for run 144, the delivered head |
| — | `4bc6eec` | the completed CI evidence table and head identities |
| — | `dfcd50d` | run 146 recorded, with the CI wording labelled by head content rather than by which head is current |
| R1-FINAL | `2215b3b` | the three outstanding acceptance findings: Home/End boundary direction, geometry performed-work accounting, and line-break character evidence in native readback, with 7 unit regressions |
| R1-FINAL | `d5986e7` | this record at revision 1.1 and the reconciled documentation set, green on Linux CI run 149 |

WP0 produced one **material difference from the original architectural review**, recorded in §14 rather than silently absorbed. The review's F-P42a-03 wording ("generation checks can prevent reuse of obsolete geometry without releasing the obsolete objects") understated the situation: `releaseGeometry()` existed in `browser/src/navigation.ts` and was **never called from any lifecycle path**. The mechanism was present and entirely unwired, so the correction is wiring plus an inspectable retained-state accessor rather than new release logic.

---

## 2. Root-cause analysis, finding by finding

### F-P42a-01 — visual destination validation

Two independent causes, plus a third found only in a real browser.

1. **Acceptance of the first bridge-valid answer.** `caretOnLine()` and `moveWithinLine()` took the coordinate returned by the hit test, converted it through the coordinate bridge, and published it once conversion succeeded. Canonical validity was the whole proof, so a hit test answering with a caret on an adjacent line, a neighbouring block or the source line became the destination.
2. **Arbitrary substitution for an unknown source line.** `moveVertically()` and `moveWithinLine()` both contained `if (index < 0) index = forward ? 0 : boxes.length - 1;`. When the current caret's measured box matched none of the block's rendered lines, the code silently moved the caret to the block's first or last line — exactly the behaviour directive §4.3 forbids.
3. **The membership proof measured the wrong object.** See the Firefox soft-wrap finding in §14.

### F-P42a-03 — geometry cache ownership and release

`releaseGeometry()` was implemented and correct, and the cache was already generation-qualified so a stale entry could never be *used*. Nothing called the release. The retained entry holds a projected `HTMLElement` and the line boxes derived from it, so a superseded projection's DOM subtree stayed reachable for the whole life of the session, and repeated document replacement kept re-pointing that one slot at newer retired subtrees without ever freeing the older ones.

### F-P42a-04 — resource accounting and typed exhaustion

Four confusions, each a classification error rather than a missing bound:

| Confusion | Mechanism |
|---|---|
| Traversal exhaustion → successful boundary | `adjacentFlowBlock()` returned "no such block" when its traversal gate closed, which `moveVertically()` read as the document edge and reported as a boundary no-change |
| Word-traversal exhaustion → capability refusal | `wordSegments()` reported segment-count exhaustion through the same path as `Intl.Segmenter` being absent, producing `navigationCapabilityUnavailable` |
| Candidate exhaustion → line unavailability | `caretOnLine()` ran out of candidates and fell through to `navigationLineUnavailable`, the same code a genuinely unmeasurable line produces |
| Uncharged work | the rendered-rect → visual-line grouping pass in `lineBoxesOf()` performed vertical-overlap comparisons charged against no allowance; scroll geometry was issued before its gate was checked; and several operations performed one expensive step and only then reported overflow |

### F-P42a-05 — native selection restoration and publication

`publishNavigation()`, `restore()` and `adopt()` each wrapped `Selection.setBaseAndExtent()` in `try/catch` and then published the **proposed** canonical selection as authoritative. A write that throws is the only one of the browser's four possible responses this shape can detect. A write that silently does nothing, that establishes different endpoints, or that reverses the direction produced a canonical selection the browser was not showing — and the next keystroke then edited at a place the person was not looking at.

---

## 3. Implementation summary by work package

### WP1 — visual destination validation (F-P42a-01)

`browser/src/navigation.ts`:

- **`acceptDestination()`** is the single membership proof every successful visual destination passes. It takes the candidate coordinate, the target `LineBox` and the owning block, and requires (a) that the coordinate's owning element is inside the projection and inside the target block, and (b) that the caret's **line-owner** box falls inside the target line's band. It returns `{ coordinate, exhausted, limit }` so an allowance overflow is distinguishable from a membership failure.
- Applied to **every** candidate: the primary hit-test answer, the alternate-affinity spelling of the same DOM boundary, the `left`/`right` endpoint resolutions, the `aim ± 2` fallbacks, and the shorter-line endpoint resolution. Up/Down, Shift+Up/Shift+Down, visual Home/End and Shift+Home/Shift+End all route through it.
- Validation is performed **independently of the hit test**: the hit test selects a candidate, `acceptDestination` decides whether that candidate may be a destination, and a rejected candidate costs its charge and the search continues.
- **Unknown source line:** the arbitrary substitution is gone. `caretOnLine()` refuses with the new browser-local code **`navigationSourceLineUnavailable`** when the current caret cannot be associated with a valid source visual line. The existing selection is preserved when it is independently valid, no first/last line is chosen, and no uncontrolled native navigation is allowed as a fallback for an owned intent.
- The correction accounts for wrapped paragraphs, explicit line breaks, empty paragraphs, multiple formatting runs, variable line heights, inline atoms, subpixel geometry and the existing soft-wrap boundary disambiguation, using the existing browser-local geometry and coordinate-bridge architecture. **No second canonical coordinate model was introduced.**

### WP2 — geometry cache ownership and release (F-P42a-03)

`releaseGeometry()` is now called at every boundary the directive's lifecycle table names:

| Lifecycle event | Call site |
|---|---|
| Document replacement | the `EditorSession` replacement path, and the navigator's own projection-generation check |
| Projection replacement | `requalifyForProjection()` |
| Applied canonical mutation | `session.transact()` applied path (`browser/src/session.ts:1136`) |
| Relevant layout invalidation | the cache's witness check inside `lineBoxesOf()` — the stale record is released before a new one is measured |
| Projection integrity failure | the same witness path, which treats a disconnected block as invalid and releases |
| Selection ownership loss | `clearActiveSelection()`, `clearSelection()` and the stale-self-event branch in `selection.ts` |
| Session disposal | `session.dispose()` (`browser/src/session.ts:1494`) — the navigator is session-owned, so disposal does not depend on a collaborator's disposal order |
| Superseded session or attachment | the navigator's generation check plus the replacement paths above |

**Maximum retained cache state, documented at the ownership boundary** (`navigation.ts:416`): one cache entry — one projected block element plus that block's line boxes, whose count is bounded by `maxNavigationTraversal` — one caret-line record of five numbers, and one preferred position of two numbers plus two generations. Nothing else is retained: no browser `Range`, no native `Selection` object, no previous snapshot, no historical line records. The ownership boundary is the session that constructed the navigator.

`EditorSession.navigationGeometry()` exposes that shape as **scalars only** (`cacheEntry`, `lineCount`, `blockConnected`, `caretHintEntry`, `preferredEntry`) so directive §5.4's "deterministic state inspection rather than nondeterministic garbage-collection timing" is satisfiable from outside the layer. `blockConnected` is a boolean rather than a node reference, so the accessor cannot itself extend any DOM object's lifetime. Valid warm-cache reuse is preserved: a warm sequence retains exactly one entry and reuses it, and nothing is cleared merely because a navigation key was pressed.

### WP3 — resource accounting and typed exhaustion (F-P42a-04)

- **Charge before performing.** Every gate is checked before the work it bounds, including the scroll geometry query and the grouping pass. No operation performs one further expensive step and then reports overflow.
- **New accounting dimension** `maxNavigationLineGroupComparisons` — documented purpose (vertical-overlap comparisons while grouping rendered rects into visual lines), default **8 192**, ceiling **131 072**, derived as twice `maxNavigationTraversal` because the grouping pass costs roughly one comparison per rendered rect plus one per already-open line a box can still reach, and the rect count is itself bounded by traversal. It is proportional to the work it bounds rather than an independent policy knob, and exhaustion is deterministic with tests at and immediately beyond the limit.
- **No existing allowance was widened.** `maxNavigationGeometryQueries` 96, `maxNavigationCandidates` 48, `maxNavigationTextChars` 8 192, `maxNavigationTraversal` 4 096 and `maxNavigationScrollQueries` 2 are unchanged, with their ceilings unchanged.
- **Outcome semantics** are distinguished as directive §6.3 requires: genuine document edge → boundary no-change; traversal / geometry / candidate / word-traversal / grouping exhaustion → typed `navigationBudgetExceeded` naming the exhausted key in `limit` and the charged amount in `counted`; `Intl.Segmenter` absent → `navigationCapabilityUnavailable`; source visual line unavailable → `navigationSourceLineUnavailable`; no valid target after permitted search → `navigationLineUnavailable`.
- **New browser-local refusal categories**, with meaning and compatibility recorded at `codes.ts`: `navigationSourceLineUnavailable` (no source line was found at all, which is not the same as a line with no eligible caret) and `selectionRestoreUnverified` (the write appeared to succeed and only the independent readback disproves it, which is not the same as `positionUnmappable`, where the browser refused the write outright). A host that only reads `ok` sees the same refusal it always did; a host that switches on the code gains a third restoration-failure name alongside `positionUnmappable` and `selectionStale`. **The canonical engine's refusal contract is unchanged.**
- Diagnostics name the exhausted resource, and counters reflect work actually performed (`lineGroupComparisons` and `lineCacheMisses` added to the report vocabulary).

### WP4 — native selection restoration and publication (F-P42a-05)

`browser/src/selection.ts` routes **every** native write through one verified path, `writeAndVerify()`, used by `restore()`, `adopt()` and `publishNavigation()`:

1. validate the proposed canonical anchor and focus;
2. resolve both endpoints through the current coordinate bridge;
3. confirm current ownership, projection integrity and both generations;
4. perform the native selection write;
5. independently read the resulting native selection;
6. validate both resulting endpoints;
7. verify that the native result represents the intended selection;
8. publish the authoritative canonical selection only after successful verification.

The accepted P.3 restoration architecture is reused — there is no second native selection authority and no second active canonical selection.

**Equivalence policy, documented at the comparison site:** restoration verification accepts a *different DOM node* when the bridge resolves it to the same canonical endpoint (the renderer legitimately re-creates projected nodes), and accepts a *different affinity* when the caret identity is the same and the endpoint is the same DOM boundary — the case where the browser anchors a caret at a text node's end on the parent element. It **refuses** a different block at the same logical offset, and refuses a reversed direction. Canonical **request** validation still uses exact canonical endpoint comparison; the affinity-insensitive caret-identity comparison remains confined to navigation-state invalidation, exactly as Priority 1 established.

**Failure handling** (`failRestoration()`): the proposed selection is never published; the previous selection is retained only when it is independently valid, otherwise the authoritative selection is cleared; navigation state is released or invalidated as required; a typed failure is returned naming the failed stage; the canonical document, the projection and the transaction count are untouched; and there is no retry at all, let alone an unbounded one.

**Stage diagnostics** — `publicationStage` ∈ `'' | candidate | validated | written | readback | published | restore-failed`, with the reason prefixed `write:` or `readback:` — make a resolved candidate visibly distinct from a published result. New counters: `nativeWrites`, `nativeReadbacks`, `readbackMismatches`.

### WP5 — performance evidence and verification infrastructure

The measurement half is §9; the infrastructure half is §11.3 and §14.

---

## 4. Finding-by-finding disposition

| Finding | Severity | Disposition | Evidence |
|---|---|---|---|
| **F-P42a-01** | High | **Resolved** | membership proved independently of the hit test for every candidate and every visual gesture, and for Home/End the requested boundary direction; an unknown source line is a typed refusal, never an arbitrary line. 14 unit cases, 3 served-browser cases |
| **F-P42a-02** | Accepted | **Accepted, unchanged, no regression** | all 14 Priority 1 unit cases and all 9 Priority 1 browser cases pass; the browser boundary tolerance was not widened and the shorter-line endpoint assertions remain exact |
| **F-P42a-03** | High | **Resolved** | release wired at all eight lifecycle boundaries; maximum retained state documented; retained state inspectable as scalars. 8 unit cases, 1 served-browser case |
| **F-P42a-04** | High | **Resolved** | pre-charge everywhere; four confusions separated; one new proportional allowance; exhaustion names the exhausted resource; performed-work counters exclude refused work. 10 unit cases |
| **F-P42a-05** | Required correction | **Resolved** | every native write is read back and verified before publication; failure paths publish nothing. 13 unit cases, 5 served-browser cases |

Revision 1.0 recorded all four open findings as resolved. The Project Lead's review of that delivery then raised **three residual acceptance findings**, each inside a correction that had already landed; all three were corrected in the **R1-FINAL** round described in §17:

| Residual finding | Finding | Where corrected |
|---|---|---|
| Visual Home/End fallback candidates were validated for visual-line membership but not for the **requested boundary direction** | F-P42a-01 | §17.1 |
| The performed-work counter could include a **refused** geometry query | F-P42a-04 | §17.2 |
| Native readback equivalence could accept a caret on the **wrong visual side of a soft-wrap boundary** | F-P42a-05 | §17.3 |

At the delivered head all four findings are resolved, each residual finding with its own deterministic regression. F-P42a-02 remains accepted and unregressed.

---

## 5. Before-and-after regression evidence

| Gate | Baseline `0200a3f9` | Delivered head |
|---|---:|---:|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit 0 | exit **0** |
| TypeScript unit tests | **2 732** across **112** files | **2 780** across **112** files (**+48**) |
| Navigation unit file | **74** cases | **108** cases (**+34**) |
| Selection unit file | **48** cases | **61** cases (**+13**) |
| Limits unit file | — | **+1** case (the new allowance's derivation and bounds) |
| Pinned upstream fixtures | **53** verified (19 accept, 34 refuse) | **53** verified, provenance unchanged |
| .NET tests | **130** | **130**, 0 failed |
| Engine browser tests | **4** | **4** |
| Live Blazor integration tests | **9** | **9** |
| Playground browser suite, Chromium | **194** | **202** (**+8** R2 cases) |
| Navigation suite, Chromium | **50** | **58** |
| Navigation suite, Firefox | **50** | **58** |

Every minimum inherited baseline in directive §9.2 is met or exceeded. The **202** figure is the number of Playground browser cases; executed locally at the delivered head **all 202 pass**, including the served-artifact fingerprint case, which required the verification-host repair described in §14.3. No inherited test was removed, skipped or weakened.

The **R1-FINAL** round adds seven further cases (§17.4): five in `navigation.test.ts` — Home and End each with an invalid primary candidate and an opposite-boundary fallback, and a geometry allowance whose exact limit is met by the performed work with the first refused operation excluded from the counter — and two in `selection.test.ts`, covering a native readback answered on the wrong side of a soft-wrap boundary at an identical canonical container and offset, and the legitimate equivalent representation on the same line. All seven were **observed failing** against the revision 1.0 sources before their correction: the two source files were reverted to `dfcd50d`, the two test files run together, and **7 cases failed** — the five new cases plus the inherited geometry-exhaustion case whose expected performed-work counter was itself corrected from 5 to 4, because the 5th query was the refused one. With the corrected sources restored, the same two files report **169 passed**.

The new cases, by work package:

- **WP1** (`navigation.test.ts`, `WE-M1.4-P.4.2a-R1 WP1: visual destination validation (F-P42a-01)`): a bridge-valid hit test returning the wrong visual line is never adopted; a bridge-valid hit test returning a neighbouring block is rejected **without measuring it**; an invalid primary candidate falls back to a valid one on the same target line; a destination outside the projection is never adopted as a caret; a caret the browser will not measure is refused rather than replaced by an arbitrary line; Home and End that resolve to the wrong visual line are refused; a soft-wrapped boundary caret resolves to its own rendered line rather than the paragraph edge; an empty paragraph and a short paragraph are both valid vertical destinations; a vertical move onto a line shorter than the aim lands **exactly** at that line's end; and the two Firefox-shape cases described in §14.
- **WP2** (`WE-M1.4-P.4.2a-R1 WP2: navigation geometry ownership and release (F-P42a-03)`): warm sequence retains one entry and reuses it rather than clearing it each key; document replacement releases the retained geometry; repeated replacement does not accumulate line records; a projection replacement releases the geometry measured against the retired projection; an applied canonical mutation releases the obsolete geometry; a layout invalidation releases the stale record before a new one is measured; losing selection ownership releases the navigation-owned geometry; disposal after the cache is populated releases everything it retained; repeated disposal and repeated release leave the same released state. Each populates the cache first and asserts the retained shape afterwards, so the evidence is release of the reference rather than rejection on the next lookup.
- **WP3** (`WE-M1.4-P.4.2a-R1 WP3: resource accounting and typed exhaustion (F-P42a-04)`): structural traversal exhaustion is never reported as a document boundary, with the same press inside its allowance asserted as the boundary no-change; word-traversal exhaustion is not reported as `Intl.Segmenter` being unavailable; candidate exhaustion is not disguised as ordinary line unavailability; visual-line grouping work is accounted for at and beyond its own limit; a scroll query is charged before it is issued, and a skipped scroll is not a failed navigation; a geometry allowance that closes mid-operation reports the charge that hit it; and no exhaustion path publishes a selection or mutates the document.
- **WP4** (`selection.test.ts`, `WE-M1.4-P.4.2a-R1 WP4: native selection restoration and publication (F-P42a-05)`): a successful restoration is proved by an independent readback before it is published; a native write that throws is a write-stage failure and nothing is published from it; a native write that silently does nothing is caught by the readback; a native write that establishes other endpoints is refused and clears the selection; a native write that reverses the selection direction is refused; an equivalent DOM representation and a legitimate affinity difference both verify; a different block at the same offset is not accepted as equivalent; a read-back endpoint outside the projection is refused by the ownership gate; a refused publication leaves the document, the projection and the transaction count untouched; a delayed self-generated event after a published navigation neither recaptures nor recovers; a refused Shift navigation keeps the anchor the user had; and typing, deletion and formatting act on the caret a verified navigation established.
- **Served browser** (`e2e/playground/navigation.spec.ts`): **R2-1** a hit test answered from a neighbouring paragraph is refused; **R2-2** a hit test answered from the wrong rendered line is refused; **R2-3** replacing the document releases the geometry the navigator retained; **R2-4** a native selection write that changes nothing is refused, not published; **R2-5** a native selection write that establishes wrong endpoints is refused; **R2-8** a native selection write that throws is refused, not published; **R2-6** a refused Shift extension leaves the anchor it was extending; **R2-7** a successful navigation leaves the browser's own caret at the published destination.

**Regression proof, not merely green-after.** The Firefox membership cases were run against the pre-fix measurement — `ownerBoxOf` temporarily short-circuited to the old `caretBox` — and **failed** with `expected 60 to be 30`, which is the wrong-line adoption the finding describes, before the fix was restored. The WP1, WP2, WP3 and WP4 cases were each written and observed failing against the baseline implementation before their correction was implemented.

---

## 6. Geometry ownership and release evidence

Each lifecycle row of directive §5.2 has a case that populates the cache first and then reads `session.navigationGeometry()`:

| Lifecycle event | Observed retained state after the event |
|---|---|
| Document replacement | `cacheEntry: false`, `lineCount: 0`, `caretHintEntry: false` |
| Repeated document replacement | identical to a single replacement — no accumulation of line records |
| Projection replacement | released; the entry measured against the retired projection is gone |
| Applied canonical mutation | released |
| Layout invalidation | released, then re-measured on the next press — a miss, not a hit |
| Selection ownership loss | released |
| Session disposal after population | `cacheEntry: false`, `caretHintEntry: false`, `preferredEntry: false` |
| Repeated disposal / repeated release | idempotent — the same released state |
| Valid warm reuse | `cacheEntry: true`, `lineCount` equal to the block's rendered line count, `blockConnected: true`, and `lineCacheHits > 0` on the second press |

The served-browser half is **R2-3**, which populates the cache in a real page, replaces the document, and re-reads the retained shape.

---

## 7. Resource accounting and exhaustion evidence

Each exhaustion path was exercised with a controlled allowance at and immediately beyond its limit:

| Path | At the limit | Beyond the limit |
|---|---|---|
| Structural traversal | the same press inside the allowance is the **boundary no-change** | typed `navigationBudgetExceeded`, `limit: 'maxNavigationTraversal'`, and **not** a boundary result |
| Word traversal | the word move succeeds | typed exhaustion, and explicitly **not** `navigationCapabilityUnavailable` |
| Candidates | a valid candidate is found | typed exhaustion, and explicitly **not** `navigationLineUnavailable` |
| Visual-line grouping | grouping completes | typed exhaustion naming `maxNavigationLineGroupComparisons` |
| Geometry | the allowance is met **exactly** by the work the press performs: replayed at the count it actually costs, the press succeeds and the counter equals that count | the run stops at the allowance — `counted` and `geometryQueries` both equal the allowance and never allowance + 1, and an independent layout model confirms the same number of measurements |
| Scroll | one query issued | the scroll is skipped and the navigation still reports success — a skipped scroll is not a failed navigation |

The geometry row records an **R1-FINAL correction to the evidence itself**. Revision 1.0 asserted `counted: 5` at an allowance of 4: the counter was incremented by the charge that had just been declined, so the diagnostic named a measurement the host never issued. The counter now names only work that was actually performed, and the two new cases pin both halves — the allowance passing at its exact limit, and the first declined query being excluded at allowances of 1, 2 and 3 (the declined query differs at each, and each must be an honest typed refusal rather than a boundary or line-unavailability result). A measurement that was declined is also no longer reported as a line-cache miss. The gate, the refusal code, the reason and every other assertion in the inherited case are unchanged.

Across every refusal path the assertions confirm: no selection published, no document mutation, `transactionInvocations === 0`, canonical serialized bytes unchanged, and the diagnostic naming the exhausted resource. Successful navigation under normal allowances is asserted in the same file, so the refusals are not simply the default outcome.

---

## 8. Native restoration failure-handling evidence

| Injected browser behaviour | Observed outcome |
|---|---|
| Write throws | `positionUnmappable`, reason prefixed `write:`, `publicationStage: 'restore-failed'`, `nativeWrites: 1`, `nativeReadbacks: 0`, previous selection retained because it is still what the browser shows |
| Write silently does nothing | caught by the readback; the proposed selection is **not** published; `readbackMismatches: 1` |
| Write establishes other endpoints | refused; the authoritative selection is cleared because the previous one is no longer independently valid |
| Write reverses the selection direction | refused |
| Equivalent DOM node, legitimate affinity difference | both **verify** — the accepted P.3 policy, not a relaxation |
| Different block at the same logical offset | **refused** — a genuinely different visual-line position is never equivalent |
| Caret on the **other side of a line break**, at an identical canonical container and offset | **refused** — `selectionStale`, reason containing `readback:` and `other side of a line break`, `publicationStage: 'restore-failed'`, one write and one readback, one mismatch, and the selection cleared because the browser no longer shows anything valid |
| Element-edge spelling of the same caret, and the same text boundary spelled with the other affinity | both **verify** — `publicationStage: 'published'`, zero readback mismatches; an element boundary names a child position rather than a character, and affinity alone is never grounds for refusal |
| Read-back endpoint outside the projection | refused by the ownership gate |
| Delayed self-generated event after a published navigation | neither recaptured nor recovered |
| Refused Shift extension | the anchor the user had is preserved |

In every failure row the canonical bytes, the projection DOM and the transaction count are asserted unchanged, and no document transaction is initiated. The served-browser half is **R2-4**, **R2-5**, **R2-8**, **R2-6** and **R2-7**, which shadow `setBaseAndExtent` inside a real page and then read the Playground's two-layer report envelope: publication (`ok`, `code`, `reason`, `restoreStatus`, `retained`, `available`) and navigation (`navigationStatus`, `navigationCode`, `navigationReason`, `navigationDestinationOffset`, …). The failure stage is carried in the reason prefix — `write:` → `positionUnmappable`; `readback:` with the previous selection still valid → `selectionRestoreUnverified`; `readback:` with the previous selection no longer valid → `selectionStale`.

---

## 9. Corrected performance measurements

### 9.1 What the previous reporting got wrong

The P.4.2a table put `lineCacheHits` and `traversal` side by side with no misses column, which let a warm row read as "no work at all". Three specific claims are corrected:

- **Structural traversal counts were not cache-hit counts.** The reconciled table reports `lineCacheHits`, `lineCacheMisses` and `traversal` as three separate columns. A cold press shows `hits 0 / misses 1 / traversal > 0`; a warm press shows `hits 1 / misses 0 / traversal 0`.
- **Warm navigation does not perform zero bridge conversions.** Every successful navigation performs **2** bridge conversions, warm or cold. The table states the number rather than implying zero.
- **Paragraph-length independence is not claimed.** Cold vertical navigation's `lineGroupComparisons` and `traversal` grow with the paragraph: 2 / 3 at 66 characters, 166 / 167 at 5 000, 666 / 667 at 20 000. Warm navigation is where the cache absorbs that work.

### 9.2 Measured workloads

Counters are read from the controller's own single-slot report inside the unit layout model (10 px monospaced cells, 300 px content width, 30 characters per line). Timings are **recorded, not asserted** — directive §12 forbids timing-dependent pass/fail gates — and the elapsed figures below are indicative of the harness, not a claim about any browser.

| Workload | chars | geometry queries | line-group comparisons | traversal | hit tests | candidates | bridge conversions | cache hits | cache misses | native writes | native readbacks | readback mismatches | readback line checks | readback geometry queries |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| short wrapped paragraph, cold Down | 66 | 5 | 2 | 3 | 1 | 1 | 2 | 0 | 1 | 1 | 1 | 0 | 0 | 0 |
| short wrapped paragraph, warm Down | 66 | 2 | 0 | 2 | 0 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| 5 000-character wrapped paragraph, cold Down | 5 000 | 5 | 166 | 167 | 1 | 1 | 2 | 0 | 1 | 1 | 1 | 0 | 0 | 0 |
| 5 000-character wrapped paragraph, warm Down | 5 000 | 3 | 0 | 0 | 1 | 1 | 2 | 1 | 0 | 1 | 1 | 0 | 0 | 0 |
| 20 000-character wrapped paragraph, cold Down | 20 000 | 5 | 666 | 667 | 1 | 1 | 2 | 0 | 1 | 1 | 1 | 0 | 0 | 0 |
| 20 000-character wrapped paragraph, warm Down | 20 000 | 3 | 0 | 0 | 1 | 1 | 2 | 1 | 0 | 1 | 1 | 0 | 0 | 0 |
| repeated warm Down 1…6 | 1 518 | 5 then 3 | 50 then 0 | 51 then 0 | 1 | 1 | 2 | 0 then 1 | 1 then 0 | 1 then 0 | 1 then 0 | 0 | 0 | 0 |
| Shift+Down 1…3 | 137 | 5, 3, 5 | 2, 0, 0 | 3, 0, 2 | 1 | 1 | 2 | 0, 1, 1 | 1, 0, 1 | 1 | 1 | 0 | 0 | 0 |
| Ctrl+Right 1…3 (word) | 19 | 0 | 0 | 0 | 0 | 1 | 2 | 0 | 0 | 1 | 1 | 0 | 0 | 0 |
| before invalidation, Down | 66 | 5 | 2 | 3 | 1 | 1 | 2 | 0 | 1 | 1 | 1 | 0 | 0 | 0 |
| after a 300 px → 200 px invalidation, Down | 66 | 6 | 3 | 4 | 1 | 1 | 2 | 0 | 1 | 1 | 1 | 0 | 0 | 0 |

Allowances each row was measured under: `maxNavigationGeometryQueries` 96, `maxNavigationCandidates` 48, `maxNavigationTraversal` 4 096, `maxNavigationLineGroupComparisons` 8 192.

The warm rows' 3 geometry queries against a cold 5 is the cache absorbing the block's line enumeration; the residual queries are the caret's own box, the destination's owner box and the scroll witness. **The `ownerBoxOf` change is query-neutral on the primary path** — it replaces the caret's own box measurement with one measurement of the character the affinity points at, so cold vertical navigation still costs 5 queries and warm still costs 3.

**R1-FINAL does not change any figure in this table.** Every row is a successful navigation, in which all charged work was actually performed, so the counters read the same before and after the accounting correction. The correction changes only refused operations, where the reported count no longer includes the charge that was declined (§7).

The two right-hand columns are the readback-equivalence probe added by the **readback equivalence closure** (§18). They are **0 on every row**: in each of these workloads the browser re-reads the caret exactly as this layer wrote it, so the probe's first rule — one DOM boundary at one offset — answers the comparison with no measurement at all. The probe therefore costs the accepted navigation path nothing, and its measurements appear only where the browser spelled the caret at a *different* boundary: there the cost is two caret boxes per endpoint pair (§18.3), never more than the allowance permits, and independent of the paragraph's length.

### 9.3 Served-browser counters

The Playground report carries the same vocabulary end to end (`navigationGeometryQueries`, `navigationLineGroupComparisons`, `navigationLineSteps`, `navigationBlockSteps`, `navigationBridgeConversions`, `navigationTextChars`, `navigationSegments`, `navigationTraversal`, `navigationLineCacheHits`, `navigationLineCacheMisses`, `navigationHitTests`, `navigationCandidates`, `navigationScrollStatus`, `navigationScrollQueries`), so the numbers above are observable in the served page rather than only in the unit model. `navigationLineGroupComparisons` and `navigationLineCacheMisses` are new report fields.

Performance optimisation beyond correctness and bounded accounting remains assigned to P.4.3 and was **not** attempted here.

---

## 10. Priority 1 regression confirmation

The mandatory three-line fixture of directive §9.1 — `ABCDEFGHIJK` / `ABCDEFGHI` / `ABCDEFGHIJKLMNO` — was re-run after every stage that touches navigation or selection, in the unit model and in a real browser on both engines:

| Action | Expected destination | Observed |
|---|---|---|
| Start: line 3, offset 5 | — | precondition asserted |
| Up | line 2, offset 5 | ✔ |
| Up | line 1, offset 5 | ✔ |
| Manually reposition to line 1, offset 10 | — | ✔ |
| Down | line 2, offset 9 | ✔ — asserted **exactly**, no tolerance |
| Down | line 3, offset 10 | ✔ |
| Up | line 2, offset 9 | ✔ — asserted **exactly** |
| Up | line 1, offset 10 | ✔ |

All **14** Priority 1 unit regression cases (`N-R1-01 … N-R1-14`, plus the product-owner sequence case) and all **9** Priority 1 real-browser cases (`R1-1 … R1-9`) pass unchanged on Chromium and on Firefox. The existing browser boundary tolerance was **not** widened, and the exact shorter-line endpoint assertions remain exact.

The navigation-only invariants of directive §9.3 — canonical serialized document bytes, snapshot identity and generation, projection identity and generation, authored DOM content, and the transaction invocation count — are asserted for successful, no-change and refused navigation operations throughout, and `transactionInvocations === 0` is asserted at the end of both measured workload tables. **Navigation did not become a document mutation operation.**

---

## 11. Browser and environment coverage

### 11.1 Executed at the R1-FINAL delivered head

(§18.6 re-executes the whole set at the readback equivalence closure head; the only deltas are the four additional selection cases and the two additional performance columns.)

| # | Environment / gate | Result |
|---|---|---|
| 1 | TypeScript strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| 2 | Complete TypeScript unit suite | **2 780 passed / 112 files**, 0 failed |
| 3 | Pinned upstream fixture verification | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| 4 | Complete .NET test suite | **130 passed**, 0 failed, 0 skipped — run with `--no-build` (see §14.1) |
| 5 | Engine browser verification | **4 passed** |
| 6 | Live Blazor integration verification | **9 passed** against a host this run owns on port **5198**, with the served engine asset digest-verified as **389 556 bytes `ab2cf4e5…57c2d`** and the served verification harness as **14 568 bytes `d96ca5ed…4d153`** before any browser work |
| 7 | Complete Chromium Playground suite | **202 passed**, 0 failed — including the served-artifact fingerprint case at `e2e/playground/playground.spec.ts:1821`, which is green locally now that the verification host can be rebuilt from current source (§14.1) |
| 8 | Chromium navigation suite | **58 passed**, 0 failed — every `navigation.spec.ts` case passes in the full Chromium run above, and the 80-case `--grep navigation` subset is green on both engines |
| 9 | Firefox navigation suite | **58 passed**, 0 failed — measured as an 80-case `--grep navigation` run on Firefox in which **all 80 pass**, comprising the 58 `navigation.spec.ts` cases plus the 22 inherited selection and foundation cases the grep also selects |
| 10 | Full Firefox Playground attempt | **189 passed, 13 failed** — see §11.2 |
| 11 | Served-artifact identity verification | the bytes served by the owned host are identical to the on-disk published artifacts by SHA-256, checked before any browser work |
| 12 | Default-production isolation verification | **executed and green in this workspace** — `npm run test:production-isolation` publishes with the default tooling setting, confirms the browser layer, Playground and verification harness are neither published nor served, confirms `/js/engine/index.mjs` is served unchanged at **389 556 bytes `ab2cf4e5…57c2d`**, and starts the published app in `Production` on its own port (§14.1 records why this was previously blocked) |
| 13 | Linux CI on the delivered commit | **runs 142 through 149 all green**, run 148 on the **R1-FINAL** implementation head `2215b3b` and run 149 on the **R1-FINAL** documentation head `d5986e7` — see §13 |

### 11.2 Firefox coverage, stated honestly

The **complete navigation suite is green on Firefox**, and **no navigation case fails on either engine**.

The **full Firefox Playground suite is not green**: **189 passed, 13 failed** out of 202. The 13 failures are:

| File | Cases | Signature |
|---|---|---|
| `e2e/playground/editing.spec.ts` | **11** — lines 1072, 1121, 1418, 1527, 1631, 1646, 1665, 1692, 1863, 1900, 2002 | toolbar mark removal, superscript/subscript split, payload clearing, toolbar state readout, four clipboard paste cases, long-paragraph repeated editing, DJSON export/re-import round trip, and the changed-projection refusal |
| `e2e/playground/layout.spec.ts` | **2** — lines 322 and 363 | **run-varying**: line 363 failed in both runs of this tree and line 322 failed in one of them; `WE-M1.4-P-VerificationPlan.md` §21.4 already records this suite's Firefox failures as changing between runs |

**These are inherited, not regressions introduced here.** `WE-M1.4-P-VerificationPlan.md` §21.4 already records that a full Firefox Playground suite fails 13–15 cases in `editing.spec.ts`, `layout.spec.ts` and `playground.spec.ts` with a **different failure set between runs**, and that `editing.spec.ts` on Firefox failed with the **identical 11 cases** at the baseline head `6bd6fb91…`. The 11 case identities in this run match that recorded set exactly.

**No navigation case fails on Firefox**, and no assertion was weakened and no failing case excluded to obtain these numbers; the only exclusion made during investigation was a temporary diagnostic case, which was deleted before delivery.

**A green navigation subset is not presented as a green full Firefox suite.**

**Two Firefox attempts at the closure head, reported as they happened.** The first attempt ran **concurrently** with the Blazor interop, engine Playwright and production-isolation suites and reported **185 passed, 17 failed**, including **three navigation cases** — `navigation.spec.ts:640` ("1. Down moves the caret…") exceeding its 30 000 ms timeout at 37.4 s, and `:1335` / `:1381` failing with `browserContext.close: ENOENT …\.playwright-artifacts-5\traces\…trace`. The isolated re-run reported **189 passed, 13 failed** with exactly the inherited signature above and **no navigation case failing**. The concurrent run's navigation failures are therefore **verification-host contamination, not product behaviour**: Playwright runs in this repository share the `test-results/` directory, so one run's cleanup deleted another run's trace file, and CPU contention pushed a Firefox case past its timeout. The same effect explains the single `layout.spec.ts:363` failure seen in one Chromium run and not in the next. This is a residual of TD-71, recorded in §14.2 and in the technical-debt register: **browser suites in this repository must be run one at a time**, and the numbers above are the isolated ones.

### 11.3 Verification infrastructure (TD-71)

Both browser verification runners now own the host they verify against:

| Property | `tools/run-playground.mjs` | `tools/run-blazor-interop.mjs` |
|---|---|---|
| Explicit host ownership | ✔ spawns and stops only its own process | ✔ same |
| Isolated verification port | **5197** (`PLAYGROUND_HOST_PORT`) | **5198** (`BLAZOR_HOST_PORT`) — previously the shared development port **5190** |
| Launch profile suppressed | ✔ `dotnet run --no-launch-profile`, because `launchSettings.json`'s `applicationUrl` is otherwise handed to the app as `ASPNETCORE_URLS` and silently re-pins the host to **5190** | ✔ same |
| Refusal of an occupied port | ✔ `portIsFree` probe, precise message, no borrowing, no termination | ✔ same |
| Host death during startup | ✔ detected, reported as the exit code rather than a timeout | ✔ same |
| Served-artifact identity | ✔ engine, browser layer and Playground artifacts digested against disk, blocking | ✔ engine asset and verification harness digested, harness check blocking |
| Confirmed shutdown | ✔ the run waits for its own process to exit and reports if it does not | ✔ same |
| Unrelated processes | **never terminated** | **never terminated** |

`tools/run-playground.mjs` additionally accepts **`PLAYGROUND_PLAYWRIGHT_ARGS`**, so a narrowed run — the Firefox engine, or the navigation subset — gets the same host ownership, port refusal, served-artifact proof and confirmed shutdown as the full run rather than having to drive Playwright against a host it does not own. The arguments are reported in the run output so the recorded command is visible.

The remaining limitation is in §14.2.

---

## 12. Artifact identities

| Artifact | Baseline | Delivered | Change |
|---|---:|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **389 556** / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical**, as directive §10 requires |
| `wwwroot/js/browser/index.mjs` | **197 645** / `b2607755d370618ccd116283a57bc13b20c5521b6919c606eada9e1d839d1f89` | **212 330** / `9d7bb56b56af1fb87cbe40e1077dff9b28131d876ba30cd9ea43c421456d8971` | **+14 685 bytes** — authorized: the shared browser layer carries all four corrections, including the three R1-FINAL corrections and the §18 readback equivalence closure. At the R1-FINAL head alone the artifact was **209 921** / `a728c25339f9f3c62c9983d8a194ad1f70bf056ebda17701eb48658d5ed3a37b`; the closure adds **+2 409 bytes** |
| `wwwroot/js/playground/index.mjs` | **51 936** / `7bc5cb942b2acfb94b617bb8475baf5102933dcd2d1b177c289055c728f4528c` | **52 115** / `07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a` | **+179 bytes** — authorized: two new report fields (`navigationLineGroupComparisons`, `navigationLineCacheMisses`) so the served page can show the work the corrected accounting measures |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** / `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **14 568** / `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

Source files changed: `browser/src/navigation.ts`, `browser/src/selection.ts`, `browser/src/session.ts`, `browser/src/limits.ts`, `browser/src/codes.ts`, `playground/src/host.ts`, plus tests, the two verification runners and documentation. **No canonical engine source, no DJSON specification and no production v1 editor file was touched.** Default-production isolation and TD-67 closure are unchanged in mechanism — the development-only opt-in and the `Content Remove` list in `WebEditor/WebEditor.csproj` are untouched — and the isolation check itself **is re-executed and green in this workspace** (§14.1 records why it had previously been blocked).

---

## 13. Linux CI evidence

**Workflow:** `WE-M1 toolchain verification` (`.github/workflows/we-m1-toolchain.yml`), `ubuntu-24.04`, both jobs in one run.

| Run | Id | Head | Conclusion |
|---|---|---|---|
| 140 | `49964455804` | `0200a3f9c0ffde18e907ab641586db5b6f3c3247` | **success** — the inherited green signal this milestone was baselined on |
| 141 | `50224034893` | `a11a4e831972a1f045deb6b3ec9a79dac4d5f620` | **failure** — the `engine` job's step 12 "Live Blazor host browser interop test" (04:22:28 → 04:27:30); the `host` job was skipped. Cause and correction below |
| 142 | `50228467738` | `cd5754a13f0fac0d9e671498b4c83d37600acaf6` | **success** — `engine` job 13/13 steps, `host` job 15/15 steps, first attempt, 04:57:11 → 05:06:41 |
| 143 | `50240738653` | `74403029bc91caa25abe84de14d4f81855d324a2` | **success** — the head carrying this record and the reconciled contracts, first attempt, 06:32:01 → 06:41:32 |
| 144 | `50244305576` | `21a01fead220343ecd55dace9476c4ffca5d5696` | **success** — documentation and evidence head, first attempt, 06:58:55 → 07:08:10 |
| 145 | `50247069055` | `c41ba318ebc76a2e6da67a41655b15f61335d05b` | **success** — documentation and evidence head, first attempt, 07:18:48 → 07:28:23 |
| 146 | `50251225565` | `4bc6eec5165ffbb33d253a8ed0f2506ff79282fb` | **success** — documentation and evidence head, first attempt, 07:48:50 → 07:58:30 |
| 147 | `50254335234` | `dfcd50d06254d44f68ba76d96e48c7a2ae2e3426` | **success** — the Priority 2 delivery head, first attempt, 08:10:24 → 08:20:11 |
| 148 | `50376949250` | `2215b3bce5c4547d8704a5634c480c8bf6b9adf4` | **success** — the **R1-FINAL** implementation head, first attempt, 19:58:34 → 20:08:04, `engine` job 13/13 steps and `host` job 15/15 steps |
| 149 | `50379910041` | `d5986e71c363a86cc294b7a066ad179d814a0cfd` | **success** — the **R1-FINAL** documentation head, first attempt, 20:16:31 → 20:26:28, `engine` job 12/12 substantive steps (diagnostics upload skipped) and `host` job 15/15 steps |

### 13.1 What run 141 exposed, and the correction

Run 141 is a failure **this milestone introduced and must own**. The runner started a host, the host reported `Now listening on: http://localhost:5190`, and the runner probed its own isolated verification port `5198` for the whole 300 s and then reported a timeout.

**Root cause:** `dotnet run` applies `WebEditor/Properties/launchSettings.json` by default, and that profile's `applicationUrl` is handed to the application as `ASPNETCORE_URLS`, **overriding** the value the runner set in the child environment. The isolated port TD-71 introduced was therefore never actually bound; the inherited runs passed only because they used **5190**, which is the launch profile's own port. Setting the environment variable was necessary but not sufficient — the profile had to be suppressed.

**Correction (commit `cd5754a`):** both runners now pass `--no-launch-profile`, keep supplying `ASPNETCORE_ENVIRONMENT=Development` explicitly because the suppressed profile would have set it, and retain the addresses the host reports listening on so a host bound to an unexpected address is named in the failure instead of being waited out. The launch profile also carried `launchBrowser: true`, which a verification run should not want.

This is verification-infrastructure scope (TD-71), not product scope: no browser-layer source changed by it, and the local Windows runs had been green throughout only because they used the `*_HOST_ASSEMBLY` escape hatch, which bypasses `dotnet run` and therefore the launch profile. **That is why the defect reached CI rather than being caught locally** — recorded here rather than absorbed.

### 13.2 Run 142, step by step

`engine` job (`154912562690`), 04:57:13 → 04:58:36, **success**:

| Step | Observed result |
|---|---|
| TypeScript strict type check | success |
| Editor engine build (publishes the Blazor asset) | success |
| Verify upstream fixture provenance | success — `accept fixtures: 19`, `refuse fixtures: 34`, `provenance verified: every committed fixture matches its recorded upstream SHA-256`, conformance table **53 fixtures** |
| Vitest unit tests | **112 test files, 2 773 tests passed** (29.88 s) |
| Install Chromium for Playwright | success |
| Playwright browser smoke tests | **4 passed** |
| Live Blazor host browser interop test | **9 passed (5.2 s)** — host owned at `http://127.0.0.1:5198` started as `dotnet run --project WebEditor/WebEditor.csproj --property:WebEditorDevTooling=true --no-launch-profile`, live after **21 s**, engine asset served at **389 556** chars `ab2cf4e5…57c2d` reported identical to the bundle built this run, verification harness served identical to that checkout's own copy, host confirmed stopped |

`host` job (`154913103555`), 04:58:38 → 05:06:41, **success**:

| Step | Observed result |
|---|---|
| Restore, build with the development tooling, publish and verify the generated engine asset | success |
| .NET tests (xUnit, bUnit, Blazor JS interop) | **`Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130`** (`net10.0`) — built from current source on the runner, so the local `--no-build` limitation (V-R2-02) is compensated here |
| Playground browser integration tests | **202 tests, 202 passed (6.1 m)** — host owned at `http://127.0.0.1:5197` through the same `--no-launch-profile` command, live after 4 s, and all three served artifacts digest-identical to the artifacts that same job published: engine **389 556** `ab2cf4e5…57c2d`, browser layer **209 551** chars `621b6afc…82f9`, Playground **52 041** chars `07aee152…daa1a`; host confirmed stopped |
| Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67) | **success** — `wwwroot/js/browser/index.mjs`, `wwwroot/js/playground/index.mjs` and `wwwroot/js/engine-interop/verification.mjs` are **not published**; the engine asset is published unchanged at **389 556 bytes `ab2cf4e5…57c2d`**; the published app in `Production` at `http://localhost:5291` answers 404 for `/playground`, `/engine-interop` and all three artifacts, and 200 for `/js/engine/index.mjs` |

### 13.3 What that evidence supports

- **Directive §9.4 item 12, default-production isolation, is executed and green** on run 142. **TD-67 therefore stays closed on re-executed evidence**, not on inheritance, and the acceptance criterion "production isolation remains verified" is met at CI level while §14.1 records that this workspace could not re-run it.
- The **Chromium Playground suite is 202/202 green** on the runner, which confirms that the single local failure (E-R2-04) is caused by this workspace's un-rebuildable host and not by the delivered code.
- The served-artifact identity gate (item 11) is green on both paths: locally through the escape hatch, and on CI against a host built from current source, where the assets are content-hashed.
- The runner fix is **not** a widening of any bound, tolerance or allowance, and changes no product source.

**Line-ending note on the CI figures.** The runner's checkout is LF, so the verification harness there measures **14 202** chars / `a380dd9f…`, against the **14 568** / `d96ca5ed…` of this workspace's CRLF working copy recorded in §12. The two are the same content modulo line endings; each run compares the served bytes with its own checkout, and both comparisons pass.

**Not transcribed:** the run belonging to the commit that adds this sentence. **Runs 142 through 149 are all green on the first attempt, so directive §9.4 item 13 is satisfied at the delivered head and not only at an intermediate one**, following the P.4.1, P.4.1-R1 and P.4.2a precedent for the final evidence commit.

**Run 148, the R1-FINAL implementation head, as observed.** `engine` job (`155418357751`), 19:58:37 → 20:00:04, **success**: strict type check, engine build, fixture provenance, Vitest **112 test files / 2 780 tests passed** (33.5 s), Chromium install, Playwright smoke **4 passed**, and live Blazor interop **9 passed (5.9 s)** against a runner-owned host on **5198** live after **19 s**, with the served engine asset digest-verified at **389 556** chars `ab2cf4e5…57c2d` and the served verification harness identical to the asset on disk. `host` job (`155419266434`), 20:00:09 → 20:08:04, **success**: restore, development-tooling build and publish, **.NET tests** built from current source, **Playground browser integration tests 202 passed (6.1 m)** against a runner-owned host on **5197** with the host this run started confirmed stopped, and **Default-production isolation** — `dotnet publish WebEditor/WebEditor.csproj -o dist-production-isolation` with the default tooling setting, `wwwroot/js/browser/index.mjs`, `wwwroot/js/playground/index.mjs` and `wwwroot/js/engine-interop/verification.mjs` all **not published**, the engine asset published unchanged at **389 556 bytes `ab2cf4e5…57c2d`**, and the published app in `Production` at `http://localhost:5291` answering **404** for `/playground`, `/engine-interop` and all three artifacts while serving `/js/engine/index.mjs` at **200**.

---

## 14. Remaining limitations and technical debt

### 14.1 Environment limitations at the delivery workspace

| ID | Limitation | Effect on this milestone |
|---|---|---|
| **E-R2-01** | **The .NET host could not be compiled in this workspace at revision 1.0.** The cause was **not** the SDK: the only installed SDK is **11.0.101** while the project targets **`net10.0`**, and that combination builds. The failure was four **stale generated intermediate files** under `WebEditor/obj/Debug/net10.0` and `WebEditor/obj/Release/net10.0` (`WebEditor.AssemblyInfo.cs`, `.NETCoreApp,Version=v10.0.AssemblyAttributes.cs`, `EmbeddedAttribute.cs`, `ValidatableTypeAttribute.cs`) being globbed as compile inputs, which reports `CS0579 Duplicate … attribute` and `CS0101 … already contains a definition` inside the SDK's own files. | **Resolved during R1-FINAL.** Moving those generated files aside (they are regenerated) makes `dotnet build WebEditor/WebEditor.csproj -p:WebEditorDevTooling=true -o WebEditor\bin\p2verify` succeed with **0 errors**, and `dotnet publish … -o dist-production-isolation` succeeds, so **directive §9.4 item 12, default-production isolation verification, is now executed and green in this workspace** (§11.1 row 12). The .NET suite still runs with `--no-build` — see E-R2-02 — and CI builds it from current source, producing the same **130** passing cases. |
| **E-R2-02** | **A development host belonging to another session holds `WebEditor/bin/Debug`.** `WebEditor.exe` (**PID 28072**) keeps `WebEditor/bin/Debug/net10.0/WebEditor.exe` open, so any default-output build or `dotnet run` fails at `MSB3027 Could not copy … apphost.exe`. Per directive §8.3 ("Do not terminate unrelated user processes") it was left running. | Both runners were pointed at their own isolated ports (5197, 5198) and at a host assembly built by this workspace into `WebEditor\bin\p2verify` through the opt-in `PLAYGROUND_HOST_ASSEMBLY` / `BLAZOR_HOST_ASSEMBLY` escape hatch. The escape hatch changes only how the host process is produced: the run still owns the process it starts, binds its own port, refuses an occupied port, and digests the served JavaScript before any browser work. `dotnet test` therefore still runs `--no-build` against the pre-built **130-passing** test assembly; no C# changed in this milestone, and CI produces the same 130 from a fresh build. |
| **E-R2-03** | **No macOS, Linux-interactive or Safari environment was executed.** | No claim is made for those platforms. Linux CI covers the toolchain gates, not interactive browser behaviour. |
| **E-R2-04** | **A stale prebuilt host served empty responses for fingerprinted asset URLs.** The host's precompressed asset cache had no `.gz` entry for the current browser-layer and Playground fingerprints, so a request carrying `Accept-Encoding: gzip, deflate, br` was answered **200 with `Content-Length: 0` and no media type**, and Chromium rejected the dynamically imported module — every Playground case then timed out. The same URL with `Accept-Encoding: identity` returned the full artifact. | **Resolved during R1-FINAL** by building the host from current source (E-R2-01): the served-artifact fingerprint case `e2e/playground/playground.spec.ts:1821` now passes locally, and the complete Chromium Playground suite is **202/202**. Diagnosed with `curl -H "Accept-Encoding: gzip, deflate, br" -D -` against `identity`, and confirmed from a Playwright response log. It was never a product defect. |

### 14.2 TD-71 — partially closed, retained with a precise remaining limitation

TD-71's stated gap was that a Playground browser run "cannot detect a host build failure" and "decides the host started as soon as *something* answers at `PLAYGROUND_HOST_URL`". That gap is **closed**: both runners now probe port ownership, spawn and stop only their own process, detect a host that exited during startup, bind isolated verification ports, digest the served JavaScript against the artifacts on disk before any browser work, and confirm their own shutdown. Binding the isolated port required suppressing `launchSettings.json` — see §13.1, where the failure that suppression fixes is recorded — and the runners now also report the addresses a host says it is listening on, so a host bound to an unexpected address is named rather than waited out.

**The remaining limitation, recorded rather than absorbed:** when the escape hatch is used, the run verifies against a host **it did not itself build**. The runner reports this, still digests the served JavaScript, and still owns the process — but the Razor markup and the .NET host binary are not digested, so a host compiled from older C# could serve current JavaScript. At this head the assembly was built by this workspace from current source (`WebEditor\bin\p2verify`), which removes the staleness that caused E-R2-04 but does not remove the structural gap. Closing that half requires the runner to build the host, which E-R2-02 prevents here because the default output path is locked. **TD-71 therefore stays open at 🟡 LOW** with its wording updated to that residual.

**A second residual, found at the closure head.** Browser verification runs in this repository share the `test-results/` directory, so two Playwright runs started at once interfere with each other: one run's artifact cleanup deleted another run's trace file (`browserContext.close: ENOENT …\.playwright-artifacts-5\traces\…trace`), and CPU contention pushed a Firefox navigation case past its 30 000 ms timeout. Those symptoms look like product failures and are not — the isolated re-runs reproduce the inherited signature exactly (§11.2). Serialising runs inside the runner is a TD-71 change that has **not** been made; until it is, **browser suites in this repository must be run one at a time**, and the recorded numbers are the isolated ones.


### 14.3 Product defects found while implementing the authorized corrections

| ID | Defect | Disposition |
|---|---|---|
| **D-R2-04** | `caretBox()` returned no box for a caret anchored on a **childless element** — the renderer's caret affordance for an empty paragraph — so an empty paragraph could not be used as a vertical destination in a real browser. Four inherited served-browser cases regressed once destination membership was enforced, which is how it was found. | **Closed** in `b7fd6a8`: the element branch measures the element's own `getBoundingClientRect()`, charged as one geometry query. Not a widening — it is the box the renderer already publishes for that affordance. |
| **D-R2-05** | **Destination membership was measured from the wrong object.** Firefox publishes exactly **one** rect for a collapsed caret `Range` at a soft wrap, and it is the rect belonging to the **line above**, whatever the caret's canonical affinity is. Chromium publishes two. The caret's own box therefore cannot say which visual line a wrapped caret begins in Firefox, and the strict band test accepted the caret at one line's *end* as a destination for that line when it is really the start of the line below. | **Closed** in `eb15a45` by `ownerBoxOf()`, which measures **the character the caret's affinity points at** — upstream → `[off-1, off)`, downstream → `[off, off+1)` — falling back to `caretBox` where there is no such character or the node is an element. This is the §8.2 affinity convention read off the character instead of off the caret, and it agrees with the caret box in both browsers wherever both spellings are published. Two unit cases pin the Firefox shape; the strict `onLineBand()` test was deliberately **not** relaxed, because relaxing it by affinity accepted genuinely wrong-line answers in five WP1/WP3 cases. |

### 14.4 Register reconciliation

See `WE-TECHNICAL-DEBT.md` §38: **no new debt item is opened**; **TD-71's wording is updated** to the residual above and it stays open at 🟡 LOW; **TD-70 remains open and unchanged**; **TD-67 remains closed**, and at this head its gate is **re-executed and green in this workspace** as well as on Linux CI (§13.2).

---

## 15. Deviations from the directive

| ID | Deviation | Reason |
|---|---|---|
| **V-R2-01** | Directive §9.4 item 12 (default-production isolation) was **not executed at revision 1.0**. | Blocked by E-R2-01 as then understood, and recorded as unexecuted rather than substituted or claimed. **Closed at R1-FINAL**: the host compiles and publishes in this workspace, and the gate is executed and green locally (§11.1 row 12) as well as on CI. The row is kept as the record of the earlier revision. |
| **V-R2-02** | Directive §9.4 item 4 (.NET suite) ran with `--no-build`. | Same blocker. The 130-passing figure is the same one CI produces from a fresh build, and no C# changed in this milestone. |
| **V-R2-03** | The two browser runners use an **opt-in host-assembly escape hatch** in this workspace. | Directive §8.3 requires reliable startup and clear failure rather than terminating unrelated processes. The hatch is reported in the run output and does not let a run borrow a host it did not start. |
| **V-R2-04** | One **new** browser-local allowance (`maxNavigationLineGroupComparisons`) and **two** new browser-local refusal codes were introduced. | Directive §6.5 and §6.3 authorize both, provided the allowance has a documented purpose, a bounded default and maximum, deterministic exhaustion and tests at and beyond the limit — all present — and the codes' meaning and compatibility are documented at `codes.ts`. The canonical engine's refusal contract is unchanged. |
| **V-R2-05** | Two product defects outside the finding list were fixed (D-R2-04, D-R2-05). | Both were exposed by implementing F-P42a-01 and neither is separable from it: the milestone cannot pass its own regression baseline without them. |
| **V-R2-06** | The full Firefox Playground suite was attempted, not made green. | Directive §8.4 asks for the attempt and for inherited failures to be distinguished, and forbids weakening assertions or silently excluding cases. |
| **V-R2-07** | The closure round **superseded** the §17.3 readback rule instead of narrowing it, and rewrote that rule's unit case from a formatting-run fixture to a wrapped-paragraph fixture. | The review found character identity an unsound proxy for visual-line equivalence, so keeping the rule as a fallback would have kept the unsound refusal. The element-edge and affinity equivalence case is retained unchanged, the wrapped case is strengthened, and no inherited assertion was weakened: the selection file goes from 61 to 64 cases. |

No architectural boundary was crossed: the canonical engine is byte-identical, the DJSON specification is unchanged, no accepted ownership guarantee was altered, and none of the directive §12 exclusions was implemented.

---

## 16. Manual product-owner verification instructions

**Build and serve.** From `WebEditor/EditorEngine`, publish the artifacts and start a host this session owns:

```
npm run publish:playground
PLAYGROUND_HOST_ASSEMBLY=<repo>/WebEditor/bin/Debug/net10.0/WebEditor.dll  # only if the host cannot be rebuilt
node tools/run-playground.mjs          # binds 127.0.0.1:5197 and refuses an occupied port
```

Then open `http://127.0.0.1:5197/playground`.

**Scenario 1 — the protected Priority 1 fixture (must be unchanged).** Load the three-line sample and repeat the §9.1 sequence: Up, Up, click to line 1 offset 10, Down, Down, Up, Up. The two moves onto the 9-character line must land at offset **9** exactly.

**Scenario 2 — destination membership (F-P42a-01).** In a long soft-wrapped paragraph, place the caret near the right edge of a wrapped line and press Down repeatedly, then Up repeatedly. The caret must stay on the line the person was looking at; it must never jump to the next paragraph's first line or to the block's last line. Then place the caret in an **empty paragraph** and press Down and Up — the empty paragraph is a valid destination and must be reachable.

**Scenario 3 — Firefox soft-wrap behaviour (D-R2-05).** Run the same page in Firefox (`--browser firefox`), place the caret at a soft wrap, and press Down. The destination must be the **start of the line below**, not the end of the line above. In the developer panel, `navigationDestinationOffset` must be the line-below start offset and `navigationDestinationAffinity` must name the half that was taken.

**Scenario 4 — typed exhaustion (F-P42a-04).** With the Playground's allowance controls, lower `maxNavigationTraversal` below the paragraph's rendered rect count and press Down at the document's last line: the report must be `playground.navigationBudgetExceeded` with `limit: 'maxNavigationTraversal'`, **not** a boundary no-change. Raise it back and repeat: the same press must now be the boundary no-change. Confirm the canonical export is byte-identical before and after every refusal.

**Scenario 5 — native publication (F-P42a-05).** After any successful navigation, read the browser's own selection: it must be at the published destination (`R2-7`). After a refused Shift extension, the anchor must be where the user set it (`R2-6`). The developer panel's `publicationStage` must read `published` only after a successful readback, and `restore-failed` with a `write:` or `readback:` reason prefix otherwise.

**Scenario 6 — geometry release (F-P42a-03).** Populate the geometry cache by navigating, replace the document, and read the session's retained geometry shape: `cacheEntry` must be `false` and `lineCount` `0`. Navigate again and confirm `navigationLineCacheHits` becomes non-zero on the second press, so valid reuse survived the release.

**Immediate follow-up check.** After any successful navigation, type a character, press Backspace, and apply a toolbar mark to a Shift selection: each must act on the caret or selection the navigation established, not on the pre-navigation one.

---

## 17. R1-FINAL — the three final corrections

The Project Lead's review of revision 1.0 authorised a **final correction round** covering three outstanding acceptance findings only. The scope was explicitly narrow: no canonical engine or DJSON change, no new editor feature, **no resource allowance increase**, no weakening of an existing regression assertion, and no broad refactoring or unrelated debt work. Each correction is a few lines inside a correction that had already landed.

### 17.1 Visual Home/End fallback boundary direction (F-P42a-01)

**Root cause.** `acceptDestination()` proved that a candidate lay on the intended visual line but never proved it lay on the **boundary the gesture asked for**. The Home and End candidate lists offer the *opposite* edge of the same line as a fallback probe, so when the primary probe was answered from another line, an honest answer at the wrong edge of the right line passed membership and was published — an **End** press landing at the line's start, and the mirror for **Home**. Canonical validity and visual-line membership were both satisfied; the intent was not.

**Correction.** `acceptDestination()` gained an `edge: 'end' | 'start' | null` argument and now requires `onLineBand && onRequestedEdge`. `moveWithinLine` passes `'end'` or `'start'`; `caretOnLine` (a plain caret move, which asks for no edge) passes `null`. `onRequestedEdge()` compares the candidate box's left edge against the line's mid-X within the **unchanged** `GEOMETRY_TOLERANCE` (0.5 px), and passes on membership alone where the box is not character-measured — an element or paragraph affordance whose box *is* the whole line, where no edge evidence exists. Membership is still required independently of the hit test, and the fallback search continues past a rejected candidate rather than stopping at it.

**Evidence.** Three new unit cases on the 66-character wrapped paragraph, caret at offset 62 (the third line, six characters wide):

| Case | Forced hit-test answers | Observed |
|---|---|---|
| End press, primary answered from the line above, fallback answered honestly at this line's **start** (offset 60) | `refused`, `navigationLineUnavailable`, reason containing `at its end`, 4 hit tests, 8 candidates, caret still 62 |
| Home press, mirror of the above with an honest answer at this line's **end** (offset 65) | `refused`, `navigationLineUnavailable`, reason containing `at its start`, caret still 62 |
| End press, only the primary forced, the real end reachable at offset 66 | `moved`, destination **66**, 3 hit tests — the correction keeps looking rather than giving up |

All three **failed against the revision 1.0 sources** (the first two published 60 and 65 as destinations; the third stopped at 60).

### 17.2 Geometry performed-work accounting (F-P42a-04)

**Root cause.** Every geometry site incremented `metrics.geometryQueries` and *then* tested the allowance, so the counter named a measurement that was never issued; consumers tested `metrics.geometryQueries > allowance`, conflating work attempted with work performed. In `lineBoxesOf()` the `document.createRange()` / `selectNodeContents()` setup and the `lineCacheMisses += 1` also ran before the charge, so a declined query was reported as a cache miss for a line record that was never built.

**Correction.** A single `chargeGeometry()` gate now refuses **before** the work — `geometryQueries >= maxNavigationGeometryQueries` sets `geometryExhausted` and returns without incrementing — and increments only when the measurement will actually be performed. All ten geometry sites (`rootOrigin`, four `caretBox` paths, `witnessOf`, the text branch of `ownerBoxOf`, four `lineBoxesOf` paths) are now `if (!this.chargeGeometry(metrics)) return …`, and the range construction and miss counter in `lineBoxesOf()` follow the charge. Consumers read `this.geometryExhausted` rather than re-deriving exhaustion from a counter. `exhausted()` still reports `metrics.geometryQueries`, which now names only performed work. **No allowance default or maximum changed** (`maxNavigationGeometryQueries` remains 96 by default).

**Evidence.** The inherited geometry-exhaustion case's expectation was corrected from `counted: 5` to `counted: 4` at an allowance of 4 — that is the defect itself: the old figure reported a query the host never issued, so this is a strengthening, not a weakening. Two new cases pin both halves, with an independent layout model counting every box it actually hands back:

| Case | Observed |
|---|---|
| Allowance 1, one measurement performed | `counted: 1`, `geometryQueries: 1`, model-performed **1**, `lineCacheMisses: 0` — a declined measurement is not a miss (the uncorrected gate reported 2) |
| Allowance derived from the press's own cost | `moved`, counter equals that cost exactly, and the model's total equals `geometryQueries + scrollQueries` (the caret-visibility probe belongs to `maxNavigationScrollQueries`, not the geometry allowance) |
| Allowances 1, 2 and 3 | each `refused`, `navigationBudgetExceeded`, `limit` and `counted` and `geometryQueries` and model-performed all equal to the allowance — never allowance + 1 — with the declined query differing per allowance (the block's witness at one, the source caret's own box at another) and each refusal honest rather than a boundary or line-unavailability result |

### 17.3 Native readback equivalence at a line break (F-P42a-05)

> **Superseded by §18.** The rule described in this section — comparing the characters each caret boundary points at — was reviewed and found unsound: different adjacent characters do not establish that a visual line break exists. F-P42a-05 therefore stayed open, and §18 records the correction that closes it. This section is retained as the record of what was attempted and measured at the R1-FINAL head; its equivalence table is not the policy in force.

**Root cause.** Step 7 compared the **resolved canonical endpoints** of the read-back caret with the proposed ones. At a line break the coordinate bridge maps both DOM spellings of that caret to the **same container and the same offset**, so a caret the browser had placed on the *other side of the break* verified as the intended one — in a wrapped paragraph that is a demonstrably different visual line, published as authoritative.

**Correction.** `pointedCharacter()` resolves the character each caret's affinity points at (upstream → `[off-1, off)`, downstream → `[off, off+1)`), and `sameVisualCaret()` compares those characters when both endpoints name one. Where either endpoint is an element edge or names no character, the accepted P.3 equivalence stands unchanged. The step-7 diagnostic now distinguishes **other endpoints** from **the other side of a line break**.

**Equivalence policy, as implemented and documented at `sameVisualCaret()`:**

| Situation | Verdict |
|---|---|
| Identical DOM node and offset | equivalent |
| Different DOM representation that resolves to the same caret and names the **same character** | equivalent — the accepted P.3 representation policy |
| Affinity differs while the pointed character is the same | equivalent — affinity alone is never grounds for refusal |
| Element edge on one side (a child position, no character evidence) | equivalent, subject to the endpoint comparison |
| Carets on opposite sides of a break, identical container and offset, **different pointed character** | **not equivalent** — a demonstrably different visual position |
| Different block at the same logical offset | **not equivalent** |
| Genuinely different visual-line position | never equivalent because its logical offset matches |

This is the §7.3 distinction from the directive: exact canonical endpoint comparison stays for request validation, caret-identity comparison for navigation-state invalidation, and the character evidence is applied only to restoration verification — no unrestricted affinity-insensitive comparison was introduced.

**Evidence.** Two new unit cases in a fixture with two adjacent runs:

| Case | Observed |
|---|---|
| Write shadowed to the caret at the **start of the second run** while the proposed caret ends the first run (both convert to the same container at offset 2) | `refused`, `selectionStale`, reason containing `readback:` and `other side of a line break`, `publicationStage: 'restore-failed'`, `nativeWrites: 1`, `nativeReadbacks: 1`, `readbackMismatches: 1`, authoritative selection **cleared** because the browser no longer shows anything valid, document and projection untouched |
| Element-edge spelling of the same caret, and the same text boundary spelled with the other affinity | both **verify**: `publicationStage: 'published'`, `readbackMismatches: 0` |

### 17.4 Regression proof and gates re-executed at this head

The seven new cases were run against the revision 1.0 sources with the two source files reverted to `dfcd50d`: **7 failures** — the seven new cases plus the inherited geometry-exhaustion case whose counter expectation was itself corrected. With the corrected sources restored, the same two files report **169 passed** (108 navigation + 61 selection). Every gate in §11.1 was then re-executed at this head, including the complete Chromium Playground suite (**202 passed**), the navigation subset on **both** engines (**80/80**), the full Firefox attempt (**189 passed, 13 inherited failures**, §11.2), and the default-production isolation gate, which had not been executable before.

The protected Priority 1 baseline was re-run after the corrections: all **14** unit cases and all **9** real-browser cases pass on Chromium and on Firefox, the browser boundary tolerance was not widened, and the exact shorter-line endpoint assertions remain exact. The three-line §9.1 sequence reproduces identically.

**Linux CI at this head.** Run **148 (`50376949250`)** on the implementation head **`2215b3bce5c4547d8704a5634c480c8bf6b9adf4`** is **success on the first attempt** — `engine` job with Vitest **112 files / 2 780 tests**, smoke **4 passed** and live Blazor interop **9 passed**; `host` job with the .NET tests built from current source, the **Playground browser integration tests 202 passed** and **Default-production isolation** green with the engine asset published unchanged at **389 556 bytes `ab2cf4e5…57c2d`**. The preceding Priority 2 head `dfcd50d` is green on run **147 (`50254335234`)**, and the documentation head **`d5986e71c363a86cc294b7a066ad179d814a0cfd`** — which carries this section — is green on run **149 (`50379910041`)**, 20:16:31 → 20:26:28, with the same gate set: strict type check, fixture provenance, Vitest **112 files / 2 780 tests**, smoke **4 passed**, live Blazor interop **9 passed**, the .NET tests, the **Playground browser integration tests** and **Default-production isolation**. See §13.

---

## 18. Readback equivalence closure (F-P42a-05, final round)

**Closure baseline:** `0e4a6ae31a2753b96db729aeb1c0d35004a8b009` — green on Linux CI run **150 (`50382955836`)**.
**Implementation head:** `803958d630e236c3dab6c0b6f638ddc088f610bf` — green on Linux CI run **151 (`50404193995`)**.
**Scope:** F-P42a-05 only. No canonical engine, DJSON specification, resource allowance or previously accepted navigation behaviour was changed.

### 18.1 Root cause of the remaining finding

§17.3 decided visual-line equivalence from **character identity**: it resolved the character each caret boundary points at and refused when those characters differed. The review found the substitution unsound, and it is. Two DOM boundaries that map to one canonical position arise in two situations that character evidence cannot separate:

| Situation | What must happen | What the character rule did |
|---|---|---|
| A soft wrap — the caret at the end of line *n* and the caret at the start of line *n + 1* | **refuse**: two visual lines | refused, but only because the adjacent characters happened to differ |
| A formatting-run boundary inside one line — the caret at the end of run *i* and at the start of run *i + 1* | **accept**: the browser normalising a caret that never moved | **refused** — the adjacent characters differ, though no line break exists |

Different adjacent characters therefore do not establish that a line break exists. Only rendered geometry distinguishes the two situations, and the directive asks for the existing bounded browser-local geometry rather than a second coordinate model.

### 18.2 Correction

| Module | Change |
|---|---|
| `browser/src/navigation.ts` | `caretLineEquivalence(a, b)` measures one caret box per boundary through the existing `caretBox()` and applies the **same vertical-overlap test `lineBoxesOf()` uses to group a block's rects into lines** — `first.top < second.bottom - GEOMETRY_TOLERANCE && first.bottom > second.top + GEOMETRY_TOLERANCE` — answering `same-line`, `different-lines`, `undecided` or `budget`. `probeCaretBox()` reports a host whose `Range` has no `getClientRects` as *no box*; `caretBox()` itself is untouched, so navigation still treats a missing geometry answer as a fault it must not paper over. `freshMetrics()` gives the probe its own per-operation counters. |
| `browser/src/selection.ts` | `sameVisualCaret()` returns a decision rather than a boolean, and the step-7 gate of `writeAndVerify()` consumes it. The counters `readbackLineChecks` and `readbackGeometryQueries` report the probe's performed work. A decision carrying a limit is classified as typed exhaustion by `failRestoration()`. |

Reused, not reinvented: the probe charges through `chargeGeometry()` against the **existing** `maxNavigationGeometryQueries` allowance (default 96 — **no new allowance, no bound widened**), uses each caret's own affinity to select the right one of the two rects a collapsed range reports at a wrap, and costs **at most two geometry queries** however many lines the paragraph has.

### 18.3 Equivalence policy as finally implemented

| Situation | Verdict | Geometry performed |
|---|---|---|
| Same DOM node and same offset | equivalent | 0 queries |
| Different boundary, both endpoints name one character and it is the same character | equivalent — the accepted P.3 representation and affinity policy | 0 queries |
| No navigator in this layer | equivalent — the accepted P.3 contract stands | 0 queries |
| Navigator present, probe answers `same-line` | equivalent | 1–2 queries |
| Navigator present, probe answers `different-lines` | **refused** — a caret the geometry shows on another visual line | 1–2 queries |
| Host reports no caret box (`undecided`) | equivalent — the absence of a measurement is not evidence that two carets sit apart | 1 query |
| Allowance closed before the probe could decide (`budget`) | **refused as typed resource exhaustion**, naming `maxNavigationGeometryQueries` and the work performed | = allowance |

Element edges are no longer blanket-accepted: they are measured like any other boundary. The §7.3 distinction is preserved — exact canonical endpoint comparison still validates requests, caret-identity comparison still drives navigation-state invalidation, and the geometry decision is applied only to restoration verification. No unrestricted affinity-insensitive comparison was introduced, and a genuinely different visual-line position is never accepted because its logical offset matches.

### 18.4 Performed-work accounting and typed exhaustion

| Case | Observed |
|---|---|
| Wrapped caret refused | `readbackLineChecks: 1`, `readbackGeometryQueries: 2` — the focus probe is short-circuited once the anchor decision refuses, so no work happens past the refusal |
| Collapsed caret at a wrap accepted | `readbackLineChecks: 2`, `readbackGeometryQueries: 4` — both endpoints decided |
| Host with no caret box | `readbackGeometryQueries: 1`, `readbackLineChecks: 0` — the charge was made before the host's `Range` threw, and a charge already made still counts as performed work |
| Allowance at its exact limit | navigation succeeds and `geometryQueries` equals the allowance exactly, matching the independent layout model's count |
| First declined query beyond the limit | `refused`, code `navigationBudgetExceeded`, `limit` = `maxNavigationGeometryQueries`, `counted` = the allowance and never allowance + 1, `publicationStage: 'restore-failed'`, nothing published |

`failRestoration()` gives an exhaustion decision precedence over every other restoration code, because directive §6.3 requires exhaustion to be a typed resource refusal rather than a stale-selection report; whether a valid selection survived is carried in the reason. A visual refusal carries `limit: null`, which is how a host tells the two apart.

### 18.5 Regression coverage, and the proof that it bites

Four new unit cases in `browser/tests/selection.test.ts`, in a wrapped-paragraph fixture with an independent layout model that counts every box it hands back:

| Case | Pins |
|---|---|
| `a caret the browser established on the other side of a wrap is refused by the readback` | the geometry refusal, its diagnostic, and that nothing is published |
| `the same caret spelled at a formatting-run boundary inside one line still verifies` | the case the superseded rule wrongly refused |
| `a host that reports no caret box cannot be shown to be wrong, and the caret verifies` | the `undecided` path |
| `the visual-line probe passes at its exact allowance and closes on the first declined query` | exact-limit success and beyond-limit typed exhaustion |

The R1-FINAL case `a caret the browser established on the other side of a break…` was **rewritten** into the wrapped-paragraph fixture above rather than deleted: its formatting-run fixture names a position the corrected policy must *accept*, so keeping it unchanged would have asserted the unsound rule. The element-edge and affinity equivalence case (`an element-edge spelling and the same text boundary both still verify`) is retained unchanged, and the selection file goes from 61 to **64** cases.

**Proof against the superseded rule.** With the character-evidence rule temporarily reinstated inside `sameVisualCaret()`, `tests/selection.test.ts` reports **4 failed | 60 passed (64)**:

| Failure | Observed |
|---|---|
| the same caret spelled at a formatting-run boundary inside one line still verifies | `expected false to be true` — a legitimate caret refused |
| a host that reports no caret box cannot be shown to be wrong, and the caret verifies | `expected false to be true` — a legitimate caret refused |
| a caret the browser established on the other side of a wrap is refused by the readback | reason does not contain `other side of a line break` — refused with no geometry evidence, so the diagnostic cannot name the visual line |
| the visual-line probe passes at its exact allowance and closes on the first declined query | same reason mismatch — no probe, so no exhaustion classification exists |

With the corrected sources restored the same two files report **172 passed** (108 navigation + 64 selection). The temporary edit was reverted before commit: `git diff` on `browser/src/selection.ts` is empty at the delivered head.

### 18.6 Gates re-executed at the closure head

| # | Gate | Result |
|---|---|---|
| 1 | TypeScript strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| 2 | Complete TypeScript unit suite | **2 783 passed / 112 files**, 0 failed — 2 780 at the R1-FINAL head, +3 net (four new cases, one rewritten) |
| 3 | Selection and navigation files | **64 + 108 = 172 passed** |
| 4 | Pinned upstream fixture verification | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| 5 | Complete .NET test suite | **130 passed**, 0 failed, 0 skipped (`--no-build`, E-R2-02) |
| 6 | Engine browser verification | **4 passed** |
| 7 | Live Blazor integration verification | **9 passed** against a host this run owns on **5198**, engine asset digest-verified at **389 556 bytes `ab2cf4e5…57c2d`** and the served verification harness at **14 568 bytes `d96ca5ed…4d153`** |
| 8 | Complete Chromium Playground suite | **202 passed**, 0 failed |
| 9 | Chromium navigation subset | **80 passed**, 0 failed |
| 10 | Firefox navigation subset | **80 passed**, 0 failed |
| 11 | Full Firefox Playground attempt | **189 passed, 13 failed** — exactly the inherited signature of §11.2, with **no navigation case failing**; the first (concurrent) attempt's three navigation failures are host contamination, recorded in §11.2 |
| 12 | Served-artifact identity verification | both runners digest the served engine, browser layer and Playground artifacts against the on-disk artifacts before any browser work |
| 13 | Default-production isolation verification | **executed and green** — `/playground`, `/js/browser/index.mjs` and the verification harness 404, the engine asset 200 |
| 14 | Linux CI on the delivered commit | run **151** — see §18.7 |

### 18.7 Linux CI at the closure head

Run **151 (`50404193995`)**, `WE-M1 toolchain verification` on `ubuntu-24.04`, **success on the first attempt**, 22:44:30 → 22:54:36. `engine` job `155514053698`: strict type check, engine build, fixture provenance, Vitest unit tests, Chromium install, Playwright smoke tests and live Blazor interop all success, diagnostics upload skipped. `host` job `155514951119`: publish with the engine asset verified in the output, .NET tests, **Playground browser integration tests** (22:48:06 → 22:54:30) and **Default-production isolation** all success. The closure baseline `0e4a6ae` is green on run **150 (`50382955836`)**.

### 18.8 Artifact identities at the closure head

| Artifact | Baseline | Closure head | Change |
|---|---:|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **389 556** / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical** |
| `wwwroot/js/browser/index.mjs` | **197 645** / `b2607755d370618ccd116283a57bc13b20c5521b6919c606eada9e1d839d1f89` | **212 330** / `9d7bb56b56af1fb87cbe40e1077dff9b28131d876ba30cd9ea43c421456d8971` | **+14 685** over baseline; **+2 409** over the R1-FINAL artifact (**209 921** / `a728c25339f9f3c62c9983d8a194ad1f70bf056ebda17701eb48658d5ed3a37b`) — the probe, the decision type, the two counters and their documentation |
| `wwwroot/js/playground/index.mjs` | **51 936** / `7bc5cb942b2acfb94b617bb8475baf5102933dcd2d1b177c289055c728f4528c` | **52 115** / `07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a` | **unchanged by this round** — no Playground source changed |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** / `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **14 568** / `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

Files changed in this round: `browser/src/navigation.ts`, `browser/src/selection.ts`, `browser/tests/selection.test.ts`, `browser/tests/navigation.test.ts`. No engine source, no DJSON specification, no production v1 editor file and no allowance was touched.

### 18.9 Manual product-owner verification

The Playground page exposes `restoreStatus` (`none` / `restored` / `refused`), `restores`, `restoreRefusals` and the selection readout. It does **not** expose the readback counters, so manual verification uses those observables rather than the counters.

1. Serve the Playground and open `/playground`.
2. In a paragraph long enough to wrap, place the caret mid-line and press ArrowDown, then ArrowUp: confirm `restoreStatus: restored` and that the selection readout names the expected container and offset on the expected visual line.
3. Place the caret at the **end** of a wrapped line and press End, then at the **start** and press Home: confirm `restored`, and that the readout names that line's own edge rather than a neighbouring line's.
4. Place the caret at a **formatting-run boundary inside one line** — between two differently styled runs — and press ArrowRight: confirm `restored`. The browser is free to normalise that caret into the next run, and the corrected policy must not refuse it. This is the case the superseded rule got wrong.
5. Confirm `restoreRefusals` stays **0** through steps 2–4, and that the document text and the snapshot/projection readouts are unchanged by navigation.
6. Re-run the protected §9.1 three-line sequence: all eight steps reproduce, with the exact shorter-line endpoints unchanged.

### 18.10 Limitations of this round

* The unit environment (jsdom) has no `Range.prototype.getClientRects`, so it exercises the `undecided` path and the independent layout model rather than a real measurement. The measured path is exercised by the Chromium and Firefox navigation suites, both green at this head.
* The probe can only refuse a caret it can *show* to be elsewhere. A host that publishes no caret box keeps the accepted P.3 equivalence — a deliberate asymmetry, recorded at `probeCaretBox()`.
* Concurrent Playwright runs in this repository interfere (§11.2, TD-71 residual); the numbers above are the isolated ones.

---

## Acceptance state

This section records the criteria as the implementing agent verified them. **The implementing agent does not declare architectural
acceptance; the Project Lead's acceptance is recorded separately in §19 and in
`milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`.** Against directive §14:

| Criterion | State |
|---|---|
| F-P42a-01 resolved | ✔ |
| F-P42a-03 resolved | ✔ |
| F-P42a-04 resolved | ✔ — §17.2 at the R1-FINAL head, re-verified at the closure head (§18.4) |
| F-P42a-05 resolved | ✔ — §17.3 superseded, closed by §18 |
| F-P42a-02 accepted without regression | ✔ |
| Performance evidence accurate and reconciled | ✔ |
| All mandatory regression tests pass | ✔ |
| Canonical engine byte-identical | ✔ |
| Existing ownership and integrity guarantees intact | ✔ |
| Production isolation verified | ✔ **re-executed and green in this workspace** (`npm run test:production-isolation`, §11.1 row 12) and on Linux CI (§13.2) |
| Linux CI successful | ✔ green on the delivered head — runs 142–151, run 151 on the closure head `803958d` — see §13 and §18.7 |
| Remaining environment limitations disclosed | ✔ §14.1, with E-R2-01 and E-R2-04 resolved at R1-FINAL |

**At the time this section was written WE-M1.4-P.4.2a-R1 was open pending the Project Lead's formal acceptance. That acceptance
has since been granted — see §19 — and no subsequent milestone is authorized by this directive.**

---

## 19. Formal architectural acceptance

On **2026-12-18** the Project Lead formally accepted **WE-M1.4-P.4.2a** and the whole **WE-M1.4-P.4.2a-R1** corrective
delivery — Priority 1, Priority 2, the Priority 2 final correction and the readback equivalence closure — at acceptance head
**`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, on that lead's confirmation of Linux CI run **152 (`50411384013`)**: workflow
`WE-M1 toolchain verification` on `ubuntu-24.04`, **success on the first attempt**, started **2026-12-18T23:34:51Z** and
completed **23:44:08Z**, with the `engine` job **155538417134** (23:34:54 → 23:36:44) and the `host` job **155539250698**
(23:36:46 → 23:44:07) green step by step and the failure-diagnostics upload skipped because no test failed. The acceptance
instruction is preserved verbatim at `milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`.

| Finding | Disposition at acceptance |
|---|---|
| F-P42a-01 visual destination validation | **Closed** — destination membership (§17.1 stage B) plus the requested boundary direction for Home/End candidates (§17.1, R1-FINAL) |
| F-P42a-02 preferred horizontal position | **Closed, accepted at Priority 1** and never reopened; the protected §9.1 sequence reproduces unchanged on both engines |
| F-P42a-03 geometry cache ownership and release | **Closed** — §16.2/§16.3 lifecycle release with the maximum retained state documented and inspectable |
| F-P42a-04 resource accounting and exhaustion semantics | **Closed** — pre-charge ordering and typed exhaustion (§16.4), with performed-work counters excluding refused work (§17.2) |
| F-P42a-05 native selection restoration and publication | **Closed** — independent readback in the accepted publication sequence (§16.5), with equivalence decided from **rendered geometry** (§18) |

**What acceptance does not change.** No source, test, contract clause, allowance, bound or assertion was altered by the
acceptance round: the canonical engine stays byte-identical at **389 556 bytes** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, the shared browser layer stays at **212 330 bytes** `9d7bb56b56af1fb87cbe40e1077dff9b28131d876ba30cd9ea43c421456d8971`, the Playground runtime at **52 115 bytes** `07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a`, and the verification harness at **14 568 bytes** `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153`. **TD-71** remains open with both residuals and **TD-70** remains open; the **Firefox full-Playground coverage limitation (189 passed / 13 failed, all inherited, none navigation)** stays disclosed. Architectural acceptance is distinct from **product-owner usability verification** of the wider P.4.2a capability set, which remains pending, and **P.4.2b**, the DJSON formatting interoperability workstream, **P.4.3**, **WE-M1.5**, **WE-M1.6** and **M2** remain unauthorized.
