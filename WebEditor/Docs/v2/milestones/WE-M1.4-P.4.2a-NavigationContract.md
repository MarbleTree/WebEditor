# WE-M1.4-P.4.2a — Navigation Contract

**Status:** **revision 1.4 — normative contract for WE-M1.4-P.4.2a, delivered 2026-12-16, corrected by WE-M1.4-P.4.2a-R1 Priority 2 and its final correction on 2026-12-18, and formally accepted by the Project Lead together with the whole R1 corrective delivery on 2026-12-18 (see `WE-M1.4-P.4.2a-R1-Acceptance.md`).** Revision 1.1 added the WE-M1.4-P.4.2a-R1 Priority 1 lifecycle rows to §7.2 and the caret-identity rule in §7.5. Revision 1.2 adds the **destination-membership rule** (§7.6), rewrites the visual-line cache as an owned, explicitly released resource (§7.4), adds the `maxNavigationLineGroupComparisons` gate and the pre-charge ordering rule (§13), registers `navigationSourceLineUnavailable` and `selectionRestoreUnverified` (§15), and restates the browser coverage claim (§16). Revision 1.3 adds the **boundary-direction rule** for Home/End candidates (§7.6, §8) and the **performed-work rule** for gate counters (§13), records the readback evidence behind `selectionRestoreUnverified` (§15), and restates the Firefox coverage figures (§16). Revision 1.4 records that acceptance and **restates that readback evidence in §15 to the measured visual-line evidence delivered by the readback equivalence closure** — character identity is not evidence of a visual-line break — and adds no new normative requirement. It changes no canonical authority, no ownership guarantee and no existing allowance value.
**Directive:** `milestones/WE-M1.4-P.4.2a-Directive.md` (revision 1.0, baseline `b826eece79c3aa3322621d829f81be60536d7e1d`, baseline Linux CI run 132 `49691327745`).
**Amends:** `milestones/WE-M1.4-P-InteractionContract.md` §22.3 (the two deferred Home/End rows) and §27 (appended by this milestone). It does **not** amend any P.3 editing, ownership, transaction, clipboard, integrity or lifecycle clause.
**Authority:** the accepted P.3 interaction contract and ADR-012 remain in force. This contract adds a navigation layer *inside* them.

---

## 1. What this contract does and does not decide

It decides, normatively:

- which keyboard inputs carry which navigation intent, and which are owned-but-refused;
- what a *visual line* is, and how one is measured;
- how a vertical, visual-line, word or document-boundary destination is established and validated;
- how selection anchor/focus semantics survive navigation;
- what state navigation may retain, for how long, and when it is released;
- what resource work one navigation may perform, and what happens when it is exhausted.

It does **not** decide anything about canonical content. Navigation produces a **candidate canonical destination** and nothing else. Writing that destination into a canonical selection, and into the browser's selection, remains the selection controller's job through the accepted P.3 restoration path.

## 2. Canonical authority (directive §2.1)

| Rule | Mechanism that enforces it |
|---|---|
| The canonical document is the sole source of content. | The navigator holds a `Snapshot` only to ask the engine questions; it never reads or writes content. |
| Canonical positions and selections are the authoritative editing coordinates. | Every destination is a `BridgeCoordinate` produced by `CoordinateBridge.mapDomPosition`, then converted to a `DocumentPosition` by the engine. |
| Browser geometry is presentation information. | Geometry enters only as a *hit-test point* or a *line box*. No rect, offset or line index is ever published to the session, the Playground report or the document. |
| No fabricated, clamped or silently normalized coordinates. | A hit-test result the bridge refuses is discarded and the next candidate is tried; if none passes, the navigation returns a typed refusal. |
| No DOM geometry or visual-line concept in the canonical engine. | The engine is byte-identical to the accepted baseline; the visual-line model lives entirely in `browser/src/navigation.ts`. |
| DJSON unchanged. | No serialization, schema or fixture file is touched by this milestone. |

**Navigation is not mutation (directive §2.2).** A navigation may change the canonical selection, the native selection, bounded browser-local navigation state, scroll position and bounded diagnostics. It never calls `applyTransaction`, never creates a snapshot, never increments a snapshot or projection generation, never rebuilds a projection and never modifies authored DOM content. This is asserted in tests by pinning serialized bytes, snapshot identity and generation, projection identity and generation, authored DOM text and the transaction invocation count across every authorized navigation.

## 3. Browser API evaluation (directive §3, WP0)

| API | Selected? | Used for | Assumption made | Refusal if absent |
|---|---|---|---|---|
| `Range.getClientRects()` | **yes** | the caret's own box; the line boxes of one projected flow block | supported in Chromium and Firefox; returns viewport-relative CSS pixels, possibly fractional, one rect per box fragment per line box | geometry returns empty → `navigationLineUnavailable` |
| `Element.getBoundingClientRect()` | **yes** | the projected root's origin (for the preferred horizontal position) and an empty block's caret-affordance box | universally supported | n/a |
| `Document.caretPositionFromPoint` | **yes, primary** | the caret hit-test | the standard entry point; exposed by Firefox and Chromium; returns an `offsetNode`/`offset` pair | falls through to the legacy entry point |
| `Document.caretRangeFromPoint` | **yes, fallback only** | the caret hit-test where only the legacy entry point exists | exposed by Chromium and Safari; the result is read and validated identically | no entry point at all → `navigationCapabilityUnavailable` |
| Native `Selection` navigation facilities (`modify('move')`, etc.) | **no** | — | n/a | — |
| `Intl.Segmenter` with `granularity: 'word'` | **yes** | the word-boundary policy | available in Chromium and Firefox with full ICU; **locale-dependent**, so no locale-independent claim is made | feature-detected; absent → `navigationCapabilityUnavailable`, and no ASCII-only substitute is authorized |

