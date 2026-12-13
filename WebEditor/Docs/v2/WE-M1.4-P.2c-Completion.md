# WE-M1.4-P.2c — Completion report

**Milestone:** WE-M1.4-P.2c — Native selection and caret navigation
**Revision:** 1.0
**Date:** 2026-12-12
**Directive:** WE-M1.4-P.2c — Native Selection and Caret Navigation, Revision 1.0, dated 2026-12-11
**Authorization:** architect implementation authorization dated 2026-12-12, issued at acceptance head
`ad80cd60afcd3205633e3c744e443023b20a5c88`, with mandatory amendments **A01–A06**
**Repository baseline:** `ad80cd60afcd3205633e3c744e443023b20a5c88`
**Implementation commit:** `af23a422b2f6ed87f09a6f42302ed63c535afbf6`
**Documentation commit:** this report's commit, which follows the implementation commit on `master`
**Pinned upstream:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`
**Canonical engine artifact:** unchanged — 389 556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`
**Status:** **formally accepted.** WE-M1.4-P.2c is accepted at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, together with WE-M1.4-P.2c-R1, whose six corrections are all accepted and which
supersedes parts of what this report first delivered. Linux CI run 105 (`49079847505`) on that head is independently
confirmed successful. The wording below was written while P.2c was still *submitted for architectural review* and is kept
as the record of that moment; **no additional P.2 correction milestone is required**, and the acceptance instruction is
preserved at `milestones/WE-M1.4-P.2c-R1-Acceptance.md`. **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for
implementation**, and P.2c did not continue automatically into P.3.

---

## 1. What this checkpoint is, and what it is not

The architect formally accepted **WE-M1.4-P.2b**, **WE-M1.4-P.2b-R1** and **WE-M1.4-P.2c-CP0** at
`ad80cd60afcd3205633e3c744e443023b20a5c88`, together with the Playground command-ordering correction and the Linux
CI verification. That acceptance **closes the conditional P.2b acceptance** the CP0 directive had deliberately left
open, and it authorizes the P.2c implementation with mandatory amendments **A01–A06** and **no additional CP0 or
P.2b-R2 milestone**.

This checkpoint delivers **WP0** (recording that acceptance and reconciling the implementation plan with A01–A06) and
**WP1–WP7**. It is the first checkpoint in the WE-M1.4-P arc that makes browser **interaction** real, and it stays
strictly read-only with respect to the document:

| Excluded | Status |
|---|---|
| contenteditable editing activation | **not implemented** — the stage never becomes editable |
| `insertText`, `deleteSelection`, `replaceSelection` dispatch | **not implemented** — no key or pointer path dispatches a document mutation command |
| paragraph split or merge interaction | not implemented |
| formatting commands, clipboard mutation, IME editing | not implemented |
| history, undo/redo | not implemented (AD-P07) |
| canonical engine changes | **none** — the artifact is byte-identical |
| DJSON or DocumentPlatform changes | none |
| production-facing editor integration | none — everything added is dev-tooling-only |

---

## 2. WP0 — acceptance and reconciliation with A01–A06

Recorded in `WE-M1.4-P.2c-ImplementationPlan.md` **§14** (plan revision **1.0 → 1.1**).

**Provenance, stated plainly:** the architect's review text is **not stored in this repository**, so the amendments'
verbatim wording is not available here. The plan proposed exactly six decisions (**PR-01…PR-06**) and the acceptance
names exactly six mandatory amendments, so §14 records the mapping **A01↔PR-01 … A06↔PR-06 as inferred**, never as
quoted, and states what the implementation actually did for each so the review can judge the substance:

