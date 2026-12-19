# WE-M1.4-P.4.2a — Keyboard and Visual-Line Navigation: completion record

**Status:** **implemented, verified and formally accepted.** The authorized navigation capabilities are delivered in the shared
browser editing layer, the canonical engine is byte-identical to the accepted baseline, navigation is provably independent of
canonical document mutation, resource use is explicitly bounded, and the complete inherited regression baseline is
satisfied. The Project Lead formally accepted this milestone together with its `WE-M1.4-P.4.2a-R1` corrective delivery
on 2026-12-18 (see `milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`). **Product-owner usability verification of the wider
P.4.2a capability set remains a separate gate and is pending; the Priority 1 scenario itself was manually verified by
the product owner on 2026-12-16.**
**Date:** 2026-12-16
**Revision:** 1.3 (1.0 is the delivery record; **1.1 records the corrected head's green Linux CI run 134**; **1.2 records run 135, green on the CI-evidence head**, following the P.4.1 and R1 precedent of appending CI evidence to the same record rather than transcribing a further one; **1.3 records the Project Lead's formal acceptance of the milestone and its R1 corrective delivery**)
**Directive:** `milestones/WE-M1.4-P.4.2a-Directive.md`, revision 1.0, preserved verbatim by this milestone.
**Contract:** `milestones/WE-M1.4-P.4.2a-NavigationContract.md` revision 1.0, with the normative amendments recorded in
`milestones/WE-M1.4-P-InteractionContract.md` §27.

## 1. Commit identities

| Role | Commit | Note |
|---|---|---|
| Baseline | `b826eece79c3aa3322621d829f81be60536d7e1d` | The accepted P.3 / P.4.1-R1 closure head named by the directive; Linux CI run **132 (`49691327745`)** successful |
| Implementation head | `6a50bac77980da0681b99783eaf15a6ac571b5c5` | Source, tests, the preserved directive, the navigation contract and the register reconciliations; Linux CI run **133 (`49850545023`)** concluded **failure** on a test fixture guard, analysed in §21 |
| Corrected and documentation head | `2b6de942f2c5dcc3ed3c140cabfa14065bb72476` | Lengthens the CJK soft-wrap fixture, carries this completion record and the migration-log entry, and corrects the record dates from 2026-12-19 to the actual delivery date 2026-12-16; Linux CI run **134 (`49863446507`)** **successful** |
| CI-evidence head | `5244b251d00bf3aa123f07d16af824ecdce2c15e` | Documentation-only: records run 134's step evidence; Linux CI run **135 (`49870666720`)** is **successful** on it |

No file outside `WebEditor/EditorEngine/**` and `WebEditor/Docs/v2/**` changed. `WebEditor/wwwroot/**` is git-ignored;
the served artifacts are published by `npm run publish:playground` and their identities are recorded in §14.

## 2. Product-owner feedback register

| Report | Disposition |
|---|---|
| "Up and Down arrow keys do not move the caret" | **Resolved.** Up/Down are authorized navigation intents resolved against rendered geometry, with a preferred horizontal caret position carried across a vertical sequence. Covered by real-browser cases 1, 2, 3, 5 and 9 and by the manual sample in §16 |
| Home/End should follow the rendered line, not the paragraph | **Resolved** by the same mechanism (cases 17, 18, 21, 22). The P.3 §22.3 rows that deferred Home/End are amended in InteractionContract §27.3 |
| Word and document-boundary navigation were expected alongside it | **Resolved** — Ctrl+Left/Right and Ctrl+Home/End with their Shift forms (cases 23–30) |
| Korean text entry | **Out of scope here**, unchanged: P.4.2b. Korean text is *navigable* in this milestone through the prepared sample (case 26 and §16 step 6), which is what the directive requires |

## 3. WP0 — source investigation, browser API evaluation and the navigation contract

The accepted P.3 interaction contract, the session keyboard dispatcher, the selection controller, the DOM coordinate
bridge, the projection integrity and generation checks, the existing logical Left/Right navigation, the native selection
restoration and scrolling path, and the canonical engine's published cursor and selection APIs were all read before any
code was written. The v1 prototype's keyboard handling was consulted only to confirm that it derives navigation from
its own document model and therefore offers nothing transferable to a canonical-authority architecture.

The selected approach and its browser compatibility assumptions are recorded normatively in
`WE-M1.4-P.4.2a-NavigationContract.md` §3. In summary:

| API | Disposition | Reason |
|---|---|---|
| `Range.getClientRects()` on projected text | **primary** | the only mechanism both engines support uniformly for text-run geometry; measured per candidate rather than per character |
| hit-testing a horizontal aim against measured line boxes | **primary** | turns an aim into a candidate caret without assuming a fixed character width |
| `caretRangeFromPoint` / `caretPositionFromPoint` | **used where present, never trusted** | Chromium and Firefox disagree about what a collapsed caret at a soft wrap *is*; every result is re-resolved through the coordinate bridge and refused if the engine rejects it |
| `Selection.modify('move')` and the native selection navigation facilities | **rejected** | they would make the browser an independent editing authority and bypass canonical validation, which directive §2.1 forbids |
| `Intl.Segmenter` with word granularity | **primary for word navigation** | feature-detected; absent → `navigationCapabilityUnavailable`, with no ASCII-only substitute authorized |