**Why native selection navigation was rejected.** `Selection.modify('move', 'forward'|'backward', 'line'|'word')` is the only browser facility that performs visual movement itself, and it is the only one of the candidates that would make the browser an *editing authority*: it changes the native selection first and leaves the implementation to re-capture whatever the browser decided, including at destinations the coordinate bridge would refuse (placeholder interiors, grapheme interiors, read-only structural projections). It is also inconsistently implemented across engines for soft wraps. Under directive §2.1 ("every navigation destination must be validated through the existing coordinate bridge") that ordering is disqualifying. The browser's `Selection` is therefore only ever **written** by the selection controller, after validation, and never asked to move.

**Two measured cross-engine differences that shape the design** (recorded because directive §3 forbids assuming identical behaviour):

1. **A collapsed caret at a soft-wrapped text offset is attributed to the line *above* in Firefox**, while Chromium reports **two** client rects for the same caret (one on each adjacent line). A single-rect read is therefore not sufficient to decide which rendered line the caret is on.
2. **Firefox anchors a caret at a text node's end on the parent element** (`nodeType 1`, `startOffset 1`) whose `getBoundingClientRect()` spans the whole block — height 44.8 px where the line is 21 px. Element-addressed carets must be resolved through the block's own children, not measured as if they were line boxes.

Both are handled by the browser-local **caret-line record** (§7.3) rather than by re-measuring the caret on every keypress.

## 4. Keyboard intent and modifier support matrix (directive §4, WP1)

Classification is one published function, `navigationGestureOf(key, control)`, used by both the real `keydown` handler and the Playground's synthetic probe, so the probe cannot classify a gesture the keyboard would not (directive §2.3: navigation is not Playground-specific behaviour).

| Input | Gesture | Support | Disposition |
|---|---|---|---|
| Left / Right | `caretBackward` / `caretForward` | supported | **unchanged P.3 behaviour**: logical grapheme movement through the engine's own cursor, never through the navigator |
| Shift + Left / Right | same gesture | supported | unchanged P.3 selection extension, including its accepted collapse behaviour and documented limitations |
| Up / Down | `lineBackward` / `lineForward` | supported | visual-line movement (§7) |
| Shift + Up / Down | same | supported | focus endpoint moves, anchor preserved (§11) |
| Home / End | `lineStart` / `lineEnd` | supported | current **rendered** line's boundary (§8) |
| Shift + Home / End | same | supported | extend to the visual-line boundary |
| Ctrl + Left / Right | `wordBackward` / `wordForward` | supported | Unicode word boundary (§9) |
| Shift + Ctrl + Left / Right | same | supported | extend to the word boundary |
| Ctrl + Home / End | `documentStart` / `documentEnd` | supported | first/last caret the engine can establish (§10) |
| Shift + Ctrl + Home / End | same | supported | extend to the document boundary |
| Ctrl + Up / Down | `pageNavigation` | **refused by name** | owned by navigation, cancelled and diagnosed; not left to the browser |
| PageUp / PageDown | `pageNavigation` | **refused by name** | directive §11 excludes page navigation |
| Alt + any navigation key | `unsupportedNavigation` | **refused by name** | an Alt combination is composition-adjacent and carries no navigation intent |
| Any other key | — | unchanged | falls to the existing editing / `beforeinput` / none owners |

**Modifier rules, stated normatively.**

- `Shift` never changes the gesture. It only decides whether the caret or the focus endpoint moves. Folding it into the table would double it for no distinction.
- `ctrlKey` and `metaKey` are one **platform modifier** class (`hasPlatformModifier`), so a macOS `Cmd + Left` is *classified* as word navigation. **This milestone makes no macOS support claim**: the classification is uniform, the verification is not (directive §4: "Document macOS modifier behavior separately").
- `Alt` is refused rather than classified, preserving the P.3 IME-adjacency rule.
- `Ctrl + Z/Y` stays owned by `history` and refused; `Ctrl + Backspace/Delete` stays owned by editing and refused (a word-granular deletion would introduce a competing word segmentation, AD-P05). Navigation's word policy does **not** leak into editing.

**Ownership preconditions (directive §4).** Before any owned navigation intent is handled, the accepted P.3 sequence runs unchanged: (1) establish the active session and projection; (2) verify event ownership and relevant focus; (3) verify current projection integrity; (4) obtain and validate **both** native selection endpoints; (5) verify snapshot and projection generations; (6) establish the authoritative canonical selection. Foreign events stay untouched. An owned intent this contract refuses is **cancelled and diagnosed** — it never falls through to uncontrolled native navigation. Toolbar controls and other non-document inputs are not intercepted.

## 5. What a visual line is (directive §5, WP2)

