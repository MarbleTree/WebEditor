# WE-M1.4-P.3 — Interactive Editing and Basic Formatting: completion record

**Status:** **implementation complete, verified and architecturally accepted** at repository head
`9c349547c3b8ffa67baba07a5488a5a8edbba7d2` on Linux CI run **121 (`49442362391`)**, with all ten review findings
**F-P3-01 … F-P3-10** closed and **no further corrective milestone required**; **product-owner usability verification
remains pending** — see §23. No canonical capability gap and no contract conflict blocked implementation, so WP1–WP7
proceeded as the directive directed and **no architectural checkpoint was created** (directive §2.4).
**Date:** 2026-12-14
**Revision:** 1.6 — revision 1.0 was written before the delivery was pushed; revision 1.1 records the two Linux CI
failures on the delivered head, the verification-harness corrections that close them, and the green run, in §18; revision 1.2
records the owner's acceptance of those corrections and the architectural-review correction delivery in §§18–19; revision 1.3
records, in §19, the candidate sites for the two findings that remain open pending the review directive; revision 1.4 records
the final architectural correction directive and the four findings it closes, in §20; revision 1.5 records the final review
confirmation and the three properties it asked to be proved at source level, in §21; revision 1.6 records the ownership
lifecycle closure directive and the two properties it asks to be proved at source level, in §22; revision 1.7 records
the architectural acceptance of P.3 at head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2`, the closure of all ten findings and
the distinction between architectural acceptance and product-owner usability acceptance, in §23.
**Directive:** `milestones/WE-M1.4-P.3-Directive.md` revision 1.0, preserved verbatim in the repository by this checkpoint's
WP0.
**Plan:** `WE-M1.4-P.3-ImplementationPlan.md` revision 1.0.

## 1. Commit identities

| Role | Commit |
|---|---|
| Baseline | `822c8c0d6b61d3673f4a89a3cdda7055ee90a383` — `master`, clean working tree, verified green by **baseline CI run 107 (`49086291862`)** |
| Implementation and documentation delivery | `051336b28c4f4785c2bfc2653eee210fe48800ab` — pushed as one delivery; **Linux CI run 108 (`49191886828`)** on that head **failed**, and two verification-harness corrections, `1e0243088139f44e7f2279d5739430d107b02037` and `6481ce9fea7884a9fb294f35abea8faa7668ab6c`, make **run 110 (`49219630073`)** green on the second of them. See §18. |
| Inherited P-series head this work consumes | `b2e1fb942173868792f3f7bfbf372c293416eb20` — the head at which WE-M1.4-P.2c and WE-M1.4-P.2c-R1 were formally accepted (Linux CI run 105, `49079847505`) |
| Architectural-review correction delivery | `95ef68fe3ccff1373700226d0bd6e8cf029e8abc` — F-P3-07 and F-P3-08 in the browser layer with ten regression cases; F-P3-10 in the verification plan. See §19. |
| Final architectural correction delivery | `33d53aa64fb57ce3cf9708fbbfda677e5b89aae4` — F-P3-06, F-P3-07, F-P3-08 and F-P3-09 in the browser layer, with 28 new unit cases, 6 new Playground real-browser cases, the directive preserved verbatim and InteractionContract §23. See §20. |
| Review-confirmation source corrections | `a64a5a712e78af55ee18d42cdd3fe4a7369b3cea` — the projection-integrity check, the null-canonical-selection refusal and the document-replacement invalidation mechanism, with the record and date corrections; **Linux CI run 117 (`49415819891`)** green. See §21. |
| Ownership lifecycle closure delivery | `f9ad12fc9897076d128511615621841f0722d575` — F-P3-07 non-consuming toolbar inspection and the same-generation supersede rule, and the current-native-selection proof at the dispatch boundary, with 6 new unit cases, 3 new Playground real-browser cases and the directive preserved verbatim. See §22. |

The baseline was re-verified before any edit: the tree was clean at `822c8c0d…`, the canonical engine artifact already measured
**389 556 bytes / SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, and the inherited suites were
run green (2 605 unit tests, 130 .NET tests, 53 fixtures, 4 engine Playwright tests, 9 Blazor interop tests, 70 Playground
browser tests) before the first line of P.3 source was written.

## 2. Work-package dispositions

| WP | Disposition | Where |
|---|---|---|
| **WP0** preparation and inherited findings | **complete** — directive preserved verbatim; implementation plan authored; **F-P3-01** and **F-P3-02** corrected in code and recorded normatively; **F-P3-03** and **F-P3-04** documentation corrections preserved unchanged | `milestones/WE-M1.4-P.3-Directive.md`, `WE-M1.4-P.3-ImplementationPlan.md`, InteractionContract §22 |
| **WP1** controlled editing and transaction dispatch | **complete** — controlled `contenteditable` in the Playground, session-level canonical transaction dispatcher over the seven command kinds, all five outcome policies, ordinary `beforeinput` text insertion | `browser/src/editing.ts`, `session.ts` `transact()` |
| **WP2** deletion and selection replacement | **complete** — grapheme-boundary Backspace/Delete, paragraph-boundary merges, `replaceSelection` over forward and backward selections | `browser/src/editing.ts` `deleteCommand`, `mergeCandidate` |
| **WP3** paragraph editing | **complete** — `splitBlock` with a session-authored deterministic `newId`, `mergeBlocks` with the caret at the canonical join, TD-68 empty-paragraph behaviour preserved | `browser/src/editing.ts` `splitCommand`, `session.ts` `authorNewId()` |
| **WP4** basic inline formatting | **complete** — all nine required marks end to end through `setMarks`/`clearMarks`, toggle semantics from snapshot queries, palette colour and highlight visibly rendered, safe hyperlinks, clear-formatting, collapsed-selection refusal backstop | `browser/src/formatting.ts`, `browser/src/renderer.ts` |
| **WP5** practical formatting toolbar | **complete** — toolbar separated from the diagnostic controls, transient generation-qualified command target captured on `mousedown`, bounded toolbar state, real mouse and keyboard operation verified | `WebEditor/Components/PlaygroundPanel.razor`, `playground/src/host.ts` |
| **WP6** basic clipboard operations | **complete** — canonical plain-text copy, cut with write-before-delete ordering, single-line paste, the §8.4 format policy, and the three concerns kept logically separated for future rich-text work | `browser/src/clipboard.ts` |
| **WP7** integrated verification | **complete** — 33 required real-browser scenarios, canonical verification of every applied and refused operation, performance observations, resource accounting, artifact and CI verification | `e2e/playground/editing.spec.ts`, this record §§10–13 |

## 3. F-P3-01: current editor ownership

The inherited `ownsCaret()` behaviour treated **a retained canonical selection of the current generation** as evidence that
the browser caret was inside the editor. It is not: it says where the layer last put a caret, not where the browser's caret
is now. That shortcut is removed.

Before intercepting an editing or navigation event, `SelectionController.establishCaret()` establishes, in this order:

| # | Condition | Consequence when it fails |
|---|---|---|
| 1 | A session and a current projection exist | `not-applicable` — the event is left entirely to the browser |
| 2 | The browser has a native selection at all | `no-native-selection` — nothing is claimed |
| 3 | **Both** native endpoints resolve to nodes inside the current projection | `outside-projection` → published as `playground.selectionOutsideProjection` |
| 4 | The retained canonical selection is qualified by the **current snapshot and projection generations** | `stale` → `playground.selectionStale`, the selection is dropped |
| 5 | The event target and the current focus are inside the editor | `target-outside` / `focus-outside` |
| 6 | The native endpoints resolve **exactly** to canonical positions | `unresolvable` — no caret is fabricated |

An **outside or straddling** native selection therefore never authorizes a document mutation: it clears active canonical
selection ownership and publishes a bounded diagnostic. The P.2c-R1 rule that an outside native selection clears ownership
is **not weakened**, and the P.3 toolbar command target does not reopen it — see §6.

`targetOwnershipOf` answers `not-applicable` for `document`, `documentElement` and `body` targets. Those are the targets
Chromium reports for page-level keyboard and clipboard events; treating them as foreign would have suppressed every
editor-owned keystroke, and treating them as owned would have authorized events from anywhere on the page. The endpoint
gate, not the target identity, is what establishes ownership.

**Formatting toolbar interaction is a separate, explicitly owned command path** (§6), not an extension of the caret gate.

## 4. F-P3-02: event authority and cancellation

One authoritative event path per editing intent, named in a table rather than implied by listener registration order.
`IntentSlot` is keyed on `{gesture, epoch, snapshotGeneration, projectionGeneration}` and every event reaching a handler
carries an explicit **authority** of `primary` or `secondary`.

| Event | Primary authority | Secondary handling |
|---|---|---|
| Ordinary text insertion | `beforeinput` | `input` for the same gesture is secondary → suppressed or recovered, never dispatched |
| Backspace and Delete | `keydown` | `beforeinput`/`input` `deleteContent*` are secondary |
| Enter | `keydown` | `beforeinput` `insertParagraph` is secondary |
| Left/Right and Shift navigation | `keydown` | handled by `SelectionController`, never by the editing handler |
| Copy, cut and paste | Clipboard events | `beforeinput` `insertFromPaste` / `deleteByCut` are secondary — the editing host cancels them and never dispatches them |
| Formatting | Explicit toolbar commands | no browser event is a formatting authority |
| Unexpected native mutation | `input` and mutation observation | never a dispatch path |

For **editor-owned mutation intents**: supported cancelable events are cancelled **before** dispatch; unsupported cancelable
mutation events are cancelled; a non-cancelable unexpected mutation is a **recovery condition**; native mutation is
**never** a fallback after engine refusal; and a secondary event for an already-dispatched intent is suppressed.

For **editor-owned navigation**: Left/Right and their Shift variants use the accepted canonical navigation path; native
default behaviour is cancelled when handling these keys **including on typed refusals**; unsupported visual, vertical, word
and page navigation are explicitly diagnosed (`playground.navigationUnsupported`) and cancelled **within the owned editing
context**; Home/End remain deferred for P.3 and are refused by name rather than approximated from logical offsets.

**Outside the editor nothing is intercepted.** The cancellation scope is gated on `SelectionController.setEditingContext`
and on the F-P3-01 ownership gate, so unrelated keyboard, navigation and clipboard events keep browser behaviour — which
is what the inherited P.2c assertions still verify.

**Reentrancy (directive §9.4).** The contract's boolean reentrancy guard is replaced, not extended. A guard held for the
duration of a dispatch cannot classify a delayed, duplicated or coalesced event that arrives *after* the guard is gone, so
`runIntent` classifies by authority and consults the slot: a secondary event that is **not** a duplicate of the last
dispatched gesture is treated as an unexpected native mutation (`recoverMutation`) rather than dispatched. `playground.reentrant`
is emitted only for a genuine duplicate. The slot holds one record, not a history.

**Reconciled older InteractionContract rules.** §22 records the amendment normatively: S-17's "do not cancel deferred
navigation keys" is narrowed to the owned editing context; the §3.2 reentrancy note is superseded by generation-qualified
intent authority; and the §3.1 `beforeinput`-is-the-authority-for-text rule is scoped to ordinary insertion, with `keydown`
the authority for deletion and Enter.

## 5. Canonical transaction and projection lifecycle

`EditorSession.transact(command)` is the **only** path from a browser intent to a document change. It calls
`applyTransaction` **exactly once** per accepted intent, over the seven existing command kinds — `insertText`,
`deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks` — and never constructs a
speculative document mutation or an intermediate snapshot.

| Outcome | Behaviour | Verified by |
|---|---|---|
| **Applied** | adopt the accepted result snapshot; advance the snapshot generation; prepare and publish the corresponding projection; map the selection through the accepted mapping APIs; restore the resulting canonical selection | scenarios 1–18, 22–25, 31 |
| **No-change** | preserve snapshot identity; preserve a valid selection; do not rebuild the projection | the engine's own empty-edit short circuit, observed as `commandsApplied: 0` with the generation unchanged |
| **Refused** | preserve the origin snapshot; preserve the previous selection while valid or safely restore it; publish a bounded typed diagnostic; **never** fall back to native editing | scenarios 19–20, 26–27 |
| **Applied with an unmappable selection** | keep the applied canonical result; clear the unavailable selection state; publish `playground.selectionUnmappable`; **never** fabricate or silently relocate a caret | bridge suite; the code is declared and reachable |
| **Applied with a projection failure** | keep canonical and displayed state explicitly distinguished; do not continue editing against a stale projection; publish `playground.projectionFailed` and enter a safe non-editable state until a successful projection recovery; **never** silently roll back an accepted canonical result | `session.ts` outcome branch; editing suspended until re-projection |

**Post-transaction selection mapping** follows InteractionContract §6 exactly: `insertText` → downstream at the insertion
point; `replaceSelection` → `startOffset + insertedLength` downstream; `splitBlock` → tail start downstream;
`deleteSelection` → mapped start; `mergeBlocks` → the join; `setMarks`/`clearMarks` → the whole selection preserved.

### 5.1 The caret-affinity correction

The accepted mapping engine replays an insert step using the affinity carried by the **supplied** position
(`src/transactions/mapping.ts:551`), while `mapPosition`'s `affinity` **option** labels only the returned position
(`:710`). The accepted affinity rule B-19 (`browser/src/selection.ts:558`) resolves a caret at the end of a **nonempty**
container as `upstream`. A dispatcher that supplied the pre-command position and passed the policy affinity as an option
therefore mapped the caret to a point **before** the text it had just inserted — visible to a user as typing `tail` into an
empty paragraph producing `tila`.

The fix is in the browser layer: `mapPostTransactionSelection` constructs the supplied position **with** the policy affinity
for the command kind in force. **The engine, its mapping rules and its artifact are unchanged** — this is the session using
the published contract correctly, and it is recorded because it is a session-lifecycle matter rather than an interaction
detail.

## 6. Selection preservation and the toolbar command target

The toolbar captures a **transient command target** on `mousedown` (`playground/src/host.ts` `onToolbarPress`), because
focusing a `<select>` or a text input to choose a colour or a URL discards the native selection the command is about.

| Property | Guarantee |
|---|---|
| Capture point | `mousedown`, before focus moves — so the selection the person made is the selection the command gets |
| Qualification | the target is bound to the snapshot **and** projection generation at capture |
| Revalidation | `formatting.currentTarget()` re-resolves it before dispatch; a stale or invalid target is rejected with `playground.selectionStale` |
| Release | after completion, cancellation, unrelated document replacement or disposal |
| Scope | `formatting.selectionForRequest()` prefers a valid retained target; **the editing host never calls it**, so a retained target cannot be consumed by an unrelated keyboard event |
| Not a second selection | the layer's active canonical selection remains the single one; the target is a bounded command argument |

For simple pointer-operated formatting controls the native selection is preserved directly, with no target captured at all.
The P.2c-R1 rule that an outside native selection clears active canonical selection ownership is unchanged.

Toolbar state is derived from **canonical selection content** — never from rendered CSS — and reports `applied`,
`not-applied`, `mixed` or `unavailable`. Inspection is bounded by `maxProjectedNodes`, the applicable allowance
(`PresentationAllowances` carries no selection-content allowance of its own, and inventing one would be an unauthorized
budget); an inspection that cannot complete within it reports **`unavailable`**, which is deliberately distinct from
`mixed`.

## 7. Supported and refused editing intents

### 7.1 Supported

| Intent | Command | Authority |
|---|---|---|
| Ordinary text insertion, collapsed selection | `insertText` | `beforeinput`, `event.data` |
| Typing over a selection | `replaceSelection` | `beforeinput` |
| Backspace / Delete, collapsed | `deleteSelection` over a grapheme boundary, or `mergeBlocks` at a paragraph edge | `keydown` |
| Backspace / Delete over a selection | `deleteSelection` | `keydown` |
| Enter at a valid collapsed caret | `splitBlock` with a session-authored `newId` | `keydown` |
| Backspace at paragraph start / Delete at paragraph end, compatible neighbours | `mergeBlocks` | `keydown` |
| Copy / cut / paste | canonical plain-text extraction, `deleteSelection`, `insertText`/`replaceSelection` | Clipboard events |
| Nine inline marks | `setMarks` / `clearMarks` | toolbar commands |
| Left / Right and Shift variants | accepted canonical navigation | `keydown` |

Insertion-format inheritance follows the engine's existing affinity rules. **No pending typing marks** are implemented.
Valid Unicode text is supported through the accepted engine constraints.

### 7.2 Refused, with the code each produces

| Intent | Code |
|---|---|
| Enter over a noncollapsed selection | `playground.intentUnsupported` |
| Shift+Enter soft break | `playground.intentUnsupported` (deferred; a literal newline is not a canonical inline) |
| Tab authoring | `playground.intentUnsupported` (deferred; a literal tab is not the canonical `tab` inline) |
| Word-granular deletion (Ctrl+Backspace / Ctrl+Delete) | `playground.intentUnsupported` — would introduce a competing word segmentation (AD-P05) |
| Up / Down / Home / End / PageUp / PageDown / platform word navigation | `playground.navigationUnsupported`, refused by name |
| IME composition (`compositionstart`, or any input reporting `isComposing`) | `playground.compositionUnsupported` |
| Native undo/redo (`Ctrl+Z` / `Ctrl+Y` keydown and the `historyUndo`/`historyRedo` `beforeinput` types) | `playground.historyUnsupported` |
| Native browser formatting (`formatText*` `beforeinput` types) | `playground.intentUnsupported` |
| An unlisted `inputType` | `playground.inputTypeUnknown` — a new browser behaviour cannot become an unreviewed mutation path |
| A deferred mark kind, an out-of-palette colour, an unsafe URI | `playground.markUnsupported` |
| Formatting with a collapsed or unavailable selection | `playground.intentUnsupported`, with the dispatcher retaining a typed refusal backstop |
| A stale or absent command target | `playground.selectionStale` |
| HTML without plain text, an image or file entry, content the plain-text policy cannot render | `playground.clipboardFormatUnsupported` |
| A multiline paste | `playground.clipboardMultilineUnsupported` |
| A secondary event for an already-dispatched intent | `playground.reentrant` |
| A non-cancelable native input or an unexpected DOM change | `playground.domMutationRecovered`, then recovery |
| A native selection with an endpoint outside the projection | `playground.selectionOutsideProjection` |

Heading conversion, list creation and other block transformations are not offered at all, so there is nothing to refuse.

## 8. Formatting coverage

| User feature | Canonical mark | Toolbar control | Renderer class |
|---|---|---|---|
| Bold | `bold` | toggle | `.we-bold` |
| Italic | `italic` | toggle | `.we-italic` |
| Underline | `underline` | toggle | `.we-underline` |
| Strikethrough | `strike` | toggle | `.we-strike` |
| Superscript | `superscript` | toggle | `.we-sup` |
| Subscript | `subscript` | toggle | `.we-sub` |
| Text colour | `color` with `ColorValue` | 8-value palette + removal | `.we-ink`/`.we-paper`/`.we-accent*` via `COLOR_TOKENS` |
| Highlight | `highlight` | 5-value palette + removal | `.we-highlight*` via `HIGHLIGHT_TOKENS` |
| Hyperlink | `link` | URL entry + removal | `.we-link-inert` |

`setMarks` and `clearMarks` are the only commands used; the existing canonical mark payload definitions remain authoritative,
and no new mark property, colour representation or style semantics were invented.

**Toggle semantics.** If all applicable selected text already carries the requested mark, the mark is removed; otherwise it
is applied to the applicable selected text. Current state is determined through accepted snapshot queries
(`Snapshot.inlineContentOf`, `selectRange`), **never** by inspecting rendered CSS.

**Payload marks.** `color`, `highlight` and `link` are in `PAYLOAD_REQUIRED_MARK_TYPES`: a payload-less command may only
*remove* those kinds. Colour and highlight values are confined to the renderer's own token tables; link values pass through
the single existing URI gate (`uriPolicy.classifyHref`, which accepts only `#`-fragment and `https://` targets).