| A0n | Inferred content | Implemented as |
|---|---|---|
| A01 | engine capability proofs at the browser boundary | `browser/src/engine.ts` declares **eleven** published entry points; `isEngineModule()` proves all eleven; `missingEngineCapability()` / `engineCapabilityFault()` name the missing one. Engine artifact unchanged. |
| A02 | observer detached for the authorized render window | `suspendProjectionObserver()` at both session render sites, re-attached after the replacement index; observer widened to `attributes: true` |
| A03 | content-compared single-slot `selectionchange` ownership token | implemented; `releaseForProjection()` deliberately **keeps** the token so a delayed self-event after a rebuild classifies as `staleSelfEvents` |
| A04 | restoration through `setBaseAndExtent` after full validation | implemented; both endpoints mapped and validated before any native write |
| A05 | the §3.4 affinity policy is normative and becomes **B-19** | implemented in `affinityFor()`; promoted to **normative B-19** in InteractionContract §19 |
| A06 | the single-slot generation-qualified run-verification memo is the accepted long-run mechanism | implemented in `verifyText`; single slot retained |

**Open questions resolved by the implementation** (all re-submitted for the P.2c review as decisions):

| # | Resolution |
|---|---|
| Q-P2c-01 | **Declined** — one `projectionStale` code, distinguished at the reason level. The accepted refusal vocabulary is unchanged. |
| Q-P2c-02 | **Single slot** retained; the long-run measurement is the evidence that one slot suffices for realistic caret traffic. |
| Q-P2c-03 | **Both** — the drain charge stays folded into the single conversion total, *and* verification gets its own reported line (`drainRecords`, `textComparisons`, `memoHits`, `memoMisses`, observer attachment, sticky flag). |
| Q-P2c-04 | **PA-01 declined for P.2c** — no renderer change, no projection-shape change. |
| Q-P2c-05 | **Distinct `playground.navigationUnsupported` code** — deferred navigation is a different condition from an unmappable coordinate. |

---

## 3. WP1 — projection-integrity lifecycle

| Mechanism | Implementation |
|---|---|
| Generation-scoped validity | every coordinate result is qualified by the owned snapshot generation and the current projection generation |
| Synchronous draining | `MutationObserver` records are drained with `takeRecords()` at the start of coordinate-sensitive operations and before each success return — never relying on asynchronous callback delivery |
| Authorized rendering vs unexpected change | the observer is **suspended** for the whole replacement-render window at both session render sites and re-attached after the replacement index is built |
| Conservative invalidation | a non-empty drain charges one step per record, sets a **sticky, generation-qualified** mutation flag and clears the verification memo |
| No import of mutated DOM | recovery rebuilds the projection from the **accepted canonical document**; the tampered text is gone afterwards (measured in the served page) |
| Resource release | observer and generation-scoped state are released on replacement and on disposal |

**The one design decision that testing forced.** Draining *and reporting* at the start of an operation **preempted**
the narrower inherited structural diagnostics: 17 accepted bridge cases changed their code or reason. The accepted
shape is therefore:

* `noteStructuralMutations(work)` **notes** — charges, sets the sticky flag, clears the memo — and returns a refusal
  only when the drain itself cannot be reserved, in which case the operation is refused as budget exhaustion before
  any comparison runs.
* The accepted end-of-operation `verifyStructuralMutations` still **reports** the verdict with the specific integrity
  reason. Every inherited refusal code, reason and bound in the bridge suite still passes unchanged.

**Long-run answer.** A single-slot, generation-qualified memo keyed by run identity plus inline index, invalidated by a
non-empty drain, an index replacement or disposal. A hit costs one charged step and no delegated call; a miss costs the
O(run) deterministic comparison plus one delegated canonical read. Repeated caret movement in an unchanged projection
therefore pays no repeated whole-text scan, and `maxConversionSteps` was **not** raised.

---

## 4. WP2–WP5 — the selection controller

`browser/src/selection.ts` (835 lines) is the browser-session selection controller.