A **visual line** is the band of a `Range.getClientRects()` group inside one projected flow block. It is a rendered presentation concept and is explicitly **not** equivalent to:

- a canonical paragraph (one paragraph that wraps is several visual lines in one container);
- a text run (one visual line may cross several formatted runs);
- a structural block (an explicit line break gives one visual line per hard break inside one container);
- an empty paragraph's caret affordance (which yields one *synthetic* line).

**Geometry requirements, as implemented.**

| Directive requirement | Mechanism |
|---|---|
| Measure from the current valid projection | line boxes come from the block's own rendered rects, re-derived whenever the generation-qualified cache is cold |
| Distinguish viewport-relative from document-relative coordinates | the projected root's `getBoundingClientRect()` supplies the origin; the preferred horizontal position and the caret-line record are stored **relative to the projected block's own client rect** |
| Handle subpixel geometry | a `GEOMETRY_TOLERANCE` inset is applied to line ends, and ±2 px probes cover wrapped boundaries |
| Account for different line heights | the line index is chosen by the caret box's **midpoint** against each line box, never by a fixed line height |
| Do not assume one text node per visual line | one `getClientRects()` over a block's contents yields one rect per rendered line regardless of node structure |
| Do not assume a fixed character width | destinations are found by hit-test at a horizontal aim, never by character arithmetic |
| Do not assume a shared baseline or height | each line box carries its own `top`/`bottom`, and the probe `y` is that box's midpoint |
| Do not use authored text length as a geometry substitute | no offset arithmetic feeds the visual path |

**Hit-test results are candidates, never destinations.** Each is converted through `CoordinateBridge.mapDomPosition`, which proves node ownership, re-proves the run's slot and text, converts UTF-16 offsets through the run's offset map and asks the engine whether the resulting coordinate is a legal caret. A hit on a placeholder, a read-only projection's interior, a grapheme interior or a superseded node is refused, not adopted.

**Line candidate policy.** On a target line the navigator probes, in order: the clamped aim, the line's left end, the line's right end, aim − 2 px, aim + 2 px — a bounded set, never one probe per character. A line whose every candidate the bridge refuses yields `navigationLineUnavailable`; it does **not** cause a jump to another line.

## 6. Structural navigation support and refusal matrix (directive §6.4, WP3)

Cross-block movement is decided by **projection order** — the renderer's walk of the snapshot — never by visual proximity. Geometry is used only to *aim*. This is directive §6.4's "do not infer canonical story adjacency solely from visual proximity", implemented literally.

| Case | Behaviour | Basis |
|---|---|---|
| Ordinary paragraph → paragraph | moves to the adjacent block's first (or last) visual line | projection order |
| Paragraph → heading | moves; a heading is an addressable container | renderer ownership stamp |
| In/out of supported code content | moves when the block is an addressable container; a read-only structural projection is stepped over | `nodeOwnershipOf(...).kind === container` and `addressable` |
| Empty paragraph | one synthetic line from the caret affordance; Up/Down and Home/End all answer it | affordance box + block child boundary |
| Unsupported / read-only structural placeholder | stepped over in projection order; if no addressable block is reached, the boundary or a typed refusal is reported | ownership stamp, not tag names |
| Addressable nested content | the walk leaves the current subtree and descends into the next stamped container | projection-order walk |
| Table cells / list items | list items are ordinary addressable containers and navigate; **table-specific keyboard navigation is not authorized** — where the existing contracts cannot establish a valid structural destination, `navigationBoundaryUnresolved` or `navigationLineUnavailable` is returned | directive §17 exclusion, recorded not approximated |
| Line with no eligible caret | typed refusal naming the gate | directive §5 |
| First / last eligible line | deterministic **no-change**; never a wrap | directive §6.3 |

## 7. Vertical navigation and the preferred horizontal position (directive §6, WP3)

### 7.1 Establishing and carrying the aim

At the start of a vertical sequence the aim is established from the caret the user is actually looking at — the caret box's horizontal position relative to the projected root. It is then **carried** across successive vertical moves. Landing on a shorter line never replaces the aim with that line's endpoint: the aim is clamped *into* the target line for the purpose of that one probe, and the stored value is untouched.

### 7.2 Preferred-position lifecycle (directive §6.2)

| Event | Effect on the preferred position |
|---|---|
| Start of a vertical sequence (no aim in force) | established from validated caret geometry |
| Successive Up/Down | **carried unchanged** |
| Immediate vertical key after a horizontal caret movement | established from the caret the horizontal move left, not from the previous sequence's aim |
| Mouse-driven caret or selection change | released |
| External native selection change with **no** restoration token in force | released — the capture that observes it names a caret elsewhere, and that capture is the synchronous invalidation; the implementation does not wait for a further event |
| Delayed, duplicated or coalesced `selectionchange` for a caret this layer already wrote | **not** released — the capture names the same caret, so the sequence in force is preserved and no obsolete aim is reinstated |
| Logical Left/Right | released, **synchronously at the publish that established the move** — not left to the `selectionchange` that write causes, which arrives as a self event |
| Home / End | released |
| Word navigation | released |
| Document-boundary navigation | released |
| Canonical document mutation | released (generation change invalidates it) |
| Document replacement | released |
| Projection replacement | released |
| Relevant layout change / viewport resize | released |
| Loss of selection ownership | released |
| Session disposal | released |
| Delayed `selectionchange` reporting the selection this navigation just restored | **not** released — qualified by the existing restoration-event qualification mechanism |