**The colour and highlight correction.** The renderer previously styled a `highlight` mark with one hard-coded background
and ignored the mark's own colour value, so a canonical highlight colour could be **stored without ever being visibly
rendered** — the exact claim directive §6.3 forbids. The `highlight` case now resolves through `HIGHLIGHT_TOKENS` with the
same unmapped fallback the `color` case already used, and four missing classes were added to the renderer's inline
stylesheet. `COLOR_TOKENS` and `HIGHLIGHT_TOKENS` are the single authority for what a colour looks like, so the toolbar
palette, the renderer and the verification suite name the same set. Scenarios 15 and 16 assert the **computed** colour and
background, not merely that a mark was stored.

**Clear formatting** removes exactly `CLEAR_FORMATTING_MARKS` — the nine exposed kinds above, in `P3_MARK_CONTROLS` order.
It does **not** remove deferred mark kinds (`font`, `fontSize`, `style`, `hidden`), revision-family metadata, protected
content, unsupported extension metadata, or unrelated block and document properties. Scenario 18 uses a `code` mark —
authorized but deliberately **not** in `CLEAR_FORMATTING_MARKS` — as the fixture's "unrelated metadata" and asserts it
survives.

**Deferred formatting** — font family, font size, paragraph alignment, heading conversion, list authoring and advanced
styles — remains outside P.3. The other already authorized canonical mark kinds remain readable and preserved without new
toolbar controls.

## 9. Clipboard coverage

| Operation | Policy |
|---|---|
| **Copy** | plain text constructed from **canonical document content** — `selectRange` fragments plus `inlineContentOf` occurrences — never `innerHTML` and never uncontrolled DOM selection text. Slicing is by **code point**, not UTF-16 unit. If selected content cannot be represented faithfully under the plain-text policy, the operation is refused explicitly rather than silently omitting it |
| **Cut** | the same extraction policy; the clipboard representation is **written and read back** before `deleteSelection` is dispatched. If the write fails, nothing is deleted. If canonical deletion is then refused, the document is preserved and the refusal reported — clipboard and document state are **not** claimed to be externally atomic |
| **Paste** | single-line plain text: `insertText` for a collapsed selection, `replaceSelection` for a noncollapsed one. Clipboard events are authoritative; `beforeinput` `insertFromPaste` is cancelled by the editing host so the same intent cannot dispatch twice |

**Format policy (directive §8.4).** Plain text: supported within the single-line restrictions. HTML plus plain text: the
plain-text representation is used. HTML without plain text: refused. Multiline text: refused. Images and files: refused.
Empty text: **no-change**, including when a noncollapsed selection exists. Unsupported or oversized content: typed refusal.
Clipboard HTML is never parsed or injected, and pasted text is never silently truncated.

`DataTransfer.setData` returns `void` in the DOM typings, so write success is proven by reading the payload back
(`getData('text/plain') === text`) rather than by the call's return.

**Future rich-text architecture.** Format detection, content conversion and canonical transaction dispatch are kept
**logically separated** in `browser/src/clipboard.ts` so that adding rich text later does not re-open the P.3 clipboard
contract. Future rich-text support will convert supported external representations into canonical DJSON content and dispatch
that content through the accepted transaction surface. This is recorded as a high-priority product requirement in
`WE-FUNCTIONAL-PARITY.md` §5, following the formatting and structured-insertion capabilities it depends on. **No
speculative HTML-to-DJSON converter exists in P.3.**

## 10. Verification results

### 10.1 Inherited baseline preserved

| Suite | Baseline | P.3 |
|---|---|---|
| TypeScript unit tests | 2 605 across 109 files | **2 606 across 109 files** — one test added (unsupported navigation cancellation inside the owned editing context), none removed |
| .NET tests | 130 | **130** |
| Pinned upstream fixtures | 53 | **53** — 19 accept, 34 refuse, every one matching its recorded upstream SHA-256 |
| Engine Playwright tests | 4 | **4** |
| Live Blazor integration tests | 9 | **9** |
| Playground browser tests | 70 | **103** — the 33 required §10.2 scenarios added, all 70 inherited cases still running |

### 10.2 Local verification, all green on the implementation tree