| Requirement | Where it is met |
|---|---|
| Anchor, focus, direction, logical collapsed state, endpoint affinity, snapshot ownership, projection generation | `CanonicalSelection` plus the generations recorded at capture time |
| No competing document or selection-coordinate model | the controller holds engine `DocumentPosition` values only; DOM endpoints exist only transiently inside a capture |
| A selection may be unavailable; never fabricate a caret | `authority()` returns null before a projection exists; a browser reporting no endpoints publishes nothing and retains the previous selection |
| Never retain a selection from a superseded snapshot or projection | `playground.selectionStale`, with the selection dropped |
| Lifecycle: initialization / successful replacement / refused replacement / same-snapshot refresh / disposal | `attach()`, `release()`, `releaseForProjection()`, `dispose()` |
| Validate both endpoints before publishing; no partial selection | `captureOnce()` resolves anchor and focus, then calls `createSelection`; any failure publishes nothing |
| No silent clamping, normalization or relocation | refusals carry the endpoint and the operation that failed |
| Deterministic affinity at ambiguous native boundaries | **B-19**: intent, then legality at a container edge, otherwise refusal |
| Selections outside the editor are not editor-owned; native behaviour preserved | `playground.outsideProjection`, and nothing outside the projection is touched |
| Restoration preserves direction; equivalent DOM representations acceptable | `setBaseAndExtent` after full validation; no node-identity assertion anywhere |
| `selectionchange` ownership; a boolean guard is insufficient | content-compared single-slot token; `selfEvents` / `staleSelfEvents` / `externalEvents` classification |
| Delayed self-events do not recurse | a generation mismatch classifies `staleSelfEvents` and clears the token; measured in the served page |
| Navigation through published engine capabilities | `moveCursor`, `createPosition`, `createSelection`, `collapseSelection`, `getSelectionRange`, `normalizePosition` |
| Deterministic collapse of a noncollapsed selection | collapse to `ordered-end` (forward) or `ordered-start` (backward), then move one grapheme |
| No second Unicode segmentation algorithm | grapheme safety is the engine's `Intl.Segmenter`, reached only through `moveCursor` |
| No visual-line approximation from logical offsets | refused by name with `playground.navigationUnsupported` |
| No document mutation command dispatched | only Left/Right call `preventDefault`; no command is issued |

**Navigation support matrix as implemented.** Left, Right, Shift+Left, Shift+Right: **supported**, including across
adjacent runs and across supported flow-container boundaries the engine authorizes. Every other navigation key:
**refused** with `playground.navigationUnsupported` and a reason naming the key and the missing engine capability.

---

## 5. WP6 — the selection inspector

The existing low-level coordinate probe is retained unchanged. The Playground gains a bounded **selection inspector**
(`playground/src/host.ts`, the `selection` command in `playground/src/index.ts`, and the button/control/wrapper in
`Components/PlaygroundPanel.razor`) reporting:

availability · retained flag · snapshot and projection generations · selection generations (−1 when none) · anchor and
focus container paths and offsets · endpoint affinities · direction · logical collapsed state · capture and restoration
status · refusal code, reason, endpoint and operation · `boundScale`, `limit`, `counted`, `lowerBound`, `upperBound` ·
charged steps and delegated calls · the eleven controller counters (`eventsSeen`, `selfEvents`, `staleSelfEvents`,
`externalEvents`, `captures`, `captureRefusals`, `restores`, `restoreRefusals`, `navigations`, `navigationRefusals`,
`recoveries`) · the verification line (`drainRecords`, `textComparisons`, `memoHits`, `memoMisses`, observer attachment,
sticky mutation flag) · `responseBytes`.

The vocabulary is the bridge's, reused rather than duplicated, and selection-specific diagnostics add the endpoint and
operation that failed. **No DOM node, snapshot, internal index or engine handle crosses Blazor interop** — the report is
scalars only — and there is no unbounded event or selection history.

**A defect the inspector tests caught.** A successful operation initially reported its **reservation** rather than the
work it **performed**, which would have made the accounting line unreadable. Fixed in `selection.ts`; the WP6 unit
tests pin the corrected behaviour.

---