The retained value is two numbers plus the snapshot and projection generations that own it. It holds no DOM node, snapshot or projection reference.

### 7.3 The caret-line record (a second, distinct piece of state)

Directive §6.2 governs the *preferred horizontal position*. This milestone additionally retains **one caret-line record**, because §8.2 requires the implementation to "preserve sufficient browser-local presentation information to distinguish the preceding line's end from the following line's start where the browser permits it", and §3 forbids assuming cross-browser geometry agreement.

The record is one entry: `{containerKey, offset, snapshotGeneration, projectionGeneration, left, top, bottom}` where the three numbers are measured **relative to the projected block's own client rect**.

- **Why block-relative:** keyboard navigation scrolls the document between presses (roughly one line height, ~24 px in the Playground). A viewport-relative record would name the wrong line after a scroll. Block-relative numbers survive scrolling; the block's current rect re-materialises them.
- **Why it is needed at all:** the canonical affinity a destination is built with (`upstream` / `downstream`) already distinguishes the two spellings of a soft wrap, but `affinityFor` returns `downstream` for every interior text offset, so a caret *captured* from the browser carries no such distinction — and Firefox attributes it to the line above.
- **Lifecycle:** released by `releasePreferred()` and `releaseGeometry()` on exactly the events in §7.2's table. A visual-line **Home or End releases the preferred position but then refreshes this record** for the boundary caret it just resolved — including on the no-change path, otherwise a Home that moved nothing would destroy the record and the next horizontal press would re-measure and pick the wrong line in Firefox.
- **Cost:** reconstructing the record's viewport box reuses the block's cached line witness, so it costs **zero additional geometry queries** on a warm cache.

### 7.4 The generation-qualified visual-line cache — owned, and explicitly released

Directive §12 requires that caching be qualified by the active snapshot and projection, invalidated on layout change, accounted for, and free of obsolete DOM references. One `getClientRects()` over a block's contents returns one rect per rendered line, so caching that enumeration is what keeps repeated Up/Down navigation from paying a block-proportional scan per keypress.

**Normative rule (WE-M1.4-P.4.2a-R1 Priority 2, F-P42a-03).** Generation qualification prevents a stale entry from being *used*; it does not release the objects the entry holds. Both are required. The cache therefore holds **exactly one entry** — one projected block element plus that block's line boxes, whose count is bounded by `maxNavigationTraversal` — alongside one caret-line record of five numbers and one preferred position of two numbers plus two generations. Nothing else is retained: no browser `Range`, no native `Selection` object, no previous snapshot, no historical line records. The **ownership boundary is the session that constructed the navigator**, and `releaseGeometry()` is called at every lifecycle event that can obsolete the entry: document replacement, projection replacement, an applied canonical mutation, relevant layout invalidation, projection integrity failure, selection ownership loss, session disposal, and a superseded session or attachment.

Reuse is preserved: a warm sequence retains one entry and reuses it, and nothing is cleared merely because a navigation key was pressed. The retained shape is observable as **scalars only** through `EditorSession.navigationGeometry()` (`cacheEntry`, `lineCount`, `blockConnected`, `caretHintEntry`, `preferredEntry`), so "nothing retained" can be asserted without waiting on a garbage collector, and the accessor cannot itself extend any DOM object's lifetime. The cache is reported through `lineCacheHits` **and** `lineCacheMisses`, so a warm row cannot be read as "no work at all".

### 7.5 Caret identity versus endpoint identity (added by WE-M1.4-P.4.2a-R1 Priority 1)

Two different questions are asked of a pair of canonical endpoints, and they take **different** answers:

| Question | Comparison | Owner |
|---|---|---|
| "Does this request claim the selection I hold?" | **exact** — offset, affinity, `container.snapshotId` and every path step (`sameEndpoints`) | the session dispatcher, per InteractionContract §22.6: coordinates are compared exactly, and a difference is a difference |
| "Did the caret move?" | **caret identity** — `container.snapshotId`, each path step and offset, affinity deliberately excluded (`sameCaretEndpoints`) | the selection controller's capture, deciding whether to end a vertical sequence |

**Why they differ.** Affinity records which side of a boundary the coordinate bridge placed the caret on. The same caret is
legitimately reported with either value: the navigator publishes the caret it chose with the affinity its hit test asked
for, and reading the browser's own caret back at that same boundary answers with the other. Comparing affinity for the
second question ends a valid vertical sequence on the second key of every sequence, and the aim is then retaken from the
caret-line record's stored x — which is the aim **clamped into the target line**, i.e. a shorter line's endpoint. That is
the R1 defect, and it is observable only in a real browser.

**Normative rule.** Neither predicate may be substituted for the other's question. Exact comparison must not gate navigation
state invalidation, and caret identity must not be used to validate a request's claimed selection.

**Caveat, stated.** A caret differing from the retained one **only** in affinity at a hard break is the same caret for
navigation purposes. It is the same canonical position, so the only effect is that a vertical sequence continues.

### 7.6 Destination membership (added by WE-M1.4-P.4.2a-R1 Priority 2, F-P42a-01)