| Command | Result |
|---|---|
| `npm run typecheck` | clean, including the `e2e/` specs |
| `npm run test:unit` | 109 files / **2 606** tests passed (22.5 s) |
| `npm run fixtures:verify` | 53 fixtures, provenance verified |
| `npx playwright test --config playwright.config.ts` | **4** passed (3.7 s) |
| `npm run test:blazor` | **9** passed (8.3 s) |
| `npm run test:playground` | **103 passed (2.4 m)** |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130** passed, 0 failed (31 s) |
| `npm run test:production-isolation` | `/playground` and `/engine-interop` HTTP 404; `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404; `/js/engine/index.mjs` HTTP 200 |

### 10.3 The 33 required scenarios

All 33 §10.2 scenarios are implemented in `e2e/playground/editing.spec.ts` and pass. They drive the served Playground with
`page.mouse` clicks, `page.keyboard` keystrokes and real toolbar `mousedown` presses. Where a browser state cannot reliably
be produced by ordinary interaction — clipboard payloads with specific MIME combinations, composition flags, non-cancelable
`input`, native undo/redo — a synthetic event supplements the coverage, as the directive permits.

Scenarios 21–26 exercise the clipboard **without depending on the OS clipboard**, which headless Chromium does not reliably
expose: a listener registered after the layer's own reads what the layer wrote, and synthetic `ClipboardEvent`s carry
`DataTransfer` payloads. `page.keyboard.press('Control+c')` and `Control+x` do fire real `copy` and `cut` events in headless
Chromium and are used where they work.

### 10.4 Canonical verification

For every applied operation the suite asserts independently authored expected canonical content, expected formatting marks,
expected structural identities, the expected snapshot-generation change, the correct post-transaction selection, preservation
of unrelated content, exported DJSON validity and successful re-import. For every refused operation it asserts the canonical
content is **unchanged**. Expected values are authored in the spec rather than read back from the implementation, so a
change in behaviour cannot be silently absorbed.

### 10.5 Changed inherited assertions

**Five inherited assertions changed, each annotated in place with the behaviour this directive explicitly supersedes.**

| # | File | Change | Justification |
|---|---|---|---|
| 1 | `WebEditor.Tests/PlaygroundTests.cs` | the DOM-contract test's `DoesNotContain("data-role=\"playground-toolbar\"")` is inverted to `Contains`, with new assertions that the toolbar carries its expected controls | WP5 requires a formatting toolbar in the Playground. The assertion encoded "the Playground has no toolbar", which this directive supersedes. The **safety** half of the same test is kept and strengthened: a new assertion proves no toolbar control lives inside `#we-playground-stage div.we-flow`, so the editing UI cannot leak into the projection |
| 2 | `WebEditor.Tests/PlaygroundTests.cs` | `FixedCommandNames` kept at 10; new `ToolbarCommandNames` (10) and `ToolbarMarkNames` (6) lists, iterated through `Concat` | the fixed diagnostic command set is unchanged; the toolbar commands are a separate, named group rather than a widening of the diagnostic set |
| 3 | `browser/tests/selection.test.ts` | the selection counter-shape assertion grows from 11 to **13** fields | the P.3 counters add `captures` and `establishments`; the assertion is a shape check, and the two new figures are the ownership-gate evidence the directive asks for |
| 4 | `e2e/playground/playground.spec.ts` | `querySelectorAll('[data-role="playground-toolbar"]').length === 0` → `toBeGreaterThan(0)`, plus a new assertion that no toolbar control is inside the projection root | same as #1 at the browser level. The `[contenteditable] === 0` half of the assertion is **kept** — the attribute is on the off-page session root, not in the page |
| 5 | `e2e/playground/selection.spec.ts` | the capture count after ArrowRight grows by **1** | `establishCaret()` (F-P3-01) resolves the native caret through the capture path, so a key press now costs exactly one capture. The behaviour under test — that a delayed self-generated `selectionchange` adds nothing further — is still verified against the post-navigation count |

**Five test fixtures widened additively** — `browser/tests/bridge.test.ts`, `limits.test.ts`, `session.test.ts` and
`playground/tests/host.test.ts`, `response-budget.test.ts` — by injecting the newly declared engine entry points
(`applyTransaction`, `mapPosition`, `mapSelection`, `selectRange`, `findById`, `getSiblingAddresses`) into the `ENGINE`
capability fixture. **No assertion in them changed. No inherited refusal code, reason or bound changed. No test was weakened
to make an implementation pass.**

## 11. Resource and retained-state accounting

All accepted projection, import, conversion, diagnostic and interop allowances are **preserved and none was raised**:
`maxConversionSteps` stays at 4 096 / 65 536, `maxBridgeIndexEntries` at 20 000 / 100 000, and the projected-text and
index-entry allowances are unchanged. Canonical transaction budgets are the engine's own.

* **Bounded before allocation.** Toolbar selection-content inspection is bounded by `maxProjectedNodes` and an over-allowance
  returns `status: 'refused', truncated: true` rather than a partial answer; the toolbar then reports `unavailable`.
* **No retained results.** The session keeps the current snapshot, the current projection generation, **one** bounded intent
  slot, **one** bounded command target and bounded counters. Complete transaction results, mappings, obsolete snapshots,
  DOM references and selection histories are not retained after their authorized use.
* **Bounded diagnostics.** Every published report is fitted to the response budget (`fitEditingReport` serves the editing,
  formatting, clipboard and toolbar records through one generic fitter); the Playground report stays inside the published
  budget even for a 20 000-unit paragraph, which scenario 31 asserts.
* **`newId` authorship.** `session.authorNewId()` allocates deterministically from a session-local sequence
  (`'we-p3-' + identitySequence`) and proves each candidate unused through the published identity queries, bounded by
  `ID_ATTEMPT_LIMIT = 64`. This is the policy **Q-P06** approved at P.0 and deferred to P.3 — not a random or
  timestamp-derived authored identity.
* **Disposal.** `session.dispose()` releases the editing, formatting and clipboard layers, clears the editing and
  suspended-editing state, and the inherited disposal case still proves the projection, selection and page controls are
  released. Scenario 33 asserts the status readout's `editing` goes false after `detach()`.

## 12. Representative performance observations

Printed by the suite from the layer's own `TransactionTiming` record; **no machine-dependent timing assertion exists**.
These figures measure **synchronous processing inside the layer**. They do **not** include browser paint and they do **not**
guarantee an interactive frame rate. One millisecond is the clock's resolution, so a `0` means "not separately measurable
at that resolution", not "free".

| Workflow | intent + coordinate resolution | canonical transaction | selection mapping | projection preparation and rendering | selection restoration | total synchronous |
|---|---:|---:|---:|---:|---:|---:|
| Type into a short paragraph | 14 | 9 | 1 | 1 | 3 | 15 |
| Repeated deletion in a short paragraph | 6 | 3 | 0 | 1 | 2 | 6 |
| Paragraph split | 18 | 13 | 1 | 1 | 3 | 19 |
| Paragraph merge | 15 | 11 | 1 | 1 | 2 | 15 |
| Format a selected range (bold apply) | 16 | 9 | 3 | 1 | 3 | 16 |
| Type into a 5 000-unit paragraph | 9 | 5 | 2 | 1 | 1 | 9 |
| Edit a 20 000-unit paragraph | 18 | 9 | 4 | 1 | 4 | 18 |

Resource counters accompany each: `commandsApplied: 1` and `mappingSteps: 1` for the typing, split, merge and long-paragraph
rows, `mappingSteps: 3` for the mark row. Full re-projection of an accepted result stayed inside a single millisecond at
5 000 and 20 000 units on this machine, which is why **no incremental rendering architecture was introduced**. If a larger
document makes full re-projection a practical usability limitation, it is to be **documented for P.4** rather than designed
around here.

## 13. Artifact identities and CI

| Asset | Bytes | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | **`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** — byte-identical to the identity the directive requires |
| `wwwroot/js/browser/index.mjs` | 154 533 | `2e7b6de4949e5e4e5cce91524004170f5d3a2473e0f84fe9631826dd69cf861a` |
| `wwwroot/js/playground/index.mjs` | 46 935 | `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404` |
| `wwwroot/js/engine-interop/verification.mjs` | 14 568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

The Playground runner independently confirmed the **served** development assets match the on-disk SHA-256 before running any
browser test, and the production-isolation run confirmed the engine asset is the only one of the four published in a default
publication.

**Shared browser-module runtime identity.** The inherited case that imports the published browser artifact a second time
against the page's own engine instance still passes: the host, the browser layer and the Playground hold **one** engine
module instance resolved from one fingerprinted URL, and importing a *different* URL produces a separate registry — which
is why the host resolves a fingerprinted URL rather than a bare specifier.

**Development tooling isolation.** Re-run on the P.3 tree: the Playground, the browser layer and the verification harness are
absent from the default production publication; `/playground`, `/engine-interop` and all three development assets return HTTP
404; `/js/engine/index.mjs` returns HTTP 200. **TD-67 remains closed** within its development-harness packaging scope and
its isolation evidence is re-verified with the new artifact identities.

**Linux CI.** The delivery head's own run **failed** — see §18, which records runs 108 and 109, the two harness corrections
and the green run 110 on the pushed master tip.

## 14. Known limitations

| # | Limitation | Disposition |
|---|---|---|
| L-P3-01 | **Logical-only navigation.** Visual-line, vertical, word and page navigation and Home/End are refused by name, not approximated | P.4 scope; directive §2.2 forbids approximating visual-line behaviour |
| L-P3-02 | **IME composition is refused, not supported.** Ordinary Unicode editing works; Korean, Japanese and Chinese input through an IME does not | documented explicitly per directive §9.1; deferred |
| L-P3-03 | **Full re-projection of an accepted result.** No incremental rendering; measured acceptable at 20 000 units on the verification machine | documented for P.4 per directive §10.4 |
| L-P3-04 | **Single-line plain-text clipboard only.** Multiline, HTML-only, image and file payloads are refused | directive §8.4; rich text is step 6 of the product direction |
| L-P3-05 | **Colour and highlight authoring is confined to the supported palettes** (8 text colours, 5 highlights). Custom colour entry is not offered, because the renderer can only display its own token set | directive §6.3 — no colour is claimed that is merely stored |
| L-P3-06 | **Clipboard and document state are not externally atomic** for cut: a successful clipboard write followed by a refused deletion leaves the clipboard populated and the document intact | directive §8.2, stated rather than papered over |
| L-P3-07 | **Toolbar state is `unavailable` when inspection exceeds `maxProjectedNodes`**, which is a distinct answer from `mixed` | deliberate; an inaccurate formatting state would be worse than no answer |
| L-P2c-03 / L-P2c-06 | the projection observer cannot see the projection root's own parent list (backed by an explicit host-relationship check), and horizontal stage scrolling | carried forward unchanged from P.2c |

## 15. Architectural decisions

| # | Decision | Why |
|---|---|---|
| AD-P3-01 | `contenteditable` is written to the **off-page session root**, and the non-editing state is expressed as **absence** of the attribute rather than `contenteditable="false"` | the projection observer watches `attributes: true` on the published root (`bridge.ts:1713`); writing the attribute on-page after `bridge.attach()` was observed as an unexpected native mutation and invalidated the projection generation — which produced 54 inherited failures before the ordering was corrected |
| AD-P3-02 | One **session-level** dispatcher (`EditorSession.transact`) rather than per-controller dispatch | directive §3.2 asks for one session-level transaction path; the editing, formatting and clipboard controllers each construct a command and hand it to the same dispatcher, so the outcome policy exists once |
| AD-P3-03 | Intent authority is an explicit `primary`/`secondary` parameter plus a bounded epoch-and-generation slot, not a boolean guard | directive §9.4 forbids relying solely on a boolean guard; a guard cannot classify a delayed event arriving after it is released. A secondary event that is not a duplicate is treated as an unexpected mutation, which is the honest reading |
| AD-P3-04 | The toolbar command target is captured on **`mousedown`** and is never consulted by the editing host | focusing a colour `<select>` or the link input destroys the native selection; and a retained target must not become a way for an unrelated keystroke to reach the document |
| AD-P3-05 | `maxProjectedNodes` bounds toolbar inspection | `PresentationAllowances` has no selection-content allowance; inventing one would be an unauthorized budget |
| AD-P3-06 | `COLOR_TOKENS` / `HIGHLIGHT_TOKENS` are the single authority for colour appearance | directive §6.3: the palette, the renderer and the tests must name the same set, so no supported value is stored without being rendered |
| AD-P3-07 | Clipboard detection, conversion and dispatch stay in separate functions with no HTML parsing | directive §8.5 fixes the shape for future rich-text work without a speculative converter |
| AD-P3-08 | The caret-affinity correction lives in the browser layer | the engine's mapping rules are correct as contracted; the session was supplying the wrong affinity in the position. Changing the engine would be an unauthorized canonical change |

## 16. Unresolved questions for architectural review

1. Whether the §22 event-authority and cancellation matrix — in particular **cancelling editor-owned navigation including
   typed refusals**, which narrows S-17's wording to the owned context — is the right normative shape.
2. Whether the transient toolbar command target is the right answer to selection preservation without creating a second
   active selection, and whether `mousedown` is the right capture point across browsers other than Chromium.
3. Whether `maxProjectedNodes` is the right allowance to bound toolbar inspection, or whether the contract should name a
   selection-content allowance explicitly in a later revision.
4. Whether the caret-affinity rule should be stated in InteractionContract §6 as an implementation obligation on
   dispatchers, since the mapping contract states it only as a property of the replay.
5. Whether full re-projection at 20 000 units is acceptable enough to defer incremental rendering to P.4.
6. Whether the five changed inherited assertions are acceptable as annotated.
7. Whether the Playground report-layout correction belongs in the Playground panel's own dev-only style block (as delivered)
   or in a shared development stylesheet.

## 17. Manual usability testing instructions

1. Start the development app with tooling enabled:
   `dotnet run --project WebEditor/WebEditor.csproj --profile http --property:WebEditorDevTooling=true`, then open
   `http://localhost:5190/playground`.