## 6. WP7 — real-browser verification

`e2e/playground/selection.spec.ts` (991 lines, 20 tests) runs against the **served, fingerprinted** Playground with
real mouse and keyboard input. The inherited 50 specs are untouched in their own file; the new file is discovered by
the same `playwright.playground.config.ts`.

All 20 required cases pass: click and caret placement · forward and backward drag · selection across formatted runs ·
supported cross-container selection · empty-paragraph caret · supplementary characters, combining marks and emoji ZWJ
sequences · refusal of invalid grapheme-interior coordinates · left/right navigation and Shift extension · restoration
preserving direction · equivalent DOM boundary representations · stale snapshot and projection-generation refusal ·
refused replacement preserving the current selection · successful replacement releasing obsolete state · unexpected DOM
mutation and controlled recovery · delayed self-generated `selectionchange` events · long text-run behaviour ·
repeated interaction without retained-state accumulation · selection outside the editor · disposal and listener cleanup ·
canonical byte stability throughout.

**Expected canonical coordinates are independently authored** in the spec; round-trip agreement is supplementary only.

**Four measured browser facts that shaped the suite** (recorded here because they are the reason the tests look the way
they do, and any future reader would otherwise "simplify" them into failure):

1. A real mouse click on a page command **button moves Chromium's caret into that button** and fires `selectionchange`,
   which the controller honestly refuses as `playground.outsideProjection`. That is WP7 case 18's required behaviour, so
   it is preserved rather than worked around: command buttons are clicked **programmatically**, and case 18 alone still
   uses a real click because that click is its subject.
2. Playwright's `fill()` **focuses** the control, which moves the caret the same way. The Playground's document and
   selection controls are therefore driven by assigning `.value` directly — the browser layer reads both directly, and
   the Razor deliberately has no `@bind` on either.
3. **A second drag that begins where the previous drag ended does not re-anchor Chrome's selection at all** — no
   `selectionchange` fires. A real click at the start offset first, then the drag, is the reliable sequence.
4. The controlled projection recovery after a DOM tamper **completes before the next evaluation returns**, so case 14
   observes the completed recovery (text reverted, generations advanced) rather than the tampered state.

---

## 7. Resource and performance accounting

Reported separately, never merged:

| Line | Value |
|---|---|
| Actual charged browser work | `steps` — the work an operation **performed** |
| Reserved work | `counted` — performed work plus the reservation that was refused |
| Delegated engine calls | `delegatedCalls` — `resolvePosition`, `inlineContentOf`, and the navigation/selection entry points |
| Projection-integrity verification work | `drainRecords`, `textComparisons`, `memoHits`, `memoMisses` |
| Retained selection-controller state | a fixed inventory: one canonical selection, one ownership token, one run-verification memo, one observer, one sticky flag, one `selectionchange` listener, one `keydown` listener |

No second configurable conversion allowance was introduced, and no existing allowance was widened. **No wall-clock
guarantee is claimed and no machine-dependent timing threshold is used as a correctness assertion.**

Representative counts (served Chrome, 2 000-unit run): first conversion in a generation **2 032 steps / 4 delegated
calls / 1 comparison / 1 miss / 1 hit**; warm conversion **32 steps / 3 delegated calls**; after five further arrow keys
still exactly **1** comparison and **1** miss with memo hits above 3 and per-operation steps below 100; a 5 000-unit run
refused at `limit: 4 096` with `counted` above 4 096, coordinate-locally.

---

## 8. Verification

| Layer | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | **2 590 tests across 109 files**, all passing |
| `npm run fixtures:verify` | 53 fixtures — 19 accept, 34 refuse — provenance verified |
| `npm run build` | engine published at **389 556 bytes** |
| `npm run test:e2e` | **4 passed** |
| `npm run test:blazor` | **9 passed** |
| `npm run test:playground` | **70 passed** — 50 inherited + 20 new |
| `npm run test:production-isolation` | ok — browser, Playground and engine-interop verification modules not published |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed, 0 failed** |