**Normative rule.** A bridge-valid canonical coordinate is **not** by itself a valid destination for the requested visual navigation operation. Every successful visual destination must satisfy **both** conditions, proved independently of one another:

1. **canonical coordinate validity** — the coordinate resolves through the current coordinate bridge and passes the ownership gate;
2. **membership** — the destination belongs to the **intended target visual line** and to the structural context that line lives in.

Membership is decided by `acceptDestination()`, which requires that the candidate's owning element is inside the projection and inside the target block, and that the caret's **line-owner** box falls inside the target line's band. It applies to the primary hit-test candidate, the alternate-affinity spelling of the same DOM boundary, the `left`/`right` endpoint resolutions, the `aim ± 2` fallbacks and the shorter-line endpoint resolution — that is, to Up and Down, Shift+Up and Shift+Down, visual Home and End, Shift+Home and Shift+End, and every alternative or fallback candidate. A rejected candidate costs its charge and the search continues; the hit test selects candidates, it never authorizes destinations.

**Boundary direction (added by WE-M1.4-P.4.2a-R1 Priority 2 final correction, F-P42a-01).** For a visual **Home** or **End** gesture, membership in the intended line is **not sufficient**: the candidate must also sit at the **boundary the gesture asked for**. The candidate list for each of those gestures offers the *opposite* edge of the same line as a fallback probe, so an honest hit-test answer at the wrong edge of the right line would otherwise be published — an End press landing at the line's start, and the mirror for Home. `acceptDestination()` therefore takes the requested edge (`end`, `start`, or `null`) and requires `onLineBand && onRequestedEdge`. `onRequestedEdge()` compares the candidate box's left edge against the line's mid-X within the **unchanged** `GEOMETRY_TOLERANCE`, and passes on membership alone where the box is not character-measured — an element or paragraph affordance whose box *is* the whole line, where no edge evidence exists. A plain caret move on a line (`caretOnLine`) asks for no edge and passes `null`. A wrong-edge candidate is rejected and the search continues; it is not adopted and not reported as success.

**Unknown source line.** If the current caret cannot be associated with a valid source visual line, the operation refuses with **`navigationSourceLineUnavailable`**. It must not substitute the block's first or last line, must not publish an unverified selection, preserves the existing selection only when it is independently valid, and must not allow uncontrolled native navigation as a fallback for an owned editing intent.

**Which box proves membership (F-P42a-01 correction).** The caret's *own* box is not a reliable line owner. A collapsed caret `Range` at a soft wrap publishes **two** rects in Chromium — the line above and the line below — and exactly **one** in Firefox, and the Firefox rect is the one belonging to the **line above, at that line's right edge, whatever the caret's canonical affinity is**. The caret's box therefore cannot say which visual line a wrapped caret *begins*.

The rule that holds in both engines is to measure **the character the caret's affinity points at**: an upstream caret belongs to the line of the character **before** it, a downstream caret belongs to the line of the character **after** it. `ownerBoxOf()` does exactly that — `[off-1, off)` for upstream, `[off, off+1)` for downstream — charging one geometry query, taking the highest rect for an upstream probe and the lowest for a downstream one, and falling back to the caret's own box only where there is no such character or the anchor is an element rather than text. This is the §8.2 affinity convention read off the character instead of off the caret, and it agrees with the caret box wherever both spellings are published.

**The line-band test itself was deliberately not relaxed.** Accepting a downstream caret one band above the target "for Firefox" was tried and rejected: it accepts genuinely wrong-line answers. The band test stays strict, and the measurement basis is what changed.

## 8. Visual-line Home and End (directive §7, WP4)

- **Home** targets the current rendered line's start, built with `downstream` affinity first.
- **End** targets the current rendered line's end, built with `upstream` affinity first — so the caret stays on the line the user was looking at rather than moving to the start of the next one.
- For a wrapped paragraph these are the **rendered** line's boundaries, not the paragraph's.
- Explicit line breaks, empty paragraphs and formatted-run boundaries are handled by the same line-box model.
- A Home or End destination must be at the **requested boundary of the rendered line**, not merely on that line (§7.6 boundary-direction rule). A candidate at the opposite edge is refused and the search continues; if no candidate satisfies both conditions the gesture is a `navigationLineUnavailable` destination refusal naming the boundary it could not reach.
- Canonical affinity semantics are **used, not changed**: no affinity value is redefined to mean "visual layout".
- Excluded, as directive §7 states: smart indentation navigation, repeated Home cycling, and code-editor-specific behaviour.

## 9. Word-boundary policy (directive §8, WP5)

**Mechanism.** `Intl.Segmenter` at word granularity over the **container's concatenated projected text**. Because the runs of one paragraph are joined before segmentation, **a formatting-run boundary is not automatically a word boundary**. Non-text projected children contribute exactly one separator character that exists only in the inspection string — a hard break, a tab and an atomic placeholder each contribute exactly one logical unit canonically, so one character is the faithful stand-in for all three. The empty block's caret affordance contributes nothing.

**Destination rule.**