Two measured cross-engine differences drove the design and are recorded in the contract: Firefox attributes a collapsed
caret at a wrapped text offset to the line **above** the wrap while Chromium returns two client rectangles for the same
caret, and Firefox anchors a caret at the end of a text node on the parent block element, whose rectangle spans the whole
block (44.8 px against a 21 px line). This is why the layer keeps its own **caret-line record**, stored relative to the
projected block's own client rectangle rather than to the viewport — keyboard navigation scrolls roughly 24 px between
presses, so a viewport-relative record names the wrong line after a scroll.

No change to the canonical engine and no weakening of an accepted P.3 contract was required, so no architectural guidance
was requested.

## 4. WP1 — keyboard intent classification

`browser/src/intents.ts` gains `navigationGestureOf(key, control)`, consulted by the existing keydown dispatcher. The
matrix is asserted by the unit cases "every authorized key combination names exactly one navigation gesture", "the keydown
handler and the navigation probe answer from one table" and "keys outside the navigation family are not navigation
intents".

| Input | Gesture | Disposition |
|---|---|---|
| Left / Right | existing logical grapheme movement | unchanged from P.3, including its documented limitations |
| Shift + Left / Right | existing logical selection extension | unchanged |
| Up / Down | `lineBackward` / `lineForward` | authorized |
| Shift + Up / Down | same gesture | authorized, extends the focus |
| Home / End | `lineStart` / `lineEnd` | authorized (visual line, not paragraph) |
| Shift + Home / End | same | authorized |
| Ctrl + Left / Right | `wordBackward` / `wordForward` | authorized |
| Shift + Ctrl + Left / Right | same | authorized |
| Ctrl + Home / End | `documentStart` / `documentEnd` | authorized |
| Shift + Ctrl + Home / End | same | authorized |
| Ctrl + Up / Down, PageUp / PageDown | `pageNavigation` | **refused by name** — page navigation is not authorized (directive §17) |
| Ctrl + Z / Y | `history` | unchanged — still refused, still named |
| Ctrl + Backspace / Delete | editing | unchanged — still refused under AD-P05 |
| Alt + anything | none | refused as composition-adjacent, preserving the P.3 IME-adjacent posture |

`ctrlKey` and `metaKey` are classified as **one platform-modifier class**, so a macOS Cmd combination produces the same
gesture; **no macOS support is claimed**, because no macOS environment was executed (directive §4). `Shift` never changes
the gesture — it only selects whether the focus moves alone or the anchor is held.

Ownership preconditions are unchanged and run **before** any intent is handled, in this order: active session and
projection; event ownership and relevant focus; current projection integrity; both native selection endpoints obtained
and validated; snapshot and projection generations verified; authoritative canonical selection established. Foreign
events are untouched — real-browser case 31 and unit cases "a caret outside the editor is left untouched" and "a navigation
key outside the editing context is left to the browser untouched" prove it. An owned intent that this layer refuses is
**still consumed**, so it cannot fall through to uncontrolled native navigation: the synthetic-host cases assert
`dispatchEvent(...) === false` for a refused `ArrowUp`.

## 5. WP2 — visual geometry and line resolution

`browser/src/navigation.ts` measures geometry only from the **current valid projection**, and only around the caret:

- `caretBox` / `caretBoxFor` obtain the caret's rectangle from the projected node the caret is actually in, distinguishing
  viewport-relative from document-relative coordinates and keeping subpixel values rather than rounding them.
