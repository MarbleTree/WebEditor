# WE-M1.4-P.2c-R1 — Completion report

**Milestone:** WE-M1.4-P.2c-R1 — Interaction foundation correction
**Revision:** 1.0
**Date:** 2026-12-15
**Directive:** WE-M1.4-P.2c-R1 — Interaction Foundation Correction, Revision 1.0, dated 2026-12-15, preserved verbatim
in the repository at `milestones/WE-M1.4-P.2c-R1-Directive.md`
**Repository baseline:** `7b4727d0167ae9746b7681db4b69aacc299a314d` (the P.2c CI transcription head)
**Implementation commit:** `5647f79a1497359371d324e7d4141e4cb2d2a831`
**Documentation commit:** this report's commit, which follows the implementation commit on `master`
**Pinned upstream:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`, profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`
**Canonical engine artifact:** unchanged — 389 556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`
**Status:** **formally accepted.** WE-M1.4-P.2c and WE-M1.4-P.2c-R1 are accepted at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, Linux CI run 105 (`49079847505`) is independently confirmed successful, all
six corrections R1-01…R1-06 are accepted and TD-68 is resolved — see §15. Sections 12-14 keep the wording written while
the checkpoint was still *submitted for review*, because this report is the record of that moment; §15 records what the
review then decided. **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for implementation**, and P.3 planning carries
the four findings recorded in §15.
**Acceptance instruction:** preserved verbatim at `milestones/WE-M1.4-P.2c-R1-Acceptance.md`.

---

## 1. What this checkpoint is, and what it is not

The architect accepted **WE-M1.4-P.2b**, **WE-M1.4-P.2b-R1** and **WE-M1.4-P.2c-CP0** at
`ad80cd60afcd3205633e3c744e443023b20a5c88`, authorized the P.2c implementation, and P.2c was delivered and green on
Linux CI. The R1 directive then corrects **six discrepancies between that delivered implementation and the
architectural authorization**. It is **authoritative and supersedes the inferred A01–A06 dispositions** recorded in
`WE-M1.4-P.2c-ImplementationPlan.md` §14.2, and it states that **no additional CP0 and no P.2b-R2 milestone is
required**.

This checkpoint is a **correction, not a redesign**. The working selection and navigation functionality is preserved:
capture, restoration, keyboard navigation, the inspector and the low-level coordinate probe all keep their published
shape, and every refusal code inherited from the bridge keeps its meaning. What changes is **where integrity work
happens**, **how long the projection stays protected**, **what the controller is allowed to retain**, and **what a
user can actually aim at** in an empty paragraph.

It is **not** editing. No `contenteditable` activation, no `insertText` / `deleteSelection` / `replaceSelection`
dispatch, no paragraph split or merge, no formatting command, no clipboard mutation, no IME editing, no history or
undo/redo, and no production-facing editor integration. The canonical engine, DJSON and DocumentPlatform are
untouched, and no allowance was widened.

The directive is preserved verbatim in `milestones/WE-M1.4-P.2c-R1-Directive.md` so that a subsequent implementation
agent can read the requirement itself rather than a paraphrase of it.

---

## 2. R1-01 — Generation-wide projection integrity

**Disposition: implemented.** The single-slot run-verification memo is **removed** and replaced by a whole-projection
proof established during **candidate projection preparation**.

| Requirement | Where it is met |
|---|---|
| Initial text **and** structural integrity verified during candidate preparation | `browser/src/bridge.ts` preparation pass (one text comparison per addressable run, one structural relationship per projected child slot plus the affordance) |
| Preparation work charged against existing applicable allowances | the whole-run text comparison is charged against `maxProjectedTextCodeUnits` 1 000 000 / 4 000 000 — the allowance that applies to reading authored text — and **never** against `maxConversionSteps`; offset-map construction is reserved against `maxBridgeIndexEntries` 20 000 / 100 000. Nothing new is configurable. *(Corrected by acceptance finding **F-P3-03**: the earlier wording implied the per-conversion allowance applied to preparation, which would make a run longer than 4 096 units unaddressable — the very thing R1-01 removed.)* |
| Preparation reported separately from per-operation conversion work | the `BridgeVerification` record (`preparationRuns`, `preparationTextUnits`, `preparationStructuralChecks`, `proofReuses`, `textComparisons`, `integrityProved`, `observerAttached`, `mutationDetected`, `drainRecords`), published by the Playground as the nine `verification*` report fields |
| Proof reused while the projection remains valid and unchanged | `proofReuses` increments per conversion that reuses the generation's proof; **zero** per-operation text comparisons while the generation is proved |
| No duplicate authored text | the comparison reads the authoritative canonical text through the existing published snapshot query surface; no second text model is retained |
| No new canonical engine API | the delegated call is the existing snapshot text query; the engine artifact is byte-identical |
| `maxConversionSteps` not increased | still 4 096 / 65 536 |
| Runs beyond 4 096 UTF-16 units supported | 5 000-unit and 20 000-unit runs are addressable at every offset inside the unchanged allowances |

**Evidence.** Five new cases in `browser/tests/bridge.test.ts`: *the whole-projection proof is established while the
candidate projection is prepared*; *a text run longer than the conversion allowance is addressable*; *a 20 000-unit
text run is addressable at every offset*; *repeated navigation in one long run, and alternating navigation between two
long runs, stays constant*; *a same-length unexpected text change and a Unicode-changing text change both release the
generation proof*. Three inherited cases were retitled to describe the proof rather than the memo, and their
accounting rows were re-measured (§11).

---

## 3. R1-02 — Projection observer lifecycle

**Disposition: implemented.** The observer is now attached for the **whole projection generation** rather than
detached for an authorized render window and re-attached on commit.

| Requirement | Where it is met |
|---|---|
| Active projection protected throughout candidate preparation | the observer on the projection in force is never suspended while a candidate is being prepared |
| Candidate observation established without an unobserved integrity-proof publication window | the candidate's observer is attached **before** publication, so the proof is never published against an unobserved DOM |
| Active snapshot, projection, observer and valid selection preserved on refusal | a refused replacement releases only candidate resources; the active generation keeps all four |
| Child-list, character-data and attribute changes observed | all three observer options are enabled |
| Pending records drained before coordinate-sensitive operations and at successful publication | `drainPendingRecords()` runs before coordinate work and at publication, and the drained records are cleared rather than suspended-then-ignored |
| Unexpected mutation is sticky generation invalidation | `mutationDetected` is sticky and generation-qualified; the proof is released and the generation refuses until re-projection |
| Records not enumerated or retained merely to establish that mutation occurred | the drain counts records into `drainRecords` and discards them; no record list is retained |
| Projection-root ownership validated against its expected host | an explicit host-relationship check, charged as one step; *a projection root moved into a different host is refused* is a new bridge case |
| Recovery from the accepted canonical snapshot, never mutated DOM | `session.recoverProjection()` re-renders from the accepted snapshot |

**Evidence.** The retitled case *the projection stays observed across an authorized render, with no unobserved
publication window* replaces the previous *the observer is detached for the authorized render window and re-attached
on commit*, and *a drained mutation record releases the generation proof* replaces the cached-proof wording.

**Consequence worth naming.** Because the whole-generation observer is drained **before** coordinate work, live DOM
tampering in the served page is now refused as **`projection-mutation-detected`** rather than
`run-text-content-diverged`: the observer wins the ordering. The deterministic text comparison still fires at candidate
preparation and is still proven in the bridge suite, so both mechanisms remain covered — only the code a *live* tamper
reports changed, and one inherited Playground case was re-authored accordingly (§11).

---

## 4. R1-03 — Canonical selection ownership

**Disposition: implemented.** At most **one** active canonical selection exists, qualified by the current snapshot and
projection generation.

A single `clearActiveSelection()` path in `browser/src/selection.ts` serves all five clearing conditions named by the
directive — native selection **absent**, **outside** the projection, **straddling** its boundary, **unmappable**, or
**invalidated** — and each is now a *clear*, not merely a *report*: the published outcome carries `available: false`
with `retained: false` and the selection generations move to −1. A refused navigation or document replacement retains
the previous selection only through `retainPreviousSelection()`, which requires the native representation and the
generation to still match. Same-snapshot recovery calls `requalifyForProjection()`, which asks the bridge whether the
previous **logical** selection still resolves; if it does not, the selection is cleared rather than carried over. No
obsolete-generation selection survives as active state.

**Evidence.** New cases *a refused navigation clears a selection whose native representation no longer matches* and
*a controlled recovery revalidates the selection instead of carrying it over*; three inherited groups in
`browser/tests/selection.test.ts` now assert clearing rather than preservation.

**Consequence worth naming.** Because an outside or straddling native selection **clears** the canonical selection, a
Playground `restore` issued after such a disturbance is refused with `playground.selectionStale` — which is the
directive's intent. Direction-preserving restoration is therefore demonstrated by re-expressing the native selection at
an **equivalent in-projection boundary** rather than by leaving a foreign selection in place (case 9, §11).

---

## 5. R1-04 — Selection event ownership and restoration

**Disposition: implemented.** One bounded, **content-compared** ownership token replaces any boolean guard.

The token carries the endpoints the controller wrote and the projection generation it wrote them against.
`onSelectionChange` classifies each event against it: a token belonging to a **superseded projection** is discarded
(which releases the DOM references it held) and the **current native selection is then evaluated**; a token that
**matches** the current native endpoints suppresses redundant reconciliation and is consumed, so a **duplicated or
coalesced** delivery of the same self-generated event is inert; a **mismatching** token is cleared **before** external
reconciliation proceeds. `setBaseAndExtent` is still used after both endpoints validate, and `removeAllRanges` is
**not** called unconditionally. When restoration fails or throws, the resulting native selection is read back before
anything is published: the previous selection is retained only while it is still valid, otherwise the controller
publishes **selection unavailable** with a typed diagnostic rather than a fabricated selection. Canonical affinities
survive equivalent restored selections.

**Evidence.** New cases *a mismatching token is cleared before the external selection is reconciled*, *a rejected
restoration keeps the previous selection only while it is still valid*, *a rejected restoration with nothing valid left
publishes selection unavailable*, and *duplicated and coalesced self events stay harmless*.

---

## 6. R1-05 — Affinity and keyboard behaviour

**Disposition: implemented.** Affinity is **positional only**.

`affinityFor()` resolves an interior position, a container start and an empty container to **downstream**, and a
nonempty container end to **upstream**. It is never derived from selection direction, and engine-produced and restored
affinities are preserved. Equivalent native representations resolve to one canonical position **and** one affinity.
`normalizePosition` is not used as a fallback, and no invalid position is silently relocated, clamped or normalized.

For a **noncollapsed** selection an unshifted arrow **collapses** rather than moving: Left collapses to the ordered
start, Right to the ordered end, and **no additional grapheme is moved** after the collapse. Shift+Left and Shift+Right
extend or reduce the **focus** endpoint through canonical engine navigation, keeping the anchor. Deferred navigation
(up/down, visual Home/End, bidirectional visual, platform word navigation) remains explicitly unsupported and is
refused by name with `playground.navigationUnsupported`. Keyboard interception is gated on **editor ownership**:
`onKeyDown` returns without intercepting unless `ownsCaret()` holds, so native browser behaviour outside the editor is
preserved.

The browser engine-capability declaration is reconciled to the APIs **actually used** — eight entry points:
`loadDocument`, `createSnapshot`, `registerRoot`, `disposeRoot`, `resolvePosition`, `moveCursor`, `createSelection` and
`collapseSelection`. `createPosition`, `normalizePosition` and `getSelectionRange` are removed from the declaration.

**Evidence.** New cases *equivalent native representations give one canonical position and affinity*, *Shift plus
ArrowRight moves the focus endpoint and keeps the anchor*, and *a key press is not intercepted while the caret belongs
to something else*; the collapse assertions in `browser/tests/selection.test.ts` and Playground case 8 now land on 4 / 1
rather than 5 / 2; the capability fixture in `browser/tests/limits.test.ts` and `browser/tests/session.test.ts` was
trimmed from 11 to the 8 entry points.

---

## 7. R1-06 — Empty paragraph usability, and TD-68

**Disposition: implemented. TD-68 is resolved.**

The renderer's own fixed stylesheet gains one presentation rule:

```
.we-caret{display:inline-block;width:.5em;height:1.2em;border-left:1px solid #000;vertical-align:text-bottom;cursor:text}
```

The affordance the renderer already emitted (`span`, tagged `we-caret` / `caret-affordance`) now **paints a box a real
user can aim at**. No authored placeholder text is introduced, canonical document content is unchanged, and the
coordinate mapping and node ledger are untouched — the rule is presentation-only, and the affordance carries no text
node. Resource accounting is unchanged.

**Evidence.** `browser/tests/renderer.test.ts` gains *the empty-block caret affordance is given a box a real user can
aim at*, which asserts the rule's presence **and** its content-free shape. Playground WP7 case 5 now measures the
affordance's `getBoundingClientRect()` as non-zero and places the caret with an **actual mouse click** rather than a
synthetic selection assignment. **L-P2c-05** is closed with it, and `WE-TECHNICAL-DEBT.md` §27 records the resolution.

---

## 8. Resource and retained-state accounting

The directive's reporting split is preserved, with the verification line now describing **preparation** work:

| Reported separately | Fields |
|---|---|
| Actual charged browser work | `steps` per conversion |
| Reserved work | worst-case reservation before the offset-map search, with the unused part returned |
| Delegated engine calls | `delegatedCalls` per conversion |
| Projection-integrity verification work | the nine `verification*` report fields |
| Retained selection-controller state | one canonical selection, one bounded token slot, one diagnostic, scalar counters |

**Per-operation cost does not grow with run length for a BMP-only run; no constant *total* complexity is claimed.** A conversion in an unchanged generation charges **17 steps** with
**1** delegated call for the 5-unit `HELLO` run: 1 provenance + 1 root attachment + 4 ancestor walk + 1 container lookup
+ 1 run lookup + 7 run integrity + 1 projected-root host relationship + 1 generation-proof reuse. The same **17 steps**
apply inside a 5 000-unit run, because the offset map holds **one** entry for a BMP-only run. The surrogate-pair case
moved 21 → **18** steps. Refusal at allowance 16 performs **0** delegated calls, and the CP0-A reservation case now
reports steps 18 against limit 20 with 23 counted, while the CP0-B relocation case reports steps 18 against limit 21 with
23 counted.

**The kinds of work stay distinct** (acceptance finding **F-P3-04**). *Generation-proof reuse* costs **1** step and no
canonical read while the generation is proved. *Offset-map search work* is a **binary search** over the surrogate-pair index
— **0** steps for a BMP-only run, whose two scales coincide and need no comparison, and otherwise **one step per
comparison**, so logarithmic in the surrogate-pair count. The ancestor walk inside the 17 steps grows with **DOM depth**,
not with text length. *Delegated engine work* is never a step and is reported as `delegatedCalls` — **1** per conversion
here. *Preparation verification* is a fourth line, charged against the projection allowances (§2). A total that mixes these
is a count, not a complexity claim.

**Retained verification state is bounded and generation-qualified**: one proof per generation plus the offset map the
bridge already builds. `attach()` starts a fresh record, so a session that re-projects repeatedly cannot accumulate a
history, and the token is a single slot rather than a history.

**No allowance was widened.** `maxConversionSteps` stays at 4 096 / 65 536 and `maxBridgeIndexEntries` at 20 000 /
100 000, and no second configurable allowance was introduced. Long runs became affordable because the whole-run
comparison **moved** to candidate preparation and is reused per operation — not because a ceiling moved.

---

## 9. Long-run interaction measurements

Measured as **counts, not timings**; no machine-dependent threshold is used as a correctness assertion, and no wall-clock
guarantee is claimed.

| Scenario | Measured |
|---|---|
| Served 5 000-unit generation, cold inspect | `steps: 34`, `delegatedCalls: 3`, `verificationPreparationRuns: 1`, `verificationPreparationTextUnits: 5 000`, `verificationPreparationStructuralChecks: 1`, `verificationProofReuses: 4`, `verificationTextComparisons: 0`, response 1 327 bytes |
| Same generation after a click plus five ArrowRight steps | `steps: 34`, `delegatedCalls: 3`, `verificationProofReuses: 16`, `navigations: 5`, response 1 334 bytes |
| Served 20 000-unit generation | `steps: 36`, `delegatedCalls: 4`, `verificationPreparationTextUnits: 20 000`, `verificationProofReuses: 8`, response 1 332 bytes |
| Bridge suite, two 6 000-unit runs alternating | `preparationRuns: 2`, `preparationTextUnits: 12 000`, `preparationStructuralChecks: 2`, `proofReuses: 16`, `textComparisons: 0` |

The point of the table is the **second row**: caret movement inside an unchanged long paragraph performs **no** text
comparison and **no** canonical read, because the whole-run comparison happened once at preparation. The step totals do
differ between the two served fixtures — 34 and 36 — because the charged inventory covers the projection's actual shape and
the operations each probe performs, **not** the length of the text being compared; the figures are reported as counts, and
no constant total complexity is claimed (acceptance finding **F-P3-04**, expanded in §8). Repeated full-text scanning per
caret movement is gone, which is what WP1's long-run limitation asked for.

---

## 10. Verification

| Layer | Result |
|---|---|
| TypeScript typecheck | clean |
| TypeScript unit tests | **2 605 tests across 109 files** (baseline 2 590 / 108; +5 bridge, +9 selection, +1 renderer) |
| Bridge suite | 99 → **104** tests |
| `browser/tests/selection.test.ts` | 37 → **46** tests |
| `browser/tests/renderer.test.ts` | 27 → **28** tests |
| `.NET` tests | **130** (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) |
| Pinned upstream fixtures | **53** (19 accept / 34 refuse), provenance re-verified |
| Engine Playwright tests | **4** |
| Live Blazor interoperability tests | **9** |
| Playground Playwright tests | **70** (50 inherited + 20 selection), 7 cases re-authored |
| Production isolation | passes against freshly built output |
| Canonical engine artifact | **389 556 bytes** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, byte-identical |

Published development artifacts, re-hashed after the final source state:

| Artifact | Bytes | SHA-256 |
|---|---|---|
| Shared browser module | 97 081 (from 93 188 at P.2c) | `b15320329f6d69872213935b9f6e102eb3ed1af066eb1035dda0e673e3bf42fb` |
| Playground module | 38 171 (from 37 837 at P.2c) | `79a64815f2f40b428ce44ac9e3bdd2adf16cc3feeb145eeec26c9195312ee70e` |
| Verification harness | 14 568 (unchanged) | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

Shared browser-module runtime identity and default-production isolation were re-checked rather than inherited: the
served Playground artifact contains **exactly one** `from "../browser/index.mjs"` import, carries **no** browser-layer
payload marker (no `class CoordinateBridge` or `SelectionOwner` text), and its session call sites are
`attachSelection`, `projectionVerification`, `selectionCapture`, `selectionNavigate`, `selectionRestore` and
`selectionSummary`. `selectionRequalify` is **not** a published call site, because R1-03's revalidation is internal to
`session.recoverProjection()`. `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and
`/js/engine-interop/verification.mjs` remain HTTP 404 in a default publication while `/js/engine/index.mjs` is served.

---

## 11. Changed inherited assertions

Every change below encodes behaviour the directive **explicitly supersedes**; each is annotated in place at the
assertion. No inherited refusal code, reason or bound was otherwise altered.

| File | Change | Reason |
|---|---|---|
| `browser/tests/bridge.test.ts` | Five accounting rows move from `steps: 21` to **17** (and 21 → **18** for the surrogate case), `delegatedCalls: 2` → **1**, refusal bound 22 → **23** | preparation-time reservation replaced the per-operation memo, so a conversion charges less and refuses later |
| `browser/tests/bridge.test.ts` | CP0-A reservation case: steps 18 / limit 20 / counted 23 / delegated 1 | same accounting shift; the reservation is now the preparation figure |
| `browser/tests/bridge.test.ts` | CP0-B relocation case: steps 18 / limit 21 / counted 23 | same accounting shift on the structural path |
| `browser/tests/bridge.test.ts` | Allowance-shape tests re-authored | the shape of what an allowance must accommodate changed with preparation charging |
| `browser/tests/bridge.test.ts` | Five cases retitled (memo → proof, cached → generation, detached-observer → observed-across-render, refusal → addressable) | the mechanisms they named no longer exist |
| `browser/tests/selection.test.ts` | Three groups now assert clearing (`available: false` **and** `retained: false`) | R1-03 makes absent/outside/straddling/unmappable/invalidated a **clear** |
| `browser/tests/selection.test.ts` | Affinity expectations follow the positional table | R1-05 forbids deriving affinity from direction |
| `browser/tests/selection.test.ts` | Collapse lands on **4** / **1** rather than 5 / 2 | R1-05 collapse without moving an additional grapheme |
| `browser/tests/limits.test.ts`, `browser/tests/session.test.ts` | Capability fixture trimmed from 11 to the **8** entry points actually called | R1-05's declaration reconciliation |
| `playground/tests/host.test.ts` | Five assertion groups follow the preparation-based verification inventory | the report fields describe preparation, not per-operation memo state |
| `e2e/playground/selection.spec.ts` case 5 | Real mouse click plus a non-zero affordance box | R1-06 makes the affordance hit-testable |
| `e2e/playground/selection.spec.ts` case 8 | Collapse expectation 5 → **4** | R1-05 collapse semantics |
| `e2e/playground/selection.spec.ts` case 9 | Rewritten as a backward drag inside one run, restored at an equivalent in-projection boundary | R1-03 clears a foreign/straddling selection, so direction preservation must be shown in-projection |
| `e2e/playground/selection.spec.ts` cases 16, 17 | Assert the preparation verification line | R1-01 moved the integrity work |
| `e2e/playground/selection.spec.ts` case 18 | The outside selection now **clears** the canonical selection | R1-03 clearing semantics; native behaviour outside the editor is still preserved |
| `e2e/playground/playground.spec.ts` same-length tampering case | Reports **`projection-mutation-detected`** instead of `run-text-content-diverged` | R1-02 drains the whole-generation observer before coordinate work |

---

## 12. Linux CI

Both R1 commits were pushed in one push, so **run 102 (`49076930643`)** on head **`4601aaee5d09382e33ffd944570c4385e7618b46`**
(this report's commit) is the single run that verifies the combined head, and the implementation commit
`5647f79a1497359371d324e7d4141e4cb2d2a831` has no run of its own — the same situation P.2c had with run 99. The run
concluded **success** on `ubuntu-24.04`, attempt 1, started 2026-12-13T06:29:59Z and completed 2026-12-13T06:35:00Z on
the workflow that verified every earlier P-arc checkpoint (`.github/workflows/we-m1-toolchain.yml`, "WE-M1 toolchain
verification"). The `engine` job is green through the strict TypeScript check, the engine build, upstream fixture
provenance, the Vitest unit run, the Playwright browser smoke tests and the live Blazor host interop test; the `host`
job is green through the dev-tooling build and publish, the .NET test run, the **Playground browser integration tests**
(06:33:03 → 06:34:53, about 1 min 50 s for the 70 specs) and the **default-production isolation** step.

This record is written by the **CI transcription commit** that follows the pushed head, because a commit cannot record
its own run; it amends this section, `milestones/WE-M1.4-P-VerificationPlan.md` §16.7 and the migration log entry. That
transcription head **`7ee59b4259e96de73aa94aefa77a4c3c30fdede8`** is itself verified by **run 103 (`49078987331`)**, which
concluded **success** on `ubuntu-24.04` attempt 1 completed 2026-12-13T06:58:48Z, so the pushed `master` tip is green.

The acceptance checkpoint adds a third confirmation. **Run 105 (`49079847505`)** on head
**`b2e1fb942173868792f3f7bfbf372c293416eb20`** — the transcription head that carries the P-arc CI clause in `ROADMAP.md` —
concluded **success** on `ubuntu-24.04` attempt 1, started 2026-12-13T07:03:53Z and completed 2026-12-13T07:08:53Z, with
the same two jobs green end to end. The architect **independently confirmed** that run, and that head is the one at which
**WE-M1.4-P.2c and WE-M1.4-P.2c-R1 are formally accepted** (§15).

The acceptance record itself is also green. **Run 106 (`49085682212`)** on head
**`04650e58ebdeea5d29bd60bdfb6685e3d0275ee0`** — the documentation-only acceptance commit — concluded **success** on
`ubuntu-24.04` attempt 1, started 2026-12-13T08:11:01Z and completed 2026-12-13T08:16:13Z, with the same two jobs green end
to end, which is the evidence that recording the acceptance changed nothing the pipeline verifies. The run for the commit that
adds this sentence is confirmed green out-of-band rather than transcribed as a further entry.

---

## 13. Limitations, decisions and unresolved questions

**Accepted decisions carried through the implementation:** the separate `playground.navigationUnsupported` diagnostic;
the existing `projectionStale` code with reason-level distinctions; the bounded scalar selection inspector; retention of
the low-level coordinate probe; deferral of renderer segmentation (**PA-01** stays declined); and the existing browser-local
interaction architecture.

**Deferred to P.3** by the directive, and unauthorized: formatting-toolbar selection preservation, actual text mutation,
clipboard operations and editing-specific selection restoration.

**Standing limitations.** **L-P2c-01** — navigation is logical, not visual; visual wrapping is not modelled. **L-P2c-03**
— the observer cannot see the projection root's own parent list, which is why R1-02 adds an explicit host-relationship
check rather than claiming the observer covers it. **L-P2c-06** — horizontal stage scrolling remains unimplemented; the
directive asks that these stay documented unless a minimal correction was necessary for the required verification, and
none was. **Resolved:** L-P2c-02 (long runs) and L-P2c-05 (the affordance painting no box).

**Unresolved questions for the review.** (1) Whether preparation-time whole-generation verification is the right place
for the integrity charge, and whether its separation from per-operation conversion work reads correctly in the published
report. (2) Whether the observer-attached-for-the-whole-generation model — and the resulting change in **which code** a
live tamper reports — is the right definition of authorized rendering. (3) Whether R1-03's **clearing** semantics is the
right published behaviour for Playground cases 9 and 18, or whether a re-expression attempt should precede the clear.
(4) Whether the positional affinity table is the right deterministic rule now that direction is excluded. (5) Whether
collapse-only arrow semantics on a noncollapsed selection matches user expectation, even though it is what the directive
requires. (6) Whether the 7 re-authored Playground cases and the re-measured bridge accounting rows are acceptable as
stated.

**The review has since answered all six in favour of what was delivered** — see §15. The list is retained as the agenda that
was put to the review, not as an open question.

---

## 15. Architectural acceptance (2026-12-15)

The architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, with **Linux CI run 105 (`49079847505`) independently confirmed successful**,
**all six corrections R1-01…R1-06 accepted**, **TD-68 resolved**, and **no additional P.2 correction milestone required** —
no `WE-M1.4-P.2c-R2` and no further CP0. The instruction is preserved verbatim at
`milestones/WE-M1.4-P.2c-R1-Acceptance.md`.

| Accepted item | Evidence in this report |
|---|---|
| R1-01 generation-wide projection integrity | §2 — preparation-time verification, 5 000- and 20 000-unit runs addressable inside unchanged allowances |
| R1-02 projection observer lifecycle | §3 — whole-generation attachment, candidate observed before publication, explicit host check |
| R1-03 canonical selection ownership | §4 — one selection, five clearing conditions, revalidation before restoration |
| R1-04 event ownership and restoration | §5 — one content-compared token, `setBaseAndExtent`, no unconditional `removeAllRanges` |
| R1-05 affinity and keyboard behaviour | §6 — positional affinity, collapse-only arrows, capability declaration reconciled to 8 entry points |
| R1-06 empty paragraph usability | §7 — **TD-68 resolved**, verified by a real mouse click in the served Playground |
| Verification baseline | §10 — 2 605 TypeScript tests across 109 files, 130 .NET tests, 53 fixtures, 4 + 9 + 70 browser tests |
| Linux CI | §12 — runs 102, 103 and 105 all green, run 105 on the acceptance head |

### 15.1 Findings carried into P.3 planning

The acceptance names four findings. They do **not** reopen P.2c: findings 3 and 4 are corrections of claims made in prose,
and are fixed in this report (§§2, 8, 9, 14) and in `milestones/WE-M1.4-P-VerificationPlan.md` §16.4; findings 1 and 2 are
behavioural refinements **deferred to P.3**, because changing keyboard interception or event cancellation now would alter
interaction behaviour that run 105 verified as accepted.

| # | Finding | Where it is now recorded | What P.3 must do with it |
|---|---|---|---|
| **F-P3-01** | Validate current **native** selection ownership before intercepting editing or navigation events; an existing canonical selection alone is insufficient. | InteractionContract §21; `WE-M1.4-P.2c-ImplementationPlan.md` §16 | `ownsCaret()` currently accepts a current-generation canonical selection **or** a wholly owned native selection. P.3 must require the native check before intercepting an editing key, since a retained canonical selection does not show where the browser's caret actually is. |
| **F-P3-02** | Reconcile deferred-navigation event cancellation with the approved interaction contract. | InteractionContract §§3.3, 21; ImplementationPlan §16 | §3.3 calls `Home` / `End` **supported** while P.2c-R1 refuses them by name (L-P2c-01); and Left / Right call `preventDefault()` **before** navigating, so a refused Left or Right still cancels the browser's own caret move although S-17 says a refused key's default behaviour is not suppressed. P.3 must state the cancellation policy per key group. |
| **F-P3-03** | Clarify preparation resource accounting to match the implementation. | §2 above | Preparation text comparison is charged against `maxProjectedTextCodeUnits` 1 000 000 / 4 000 000 and never against `maxConversionSteps`; offset-map construction is reserved against `maxBridgeIndexEntries` 20 000 / 100 000. |
| **F-P3-04** | Do not claim constant **total** navigation complexity; distinguish generation-proof reuse, offset-map search work and delegated engine work. | §8 and §9 above; VerificationPlan §16.4 | Proof reuse is 1 step and no canonical read; the offset-map conversion is a binary search — 0 steps for a BMP-only run, otherwise one step per comparison, logarithmic in surrogate-pair count; the ancestor walk grows with DOM depth; delegated engine calls are counted separately and are never steps. |

**No source file changed as a consequence of this acceptance.** The published identities in §10 remain valid: canonical engine
389 556 bytes, shared browser artifact 97 081 bytes, Playground artifact 38 171 bytes, verification harness 14 568 bytes.
**P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for implementation**, and P.3 implementation does not begin until its
detailed directive is issued.

---

## 14. Exit gate

1. **Deterministic text integrity** — established at CP0 and now generation-wide (R1-01), with the collision regression
   retained. ✔
2. **Structural relocation behaviour verified and corrected** — CP0-B cases plus the new projected-root host-relationship
   check. ✔
3. **Diagnostic and accounting documentation reconciled** — §8 and §11, with the verification line reported separately. ✔
4. **R1-01…R1-06 addressed** — §2…§7. ✔
5. **Long-run interaction limitation resolved practically** — §9: no per-operation text comparison, whole-run comparison once
   per generation, no allowance widened, and the work kinds distinguished per acceptance finding F-P3-04. ✔
6. **Inherited and new verification passes locally** — §10. ✔
7. **Canonical engine unchanged** — 389 556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. ✔
8. **Development tooling isolated from default production publication** — §10. ✔
9. **Implementation and documentation committed and pushed** — implementation `5647f79a1497359371d324e7d4141e4cb2d2a831`,
   this report's commit `4601aaee5d09382e33ffd944570c4385e7618b46` follows, green on Linux CI run 102, with the accepted
   head green on run 105. ✔

**WE-M1.4-P.2c-R1 was submitted for architectural review and has since been formally accepted** — see §15. **P.3 is not
started.**