Inherited baseline preserved and grown additively: 2 521 → **2 590** TypeScript tests (108 → **109** files); 130 .NET
tests; 53 pinned fixtures; 64 canonical byte-stability; 68 revision-family protection; 77 multi-command R1 and closure;
24 CP0-A counting-boundary; 4 engine Playwright; 9 live Blazor interop; 50 → **70** Playground Playwright.

**Every changed inherited assertion, with its reason:**

| # | Assertion | Change | Reason |
|---|---|---|---|
| 1 | `browser/tests/bridge.test.ts` budget-refusal step count | `steps: 21` → `steps: 17` at `limit: 21`, `counted: 22` unchanged | WP1 charges the drain's pending records once at the start of the operation instead of re-walking them. The refusal, code, reason and bound are identical. |
| 2 | `WebEditor.Tests/PlaygroundTests.cs` `FixedCommandNames` | 9 → **10** names; the button-count assertion is `FixedCommandNames.Length` and moves with it | WP6 adds the Playground selection-inspector button. Additive assertions pin the new control's `id`, `type` and `data-role`. |

**Artifact identities.** Engine **389 556 bytes** `ab2cf4e5…` **unchanged**; browser **93 188 bytes**
`6147786c5767febb0b8ec63d569dd3ea901eb947242bfaf0d4b5d7f3239bca98` (from 73 959 at CP0); Playground **37 837 bytes**
`62125cab6bb7f186c075d47818f1d19f579ccfc55cfc4fc6c079eb3e6fc08ba4` (from 31 338); harness 14 568 bytes unchanged. The
Playground artifact still contains **exactly one** `from "../browser/index.mjs"` import and no browser payload marker, so
the browser layer is imported and not embedded — the shared browser-module runtime identity holds.

---

## 9. Linux CI

A commit cannot record its own run. The implementation and documentation commits are pushed together, so the **first
run on the pushed head verifies the combined head**, and a later CI transcription commit records it — the same pattern
used at WE-M1.4-P.2b-R1 and at CP0.

| Run | Head | Outcome |
|---|---|---|
| 97 (`48965473779`) | `3bbeae8e957f63cb021f6ae8b4af951324cf0323` | **success** — the accepted CP0 baseline this checkpoint starts from |
| 98 (`48966555630`) | `ad80cd60afcd3205633e3c744e443023b20a5c88` | **success** — the acceptance head |
| **99 (`49046460059`)** | `9db9ed5c5bb0dd369431cbab0ca6c4037224d7f8` | **success** — attempt 1 on `ubuntu-24.04`, completed 2026-12-13T00:41:02Z |
| **100 (`49049762465`)** | `075c9a7efa4365963e00d503962cba01e951be74` | **success** — the CI transcription head, completed 2026-12-13T01:17:15Z, so the pushed `master` tip is green |

Both P.2c commits were pushed in one push, so **run 99 is the single run that verifies the combined head** and the
implementation commit `af23a422b2f6ed87f09a6f42302ed63c535afbf6` has no run of its own — the same situation CP0 had with
run 96. Run 99's `engine` job is green through the strict type check, the engine build, fixture provenance, the Vitest
unit run, the Playwright browser smoke tests and the live Blazor host interop test; its `host` job is green through the
dev-tooling build and publish, the .NET test run, the **Playground browser integration tests** (the step that failed in
run 96, 1 min 49 s for the 70 specs) and the **default-production isolation** step. This section is written by the CI
transcription commit that follows the pushed head, because a commit cannot record its own run.

---

## 10. Limitations, decisions and unresolved questions

**Limitations.**