2. Open a document: paste a DJSON document into the open control's textarea and press **Open**. The built-in sample is
   available without pasting anything.
3. Press **Edit on**. The Playground's diagnostic controls remain where they were; the formatting toolbar is visually
   separate, above the stage.
4. **Type.** Click in a paragraph with the mouse and type. Text appears where the caret is. Press Backspace and Delete;
   press Enter to split a paragraph; press Backspace at the start of a paragraph to merge it with the previous one.
5. **Select and type.** Drag across text with the mouse and type to replace it.
6. **Format.** Drag across text, then click a toolbar control — Bold, Italic, Underline, Strikethrough, Superscript,
   Subscript. Click the colour or highlight `<select>` (or its apply button) and watch the text colour and background change
   on the page. Type a URL into the link input and press its apply button; the link is styled but **never** navigable.
   Click **Clear formatting** and confirm unrelated marks survive.
7. **Check the toolbar state.** The toolbar readout reports `applied`, `not-applied`, `mixed` or `unavailable` for each
   mark from the canonical selection — try a selection where only part of the text is bold.
8. **Clipboard.** Select text and press Ctrl+C, then Ctrl+V elsewhere. Select text and press Ctrl+X. Try pasting from a
   multiline source and confirm it is refused with a typed code rather than partially inserted.
9. **Refusals.** Try Ctrl+Z, Shift+Enter, Tab, Home, End and the arrow-up key. Each is refused or diagnosed; none changes
   the document.
10. **Export.** Press **Export**, take the DJSON out of the report, and press **Open** with it: the edited document
	re-imports to the same content.
11. The product owner has **not yet** performed this verification on the v2 path. `WE-FUNCTIONAL-PARITY.md` records every
	P.3 capability as automated-verified but **not** product-owner-confirmed, and that column is deliberately left open.

## 18. Linux CI on the delivered head

The delivery's own CI runs did not pass, so the record states that plainly: the acceptance evidence for P.3 is the green run
on the corrected harness head, not the run on the delivery head.

| Run | Head | Result | What it showed |
|---|---|---|---|
| **108** (`49191886828`) | `051336b28c4f4785c2bfc2653eee210fe48800ab` — the P.3 delivery | **failure** attempt 1 — 102 passed, 1 failed; started 2026-12-14T01:28:05Z, completed 01:34:15Z | `e2e/playground/editing.spec.ts` › *repeated editing in a long paragraph stays correct and the report stays bounded*: the typed `tail` never reached the document |
| **109** (`49214527312`) | `1e0243088139f44e7f2279d5739430d107b02037` — first harness correction | **failure** attempt 1 — 102 passed, 1 failed; started 2026-12-14T04:45:33Z, completed 04:51:22Z | the same scenario, now failing with `a click could not place a caret at path 0,0,0,0 offset 5004 (last: {"textIndex":-1,"offset":1} at aim 323.90625,359.625)` |
| **110** (`49219630073`) | `6481ce9fea7884a9fb294f35abea8faa7668ab6c` — second harness correction | **success** attempt 1 — 103 passed; started 2026-12-14T05:28:16Z, completed 05:33:48Z | the pushed master tip is green, and the **default-production isolation** step ran and passed |

**Run 108 — the harness, not the delivered layers.** The failure was reproduced locally against the served development host
and diagnosed with a temporary instrumented spec, which showed the browser layer doing the work correctly: the 5 004-unit
canonical paragraph the case expects (the 5 000-unit fixture plus the typed `tail`), with an `applied` editing report. What
failed was the harness's own mouse placement.
`clickCaret` scrolled the page from a `getBoundingClientRect()` y-coordinate as if it were a document offset, and the app's
Bootstrap reboot sheet sets `scroll-behavior: smooth` on the root element, so the scroll request animated and the boundary was
re-measured mid-animation. On `ubuntu-24.04` font metrics the later lines of a 5 000-unit paragraph sit far enough below the
fold that the aim landed outside the projection, no `beforeinput` event was produced at all, and the case could only report a
document that never changed.

Correction `1e0243088139f44e7f2279d5739430d107b02037` (**+67 / −34**, `e2e/playground/editing.spec.ts` only): the measured boundary is converted to a document position, the harness asks for an instant scroll and clamps it to the
document, the aim is re-read from settled coordinates, and every click is confirmed against the browser's own caret before it
is accepted — retried with a nudged aim, and a persistent miss reported with what the browser actually resolved. Two leftover
`CASE14`/`CASE15` diagnostic prints are removed from the suite.

**Run 109 — a caret the browser did place being read as a caret it did not.** With the geometry corrected the click landed, and
the confirmation predicate then rejected it. Chromium reported the caret at the paragraph element's child boundary (`anchorNode`
the `<p>`, `anchorOffset` 1) rather than inside its text node — the same place in the paragraph's text, but not the same DOM
position — and the predicate demanded an exact text-node match. The case retried eight times and failed with the diagnostic
quoted in the table above.

Correction `6481ce9fea7884a9fb294f35abea8faa7668ab6c` (**+74 / −17**, `e2e/playground/editing.spec.ts` only): `nativeCaret` now
resolves an element-addressed caret into the projection's text-leaf coordinate space — the leaves are walked in document order
and a collapsed `Range` at the caret locates the boundary, which maps to the end of the last leaf before it or the start of the
first leaf at or after it. A caret aimed at a boundary that carries no text of its own (an empty paragraph, a zero-length run)
is confirmed against the projected element the aim belongs to, identified by the canonical id the renderer stamps on it, rather
than against any element inside the projection. That branch was exercised directly in Chromium through `setBaseAndExtent` at
paragraph start, both run boundaries, paragraph end and an empty paragraph, which mapped to leaf 0 offset 0, leaf 0 offset 5,
leaf 1 offset 4, leaf 2 offset 5 and the empty paragraph's element respectively; the temporary spec used for that evidence was
deleted rather than kept in the suite.

**What did not change.** Both corrections touch one file under `e2e/playground/` — the harness that drives the served page. No
product source, contract, allowance, bound, refusal code, fixture or .NET test changed, and the three served development artifact
identities are byte-identical before and after (`wwwroot/js/engine/index.mjs` **389 556** bytes `ab2cf4e5…`,
`wwwroot/js/browser/index.mjs` **154 533** bytes `2e7b6de4…`, `wwwroot/js/playground/index.mjs` **46 935** bytes `757511bc…`),
which is the artifact-level proof that no delivered layer was altered. The 33 §10.2 scenarios, their expectations and their
assertions are unchanged; what changed is that the harness verifies the browser's own caret instead of assuming its click landed,
which is precisely why the second failure became visible at all rather than passing silently as it had on Windows.

**CI output noise.** Both failed runs and the green run carry an `IArticleService` `Connection refused (localhost:32773)` line
from the development host's unrelated article service. It is the host's own resilient HTTP client logging a failed call, it
fails no test, and it is not a P.3 finding. On runs 108 and 109 the `host` job's **default-production isolation** step was
*skipped*, because the Playground step ahead of it failed; run 110 is therefore the run on which the TD-67 isolation evidence
is re-verified with the P.3 artifact identities, which is another reason the delivery head alone is not the evidence.

**Governance.** P.3 remains **implementation complete and submitted for architectural review**; these are verification-harness
corrections on the delivered head, not a corrective milestone, and no P.3 disposition, work-package record or limitation above
is altered by them. No new technical-debt item is introduced: the defect was in this checkpoint's own new harness code and is
closed by these corrections. **P.4, WE-M1.5 and WE-M1.6 remain unauthorized.** The run for the commit that adds this section is
confirmed green out-of-band rather than transcribed as a further entry, following the precedent that a record does not start an
endless transcription sequence.

**Owner acceptance of the CI corrections (2026-12-14).** The owner accepted these corrections at head `9f7fb5f32292b935479e5db6e89c1cffbf5a1b06`,
independently confirmed runs 110 (`49219630073`) and 111 (`49222787647`) successful, and formally closed architectural-review
finding **F-P3-05**: the scrolling-coordinate correction and the equivalent-DOM-caret-representation correction are accepted as
verification-harness corrections, and **no product implementation correction is required for F-P3-05**. The owner directed that the
existing 103 Playground browser tests and their canonical-content expectations be preserved, and that no additional CI-specific
correction milestone be opened.

**Pending input.** The architectural review directive that registers F-P3-05 and the subsequent findings **F-P3-06** (secondary
event ownership), **F-P3-07** (stale formatting command targets), **F-P3-08** (central transaction validation), **F-P3-09**
(payload-bearing formatting semantics) and **F-P3-10** (timing documentation) has not been delivered to this repository: no file
under `Docs/v2/` contains any of those identifiers, and the only P.3 findings recorded here are F-P3-01 through F-P3-04, inherited
from `milestones/WE-M1.4-P.2c-R1-Acceptance.md`. Three of the five — **F-P3-07**, **F-P3-08** and **F-P3-10** — name corrections
the *already accepted* contract and verification plan already require, and are implemented in §19 below against that normative
text. **F-P3-06** and **F-P3-09** are not implemented: their required behaviour is stated only in the missing directive, and
neither can be authored faithfully against a requirement that has not been recorded. The directive itself cannot be preserved
verbatim until its text is supplied.

## 19. Correction delivery: F-P3-07, F-P3-08, F-P3-10

Commit `95ef68fe3ccff1373700226d0bd6e8cf029e8abc` (**+309 / −1** — `browser/src/formatting.ts`, `browser/src/session.ts`,
`browser/tests/formatting.test.ts`, `browser/tests/session.test.ts`).

**What was authorized.** The owner's acceptance message directed that the previously authorized architectural review corrections
F-P3-06 through F-P3-10 be proceeded with, that the 103 Playground browser tests and their canonical-content expectations be
preserved, and that the review directive be preserved in the repository. The directive text is not in the repository, so the
corrections were audited against the normative text that *is* in the repository — contract §22.6 of
`milestones/WE-M1.4-P-InteractionContract.md` and §17.5 of `milestones/WE-M1.4-P-VerificationPlan.md` — and only those corrections
that text already requires were made. No contract, allowance, bound or refusal vocabulary was changed by this delivery.

**F-P3-07 — the retained command target outlived a refusal.** Contract §22.6 states that the command target is revalidated
immediately before dispatch and released "after completion, cancellation, unrelated document replacement or disposal". A refusal
*is* a cancellation, but `FormattingController.refuse` returned before `dispatch()` ran, and `releaseTarget()` was reached only
from `dispatch()` and `dispose()`. So every refused formatting request — collapsed selection, unavailable inspection, out-of-vocabulary
mark kind, stale target — left the captured target alive. The next formatting request at the same generation pair then consumed
a selection the user no longer means, which is the failure mode directive §7.2 forbids. `refuse()` now releases the target before
it reports. The release is a release rather than a rejection: the generations still match at that moment, so `targetRejections`
stays at zero and the counter keeps reporting what it means.