- Forward: if the caret sits strictly inside a segment, stop at that segment's end. Otherwise skip whitespace segments and stop at the end of the next non-whitespace segment.
- Backward: mirror image (segment start; otherwise skip whitespace backwards to the previous non-whitespace segment's start).
- No further word in the container: the paragraph boundary is crossed through the **engine's own cursor** (`moveCursor`), not by continuing the local scan into the next block. A `boundary` status becomes a no-change at the document edge.

**Every destination is a DOM coordinate handed to the coordinate bridge**, which converts UTF-16 offsets through the run's offset map and asks the engine whether the result is a legal caret. A boundary the segmentation placed inside a surrogate pair or a grapheme cluster is therefore **refused rather than adopted** — `Intl.Segmenter` does not produce one, and the bridge is what makes that a checked fact rather than an assumption.

**Representative behaviour, as verified by the unit suite.**

| Input text | Forward destinations (canonical code-point offsets) |
|---|---|
| `hello world foo bar` | 5, 11, 15, 19 — consecutive single spaces are stepped over |
| `a, b.` | 1, 2, 4, 5 — every non-whitespace segment (including punctuation) is a stop |
| `ab` bold + `cd` plain | 4 — one word across a formatting-run boundary; **not** 2 |
| `A` + U+1F60D + ` ` + `B` | 1, 2, 4 — the emoji is one unit; the pair is never split (5 UTF-16 units, 4 code points) |
| `e` + U+0300 + `x` + ` ` + `y` | 3, 5 — the combining sequence is one cluster; offset 1 would split it and is refused |
| `안녕hi` | strictly increasing valid carets terminating at 6 — the **count** of Hangul/Kanji stops is locale-dependent, so only the invariant is asserted |

**Locale honesty (directive §9).** The segmenter's locale is `undefined`, i.e. the runtime default. This contract therefore makes **no locale-independent segmentation claim**, and no claim that this policy matches Microsoft Word or any operating-system editor. Apostrophes and hyphens follow the host ICU's word rules (in the tested Chromium and Firefox builds, `don't` is one segment and `well-known` is segmented as ICU reports it); the policy is deterministic *within* a given browser and ICU build, which is what the directive requires.

**Resource limits.** Text inspection is charged against `maxNavigationTextChars` **before** the text is appended, so a paragraph above the gate costs a comparison and a refusal rather than a large allocation on every Ctrl+Right. Segment count is bounded by `maxNavigationTraversal`. Authored text is never normalized, and no canonical text is duplicated beyond the one block being navigated.

## 10. Document-boundary navigation (directive §9, WP6)

The projected DOM supplies only a **candidate**: the first or last *addressable* position in projection order, where "addressable" is the renderer's own stamp — a projected run's text node or an empty block's caret affordance. Placeholders, labels, line breaks, tabs and read-only structural projections are skipped, which is what keeps Ctrl+Home from selecting an inaccessible placeholder.

The candidate is converted through the bridge, and then the **engine's own cursor** is asked whether the caret can move further in that direction. A `boundary` status is what makes the candidate the document's edge; if the cursor can still move, this module follows the engine's story order — never its own — for a bounded number of steps. The assumption that the first DOM text node is the first canonical position is therefore **tested, not trusted** (directive §9). If the engine cannot establish the edge within `maxNavigationTraversal`, the result is `navigationBoundaryUnresolved` — reported rather than answered by inventing a new canonical traversal contract.

## 11. Selection semantics (directive §10, WP7)

### 11.1 Collapsed selection
Navigation moves the caret to a validated destination; the resulting canonical selection stays collapsed.

### 11.2 Noncollapsed selection — the collapse-and-move policy
**The reference endpoint is the current `focus`.** An unshifted visual-line, word or document-boundary navigation collapses to the focus and moves from it **in one operation** — the destination is computed from the focus, and both anchor and focus are then set to that destination. Collapsing first and then moving from the paragraph's start would give a different destination; the tests pin this for both forward and backward selections (focus 35 → 65 forward; focus 5 → 35 backward). The accepted P.3 Left/Right collapse behaviour is unchanged.

### 11.3 Shift navigation
The original canonical **anchor is preserved**; only the focus moves. The pair is then re-created through `engine.createSelection`, which recomputes direction and the ordered range, so extension, reduction, crossing the anchor and direction reversal all work. The native write is `setBaseAndExtent(anchor…, focus…)` — base/extent order is anchor/focus order — so the direction the user had is the direction the browser is left with. A selection is never reconstructed from an unordered DOM Range.

### 11.4 Restoration failure
Both endpoints are validated through the engine and the bridge **before** anything is written, and the native write is verified — the accepted P.3 restoration path (R1-04), reused rather than duplicated. If the browser rejects the endpoints: the previous selection is retained **only where it remains independently valid** (generation and native representation re-checked); otherwise the active selection is reported unavailable. No caret is fabricated, nothing is silently relocated, and no canonical content is mutated.

### 11.5 Toolbar and editing integration
Navigation publishes through the same selection path, so the transient formatting command target is invalidated exactly as the accepted P.3 rules require, and toolbar state reflects the new canonical selection. Typing, deletion and formatting immediately after navigation operate at the newly established position (verified in real browsers).

### 11.6 No-change is a first-class outcome
At a document or line boundary the result is `no-change`: the selection is left exactly as it was — not republished, not collapsed, not relocated — and **no native write is made**, so a key that moved nothing cannot provoke a delayed `selectionchange`.

## 12. Scrolling and caret visibility (directive §11, WP8)

`ensureCaretVisible` runs **only after** both the canonical and the native selection are written and verified, and its outcome can never change the navigation's: a skipped scroll is never a failed navigation.

- It scrolls only on an axis the caret has actually left, using the caret's own collapsed-range box against the projected root's box.
- `behavior: 'auto'` is passed explicitly because the Playground's Bootstrap reboot sheet sets `scroll-behavior: smooth`, which would otherwise race repeated keypresses (the same root cause that closed the P.3 harness defect).
- Tolerance is applied to the **overshoot**, not to the caret box, so a caret just inside the viewport is not scrolled.
- The caret scrolled to is the one this navigation just established — never an obsolete one.
- The preferred horizontal position is preserved across vertical scrolling.
- Layout queries are charged against `maxNavigationScrollQueries`; exhausting it skips the scroll and reports it.
- No new pagination or scrolling architecture is introduced, and normal scrolling outside the editor is untouched.

Reported statuses: `visible`, `scrolled`, `no-box`, `budget`, `unsupported`, `no-caret`, `no-viewport`.

## 13. Resource accounting (directive §12, WP9)

Six new browser-local gates, resolved once into the session's effective allowance record and enforced by reference. **No existing engine or coordinate-bridge allowance was widened**, and **no P.4.2a gate value changed** in Priority 2 — the sixth gate bounds work that P.4.2a performed without charging it.

| Gate | Purpose | Default | Hard maximum | Exhaustion behaviour |
|---|---|---:|---:|---|
| `maxNavigationGeometryQueries` | `getClientRects` / `getBoundingClientRect` calls | 96 | 1 024 | `navigationBudgetExceeded`, naming the gate and the count |
| `maxNavigationCandidates` | caret destinations examined through the bridge | 48 | 512 | `navigationBudgetExceeded` when the gate trips; running out of candidates without a gate trip is a **destination** refusal, never reported as line unavailability |
| `maxNavigationTextChars` | UTF-16 units of projected text inspected for word segmentation | 8 192 | 65 536 | `navigationBudgetExceeded` (charged before allocation) |
| `maxNavigationTraversal` | projected nodes or engine cursor steps traversed | 4 096 | 65 536 | `navigationBudgetExceeded`; **never** reported as a document boundary |
| `maxNavigationLineGroupComparisons` | vertical-overlap comparisons while grouping rendered rects into visual lines | 8 192 | 131 072 | `navigationBudgetExceeded`, naming this gate |
| `maxNavigationScrollQueries` | layout queries spent keeping the caret visible | 2 | 32 | scroll skipped and reported; **not** a navigation failure |

`maxNavigationLineGroupComparisons` (added by WE-M1.4-P.4.2a-R1 Priority 2, F-P42a-04) is **derived** rather than chosen: the grouping pass costs roughly one comparison per rendered rect plus one per already-open line a box can still reach, and the rect count is itself charged against `maxNavigationTraversal`, so the bound is twice that gate at both default and ceiling. It stays proportional to the work it bounds instead of becoming an independent policy knob.

**Pre-charge rule (Priority 2).** Every gate is checked **before** the work it bounds — including the scroll geometry query and the grouping pass. An operation must not perform one further expensive step and only then report that the allowance was exceeded.

**Performed-work rule (Priority 2 final correction, F-P42a-04).** A gate that **declines** work leaves the performed-work counter unchanged: the counter names only measurements the operation actually issued, and a diagnostic must never report a query the host was not asked for. The same applies to derived counters — a geometry query that was declined does not make the line record it would have built a cache miss. Exhaustion is reported through an explicit exhaustion flag rather than by re-deriving it from a counter, so "performed" and "attempted" cannot be conflated. No gate value changed.

**Ordering rule that keeps diagnostics honest:** `lineBoxesOf` returns an empty array when the geometry gate trips, so the allowance check must be evaluated **before** the "no visual line" refusal. Both `moveVertically` and `moveWithinLine` do this, so an exhausted budget reports `navigationBudgetExceeded` with its count rather than masquerading as `navigationLineUnavailable`. Priority 2 extends the same discipline to the other three confusions P.4.2a left open: structural traversal exhaustion is never a successful document-boundary navigation, word-traversal exhaustion is never reported as `Intl.Segmenter` being unavailable, and candidate exhaustion is never disguised as ordinary line unavailability.

**Retained state, bounded:** the preferred horizontal position (two numbers + two generations), one caret-line record (five numbers + two generations + one live projected node key), and **one** generation-qualified visual-line cache entry (§7.4). All are released on replacement, layout change, ownership loss and disposal, and the release is explicit rather than left to a generation check. No snapshot, projection or historical geometry is retained.

**Exhaustion preserves canonical content** and leaves selection state either valid (previous selection retained) or explicitly unavailable. No exhaustion path publishes a selection or initiates a document transaction.

## 14. Diagnostics (directive §13, WP10)

The Playground's existing bounded report gains navigation fields, all scalars: `navigationKey`, `navigationGesture`, `navigationStatus`, `navigationCode`, `navigationReason`, `navigationSourceOffset`, `navigationDestinationOffset`, `navigationDestinationAffinity`, `navigationPreferredX`, `navigationPreferredEstablished`, `navigationGeometryQueries`, `navigationHitTests`, `navigationCandidates`, `navigationLineSteps`, `navigationBlockSteps`, `navigationBridgeConversions`, `navigationDelegatedCalls`, `navigationTextChars`, `navigationSegments`, `navigationTraversal`, `navigationLineCacheHits`, `navigationScrollStatus`, `navigationScrollQueries`, and the cumulative `navigations` / `navigationRefusals` / `navigationNoChanges` counters. Priority 2 adds **`navigationLineGroupComparisons`** and **`navigationLineCacheMisses`**, so a warm row cannot be read as "no work at all" and the grouping work the corrected accounting bounds is visible in the served page. No DOM node, snapshot, geometry collection or document content is retained. **No new permanent toolbar or developer panel was added** — the fields ride the existing report, and a `navigate` request action exists only so tests can drive the same classification function.

## 15. Refusal code register (new in this milestone)

| Code | Meaning | Guarantee |
|---|---|---|
| `navigationCapabilityUnavailable` | a required browser geometry or segmentation entry point is absent | no logical-offset approximation is substituted; **word-traversal exhaustion is never reported through this code** |
| `navigationLineUnavailable` | a visual line was found but no eligible caret on it passed the bridge | the adjacent-block policy is followed a bounded number of times, then reported; nothing is relocated; **candidate exhaustion is never reported through this code** |
| `navigationBudgetExceeded` | a navigation allowance was exhausted | names the gate and the count; canonical content and prior selection untouched; **never reported as a document boundary** |
| `navigationBoundaryUnresolved` | the first/last caret of the active story could not be established through the published engine cursor | reported rather than answered by a new canonical traversal contract |
| `navigationSourceLineUnavailable` | **added by Priority 2 (F-P42a-01)** — the caret the navigation was asked to move from could not be associated with a visual line of the block that owns it | the block's first or last line is **not** substituted; the existing selection survives only when independently valid. It is *not* `navigationLineUnavailable`, which says a line was found but no eligible caret on it |
| `selectionRestoreUnverified` | **added by Priority 2 (F-P42a-05)** — the browser was asked for a validated selection pair, the write did not throw, and an independent readback shows endpoints that do not name the intended selection | the proposed selection is not published as authoritative. It is distinct from `positionUnmappable`, where the browser refused the write outright. Compatibility: a host that only reads `ok` sees the same refusal it always did; a host that switches on the code gains a third restoration-failure name alongside `positionUnmappable` and `selectionStale`. Readback equivalence is decided at caret identity, not at container-and-offset alone: at a line break both DOM spellings convert to the same container and offset, so the readback additionally measures **one caret box per boundary** through the existing bounded browser-local geometry and applies the same vertical-overlap test used to group a block's rendered rects into visual lines — a caret shown to be on another visual line is refused, while a caret that stays on the same visual line under a different DOM representation or affinity is accepted (`see WE-M1.4-P-InteractionContract.md` §27.10, and `WE-M1.4-P.4.2a-R1-Priority2-Completion.md` §18 for the closure that replaced the earlier character rule) |

Pre-existing codes reused for navigation refusals: `selectionStale`, `outsideProjection`, `positionUnmappable`, `snapshotStale`, `projectionStale`, `staleNode`, `navigationUnsupported`. **The canonical engine's refusal contract is unchanged** — every code above is browser-local.

## 16. Browser and OS coverage claims (directive §14.4)

**Claimed:** the navigation behaviour in this contract is verified on **Windows** against **Chromium** (the repository's required Playwright browser environment) and **Firefox**, with the **complete navigation suite green on both at 58/58** at the Priority 2 delivery head. The Firefox result is load-bearing here rather than decorative: the destination-membership rule (§7.6) exists in its current form because Firefox publishes one caret rect at a soft wrap where Chromium publishes two, and two unit cases pin that shape explicitly.

**Not claimed:** macOS or Linux interactive behaviour; Safari; Microsoft Edge (not installed in the verification environment); locale-independent segmentation; complete bidirectional or vertical-writing-mode navigation. Directive §14.4's "do not claim cross-browser compatibility solely from Chromium automation" is honoured by running the suite on Firefox as well and by stating the difference in caret geometry that Firefox exposed.

**Recorded, not absorbed:** the **full** Firefox Playground suite is **not** green — **189 passed / 13 failed**, being the identical inherited `editing.spec.ts` set recorded in `WE-M1.4-P-VerificationPlan.md` §21.4 plus two `layout.spec.ts` cases whose membership changes between runs of the same tree. **A green navigation subset is not a green full Firefox suite.** See `WE-M1.4-P.4.2a-R1-Priority2-Completion.md` §11.2.

## 17. Explicitly out of scope (directive §17)

Canonical engine changes; DJSON specification changes; IME composition (reserved for P.4.2b); pending marks; undo/redo or history; rich clipboard; new formatting capabilities; foreground-colour/highlight compatibility correction; paragraph or block formatting extensions; image editing; table-specific editing or navigation commands; Page Up/Down navigation; comprehensive bidirectional visual-navigation redesign; pagination or fixed-layout editing; incremental rendering redesign; production article editor integration; changes to the existing v1 editor.

Existing logical Left/Right behaviour, **including its documented limitations**, is preserved unchanged.