| # | Limitation |
|---|---|
| L-P2c-01 | Navigation is logical (story order). Up/Down, visual Home/End, bidirectional-visual and platform word navigation are refused, so a caret may move to a visually unexpected place at a line break. |
| L-P2c-02 | A run longer than the per-conversion allowance refuses its own coordinates even with the memo warm, because the allowance is charged per conversion. The rest of the document stays addressable. |
| L-P2c-03 | The observer does not see changes to the projection root's own parent list; that case stays covered by the accepted attachment and ownership checks. |
| L-P2c-04 | `selectionchange` is a document-level event; classification depends on the native endpoints being readable at handler time. An empty selection at handler time classifies as external with no endpoints and publishes nothing. |
| L-P2c-05 | *New.* The empty paragraph's caret affordance paints no box in the served page, so a real user click cannot place a caret there. Recorded as **TD-68**. |
| L-P2c-06 | *New.* The Playground stage scrolls horizontally, so offsets far into a very long run are outside the viewport and cannot be clicked. |
| — | The inspector report describes the **most recent** controller operation; per-generation verification work must be read from the cumulative counters. |

**Decisions taken by this implementation** (submitted for review, not assumed): the drain notes rather than reports;
a single-slot memo; one `projectionStale` code with reason-level distinction; a distinct `navigationUnsupported` code;
`releaseForProjection()` keeping the ownership token; PA-01 declined; programmatic command-button clicks in the browser
suite with one deliberate exception that is itself under test.

**Unresolved questions for the P.2c review.** Is B-19 the right deterministic affinity rule at ambiguous native
boundaries? Should the memo ever be two-slot? Is "most recent operation" the right published inspector semantics, or
should the report carry the operation it describes more explicitly? Is declining PA-01 final, or should a rendering-coverage
checkpoint revisit long-run segmentation? Is TD-68's fix a rendering change that belongs to a future authorized
Playground checkpoint rather than to P.2c?

**The review has since accepted P.2c and its R1 correction** — see `WE-M1.4-P.2c-R1-Completion.md` §15 and
`milestones/WE-M1.4-P.2c-R1-Acceptance.md`. Two of the questions above were settled by the authoritative R1 directive rather
than by this checkpoint: the memo question (R1-01 replaced the single-slot memo with a generation-wide proof) and TD-68
(R1-06 resolved it inside P.2c's scope). The rest were decided as delivered.

---

## 11. Exit gate

| # | Gate | Status |
|---|---|---|
| 1 | Deterministic text integrity established | **yes** — CP0, unchanged by P.2c |
| 2 | Relevant structural relocation behaviour verified and corrected | **yes** — CP0, extended by WP1's authorized-render-window suspension |
| 3 | Diagnostic and accounting documentation reconciled | **yes** — CP0, extended by the performed-versus-reserved correction in §5 |
| 4 | P.2c implementation addresses WP1–WP7 | **yes** — §§3–7 above; WP0 in §2 |
| 5 | Long-run interaction limitation has a practical resolution | **yes** — generation-scoped memo, measured; `maxConversionSteps` not raised; L-P2c-02 recorded honestly |
| 6 | All inherited and new verification passes locally and on Linux CI | **yes** — locally (§8) and on Linux CI **run 99 (`49046460059`)** on the pushed head `9db9ed5c5bb0dd369431cbab0ca6c4037224d7f8`, both jobs green (§9) |
| 7 | Canonical engine unchanged | **yes** — 389 556 bytes, SHA-256 `ab2cf4e5…` |
| 8 | Development tooling isolated from default production publication | **yes** — isolation check re-run, not inherited |
| 9 | Implementation and documentation committed and pushed | implementation `af23a422b2f6ed87f09a6f42302ed63c535afbf6`, documentation commit follows it |

**WE-M1.4-P.2c was submitted for architectural review and has since been formally accepted**, together with WE-M1.4-P.2c-R1,
at head `b2e1fb942173868792f3f7bfbf372c293416eb20` with Linux CI run 105 (`49079847505`) confirmed successful — see
`WE-M1.4-P.2c-R1-Completion.md` §15. **P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized**, and the P.3 editing-integration
implementation is **not** started.