**F-P3-08 — the dispatcher had no collapsed-selection backstop.** Contract §22.6 keeps the collapsed-selection formatting refusal
in the dispatcher "as a backstop, even when a toolbar control should have disabled itself", and §4 of this record asserts that
backstop exists. It did not: `EditorSession.transact()` validated disposal, absence of a document, suspended editing, an empty
command list and a null owned selection, and then handed the command to the engine. A formatting command over a collapsed selection
reached `applyTransaction` and was answered by an engine refusal rather than by the dispatcher's own typed refusal. The backstop
is now in `transact()`, and it is **command-scoped**: a collapsed selection is the ordinary state for a caret insertion, so only
`setMarks` and `clearMarks` commands are refused there. A global collapsed-selection refusal would have broken text insertion.

**F-P3-10 — the printed timing figures were not interpretable.** `EditorSession.timing()` computes `dispatchMs` as the sum of
`transactionMs`, `mappingMs`, `projectionMs` and `restorationMs`, while `totalMs` is an independent wall-clock delta from entry to
return. §17.5 of the verification plan printed the seven-column table and said the figures exclude browser paint, but never said
that the `dispatch` column is a derived sum rather than a fifth measurement, nor what `total − dispatch` means. §17.5 now states
both, and states that no percentile, aggregate or frame-rate claim is made from single samples.

**Regression coverage.** Ten new unit tests, none of the 103 Playground cases altered:

| File | Cases | What they pin |
|---|---|---|
| `browser/tests/formatting.test.ts` (new) | 6 | Target released by each refusal path (inspection unavailable, out-of-vocabulary kind, second request with no target); stale-generation target rejected rather than dispatched; a value-less colour control dispatching nothing; the two formatting actions being the engine's own command kinds |
| `browser/tests/session.test.ts` | 4 | A `setMarks` and a `clearMarks` command over a collapsed owned selection refused at the dispatcher with the snapshot generation and diagnostics otherwise unchanged; a caret `insertText` at the same collapsed selection still applied; a noncollapsed `setMarks` not refused by the backstop |

The formatting cases drive the layer through its own `FormattingContext` seam, whose `transact` throws: reaching the dispatcher
is itself the failure the test is checking. The session cases use the real injected engine, so the refusal is proven to precede
any canonical work rather than merely to look different.

**Verification.** `npm run typecheck` exit 0; `npm run test:unit` exit 0 — **2 616 TypeScript unit tests across 110 files**, all
passing (2 606 inherited + 10 new, none removed); `npm run test:playground` exit 0 — **103 Playground browser tests**, all passing
against the corrected browser artifact, including the §10.2 case that formats over a dragged selection and the case that refuses
formatting for a collapsed selection and a stale command target.

**Artifact identities after this delivery.** The corrections touch browser sources only, so exactly one served artifact moves:

| Artifact | Before | After |
|---|---|---|
| `wwwroot/js/engine/index.mjs` | 389 556 bytes `ab2cf4e5…` | **unchanged** — the accepted engine is untouched |
| `wwwroot/js/browser/index.mjs` | 154 533 bytes `2e7b6de4…` | **154 751 bytes `859abe478d67be9fed50e7b536e65d52774411fa1d22484b2067f2b44d55fbbe`** |
| `wwwroot/js/playground/index.mjs` | 46 935 bytes `757511bc…` | **unchanged** |

The served-content check in `tools/run-playground.mjs` reported each served module byte-identical to the artifact on disk, at the
figures above, so the tests ran against the corrected layer rather than a stale copy.

**The two open findings.** The review directive that names F-P3-06 and F-P3-09 has not been supplied to this
milestone, so neither is implemented and neither is guessed. For the record, the sites the labels most plausibly point at are
listed here so that the correction can be made as soon as the text arrives. **F-P3-06 (secondary event ownership):**
`editing.ts` decides whether a `beforeinput` event is primary or secondary with a local ternary on `inputType`, while
`intents.ts` owns the authority table, so the ownership decision exists in two places; separately, the clipboard branch
cancels and increments `duplicatesSuppressed` without consulting the shared epoch-and-generation intent slot. The first
reading is a refactor of where the decision lives, the second changes duplicate detection — they are not the same correction,
which is why the directive is required. **F-P3-09 (payload-bearing formatting semantics):** the `formatText*` family and
`insertLink` carry `event.data` payloads, and the payload guard converts an engine refusal into a local
`markUnsupported` for the `mixed` and `not-applied` outcomes of the payload-required mark kinds (`color`, `highlight`,
`link`); whether that payload should be validated, ignored or required is precisely what the directive would decide.

**Governance.** These corrections make the implementation honour contract text that was already accepted; they add no
capability, change no contract, and open no new milestone. P.3 remains **implementation complete and submitted for
architectural review**, with F-P3-06 and F-P3-09 outstanding pending the directive **(superseded by §20, where the
directive has arrived and both are closed)**. No new technical-debt item is
introduced: both defects were in this milestone's own new browser layer and are closed here. **P.4, WE-M1.5, WE-M1.6 and
M2 remain unauthorized.**

## 20. Final architectural correction delivery — F-P3-06, F-P3-07, F-P3-08, F-P3-09 (2026-12-14)

**Directive.** The **WE-M1.4-P.3 final architectural correction directive, revision 1.1**, received against baseline
`e8875046adb70060407c9b8beaa3a291a38ec530` (Linux CI run 115 `49243684039`, successful) and preserved verbatim at
`milestones/WE-M1.4-P.3-Review-Directive.md`. It closes F-P3-01 through F-P3-05 and F-P3-10, accepts the corrections
delivered at `95ef68fe3ccff1373700226d0bd6e8cf029e8abc`, and leaves four findings open — each with its required
behaviour and its required verification stated in the directive itself rather than inferred from its identifier. All
four are implemented at `33d53aa64fb57ce3cf9708fbbfda677e5b89aae4`, with the regression coverage and this record in the
same delivery.

### 20.1 F-P3-06 — secondary event ownership

**Original requirement.** Before cancelling a secondary event, consuming the intent slot or initiating projection
recovery, establish that the event belongs to the current editor interaction: session and projection availability, event
target ownership, focus ownership, native selection ownership, the applicable snapshot and projection generations, and
the authoritative editing intent. Foreign events must remain unaffected. An editor-targeted event carrying an invalid
or straddling selection must not authorize a canonical mutation. A delayed secondary event arriving after focus has
left the editor must not initiate unrelated projection recovery or consume a current intent slot. The existing bounded
shared intent-ownership mechanism must be used, with no independent unbounded event histories.

**Confirmed root cause.** `runIntent()` ordered its effects ahead of its evidence. Its secondary branch called
`preventDefault()` and only then decided what to do with the projection, without first asking whether the event belonged
to this editor at all; the clipboard branch of `onBeforeInput()` cancelled and consulted the shared slot on the same
missing evidence; the primary gate consumed the slot before the question was answered. Two consequences follow. A
`beforeinput` aimed at another editable control on the page is cancelled, and can start recovery of a projection it has
no business touching. And a secondary event still in flight after focus has left the editor can consume the current
intent slot — which suppresses the legitimate intent that follows it — and re-project a document the person
is no longer editing.

**Source correction.** `this.context.establishCaret(event)` is now the first act of all three paths, and its
`targetOwnership` / `focusOwnership` / `ok` / `selection` / `diagnostic` evidence sorts every event into one of three
buckets, in this order:

| Ownership state | Effect |
|---|---|
| Event target foreign or stamped by a superseded projection, or document focus outside the editor | Return immediately: no `preventDefault`, no slot consultation, no recovery, no dispatch, no report. The browser handles the event exactly as it would with no editor on the page. |
| Editor-targeted and editor-focused, but the caret the event acts at cannot be resolved (the selection leaves the projection, straddles its boundary, an endpoint was stamped by a superseded projection, or there is no caret evidence) | `preventDefault()`, a typed refusal carrying `diagnostic.code` (defaulting to `playground.selectionStale`) recorded through `context.record()` and published, the shared slot left untouched, and no canonical mutation authorized. |
| Ownership fully holds | Cancel, consult the bounded slot, and either suppress the duplicate (`reentrant`) or recover the projection from the authoritative snapshot. |

No new event history was introduced: the same single epoch-and-generation slot and the same `isDuplicate()` /
`recordSlot()` pair serve the primary, secondary and clipboard paths, so the ownership mechanism stays bounded as the
directive requires.

**Regression tests.** `browser/tests/editing.test.ts` (new, 8 cases): an event aimed at another editable control is
left to the browser; an event whose target was stamped by a superseded projection is likewise left alone; a delayed
secondary event after focus has left the editor neither recovers the projection nor consumes the slot; an editor-targeted
event carrying a straddling selection is cancelled and refused, never recovered; a legitimate duplicate of an accepted
primary intent is still suppressed; an unexpected editor-owned native mutation is recovered from the accepted snapshot;
a late clipboard-classified event after focus leaves the editor does not touch this editor; and no intent reaches the
transaction path twice. These are the six cases the directive requires plus the clipboard path and the superseded-target
case, which the same gate serves.

**Verification evidence.** All 8 pass under `npm run test:unit`. The file drives the layer through its own
`EditingContext` seam in jsdom with a real `CoordinateBridge` and `SelectionOwner`, so the ownership verdicts are the ones
the shipped bridge produces rather than a stub's; every host is disposed in `afterEach`, because these listeners
attach to the shared document. The inherited Playground tamper and foreign-node cases remain green against the rebuilt
artifact.

**Remaining limitations.** The ownership verdict is the bridge's own: a native mutation the person did intend but whose
caret the bridge cannot locate is refused rather than repaired, which is what the directive asks for and what the
"never silently snap" rule of the interaction contract implies. No composition system is introduced: unsupported composition
still fails safely without corrupting the document, as P.3 already established.

### 20.2 F-P3-07 — stale formatting command targets

**Original requirement.** Represent three outcomes distinctly: no retained command target, a valid retained command
target, and a stale or invalid retained command target. When no target was captured for the request, a valid active
canonical selection may be used. When a captured target is stale or invalid, refuse that request and do not format a
different active selection. Revalidate snapshot generation, projection generation, projection integrity, the exact canonical
selection coordinates, and command-target ownership and lifecycle. Release targets after completion, refusal, cancellation,
unrelated selection changes, document replacement and disposal. An invalidated request must remain distinguishable from
an ordinary request with no captured target, retaining only bounded state.

**Confirmed root cause.** `currentTarget()` collapsed "no target" and "target that no longer resolves" into one `null`,
and `format()` then fell through to the session's current selection. The accepted correction released the target on refusal,
but a target invalidated *between* capture and request — a re-projection, a document replacement, a selection change
elsewhere — still produced the same `null` as a request that never captured one, so the request formatted whatever
selection happened to be in force: selection B receiving a command the person pointed at selection A.

**Source correction.** `currentTarget()` now returns a `TargetResolution` whose `state` is `none`, `valid` or `stale`.
Revalidation covers the snapshot being non-null and current, `projectionGeneration() !== 0`, the target's own snapshot and
projection generations, the selection's generations, and both endpoints' `container.snapshotId` equalling the current
snapshot identity. On failure it increments `targetRejections`, clears the record, records a `selectionStale` diagnostic
whose detail distinguishes "named a snapshot this session no longer owns" from "superseded generation", and returns
`{ state: 'stale', selection: null }`. `selectionForRequest()` returns `{ selection, usedTarget, invalidated }`, so
`format()` refuses a stale target through `refuseStaleTarget()` before the current selection is considered, while
`toolbarSummary()` reports the invalidated state distinctly from the no-target state. The state is one bounded record:
captured by `captureTarget()`, cleared by `releaseTarget()` on completion, refusal and cancellation, by `session.open()`
on document replacement and by `dispose()`.

**Regression tests.** `browser/tests/formatting.test.ts` (6 to 15 cases). New: a stale target refuses rather than
formatting the selection now in force; an invalidated request is reported distinctly from a request with no captured
target; a retained target is consumed by a formatting request and never by a later one. Preserved from the accepted
correction: a refused formatting command releases the retained target; a target qualified by a superseded generation is
rejected rather than dispatched; the mark vocabulary gate refuses before a target is consulted; a colour control with no
value dispatches nothing on its own. The three staged session cases in `session.test.ts` prove the same distinction at
the dispatcher.