- `lineBoxesOf` enumerates the rendered line boxes of the block containing the caret, **cached per projected block and
  qualified by the snapshot and projection generations**, so a block is measured once per layout rather than once per
  keypress. A layout change or a projection replacement invalidates it (unit case "the visual-line cache absorbs the
  per-block line enumeration, and a layout change invalidates it").
- `hitTest` and `caretAtPoint` turn a horizontal aim into a candidate DOM position, and **every** candidate is handed to
  the existing coordinate bridge, which converts UTF-16 offsets and asks the engine whether the result is a legal caret.
  A result outside the active projection, inside an unsupported placeholder or at an invalid canonical boundary is
  **not accepted**.
- Nothing assumes one text node per visual line, a fixed character width, a shared baseline or height, or authored text
  length as a proxy for geometry. Wrapped text, several formatted runs on one line, explicit line breaks, empty
  paragraphs, ordinary paragraph boundaries, inline atomic elements and scrolled positions are each covered by a case.

Where a visual line contains no eligible caret destination the result is a typed refusal (`navigationLineUnavailable`)
or the documented structural policy — never a jump to an unrelated location.

## 6. WP3 — vertical navigation and the preferred-position lifecycle

`moveVertically` establishes the preferred horizontal position from the current validated caret geometry, finds the
previous or next eligible visual line through `adjacentFlowBlock`, and picks the valid caret nearest that aim from a
candidate set of the aim itself, the line's left edge, the line's right edge and aim ± 2 px. The preferred position is
**not** replaced by a shorter line's endpoint (real-browser case 5, unit cases "a vertical sequence carries one preferred
position across every line it passes" and "the preferred horizontal position survives a shorter paragraph between two
longer ones").

Retained state is deliberately tiny and is described in the source header: the preferred position is **two numbers plus
two generations**; the caret-line record is **five numbers, two generations and the live projected node key**; the line
cache is keyed by projected block and generation. No snapshot, projection or DOM node is retained beyond that key, and
disposal releases it (unit case "disposing the session releases navigation state").

The preferred position is released on mouse-driven caret or selection changes, horizontal navigation, Home/End, word
navigation, document-boundary navigation, canonical mutation, document replacement, projection replacement, relevant
layout changes, loss of selection ownership and session disposal — and **not** on a delayed native `selectionchange`
reporting the selection this layer just restored, which integrates with the existing restoration-event qualification
mechanism (unit cases "a caret this layer placed on a wrapped line stays on that line for the next key" and "a projection
replacement releases the caret-line record").

At the first or last eligible visual line the result is a deterministic **no-change** naming the boundary it stopped at
(`there is no preceding eligible visual line`), never a wrap (real-browser case 8, unit case "the first and last visual
lines give a deterministic boundary no-change, never a wrap").

Structural behaviour is recorded as a support/refusal matrix in the contract §6: ordinary paragraphs, headings, supported
code content, empty paragraphs, addressable nested content, list items and table cells are each either resolved through
the engine's own cursor or refused with a named reason. **Canonical adjacency is never inferred from visual proximity** —
case 3 is explicitly "Down crosses an ordinary paragraph boundary through the engine, not through visual proximity" —
and **table-specific keyboard navigation is refused**, as the directive does not authorize it.

## 7. WP4 — visual-line Home and End

`moveWithinLine` resolves Home and End against the **rendered line**, not the paragraph: in a wrapped paragraph, End
stops at the rendered line's end (unit case "End stops at the rendered line's end rather than the paragraph's", real-browser
case 18). At a soft wrap the two spellings stay distinguishable — the preceding line's end and the following line's start
are different destinations — through the browser-local caret-line record rather than by changing canonical affinity
semantics (unit case "a soft-wrapped boundary keeps the two spellings distinguishable", real-browser case 21). Explicit
line breaks and empty paragraphs are handled (cases 7 and 22; "Home and End on an empty paragraph move nothing").
Smart indentation navigation, repeated Home cycling and code-editor behaviour are not implemented.

## 8. WP5 — word navigation

`moveByWord` segments the **container's concatenated projected text** with `Intl.Segmenter` at word granularity, where
non-text children contribute one separator character, so **formatting-run boundaries are not word boundaries** (real-browser
case 24 and unit case "a formatting-run boundary is not a word boundary": `ab` bold + `cd` plain gives one stop at 4,
not a stop at 2). From inside a segment the destination is that segment's end (or start); otherwise whitespace is skipped
to the next non-whitespace segment. When no further word exists in the container, the paragraph boundary is crossed
through the **engine's own `moveCursor`**, not by continuing the local scan into the next block.

The verified destination table is in the contract §9; the load-bearing rows are: `hello world foo bar` → 5, 11, 15, 19;
`a, b.` → 1, 2, 4, 5; `ab`+`cd` across runs → 4; `A`+U+1F60D+` `+`B` → 1, 2, 4 with the surrogate pair never split;
`e`+U+0300+`x`+` `+`y` → 3, 5 with offset 1 refused because it would split the cluster; `안녕hi` → strictly increasing
valid carets terminating at 6, asserting the **invariant** rather than a locale-dependent stop count. Authored text is
never normalized, and the segmenter's locale is `undefined`, so **no locale-independent claim is made** and no claim is
made that this matches Microsoft Word (this is **TD-70**).

## 9. WP6 — document-boundary navigation

`moveDocumentBoundary` takes the first or last **addressable** projected site — the renderer's own stamp for a projected
run's text node or an empty block's caret affordance — skipping placeholders, labels, line breaks, tabs and read-only
structural projections, then hands it to the bridge and follows `engine.moveCursor` until the engine reports `boundary`,
bounded by `maxNavigationTraversal`. DOM order is never assumed to equal canonical order (real-browser case 29 is
"Ctrl + Home and Ctrl + End use canonical story order, not DOM order"). The existing engine APIs were sufficient, so no
new canonical traversal contract was invented.

## 10. WP7 and WP8 — selection semantics, restoration and scrolling

`selection.ts navigate()` establishes the authoritative selection, uses **`selection.focus`** as the reference endpoint,
collapses an unshifted navigation onto the destination in one step, and preserves the anchor under Shift. The collapse
policy is stated before implementation in the contract §11 and verified for both directions (unit cases "an unshifted
navigation on a forward selection collapses to the focus and moves in one step" and the backward counterpart; real-browser
cases 15 and 16). No additional grapheme or line movement happens as a side effect of collapsing.

Shift navigation moves only the focus, recomputes direction and ordered range, supports extension, reduction, crossing
the anchor and reversal, and restores the native selection in the correct direction through `publishNavigation()`, which
validates **both** endpoints through the engine and the bridge before publishing, writes `setBaseAndExtent(anchor…,
focus…)`, verifies the written selection, and only then scrolls. It never reconstructs direction from an unordered DOM
Range (real-browser cases 11–14, unit cases "Shift + Down extends a vertical selection and Shift + Up reduces it" and
"Shift navigation crosses the anchor and reverses the selection direction").

On restoration failure the previous selection is kept only while it remains independently valid; otherwise the active
selection is cleared and a typed refusal is reported. No caret is fabricated and nothing is silently relocated. A
no-change leaves the native selection exactly where it was (unit case "a vertical no-change leaves the native selection
exactly where it was").

Toolbar integration is preserved: a navigation that moved the caret **retires** a retained command target rather than
acting through it (real-browser case 44, unit case "a navigation that moved the caret retires the retained toolbar
command target"), and typing, deletion and formatting immediately after navigation operate at the new position (cases
39, 40, 41 and their unit counterparts).

Scrolling reuses the existing mechanism: `ensureCaretVisible` scrolls only when the caret is outside the viewport, is
**not** animated (so repeated keypresses cannot race an asynchronous smooth scroll), costs nothing when the caret is
already on screen, and keeps the preferred horizontal position during vertical scrolling (unit cases "a caret moved
below the viewport scrolls the document, and the scroll is not animated" and "a caret already on screen costs no scroll",
real-browser case 42). No new pagination or scrolling architecture was introduced.

## 11. WP9 — resource accounting and measured performance

Five browser-local allowances were added, each with a documented default, hard ceiling and typed exhaustion behaviour
(contract §13, `limits.ts`):

| Gate | Default | Ceiling | Exhaustion |
|---|---:|---:|---|
| `maxNavigationGeometryQueries` | 96 | 1 024 | `navigationBudgetExceeded` |
| `maxNavigationCandidates` | 48 | 512 | `navigationBudgetExceeded` |
| `maxNavigationTextChars` | 8 192 | 65 536 | `navigationBudgetExceeded`, charged **before** allocation |
| `maxNavigationTraversal` | 4 096 | 65 536 | `navigationBudgetExceeded` |
| `maxNavigationScrollQueries` | 2 | 32 | scroll skipped, selection still published |

**No existing engine or coordinate-bridge allowance was widened.** The allowance inventory grew from ten to fifteen keys,
which `bridge.test.ts` and `limits.test.ts` assert by exact equality so a declared-but-unregistered gate fails rather than
silently leaving navigation unbounded. Exhaustion preserves canonical content and leaves the selection valid or explicitly
unavailable (unit cases "an exhausted navigation allowance produces a bounded, typed refusal" and "an exhausted
text-inspection allowance refuses word navigation rather than scanning the block").

The measured workload table below is emitted by the unit case "the measured workload table for the completion record" and
is reproduced here. Timings are synchronous execution in the test host and are **not** correctness gates; the resource
columns are.

| Workload | Chars | Key | Geometry queries | Hit tests | Candidates | Bridge conversions | Delegated calls | Text chars | Segments | Line-cache hits | Resolution ms | Total ms |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Short paragraphs, Down | 137 | ArrowDown | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 3 | 2.324 | 2.336 |
| 5 000-character wrapped content, Down | 5 000 | ArrowDown | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 167 | 0.937 | 0.939 |
| 20 000-character wrapped content, Down | 20 000 | ArrowDown | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 667 | 2.967 | 2.970 |
| Five formatted runs, Down across a run boundary | 60 | ArrowDown | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 6 | 0.558 | 0.561 |
| Repeated Down, presses 1–10 (1 518 chars) | 1 518 | ArrowDown | 4 then **2** | 1 | 1 | 2 then **0** | 0 | 0 | 0 | 51 then **1** | 0.514 → 0.165 | — |
| Repeated Ctrl+Right, presses 1–3 | 19 | ArrowRight | **0** | 0 | 1 | 2 | 0 | 19 | 7 | 0 | 0.591 → 0.125 | — |
| Repeated Shift+Down, presses 1–3 | 137 | ArrowDown | 4 / 2 / 4 | 1 | 1 | 2 | 0 | 0 | 0 | 3 / 1 / 2 | 0.183 / 0.098 / 0.296 | — |
| After a 300 px → 200 px resize, Down | 66 | ArrowDown | 4 | 1 | 1 | 2 | 0 | 0 | 0 | 4 | 0.213 | — |

The load-bearing readings: a vertical move costs **two to four** geometry queries and **two** bridge conversions **regardless
of document length** — the 20 000-character row is identical to the 137-character row in every resource column — and a
repeated vertical sequence drops to **two** geometry queries and **zero** bridge conversions from the second press onward,
because the caret-line record and the generation-qualified line cache absorb the work. Word navigation performs **no**
geometry query at all. The unit case "one keypress costs the same caret-discovery work whatever the document length"
asserts that invariance as a gate. No row approaches an allowance ceiling. Synchronous execution is what is measured;
browser paint and user-perceived latency are not, and no timing assertion gates correctness.

## 12. WP10 — diagnostics

The existing bounded counters inventory grows by one entry, `navigationNoChanges` (13 → 14 keys, asserted by exact
count). A navigation report carries: the recognized intent, the ownership disposition, the result as **moved / no-change /
refused**, the refusal reason, the current snapshot and projection generations, source and destination canonical
coordinates, the preferred horizontal position where applicable, and the geometry-query, candidate and bridge-conversion
counts with the relevant limit. Refusals are counted separately from unsupported-navigation cancellations, which is the
distinction directive §10 asks the diagnostics to preserve. The Playground surfaces this through the **existing** bounded
diagnostic event log — no new permanent toolbar or developer panel was added — and the log retains no DOM node, snapshot,
geometry collection or document content.

## 13. WP11 — verification

### 13.1 Suites

| Gate | Result |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 718 passed** across **112 files** |
| .NET tests | **130 passed**, 0 failed (see §17 for the `--no-build` environment caveat) |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed** |
| Playground browser tests | **185 passed** |
| Navigation suite, Chromium | **63 passed** |
| Navigation suite, Firefox | **63 passed** |
| Default-production isolation | exit **0** — `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404 while `/js/engine/index.mjs` is served |
| Served artifact identity | engine, browser and Playground served bytes identical to the on-disk published artifacts |

### 13.2 The 44 required scenarios

Directive §14.2 items **1–32 and 34–44** are covered by the **41** real-browser cases in `e2e/playground/navigation.spec.ts`,
which dispatch actual `KeyboardEvent`s and read the real native selection; the case numbers match the directive's item
numbers. Items **33, 35 and 38** are covered synthetically, where a real browser cannot deterministically force the
condition:

| Item | Coverage |
|---|---|
| 33 — stale projection ownership refused | unit "a projection changed outside this layer cannot authorize a navigation", plus the inherited P.3 `playground.selectionStale` cases, which are unchanged |
| 35 — resource exhaustion bounded refusal | unit "an exhausted navigation allowance produces a bounded, typed refusal", "an exhausted text-inspection allowance refuses word navigation rather than scanning the block", "a geometry-less host refuses a visual-line destination rather than inventing one" |
| 38 — session disposal releases navigation state | unit "disposing the session releases navigation state" |

The whole navigation suite (63 cases including the shared setup assertions) is green on **both** Chromium and Firefox.

### 13.3 Independent correctness evidence

No test derives its expected destination from the implementation. Fixtures carry **independently specified canonical
coordinates**, and visual relationships are identified by **document-order span keys** rather than by comparing raw
offsets across blocks — a choice forced by Firefox wrapping the sample fixture at a different column from Chromium, which
is exactly the case where an implementation-derived expectation would have hidden a real difference.

Every navigation case asserts that navigation-only operations preserve the canonical serialized bytes, the snapshot
identity, the snapshot generation, the projection identity, the projection generation, the authored DOM content and the
**transaction invocation count**. The transaction-count assertion is the load-bearing one: routing navigation through
`applyTransaction` fails it immediately.

## 14. Artifact identities

| Artifact | Bytes | SHA-256 | Change and justification |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical** to the accepted baseline, as the directive requires. This is the proof that no canonical behaviour moved |
| `wwwroot/js/browser/index.mjs` | **197 016** | `226b4fcd9bc93fb6b5fc4d030bc787730e7721706515bcd1f90109362b834f7a` | **changed** from 164 036 / `baeb99bd…dfa5` (**+32 980 bytes**). Changes to the shared browser layer are authorized by the directive; the growth is `navigation.ts` plus the intent, allowance, refusal-code and selection-publishing additions |
| `wwwroot/js/playground/index.mjs` | **51 673** | `3818a3d83a32562ffde36eafb9138b17a6dbb48289d40c9782d04c695cfb025a` | **changed** from 47 699 / `095c0d5c…2ce1` (**+3 974 bytes**). Confined to navigation wiring to the shared navigator, the bounded navigation event log and the `navigation-verification` sample — all authorized Playground purposes |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

Shared canonical runtime identity, served artifact identity, development-only tooling boundaries, default-production
isolation and existing production v1 editor behaviour are all preserved; the isolation check was **re-run**, not inherited.
A comment-only edit to the `navigation.ts` header was re-published and confirmed **not** to change either bundle hash.

## 15. Inherited baseline reconciliation

| Suite | Inherited | Now | Explanation |
|---|---:|---:|---|
| TypeScript unit tests | 2 657 | **2 718** | +60 in `browser/tests/navigation.test.ts`, +1 in `playground/tests/samples.test.ts` for the new built-in sample |
| TypeScript test files | 111 | **112** | +1: `browser/tests/navigation.test.ts` |
| .NET tests | 130 | **130** | unchanged — no C# changed |
| Pinned upstream fixtures | 53 | **53** | unchanged |
| Engine browser tests | 4 | **4** | unchanged |
| Live Blazor integration tests | 9 | **9** | unchanged |
| Playground browser tests | 144 | **185** | +41 navigation cases |

The inherited figures in the directive are reproduced exactly: 2 718 − 61 = **2 657** across 112 − 1 = **111** files.
Per-file counts at the baseline head and in the working tree confirm no other test file changed its count.

### 15.1 Tests updated from "unsupported navigation" to the newly authorized behaviour

Directive §14.1 permits updating tests that asserted an authorized navigation intent was unsupported, and requires each
such change to be documented. There are exactly these, and each keeps its original point by re-asserting it on a key that
still has no mechanism:

| File | Change | Why the original assertion is preserved |
|---|---|---|
| `browser/tests/selection.test.ts` | the "unsupported keys" loop moves from `['ArrowUp','ArrowDown','Home','End']` to `['PageUp','PageDown']`, and `unsupportedNavigation` goes 4 → 2 | the assertion is about *a key whose movement semantics no milestone has established*; Page Up/Down remains unauthorized under directive §17, so the same posture is still pinned |
| `browser/tests/selection.test.ts` | the four newly authorized keys are now asserted **answered** with a typed `navigationCapabilityUnavailable` refusal on the geometry-less synthetic host, counted as `navigationRefusals` = 4 | the keys are consumed (the event is cancelled) and still move nothing; the refusal is counted **separately** from an unsupported-navigation cancellation, which is the diagnostic distinction directive §10 requires |
| `browser/tests/selection.test.ts` | the counter inventory goes 13 → 14 keys | the addition is `navigationNoChanges`, a bounded scalar for the deterministic boundary no-change of directive §6.3 |
| `playground/tests/host.test.ts` | the drag-selection navigation probe switches from `ArrowUp` to `PageUp` for `playground.navigationUnsupported`, and adds an `ArrowUp` case expecting the typed navigation refusal | the same host-level "refused navigation is named, not approximated" property is still asserted, now on the key that genuinely has no mechanism |
| `browser/tests/bridge.test.ts` and `browser/tests/limits.test.ts` | the allowance inventory assertion goes 10 → 15 keys and the five navigation gates are listed | a structural fact about the inventory; **no inherited allowance figure moved**, and the bridge still enforces the same index and conversion gates it did when P.2b closed |
| `e2e/playground/selection.spec.ts` | the ArrowUp-at-the-first-line case now expects `navigationStatus: 'no-change'` with reason `there is no preceding eligible visual line` instead of `playground.navigationUnsupported` | the case's point — the caret does not move and nothing wraps — is asserted more strongly: the caret is owned, the key press is intercepted, and both anchor and focus stay at 0 with the direction collapsed |
| `e2e/playground/playground.spec.ts` and `e2e/playground/layout.spec.ts` | the sample inventory and dropdown option lists gain `navigation-verification`; `counts.sampleOptions` goes 6 → 7 | an inventory count, still exact, so the property "no control option is rendered inside the projection" is unchanged |

No unrelated behavioural assertion was removed or weakened.

## 16. Manual product-owner verification

**Sample:** the built-in **`navigation-verification`** sample, selectable in the Playground's existing sample dropdown
(description: "wrapped and short and empty paragraphs, runs, line break, Korean, emoji"). It contains a long wrapped
paragraph, a short paragraph, an **empty** paragraph, a paragraph of five differently formatted runs whose last run wraps
onto its own second visual line, a paragraph split by an **explicit line break**, and a paragraph with Korean text, Korean
mixed with Latin in one sentence, combining sequences (`cafe` + U+0301, `nai` + U+0377 + `ve`) and emoji (U+1F60D, U+1F609,
U+1F666 with variation selectors, and U+1F6E2). No Korean keyboard input is required — the text is loaded through the
prepared sample, and IME composition remains reserved for P.4.2b.

**Steps:**

1. Click into the first paragraph, place the caret well to the right, and press **Down** repeatedly. The caret should
   travel down the rendered lines holding its horizontal column; **Up** should return it along the same column.
2. Continue down through the **short** paragraph and the **empty** paragraph. The preferred column must survive them —
   returning down again should not leave the caret at the short line's end.
3. Press **Shift + Down** and **Shift + Up**. The selection should extend and reduce by visual lines with the anchor
   held; dragging the focus back through the anchor should reduce and then reverse it.
4. Press **Home** and **End** inside the long wrapped paragraph. They should stop at the *rendered* line's edges, not
   the paragraph's, and **Shift + Home** / **Shift + End** should extend to those edges.
5. Press **Ctrl + Left** and **Ctrl + Right** through the Latin text, the Korean text and the emoji. Stops should land on
   whole words, never inside a surrogate pair or a combining sequence, and formatting-run boundaries should not create
   extra stops.
6. Press **Ctrl + Home** and **Ctrl + End**. The caret should reach the first and last positions the document actually
   has, and **Ctrl + Shift + Home/End** should select to them.
7. After any navigation, **type a character**. It must appear exactly where the navigation established the caret.
8. After a word navigation, press **Backspace**; after a Shift navigation, apply **Bold** from the toolbar. Both must
   act on the position or selection the keyboard created, not on anything retained from before.
9. Resize the Playground viewport narrower and wider and repeat steps 1–4. Line structure should follow the new width
   and the preferred column should be re-established rather than carried over stale geometry.
10. Navigate past the bottom of the visible document. The caret should stay on screen, without the page jumping
    horizontally or the view sliding back to an older caret.

## 17. Explicitly not done

No canonical engine change, no DJSON specification change, no IME composition, no pending marks, no undo/redo or history,
no rich clipboard, no new formatting capability, no foreground-colour/highlight compatibility correction, no paragraph or
block formatting extension, no image editing, no table-specific editing or navigation commands, no Page Up/Down navigation,
no bidirectional visual-navigation redesign, no pagination or fixed-layout editing, no incremental rendering redesign, no
production article editor integration, and no change to the existing v1 editor. Existing logical Left/Right behaviour,
including its documented limitations, is preserved unchanged. **No claim of complete bidirectional or vertical-writing-mode
navigation support is made.** P.4.2b, the DJSON formatting interoperability workstream, P.4.3, M1.5, M1.6 and M2 were not
started.

## 18. Deviations, limitations and environment constraints

| Item | Statement |
|---|---|
| D-P42a-01 | The directive's §14.2 heading was preserved as it appeared in the delivered directive text rather than renumbered; the scenario list itself is complete and item numbers 1–44 are used as the case identifiers |
| D-P42a-02 | Directive §14.2 items 33, 35 and 38 are covered by synthetic unit cases rather than real-browser cases, because a real browser cannot deterministically exhaust an allowance or dispose a session mid-keystroke. The directive explicitly permits synthetic tests for lifecycle, resource and failure paths |
| L-P42a-01 | **macOS modifier behaviour is unverified.** `ctrlKey` and `metaKey` are classified as one platform-modifier class, so Cmd combinations take the same gesture, but no macOS environment was executed and no macOS support is claimed |
| L-P42a-02 | **Word segmentation is locale- and build-dependent** (TD-70). Behaviour is deterministic within a given browser and ICU build; the repository claims it only for the engines it executes |
| L-P42a-03 | **Browser coverage is Chromium and Firefox on Windows**, plus Linux CI. No Safari, no Edge-specific run and no macOS/Linux interactive session is claimed. Firefox required three implementation accommodations, all recorded in the contract §3 and §7 |
| L-P42a-04 | Table-cell and list-item keyboard navigation is refused where the existing contracts cannot establish a valid structural destination, per directive §6.4. This is a documented refusal, not a silent approximation |
| L-P42a-05 | Page Up/Down, comprehensive horizontal scrolling and bidirectional visual navigation remain deferred and are refused by name |
| E-P42a-01 | The .NET suite was run with `--no-build` because a host process belonging to another session (`WebEditor.exe`, PID 13912) holds a lock on `WebEditor/bin` and could not be stopped. No C# changed in this milestone, so the existing build is the correct input; the figure 130 is the same one CI produces from a fresh build |
| E-P42a-02 | The alternate Playground host used for cross-checking ran on port 5290 because the documented default 5190 was occupied. `tools/run-playground.mjs` reads `PLAYGROUND_HOST_URL` while the specs read `PLAYGROUND_URL`; the runner never inspects the spawned host's exit status, so a stale host can mask a host build failure when the served development artifacts are unchanged. Recorded as **TD-71**, and the hazard was observed directly: the host on 5190 served the current JavaScript but Razor markup predating **F-P41R1-02**, so four inherited sample-inventory assertions failed there and passed against the freshly built host on 5290.
| E-P42a-03 | Two inherited cases (`layout.spec.ts` developer-panel toggle and `playground.spec.ts` R1 F05 single-host/single-root/single-projection) failed once in a full local suite run under concurrent load and passed in isolation and in a repeat run, and both are green on CI. They are recorded as local load sensitivity, not as regressions, and no assertion was relaxed for them |

## 19. Documentation reconciliation

| Document | Revision | What changed |
|---|---|---|
| `milestones/WE-M1.4-P.4.2a-Directive.md` | created | the directive, preserved verbatim |
| `milestones/WE-M1.4-P.4.2a-NavigationContract.md` | created, 1.0 | deliverables 1, 3, 4, 5, 6 and part of 7: scope, canonical authority, browser API evaluation with the measured engine differences, intent and modifier matrix, visual-line definition, structural support and refusal matrix, vertical navigation and preferred-position lifecycle, Home/End, word policy with the verified example table, document boundary, selection semantics, scrolling, allowance table, diagnostics fields, refusal-code register, browser claims and non-claims, out-of-scope |
| `milestones/WE-M1.4-P-InteractionContract.md` | 1.15 → 1.16 | new **§27** with 27.1 navigation-is-not-mutation, 27.2 destination authority, 27.3 the amended cancellation policy table (the two P.3 rows that deferred Home/End), 27.4 the four new vocabulary codes, 27.5 selection semantics, 27.6 resource accounting, 27.7 accepted limitations |
| `milestones/WE-M1.4-P-VerificationPlan.md` | 1.22 → 1.23 | new **§20** with the gate table, artifact table, cross-browser coverage, navigation coverage, independence evidence, the measured workload table and the Linux CI evidence; the inheritable figures are restated as 185 / 2 718 / 112 |
| `WE-FUNCTIONAL-PARITY.md` | 1.0 → 1.1 | the visual-line / vertical / word navigation row moves from "refused by name, target P.4" to the delivered P.4.2a state, with the remaining gaps named |
| `WE-TECHNICAL-DEBT.md` | 1.49 → 1.51 | new **§35** with **TD-70** and **TD-71**, the rule-6 statement that the deferred navigation capabilities are not debt, and the disposition of every inherited item; revision 1.51 adds the observed Razor-markup masking evidence to TD-71 |
| `ROADMAP.md` | 1.43 → 1.45 | the P.4.2a bullet: authorized, implemented and verified, pending product-owner usability verification; revision 1.45 adds only the P.4.2a Linux CI evidence |
| `ARCHITECTURE.md` | 1.1 → 1.2 | a navigation paragraph fixing the boundary: navigation is browser-layer, never canonical, and refuses rather than fabricates |
| `migration-log-v2.md` | 1.51 → 1.53 | the P.4.2a entry, appended by the documentation head; this CI-evidence head adds the run 133 failure and the run 134 and run 135 conclusions to that entry's Linux CI bullet |

**Date correction.** The P.4.2a records were first written with the date 2026-12-19, which is not the delivery date. They
are corrected to **2026-12-16** by the documentation head `2b6de942f2c5dcc3ed3c140cabfa14065bb72476`, following the
precedent of the P.3 completion record §21.6, which corrected the same kind of error against the actual commit dates.

## 20. Governance

P.4.2a meets every acceptance condition the directive states: the authorized navigation capabilities are implemented and
verified; navigation is independent of canonical document mutation and is asserted as such by every navigation case;
the accepted P.3 ownership, editing-authorization, transaction, clipboard, selection, integrity and lifecycle guarantees
are intact and none was weakened; the canonical engine is byte-identical; resource use is explicitly bounded with five
new gates and typed exhaustion; the complete inherited regression baseline is satisfied; the local verification matrix
is green; and **Linux CI run 134 is green on the corrected head**, with run 133's fixture failure and its correction
recorded in §21 rather than hidden.

**Product-owner usability verification remains a separate acceptance gate and is pending** — §16 is the procedure for it.
**P.4.2a is not yet architecturally accepted**, and **P.4.2b, the DJSON formatting interoperability workstream, P.4.3,
WE-M1.5, WE-M1.6 and M2 remain unauthorized.** No architectural blocker was found, so the accepted baseline was preserved
and no guidance was requested.

## 21. Linux CI evidence

**Run 133 (`49850545023`) — the first implementation head — failed, and the failure is recorded here rather than hidden.**

Workflow **WE-M1 toolchain verification** (`.github/workflows/we-m1-toolchain.yml`), `master` push event, attempt 1, on head **`6a50bac77980da0681b99783eaf15a6ac571b5c5`**, started **2026-12-16T16:47:08Z**, completed **2026-12-16T16:56:37Z**, conclusion **failure**.

| Job | Conclusion | Evidence |
|---|---|---|
| `engine` | success | TypeScript strict type check, editor engine build, upstream fixture provenance, **Vitest unit tests**, Playwright browser smoke tests and the live Blazor host interop test are all green. |
| `host` | failure | .NET build, publish, **.NET tests (xUnit, bUnit, Blazor JS interop)** green; **Playground browser integration tests** failed with **184 passed, 1 failed**; Default-production isolation was **skipped** because the preceding step failed. |

The single failure was **not** a product failure. It was a fixture guard in `e2e/playground/navigation.spec.ts` case 21, *"the two spellings of a soft wrap stay apart, and each one navigates its own line"*:

```
Error: the CJK paragraph must wrap onto several rendered lines
Expected: >= 3     Received:    2
```

The guard asserts that the whitespace-free CJK fixture is long enough to wrap onto at least three rendered lines, so that the case can distinguish the upstream spelling of a soft wrap from the downstream one. The fixture held 160 code points, which is enough on the Windows workstations used for local verification but not on the Linux runner: the number of CJK code points a rendered line can hold depends on the host's CJK font fallback, and the Linux Chromium runner fits roughly twice as many characters per line as the Windows one. The navigation mechanism itself was never reached — the case aborted at its own precondition.

**Correction.** The fixture is a test asset, not product behaviour, so the correction lengthens it: `CJK_RUN.repeat(20)` (160 code points) becomes `CJK_RUN.repeat(48)` (384 code points), and the comment beside it records why the length is environment-dependent. No product source, contract, allowance, bound or assertion was changed, and the case still asserts the same canonical positions, affinities and no-change behaviour. The navigation suite was re-run on both local browsers after the change: **63 passed on Chromium and 63 passed on Firefox**.

**Run 134 (`49863446507`) — the corrected head — is green.**

Head **`2b6de942f2c5dcc3ed3c140cabfa14065bb72476`**, workflow **WE-M1 toolchain verification**, `master` push event, attempt 1, runner **ubuntu-24.04**, started **2026-12-16T17:46:56Z**, completed **2026-12-16T17:56:14Z**, conclusion **success**.

| Job | Steps green |
|---|---|
| `engine` | Checkout, Node toolchain pin, **TypeScript strict type check**, editor engine build, **upstream fixture provenance**, **Vitest unit tests**, Chromium install, **Playwright browser smoke tests**, **live Blazor host browser interop test** |
| `host` | Artifact publication into the Blazor asset root, **.NET host build with the development tooling enabled**, publish-and-asset check, **.NET tests (xUnit, bUnit, Blazor JS interop)**, Chromium install, **Playground browser integration tests** (17:50:41 → 17:56:08), **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** |

The step that failed on run 133 — **Playground browser integration tests** — is green on run 134, and **Default-production isolation** therefore ran rather than being skipped: the log closes it with `the default production publication excludes the Playground, the browser layer and the verification harness, and preserves the accepted engine asset`, with `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` each served **404** and `/js/engine/index.mjs` served **200**.

The baseline run **132 (`49691327745`)** named by the directive is confirmed green.

**Run 135 (`49870666720`) — the CI-evidence head `5244b251d00bf3aa123f07d16af824ecdce2c15e` — is also green.** Workflow **WE-M1 toolchain verification**, `master` push event, attempt 1, runner **ubuntu-24.04**, started **2026-12-16T18:21:07Z**, completed **2026-12-16T18:29:24Z**, conclusion **success**. The `engine` job is green end to end, and the `host` job is green end to end including **Playground browser integration tests** (18:24:05 → 18:29:18) and **Default-production isolation** (→ 18:29:21). The repository head therefore carries green CI. The documentation-only follow-up that adds this paragraph is not itself transcribed, following the precedent that a record does not start an endless transcription sequence.

---

## 22. Formal acceptance

The Project Lead formally accepted **WE-M1.4-P.4.2a** together with the whole **WE-M1.4-P.4.2a-R1** corrective delivery
on **2026-12-18**, at acceptance head **`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, verified by Linux CI run **152
(`50411384013`)**. All five R1 findings — **F-P42a-01** visual destination validation, **F-P42a-02** preferred horizontal
position, **F-P42a-03** geometry cache ownership and release, **F-P42a-04** resource accounting and exhaustion semantics,
and **F-P42a-05** native selection restoration and publication — are closed, and the navigation contract, interaction
contract, verification plan, functional-parity document, technical-debt register, roadmap, migration log and ADR-012 are
reconciled against the delivered implementation.

The recorded acceptance authority, the accepted commit chain and the scope boundaries are in
`milestones/WE-M1.4-P.4.2a-R1-Acceptance.md`. Acceptance authorises no further milestone: **P.4.2b**, the DJSON
formatting interoperability milestone, **P.4.3**, **M1.5**, **M1.6** and **M2** remain unauthorized, and **TD-71**
(verification-host reliability) and **TD-70** (Playground browser-test coverage) stay open in
`WE-TECHNICAL-DEBT.md`.