**Verification evidence.** The first new case is the scenario the directive specifies: capture selection A, invalidate its
command target, establish a different valid selection B, invoke the original formatting request. It asserts the typed
refusal, that neither A nor B is modified, that no stale target remains usable, and that a subsequent independent formatting
request operates normally. The seam context's `transact` throws, so reaching the dispatcher is itself the failure the test
checks. All 15 cases pass; the Playground case that refuses formatting for a collapsed selection and a stale command target
remains green.

**Remaining limitations.** The distinction is carried by one bounded flag rather than a per-request history, so an
invalidated request is distinguishable from an uncaptured one until the next capture — which is the bounded state the
directive asks for, and nothing longer-lived is retained.

### 20.3 F-P3-08 — central transaction validation

**Original requirement.** The session-level transaction dispatcher must enforce the complete current-selection and
editing-authorization contract before invoking `applyTransaction()`: session availability and lifecycle, current editing
authorization, current canonical snapshot availability, current projection availability and integrity, the supplied
selection's snapshot generation, its projection generation, exact canonical selection validity, and applicable command
ownership. Ordinary editing requests require current editor ownership; explicit toolbar command targets may operate without
an active native selection only through their approved, independently revalidated command-target path. That distinction must
not be weakened, invalid coordinates must not be silently normalized or relocated, and individual controller checks must
not be the only enforcement. Where internal request types carry insufficient ownership evidence, extend the browser-local
internal request contract rather than the canonical engine.

**Confirmed root cause.** `session.transact()` validated the request's shape and called `applyTransaction()`. Every other
check lived in whichever controller built the request, so the dispatcher enforced only what its callers happened to enforce:
a request carrying a selection qualified by a superseded generation, coordinates naming a snapshot the session never owned,
or a claim of a command target that was never captured all reached canonical work. The request types also carried no ownership
evidence at all, so the dispatcher could not have distinguished an ordinary intent from a toolbar command-target claim even
had it wanted to.

**Source correction.** The browser-local internal contract is now `TransactionRequest { commands, gesture, selection, origin }`
with `origin: 'intent' | 'command-target'`; `editing.ts`, `formatting.ts` and `clipboard.ts` all build it, and no engine
surface changed. `session.transact()` enforces, in this order, before touching the engine:

| Check | Code |
|---|---|
| Session disposed | `sessionDisposed`, with no envelope dispatched |
| No current snapshot | `selectionStale` |
| Editing withdrawn by the host | `editingDisabled` (new code, InteractionContract §10) |
| Editing suspended after a projection failure | `projectionFailed` |
| No commands | `intentUnsupported` |
| No selection on the request | `selectionStale` |
| No projection in force, or a projection in force from a snapshot other than the current one | `projectionStale` |
| Selection's snapshot generation is not the current one | `snapshotStale` |
| Selection's projection generation is not the current one | `staleGeneration` |
| An endpoint names a container in a snapshot this session does not own | `invalidPosition` — coordinates are never relocated |
| `origin: 'command-target'` with no matching captured target | `selectionStale` |
| `origin: 'intent'` while a current native selection exists and is not the one the request carries | `selectionStale` |
| A mark command over a collapsed selection | `intentUnsupported`, the accepted backstop, preserved |

The command-target path is attested by one bounded session-side record: `captureCommandTarget()` writes it,
`releaseCommandTarget()`, `open()` and `dispose()` clear it, and the dispatcher consumes it exactly once and compares it to
the request's selection with `sameSelection`. A toolbar command can therefore operate with no active native selection, but
only against a target this session captured and revalidated; an ordinary intent must still match the session's current
selection. Neither path is weakened by the other.

**Regression tests.** `browser/tests/session.test.ts` (38 to 49 cases). Inside the `central transaction validation
(F-P3-08)` describe: the four inherited backstop cases, now driven through `countedSession()`, plus eight new — a selection
qualified by a snapshot generation this session no longer owns is refused; a selection qualified by a projection generation
this session no longer has is refused; coordinates naming a snapshot this session does not own are refused, not relocated;
a request against a projection this session has invalidated is refused; a request while the session has withdrawn its editing
host is refused with its own code; a request claiming a command target this session never captured is refused; and two acceptance
cases — a deletion over a current range and a paragraph split at a caret reach the engine. A new
`command-target ownership at the dispatch boundary (F-P3-08)` describe stages a real projection on the page and adds three
more: a captured command target dispatches without an active native selection; a released command target cannot be claimed by
a later request; and a command target qualified by a superseded projection generation cannot be claimed.

**Verification evidence.** Every rejection case asserts `fixture.invocations() === 0` on the engine-invocation counter `countedSession()`
wraps around the injected engine, so the proof is that no canonical transaction executed rather than that the report looks
different; the acceptance cases assert the counter at 1. Caret insertion, deletion, paragraph editing and noncollapsed formatting
continue to work — the two acceptance cases above plus the inherited caret and noncollapsed cases. All 49 cases pass,
and the Playground suite's inherited formatting-refusal case remains green against the rebuilt artifact.

**Remaining limitations.** Two dispatcher branches — no projection in force, and a projection in force from a snapshot
other than the current one — are not reachable through public API: `renderer.projectedIdentity()` returns null only after
`detach()`, which only `dispose()` performs, and the disposed check short-circuits first. They are kept as defence in depth
rather than deleted, and the reachable invalidated-projection state is suspension, which is proven with `projectionFailed`.
The order of the checks is observable: a request whose own generations are stale is reported as `snapshotStale` or
`staleGeneration` before the command-target attestation is consulted, which is why the staged superseded-generation case carries
current-generation coordinates so only the session-side record is stale.

### 20.4 F-P3-09 — payload-bearing formatting semantics

**Original requirement.** Separate explicit apply / update / remove semantics from ordinary toggle semantics. For `color`,
`highlight` and `link`: applying a valid payload must set the requested value; applying a different valid payload must replace
the existing value; applying the same value may produce a canonical no-change result; explicit removal must clear the requested
mark kind; a missing or invalid required payload must produce a typed refusal; mixed formatting must not prevent an explicit
valid value from being applied; and unrelated marks and metadata must remain unchanged. Use the existing canonical `setMarks`
and `clearMarks`, change no mark schema, keep the approved toggle behaviour for bold, italic, underline, strikethrough, superscript
and subscript, and leave native browser formatting input — `formatText*` and `insertLink` — unauthorized.

**Confirmed root cause.** `format()` decided removal from one rule for every kind: remove when the observed state is
`applied`. That is the approved toggle rule, but a payload-bearing request is not a toggle — the payload is a value. Applying
blue to text already coloured red read as "already applied" and removed the colour instead of changing it, and the clear
control's behaviour depended on what the range happened to carry rather than on what was asked for.

**Source correction.** `carriesPayload(kind)` over `PAYLOAD_REQUIRED_MARK_TYPES` (`color`, `highlight`, `link`) splits the
two semantics. For a payload kind: a request carrying a valid payload always emits `setMarks` with that value; a request with
no payload value always emits `clearMarks`, whatever the observed state; a request present but carrying no usable payload is
refused with `markUnsupported` before any command is built. For the six ordinary marks the toggle rule is untouched. `color()
`and `link()` gate their payloads before dispatch — `link()` through the accepted `classifyHref` — so an out-of-scheme
value is a typed refusal rather than an authored mark. No command kind, mark schema or engine surface changed, and no native
`formatText*` or `insertLink` mutation path was added.

**Regression tests.** `browser/tests/formatting.test.ts` adds nine unit cases: a colour value applied and then replaced by
a different value; a highlight applied and then replaced; a hyperlink applied and then replaced with a different URL; explicit
removal clearing the kind whatever the observed state is; an explicit request carrying no payload value being refused; a mixed
selection not blocking an explicit value; and the ordinary marks keeping their approved toggle behaviour. `e2e/playground/editing.spec.ts`
adds six real-browser cases: a second colour replaces the first instead of toggling it away; a second highlight replaces the
first; a second hyperlink replaces the first and the affordance stays inert; an explicit payload applying across a mixed selection
while leaving other marks alone; an invalid payload being refused with a typed code and authoring nothing; and clearing removing
each payload-bearing mark rather than re-applying it.

**Verification evidence.** The Playground cases are the directive's real-browser list. Red then blue on one range, with the
canonical export carrying `0000ff` and not `ff0000` and `.we-accentBlue` / `.we-accentRed` rendering checked; yellow then green
with `.we-highlightGreen` and `.we-highlightYellow`; a hyperlink replaced by a second URL with `.we-link-inert` still present and
no `a` or `[href]` anywhere in the projection; an explicit value applied over a range that is mixed for every ordinary control,
with the fixture's own bold run untouched; `javascript:alert(1)` refused with `playground.markUnsupported`, `commandsApplied: 0`,
`canonicalAdvanced: false` and an export byte-identical to the state before the press, followed by a valid payload applying normally;
and each payload kind removed explicitly, leaving only the unselected bold run marked. **109 Playground browser tests** pass.

**Remaining limitations.** Whether an identical payload re-apply reports `applied` or `no-change` is the engine's answer, not
this layer's; the Playground case accepts both and asserts the canonical value and the rendering instead, which is what the
directive asks to be verified. The out-of-palette colour refusal is proven only at unit level, because `HTMLSelectElement.value`
silently discards a value that is not one of its options and the Playground colour control is that select; the link control is a
free-text input, so the hostile-payload path is proven in the browser.

### 20.5 Regression evidence, artifacts and governance

| Suite | Baseline | After |
|---|---|---|
| TypeScript unit tests | 2 616 across 110 files | **2 644 across 111 files** — 28 new (9 formatting, 8 editing, 11 session), none removed or weakened |
| Playground browser tests | 103 | **109** — the inherited 103 with their canonical-content expectations intact, plus 6 |
| .NET tests | 130 | **130** |
| Pinned upstream fixtures | 53 | **53**, provenance hashes unchanged |
| Engine browser tests | 4 | **4** |
| Live Blazor integration tests | 9 | **9** |

`npm run typecheck` exit 0 (clean including `e2e/`); `npm run test:unit` exit 0; `npm run build` exit 0; `npm run
fixtures:verify` exit 0 with 54 recorded fixture files present and the 19 accept / 34 refuse dispositions matching their
recorded expectations; `npm run test:e2e` exit 0; `npm run test:blazor` exit 0, with the engine the served page reports re-hashed
identical to the bundle built in the same run; `npm run publish:playground` then `npm run test:playground` exit 0, with the served-content
check reporting each served module byte-identical to the artifact on disk; `npm run test:production-isolation` exit 0; `dotnet
test WebEditor.slnx -p:WebEditorDevTooling=true` exit 0.

| Artifact | Identity after this delivery |
|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** — unchanged, exactly the identity the directive requires, proven from the built bundle and from the engine the Blazor page serves |
| `wwwroot/js/browser/index.mjs` | **160 290 bytes `fb9f1de91c14d4bb8ea45e6245075e67e27c44a54fce513ed50c16af97dc04dc`** — was 154 751 bytes `859abe47…` before this delivery, the only artifact these corrections touch |
| `wwwroot/js/playground/index.mjs` | **46 935 bytes `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404`** — unchanged |

Shared browser-module runtime identity was re-verified rather than inherited: the Playground artifact still imports the browser
layer exactly once and carries no browser-layer payload, and the module-sharing case passes in the served page. Default-production
isolation was re-run: `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs`
are HTTP 404 while `/js/engine/index.mjs` is served unchanged.

**Governance.** The four corrections close defects inside this milestone's own browser layer; they add no canonical capability,
change no engine API or mark schema, and open no new milestone. Two additions are the directive's own: the browser-local internal
`TransactionRequest` contract, which publishes no new API, and `playground.editingDisabled` in the bounded refusal vocabulary.
Native `formatText*` and `insertLink` input paths remain unauthorized and unimplemented, hyperlinks remain inert in the projection,
and no snapshot, mapping, target record or diagnostic store grew an unbounded lifetime. **TD-67 remains closed** on re-run rather
than inherited evidence (WE-TECHNICAL-DEBT §29). **WE-M1.4-P.3 formal acceptance remains pending** on architectural review
and product-owner usability verification; **P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized**, and no history, rich-text clipboard,
IME composition or incremental rendering work was started.

---

## 21. Final review confirmation — F-P3-07, F-P3-08 (2026-12-14)

The owner's confirmation on head `6bb092e936fc5ea0f6fb098ca91ecd476a1604f9` (Linux CI run 116, `49387674519`, green) accepted
F-P3-06 and F-P3-09 and asked for source-level confirmation of three properties before architectural closure. Reading the
delivered source, one property held for unrelated selection changes but not for document replacement, and two were genuine
gaps. All three are corrected here; no closed finding was reopened, and no new milestone or feature was opened.

### 21.1 F-P3-07 — an invalidated toolbar request cannot be downgraded into an uncaptured request

**Original requirement.** An unrelated selection change or document replacement cannot turn an invalidated toolbar request
into an ordinary uncaptured request that formats a different selection.

**Confirmed root cause.** §20.2's correction kept the three target outcomes distinct *while a target was retained*, and
`selectionForRequest()` refuses rather than substituting whenever a retained target fails to revalidate — which is what
covers an unrelated native selection change. The document-replacement path in `session.open()` retired the target through
`FormattingController.releaseTarget()`, the plain completion/cancellation release, which also cleared the fact that the
retirement had happened outside a request. The next request from that control therefore resolved as `none` and took the
selection then in force — exactly the downgrade the confirmation asks about.

**Source correction.** `browser/src/formatting.ts` retains one transient boolean, `targetInvalidated`, beside the single
retained target. `invalidateTarget()` retires a retained target and records that fact for exactly one request; `currentTarget()`
consumes it and reports `stale` rather than `none`, incrementing `targetRejections` and recording a `selectionStale`
diagnostic; `releaseTarget()` keeps its plain-release meaning, so completion, cancellation and an ordinary refusal still leave
an ordinary request behind. `browser/src/session.ts` `open()` calls `invalidateTarget()` in place of `releaseTarget()`,
ahead of the selection and command-target clearing.

**Regression tests.** `browser/tests/formatting.test.ts` — "a document replacement retires the target without downgrading
the request that follows it": capture target A, advance the snapshot, establish a different valid selection B, invalidate the
target, then assert the original request is refused with `selectionStale`, an empty action, no transaction and no dispatch,
and that the next independent request formats selection B normally. `e2e/playground/editing.spec.ts` — "a document replacement
cannot re-point an invalidated toolbar request at the new selection", the same sequence in the served page with the canonical
export read before and after, and the following ordinary request asserted to mark the new selection.

**Verification evidence.** Both cases pass in the unit and served-page runs in §21.5. The inherited stale-target case (10.2
case 20) and every target-release case from §20.2 still pass unchanged.

**Remaining limitations.** A real toolbar press captures a fresh target on `mousedown` before focus moves (directive §7.2),
which correctly makes it an ordinary request; the browser case therefore reaches the command through the command button so the
retired target is the one under test. The marker is one request wide by design — §7.2 asks that the invalidated request stay
distinguishable and forbids retaining more than that.

### 21.2 F-P3-08 — an ordinary intent must carry a selection this session owns

**Original requirement.** An ordinary editing intent with no current native selection cannot reach `applyTransaction()`;
only the explicitly attested command-target path may operate without an active native selection.

**Confirmed root cause.** The dispatcher's `origin: 'intent'` branch read `current !== null && !sameSelection(current, pre)`,
so `current === null` — no native selection this session owns at all — satisfied the condition and fell through to the engine.
Command targets carry an attestation that is consumed once and revalidated against both generations and the current snapshot
identity; ordinary intents carried no such attestation and, with that condition, no positive ownership requirement either.

**Source correction.** `browser/src/session.ts` `transact()` now refuses the two situations separately: a null current
selection is refused as "this intent carries no selection this session currently owns", and a non-matching one as "this intent
does not carry the selection this session currently owns", both `selectionStale` and both before `applyTransaction()`. The
`command-target` branch is untouched and remains the only route that may operate without an active native selection, so the
distinction the confirmation asks not to be weakened is the one the code now states.

**Regression tests.** `browser/tests/session.test.ts` — "an ordinary intent that carries no selection this session owns
cannot reach the engine", which drives a caret insertion through the dispatcher with no native selection in force and asserts
`selectionStale`, the detail above and an engine invocation counter of zero. The six F-P3-08 dispatcher cases were restaged
onto a shared harness that establishes a real current selection, so they exercise the ownership path rather than the new null
refusal, and their original refusal codes are unchanged.

**Verification evidence.** §21.5 runs; the valid-path cases in the same describe (caret insertion, deletion, paragraph split
and merge, noncollapsed formatting) still dispatch, which is what §4 of the directive asks to be preserved alongside the
refusals.

**Remaining limitations.** None for the property. The editing layer resolves a native selection through the bridge before it
builds an intent, so a null current selection is reachable only from a foreign or stale selection or from a direct call — which
is precisely the case the dispatcher now has to answer.

### 21.3 F-P3-08 — the dispatcher proves the projection is still the one in force

**Original requirement.** The central dispatcher checks current projection integrity, including pending unauthorized DOM
mutations, before canonical transaction execution.

**Confirmed root cause.** The dispatcher proved the projection *generation number* and the snapshot identity behind it, but
never consulted the bridge's own verdict about the published root. The observer's pending records were drained only inside
coordinate conversion (`mapDomPosition`, `mapLogicalPosition`), so a request whose selection was already canonical — a
command target, which needs no DOM resolution — reached `applyTransaction()` over a projection the page had changed underneath.

**Source correction.** `browser/src/bridge.ts` gains `projectionIntegrity()`, a verdict-only check that spends no conversion
work and charges no allowance: no observer means nothing is being watched; the sticky `mutationDetected` flag answers for
mutations already observed; the published root's parent is compared with the host it was mounted in (R1-02's host-relationship
proof); and `drainPendingRecords()` catches a change made since the generation was published. `browser/src/session.ts`
`transact()` calls it after the projected-identity check and refuses with `projectionStale`, naming the bridge's reason in the
detail. The check sits before the generation, coordinate and ownership checks, so nothing downstream can be reached over a
projection that has changed.

**Regression tests.** `browser/tests/session.test.ts` — "a projection the page has changed underneath is refused before any
canonical transaction": a staged session with a real selection, a text node changed directly on the page, then the dispatcher
refusal with an engine invocation counter of zero and an unchanged snapshot identity, followed by recovery from the accepted
snapshot and a dispatch that does succeed. `e2e/playground/editing.spec.ts` — "a projection the page changed underneath is
refused before the engine is reached", which tampers with the served projection without firing any input event, so the editing
layer is never told and cannot recover first, and then shows the tampered projection is still recovered rather than edited on.

**Verification evidence.** §21.5 runs, including the inherited 10.2 case 28, which still proves the editing layer's own
recovery path (`mutationsRecovered: 1`, `dispatched: 0`).

**Remaining limitations.** In the browser the dispatcher check is a backstop rather than the first line of defence: ordinary
editing resolves coordinates through the bridge, which drains the same records and recovers before dispatching. The dispatcher
is what stops a request that never touches the DOM at all, which is why the browser case routes the request through a command
target.

### 21.4 A future DJSON formatting interoperability requirement

Simultaneous foreground colour and highlighting on one run is not representable in the accepted mark model: the pinned
validator refuses the pair with `validation.markConflict`, the protection predicate treats such a run as protected, and
`transactions/markMutation.ts` refuses a command that would create it. The Playground therefore exposes colour and highlight as
two controls whose combination is refused by the engine rather than reconciled in the browser layer, and §20.4's limitation
record points here. **Reconciling colour with highlighting is recorded as a requirement on future DJSON formatting
interoperability** (ROADMAP future-milestone text, WE-TECHNICAL-DEBT §29); the canonical specification and the canonical engine
are unchanged in P.3, and no browser-side approximation of the pair is introduced.

### 21.5 Verification

| Suite | Result |
|---|---|
| TypeScript unit tests | **2 647 across 111 files** — the §20.5 baseline of 2 644 plus one session case, one formatting case and the projection-integrity case |
| Playground browser tests | **111** — the §20.5 baseline of 109 plus the two review-confirmation cases above |
| .NET tests | **130** |
| Pinned upstream fixtures | **53** |
| Engine browser tests | **4** |
| Live Blazor integration tests | **9** |
| Production isolation | `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404; `/js/engine/index.mjs` served unchanged |
| Linux CI | **run 117 (`49415819891`)** on `ubuntu-24.04` at head `a64a5a712e78af55ee18d42cdd3fe4a7369b3cea` — **success**, both the `engine` and `host` jobs, including the Playground browser integration step and the default-production isolation step |

`tsc --p tsconfig.json` is clean, `npm run build`, `build:browser`, `build:playground` and `publish:playground` all exit 0, and
the artifact identities after this section are:

| Artifact | Identity |
|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** — unchanged, exactly the identity the directive requires |
| `wwwroot/js/browser/index.mjs` | **161 653 bytes `5aaef0b749839c9249df997afbda1cc174676131cae284020e072f224aee3c21`** — was 160 290 bytes `fb9f1de9…` before this section, the only artifact these corrections touch |
| `wwwroot/js/playground/index.mjs` | **46 935 bytes `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404`** — unchanged |

Shared browser-module runtime identity was re-verified on the served page rather than inherited: the Playground artifact still
imports the browser layer exactly once and carries no browser-layer payload.

### 21.6 Governance

The three corrections close defects inside this milestone's own browser layer. They add no canonical capability, change no
engine API, mark schema or validator, and introduce no new public API: `projectionIntegrity()` and `invalidateTarget()` are
browser-local, and the refusal vocabulary is unchanged — every refusal above reuses an existing `playground.*` code. No snapshot,
mapping, target record or diagnostic store gained an unbounded lifetime; the one addition is a single boolean. **TD-67 remains
closed** on re-run rather than inherited evidence. The header and §20's heading previously read 2026-12-19; the §20 delivery
commits are dated 2026-12-14 and both dates are corrected to that here. **WE-M1.4-P.3 formal acceptance remains pending**
on final architectural closure and product-owner usability verification; **WE-M1.4-P.4, WE-M1.5, WE-M1.6 and M2 remain
unauthorized.**

## 22. WE-M1.4-P.3 ownership lifecycle closure

**Directive:** `milestones/WE-M1.4-P.3-Ownership-Lifecycle-Directive.md`, preserved verbatim in the repository by this
section's delivery rather than summarised. **Baseline:** `a3607f363e33acedec725147451161e0ff639239`, whose Linux CI run
118 (`49417388343`) the owner independently confirmed successful. **Delivery:** `f9ad12fc9897076d128511615621841f0722d575`.

The directive accepts every §21 correction and asks two further properties to be established at source level: that *reading*
a toolbar control's state cannot consume the evidence that its command target was invalidated, and that the dispatcher proves
the browser is still showing the selection an ordinary intent is about to act on. Both were genuine gaps, and both are closed
in the browser layer alone — no engine, contract, allowance or bound moves.

### 22.1 F-P3-07 — observational toolbar inspection

**Original requirement.** Toolbar-state inspection must not consume invalidation evidence; repeated inspection must not
authorize a stale request; the invalidated formatting request must be refused; a subsequent independent request must remain
usable; retained targets must be invalidated by unrelated selection changes *including changes within the same snapshot and
projection generation*; expected toolbar focus transitions must not invalidate the intended command target; state stays bounded.

**Confirmed root cause.** `toolbarSummary()` resolved the selection it describes through `selectionForRequest()` →
`currentTarget()`, and `currentTarget()` was written for the request path: it cleared `targetInvalidated`, incremented
`targetRejections`, recorded a diagnostic and retired a target it judged stale. The Playground redraws its toolbar whenever
it likes, so the first read after a document replacement turned "this control's target was invalidated" into "no target was
captured", and the formatting request that followed was then an ordinary request free to format whatever selection the new
document carried. Separately, the revalidation in `currentTarget()` compared only the two generation numbers and the snapshot
identity behind the coordinates, so a drag elsewhere in a document that had not otherwise moved — same snapshot generation,
same projection generation — left a superseded target reading as `valid`.

**Source correction.** `browser/src/formatting.ts` now has one resolution, `resolveTarget(consume: boolean)`, behind two
entry points: `currentTarget()` (a request, `consume: true`) and `peekTarget()` (an observation, `consume: false`). Every
state transition in the method is gated on `consume` — the marker clear, the counter, the diagnostic and the target retirement
— so an observation answers the same three-way question and mutates nothing. `selectionForRequest(observe: boolean = false)`
passes `!observe`, and `toolbarSummary()` is the only caller that passes `true`. The invalidated-marker branch, the
generation/coordinate branch and the new supersede branch all report `TARGET_STATE.stale` whether or not they consume, which
is what makes repeated inspection idempotent: the toolbar keeps reporting the invalidation for as long as nobody has made
the request it belongs to.

The same-generation rule sits after the generation checks and compares the retained target with the session's current
canonical selection *exactly* — both generations, `collapsed`, `direction`, and for each endpoint the offset, the affinity and
the container address (`selectionEqual`/`positionEqual`, the same comparison the session's dispatcher makes). A target that
is not the selection the session currently owns is a selection the developer no longer has, so it is reported `stale` and,
on the request path only, retired with `targetInvalidated = true` set — retiring it without the marker would lose exactly the
distinction the directive asks to be preserved. A **null** current selection is deliberately *not* treated as a change: that
is the native selection having been collapsed or discarded by the control taking focus, which is the ordinary toolbar
transition the retained target exists to survive. Retained state is unchanged — still at most one target and one boolean.

**Regression tests.** `browser/tests/formatting.test.ts` — the inherited repeated-read case is re-expressed without weakening
it: three `toolbarSummary()` reads each report `unavailable` with the invalidation diagnostic and leave `targetRejections` at
zero, `peekTarget()` keeps reporting `stale`, and only the following `format()` call is refused with `selectionStale` and
takes the counter to one; after that the target is gone and the toolbar reports `available` again. Two new cases: "an
unrelated selection change inside the same generation pair invalidates the retained target" (capture A, move the selection
elsewhere with no document replacement and no re-projection, expect `stale` on inspection and a typed refusal on request, then
an ordinary request that works) and "the toolbar focus transition the target exists for does not invalidate it" (capture,
`clearActiveSelection()` as the control's focus does, expect the target still `valid` and the formatting applied).
`e2e/playground/editing.spec.ts` — "reading the toolbar state cannot authorize an invalidated command target" (capture A,
replace the document, establish selection B, three toolbar reads issued together because the page publishes only its latest
envelope, each reporting `unavailable` with the invalidation in `detail`, then the formatting request refused with
`playground.selectionStale`, an unchanged export and `canonicalAdvanced: false`, then a subsequent request that applies to
selection B) and "an unrelated selection change in the same generation pair invalidates the retained target" (capture A over
`ab`, drag B over `def` in the same document, toolbar `unavailable`, refusal with an unchanged export, next request formats
`def`). A third new case proves the converse the directive asks for: "the expected toolbar focus transition keeps the
intended command target", which presses the bold control with a real pointer and shows the formatting still lands on `ab`
with no invalidation recorded afterwards.

**Verification evidence.** 2 653 unit tests across 111 files and 114 Playground browser tests green in §22.3; every
target-release case inherited from §20.2 and the §21.1 invalidation case still pass with their original codes.

**Remaining limitations.** An observation records no diagnostic of its own — the toolbar's `unavailable` report and its
`detail` line are the report's own wording, and the `targetRejections` counter deliberately does not move for a read, so
inspections cannot inflate the refusal count a developer sees. The supersede rule compares the target with the session's
*current* selection, so a selection change that the session itself has not captured (a native change whose `selectionchange`
event has not yet been delivered) is caught by §22.2's native proof rather than by this rule.

### 22.2 F-P3-08 — the browser's selection is proved at the dispatch boundary

**Original requirement.** `SelectionOwner.currentSelection()` returns retained generation-qualified state without
synchronously validating the browser's current native selection; the ordinary-intent dispatch path must not let a retained
canonical selection authorize a transaction after the native selection has been removed, moved outside the editor or changed
to another selection before the corresponding `selectionchange` event is delivered. Use existing ownership and exact
coordinate-resolution capabilities, preserve the independently attested toolbar command-target exception, and prove the
refusals with the engine invocation counter.

**Confirmed root cause.** The dispatcher's intent branch asked whether the session *retains* the selection the request
carries. `currentSelection()` qualifies that retention by snapshot generation and projection generation, which is not the
same as native qualification: between a native selection changing and the `selectionchange` event being delivered, the retained
selection is still current by generation and still matches the request, so the dispatcher had no evidence that would fail.
Nothing in the ordinary path re-read `window.getSelection()` at that moment.

**Source correction.** `browser/src/selection.ts` gains `rederiveNativeSelection()`, which re-derives the browser's selection
at the generations now in force through exactly the pipeline a capture uses: the single read-site qualification
(`authority()`), `readNative()`, the caret ownership gate on **both** endpoints (`ownershipOf`, so a selection that has left
the editor, straddles its boundary or was stamped by a superseded projection is reported as a whole), the bridge's
`mapDomPosition` for each endpoint with the caller's `affinityFor()`, and the engine's own `createSelection` so the result is
normalized the same way the retained selection was. It returns `{ ok, reason, selection }` with reasons `noProjection`,
`removed`, `staleEndpoint`, `outsideEditor`, `unmappable` and `positionUnmappable`, and it is a read rather than a capture:
nothing is retained, cleared, counted or recorded, and the capture ledger and ownership token are untouched, so the check can
be repeated and cannot itself invalidate what it checks. `browser/src/session.ts` `transact()` calls it in the intent branch,
after the retained-selection comparison, and refuses with the existing `selectionStale` code and the detail "the selection
this intent dispatches is no longer the selection the browser is showing" when the re-derivation fails or does not match the
selection the request carries — compared with the session's own `sameSelection`, so affinity, direction, collapsed state and
container path are all in the comparison and nothing is normalized or relocated. The `command-target` branch above it is
untouched and remains the only route that may operate without an active native selection, because it is revalidated against
this session's own consumed record rather than against the browser.

**Regression tests.** `browser/tests/session.test.ts`, all four driven through the shared staged-session harness with a real
mounted projection, a real native selection and an engine invocation counter: a native selection removed with
`removeAllRanges()`; a native selection moved to a node outside the editor; a native selection re-dragged onto a different
run of the same paragraph — each refused with `selectionStale`, an engine invocation counter of **zero** and an unchanged
snapshot identity — and a control case that restores the native selection and shows the same request then dispatches
**exactly once**. A fifth case, "the attested command-target path still dispatches once the native selection is gone",
establishes the exception the directive asks not to be weakened: with no native selection in force at all, a request that
carries this session's revalidated command target still applies.

**Verification evidence.** §22.3 runs. The counter is the direct evidence the directive asks for: the three invalid ordinary
requests execute zero canonical transactions, and the two valid routes (restored native selection, attested command target)
execute one each. The §21.2 null-selection refusal and the six earlier F-P3-08 dispatcher refusals are unchanged.

**Remaining limitations.** The property is proven in the unit harness rather than in the served page: a real browser delivers
`selectionchange` before the next input event, so a Playground case cannot hold a native selection change back from the
session, and the only browser-reachable route without a native selection is the command-target path the directive keeps
exempt. The re-derivation costs the same bounded conversion work a capture costs — charged per conversion against
`maxConversionSteps`, allocated nothing retained and discarded after the comparison — so an ordinary dispatch now performs
two coordinate conversions it did not perform before; no allowance, bound or budget was widened, and no refusal code was
added.

### 22.3 Verification

| Suite | Result |
|---|---|
| TypeScript unit tests | **2 653 across 111 files** — the §21.5 baseline of 2 647 plus four session cases and two formatting cases |
| Playground browser tests | **114** — the §21.5 baseline of 111 plus the three ownership-lifecycle cases above |
| .NET tests | **130** |
| Pinned upstream fixtures | **53** (54 files recorded in `PROVENANCE.json`, every one matching its recorded SHA-256) |
| Engine browser tests | **4** |
| Live Blazor integration tests | **9** |
| Production isolation | `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404; `/js/engine/index.mjs` served unchanged |
| Served-artifact identity | the Playground run compares each served artifact with the artifact on disk: engine `ab2cf4e5…`, browser `baeb99bd…`, playground `757511bc…` — identical |

`tsc --p tsconfig.json` is clean, `npm run build`, `build:browser`, `build:playground` and `publish:playground` all exit 0,
and the artifact identities after this section are:

| Artifact | Identity |
|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** — unchanged, exactly the identity the directive requires |
| `wwwroot/js/browser/index.mjs` | **164 036 bytes `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`** — was 161 653 bytes `5aaef0b7…` before this section, the only artifact these corrections touch |
| `wwwroot/js/playground/index.mjs` | **46 935 bytes `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404`** — unchanged, because no Playground source changed |

Shared browser-module runtime identity was re-verified on the served page rather than inherited: the Playground artifact still
imports the browser layer exactly once and carries no browser-layer payload. **Linux CI** confirms both pushed heads on
`ubuntu-24.04`, attempt 1: run **119 (`49440325526`)** on the source head **`f9ad12fc9897076d128511615621841f0722d575`**
(started 2026-12-15T01:40:50Z, completed 01:47:02Z) and run **120 (`49440612278`)** on this record's head
**`0b7c904882eb332369df41ee3c3a68e7f784b839`** (started 01:42:53Z, completed 01:49:45Z) are both **success**, with the
`engine` job's strict type check, fixture provenance, Vitest unit tests, Playwright smoke tests and live Blazor interop
steps green, and the `host` job's .NET tests, **Playground browser integration tests** and
**Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green.

### 22.4 Governance

Both corrections close ownership defects inside this milestone's own browser layer. They add no canonical capability, change
no engine API, mark schema or validator, and introduce no new public surface: `peekTarget()`, `resolveTarget()`,
`selectionEqual`/`positionEqual` and `rederiveNativeSelection()` are browser-local, and every refusal above reuses an existing
`playground.*` code — `selectionStale` in both cases. No snapshot, mapping, target record or diagnostic store gained an
unbounded lifetime, and no new retained value is introduced at all: the toolbar's bounded state is still one target plus one
boolean, and the native proof allocates a result it discards. **TD-67 remains closed** on re-run rather than inherited
evidence, re-verified because the shared browser artifact grew again. **WE-M1.4-P.3 formal acceptance remains pending** on
final architectural closure and product-owner usability verification; **WE-M1.4-P.4, WE-M1.5, WE-M1.6 and M2 remain
unauthorized.**

## 23. Architectural acceptance

The owner accepted the P.3 implementation and its subsequent corrections. The acceptance instruction is preserved verbatim
in [`milestones/WE-M1.4-P.3-Acceptance.md`](milestones/WE-M1.4-P.3-Acceptance.md).

| Item | Value |
| --- | --- |
| Accepted repository head | `9c349547c3b8ffa67baba07a5488a5a8edbba7d2` |
| Implementation closure commit | `f9ad12fc9897076d128511615621841f0722d575` |
| Verified Linux CI | run **121** (`49442362391`), successful |
| Findings closed | **F-P3-01 … F-P3-10**, all ten |
| Further corrective milestone | **none required** |

The ownership lifecycle closure is accepted in full: non-consuming toolbar-state inspection, stale command-target refusal,
same-generation selection supersession, preservation of expected toolbar focus transitions, synchronous native-selection
verification before ordinary transaction dispatch, independently attested toolbar command-target authorization, and
projection-integrity verification before canonical mutation.

**Architectural acceptance is not product acceptance.** The owner's usability verification of the Playground — whether the
editing experience is genuinely usable for its intended development purpose — remains **pending**, and **P.4 remains
unauthorized** until that verification and the next implementation directive are issued. WE-M1.5, WE-M1.6 and M2 likewise
remain unauthorized.

**No source change was requested by the acceptance instruction, and none was made** — the acceptance checkpoint touches
documentation only. The limitations in §14 (L-P3-01 … L-P3-07), the inherited limitations L-P2c-03 and L-P2c-06, the history
boundary, the non-support of native `formatText*`/`insertLink` input, the layout scope and hyperlink inertness in the editor
are all **preserved as accepted limitations**, and the colour-plus-highlight interoperability requirement recorded in §21.1
remains open for a future milestone.

