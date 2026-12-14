# WE-M1.4-P.3 — Interactive editing and basic formatting: implementation plan

**Status:** **revision 1.0 — the WP0 planning deliverable authorized by `milestones/WE-M1.4-P.3-Directive.md`.** The
directive authorizes implementation and directs the work to proceed through WP1–WP7 unless a genuine canonical capability
gap or contract conflict blocks it. No such blocker was found: every capability P.3 needs is already published by the
pinned canonical engine artifact, and the only contract conflicts were the three older InteractionContract rules §22 of
that contract now supersedes. The implementation is delivered on the WE-M1.4-P.3 completion checkpoint and is reported in
`WE-M1.4-P.3-Completion.md`.
**Date:** 2026-12-18
**Revision:** 1.0
**Repository baseline:** `822c8c0d6b61d3673f4a89a3cdda7055ee90a383`, verified by baseline CI run 107 (`49086291862`)
successful. The canonical engine artifact at that baseline is **389,556 bytes, SHA-256
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** and P.3 must leave it byte-identical.
**Pinned upstream:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow
profile `urn:djson:schema:v2:r0.4:profile:m1-flow`.
**Reviewed authorities this plan implements:** `milestones/WE-M1.4-P.3-Directive.md` (verbatim, this milestone's WP0
deliverable); `milestones/WE-M1.4-P-InteractionContract.md` revision 1.11 — §5 bridge rules, §6 post-transaction selection
policy table, §7 `newId` authorship, §8 clipboard policy C-01…C-07, §9 controlled-input policy, §10 refusal vocabulary,
§19/§20 the accepted P.2c and R1 rules, and **§22 the P.3 contract this plan implements**; `milestones/WE-M1.4-P-Architecture.md`
Q-P01/Q-P03/Q-P06; `milestones/WE-M1.4-P-RenderingCoverage.md`; `milestones/WE-M1.4-P-VerificationPlan.md`;
`milestones/WE-M1.4-P.2c-R1-Directive.md` and `-Acceptance.md`; `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`;
`WE-M1.4-P.2c-ImplementationPlan.md` revision 1.3; `ENGINE_API.md` — **the frozen public engine surface. This plan adds
no engine API and changes no engine code.**

## 1. What this plan does at the engine boundary

The browser layer's `EngineModule` type (`browser/src/engine.ts`) declared nine engine entry points through P.2c
(`loadDocument`, `createSnapshot`, `registerRoot`, `disposeRoot`, `resolvePosition`, `moveCursor`, `createSelection`,
`collapseSelection`) and `isEngineModule()` proved exactly those.

P.3 needs seven more of the **already published** surface - six module entry points plus the `Snapshot.inlineContentOf` query:

| Entry point | Used by |
|---|---|
| `applyTransaction` | the session-level transaction dispatcher — called **exactly once** per accepted editing intent |
| `mapPosition` | post-transaction caret placement for `insertText`, `splitBlock`, `mergeBlocks` |
| `mapSelection` | post-transaction selection preservation for `deleteSelection`, `replaceSelection`, `setMarks`, `clearMarks` |
| `selectRange` | toolbar-state inspection and the clipboard's canonical plain-text extraction |
| `findById` | proving a session-authored `newId` candidate is unused |
| `getSiblingAddresses` | qualifying the collection a `splitBlock` candidate identity would enter |
| `Snapshot.inlineContentOf` | reading a selected container's occurrences for extraction and inspection |

Every one is already exported by the pinned artifact. The change is therefore **type declarations plus capability proofs
in the browser layer only**: the declarations are type-only, the shipped browser artifact still carries no engine import,
and the engine bundle stays byte-identical. R1-05's discipline still applies in both directions — nothing newly declared
is unused at a call site, and an engine missing any of them is refused at construction naming the entry point it lacks.

## 2. WP0 — preparation, inherited findings and this plan

| Item | Disposition |
|---|---|
| Directive preservation | verbatim at `milestones/WE-M1.4-P.3-Directive.md` |
| Implementation plan | this document |
| F-P3-01 current editor ownership | implemented in `browser/src/selection.ts` `establishCaret()` and consumed by `browser/src/editing.ts` as the interception gate (§22.4) |
| F-P3-02 event authority and cancellation | implemented in `browser/src/intents.ts` (the authority table) and `browser/src/editing.ts` (the epoch + generation-qualified intent slot), normatively recorded in InteractionContract §22.2/§22.3 |
| F-P3-03 preparation-time text verification | preserved unchanged: verification uses the projection text allowance |
| F-P3-04 offset-map construction | preserved unchanged: construction uses the applicable index allowance |
| Generation-proof reuse | preserved unchanged: reuse is never claimed as constant total navigation complexity |
| Architectural checkpoint | **not required.** The directive states WP0 does not need one, and no capability gap or contract conflict was found that would force one |

### 2.1 The three contract conflicts WP0 resolves

The directive asks for reconciliation "where identified". They are, in each case, marked **in place** in the Interaction
Contract and restated normatively in its §22:

1. **§2's reentrancy paragraph** — a guard held for the synchronous duration of a dispatch cannot classify a delayed,
   duplicated or coalesced event, because the guard is already released when such an event arrives. §22.2 X-06 replaces it
   with the intent slot. The reason code `playground.reentrant` is unchanged.
2. **§3.3's `Home`/`End` and `Tab` rows** — the table describes the full P.2–P.4 contract. For P.3 both are **deferred**
   and refused by name (§22.3).
3. **§9's open question about whether `contenteditable` is used** — P.3 chooses the first branch (§22.1), with the
   attribute written to the off-page session root before the bridge attaches.

A fourth item is a **narrowing rather than a conflict**: S-17's "its default browser behaviour is not suppressed" holds
outside the owned editing context and is deliberately not followed inside it, for the same reason F-P3-02 recorded the
Left/Right exception as accepted. §22.3 records the scope as the owning condition, so the inherited P.2c assertion (editing
off → native behaviour kept) continues to pass.

## 3. WP1 — controlled editing and transaction dispatch

| Deliverable | Source | Acceptance |
|---|---|---|
| Controlled `contenteditable` host | `browser/src/editing.ts` `applyEditingHost()` + `session.ts` `setEditing()` | §10.2 cases 1–2, 29 |
| Session-level canonical transaction dispatcher | `browser/src/session.ts` `transact()` | all applied/refused cases |
| Intent authority table | `browser/src/intents.ts` | §10.2 cases 27, 30 |
| Ownership gate | `browser/src/selection.ts` `establishCaret()` | §10.2 cases 29, 30 |
| Post-transaction selection policy | `browser/src/session.ts` `mapPostTransactionSelection()` | §10.2 cases 1–10, 11–20 |
| Outcome vocabulary | `browser/src/codes.ts` | §10.2 cases 20, 26, 27, 28 |

`transact()` consumes the published canonical engine APIs, uses exactly the seven existing command kinds, and calls
`applyTransaction` once per accepted intent. The five outcome policies of directive §3.3 are implemented as five distinct
branches; the applied-with-unmappable-selection and applied-with-projection-failure branches publish
`playground.selectionUnmappable` and `playground.projectionFailed` respectively and neither fabricates a caret nor rolls
back an accepted result.

**The affinity correction (a product-level defect this plan records up front).** The accepted mapping engine replays an
insert step using the affinity carried by the *supplied* position (`src/transactions/mapping.ts` `applySteps`), while
`mapPosition`'s `affinity` option labels only the returned position. B-19 resolves a caret at the end of a **nonempty**
container as `upstream`. A dispatcher that supplied the original position with an option-only affinity therefore left the
caret **before** the text it had just inserted — visible as typing `tail` producing `tila`. The dispatcher constructs the
supplied position with the §6 policy affinity for the command kind in force. The engine and its rules are unchanged.

## 4. WP2 — deletion and selection replacement

| Deliverable | Command | Source |
|---|---|---|
| Noncollapsed Backspace/Delete | `deleteSelection` | `editing.ts` `deleteCommand()` |
| Collapsed Backspace/Delete on a grapheme boundary | `deleteSelection` over a selection built from the accepted cursor surface | `editing.ts` boundary resolution |
| Paragraph-boundary merge | `mergeBlocks` | `editing.ts` `commandsForKey()` |
| Typing over a selection | `replaceSelection` | `editing.ts` insert path |

Deletion operates on grapheme boundaries through the engine's own `Intl.Segmenter`-backed cursor surface. **No second
grapheme segmentation algorithm exists in the browser layer.** Structural compatibility at a paragraph boundary is decided
from the accepted engine contract, never from visual adjacency; an incompatible or protected neighbour is refused safely
with the origin snapshot intact.

Verification: directive §4.4's list maps to §10.2 cases 5, 6, 3, 4, 9, 10 and 20.

## 5. WP3 — paragraph editing

| Deliverable | Command | Source |
|---|---|---|
| Enter at a valid collapsed caret | `splitBlock` with a session-authored `newId` | `editing.ts` + `session.ts` `authorNewId()` |
| Backspace at paragraph start / Delete at paragraph end | `mergeBlocks` | `editing.ts` `commandsForKey()` |
| Empty paragraph affordance | presentation-only caret | `renderer.ts` `.we-caret` span, TD-68 behaviour preserved |

`authorNewId()` is the deterministic, bounded, session-local policy Q-P06 approved: `'we-p3-'` plus a monotonic session
identity sequence, each candidate proved unused through `findById` and `getSiblingAddresses`, bounded by a 64-attempt
limit. No random or timestamp-derived authored identity exists.

Refusals preserved: Enter over a noncollapsed selection, Shift+Enter soft breaks, `Tab` insertion, heading conversion,
list authoring, and every pre-existing protected-content and structural restriction.

## 6. WP4 — basic inline formatting

| User feature | Canonical mark | Renderer class |
|---|---|---|
| Bold | `bold` | `.we-bold` |
| Italic | `italic` | `.we-italic` |
| Underline | `underline` | `.we-underline` |
| Strikethrough | `strike` | `.we-strike` |
| Superscript | `superscript` | `.we-sup` |
| Subscript | `subscript` | `.we-sub` |
| Text colour | `color` | `.we-ink` / `.we-paper` / `.we-accent*` via `COLOR_TOKENS` |
| Highlight | `highlight` | `.we-highlight*` via `HIGHLIGHT_TOKENS` |
| Hyperlink | `link` | `.we-link-inert` — inert, no `<a>`, no `href` |

`P3_MARK_CONTROLS` (`coverage.ts`) is the single authority for the nine exposed kinds and their toolbar order.
`CLEAR_FORMATTING_MARKS` is exactly that set: the control removes those nine kinds and nothing else — deferred kinds,
revision-family metadata, protected content, unsupported extension metadata and every block or document property are
outside it. `code`, `smallCaps`, `allCaps`, `hidden` and `style` remain readable and preserved without a toolbar control.

**The highlight rendering correction.** Before P.3 the renderer styled a `highlight` mark with one hard-coded background
regardless of the mark's own colour value, so a canonical highlight colour could be **stored without ever being visibly
rendered** — precisely the claim directive §6.3 forbids. The `highlight` case now goes through `HIGHLIGHT_TOKENS` with the
same unmapped fallback the `color` case already used, and the four missing classes were added to the renderer's inline
stylesheet. `COLOR_TOKENS` and `HIGHLIGHT_TOKENS` are the authority for what a colour *looks like*: the toolbar palette,
the renderer and the verification suite name the same set, so no supported value is claimed that is merely stored.

Toggle state is decided from accepted snapshot queries (`selectRange` spans and `Snapshot.inlineContentOf` occurrences),
never from rendered CSS. `PAYLOAD_REQUIRED_MARK_TYPES = ['color','highlight','link']` means a payload-less command may only
*remove* those kinds. Link values pass through the single existing URI gate (`uriPolicy.classifyHref`, which accepts only
`#`-fragments and `https://`); editing a hyperlink never causes navigation.

## 7. WP5 — practical formatting toolbar

| Deliverable | Source |
|---|---|
| Toolbar markup, visually separated from the diagnostic controls | `WebEditor/Components/PlaygroundPanel.razor` |
| Pointer-down capture of the transient command target | `playground/src/host.ts` `onToolbarPress()` (a real `mousedown`, so a real mouse click is what is exercised) |
| Generation qualification, revalidation and release | `browser/src/formatting.ts` `captureTarget()` / `currentTarget()` / `releaseTarget()` |
| Bounded toolbar state | `formatting.ts` `toolbarSummary()` — `applied` / `not-applied` / `mixed` / `unavailable` |
| v1 pattern reuse | the v1 toolbar's control affordances only; the v1 DOM-mutation editing architecture is not imported and the working v1 production editor is not modified |

The command target is qualified by **both** snapshot and projection generation, revalidated immediately before dispatch,
and released after completion, cancellation, unrelated document replacement or disposal. The editing host never reads it,
so an unrelated keyboard event cannot consume a retained toolbar target, and the P.2c-R1 rule that an outside native
selection clears active canonical selection ownership is not weakened.

Inspection of selected content is bounded by `maxProjectedNodes`, the applicable allowance: `PresentationAllowances`
carries no selection-content allowance of its own, and inventing one would be an unauthorized budget. When inspection
cannot complete within it the toolbar reports **`unavailable`**, which is deliberately distinct from `mixed`.

## 8. WP6 — basic clipboard operations

| Deliverable | Source |
|---|---|
| Canonical plain-text extraction | `browser/src/clipboard.ts` `plainTextOf()` over `selectRange` fragments and `Snapshot.inlineContentOf` occurrences |
| §8.4 format policy | `clipboard.ts` `gate()` / `payloadOf()` |
| Write-before-delete ordering for cut | `clipboard.ts` `onCut()` |
| Code-point-faithful slicing | `clipboard.ts` `sliceCodePoints()` / `codePointCount()` |

Extraction is from canonical document content, never `innerHTML` and never the DOM selection's own text. A selection that
the plain-text policy cannot render faithfully is refused explicitly rather than silently omitted. `DataTransfer.setData`
returns `void` in the DOM typings, so write success is proven by reading the payload back before any deletion is dispatched.

Format detection, content conversion and canonical dispatch are kept in **separate functions** so that future rich-text
support can convert supported external representations into canonical DJSON content without re-opening this contract.
No HTML-to-DJSON converter is written in P.3.

## 9. Unsupported input and recovery

| Condition | Behaviour | Code |
|---|---|---|
| IME composition | cancel when cancelable, recover the projection, never import composition DOM text | `playground.compositionUnsupported` |
| Native browser formatting | refuse and cancel | `playground.intentUnsupported` |
| Native undo/redo, on `keydown` and `beforeinput` | refuse and cancel | `playground.historyUnsupported` |
| Non-cancelable input / unexpected DOM change | never adopt DOM content; re-project the accepted snapshot; revalidate then clear the selection if restoration is unavailable | `playground.domMutationRecovered` |
| Secondary event for a dispatched intent | suppress | `playground.reentrant` |

Projection protection is **not** suspended while editing is enabled: the bridge's generation-wide integrity verification and
mutation observer stay attached, and controlled rendering remains distinguishable from unauthorized native mutation because
the session's own writes are made to an off-page root and its own selection writes carry the content-compared token from
S-13.

Recovery is **lazy** by design — the observer records that a mutation occurred and the record is drained at the next
coordinate-sensitive operation. A verification scenario must therefore provoke such an operation (a caret capture under the
tampered text, or a non-cancelable `input`) to observe the projection return; a bare DOM tamper never restores it.

## 10. WP7 — integrated verification mapping

| Directive requirement | Where it lands |
|---|---|
| §10.1 inherited baseline | 2,605 → 2,606 TypeScript unit tests across 109 files (one new test added, none removed); 130 .NET tests; 53 pinned fixtures; 4 engine Playwright tests; 9 live Blazor integration tests; 70 → 103 Playground browser tests |
| §10.2 scenarios 1–33 | `e2e/playground/editing.spec.ts`, one `test(...)` per scenario |
| §10.3 canonical verification | every applied scenario asserts exported DJSON content, marks, block identities, generation change and post-transaction selection; every refused scenario asserts the content is unchanged |
| §10.4 performance observations | printed, never asserted against a threshold, from `session.ts` `TransactionTiming` through `host.ts` `editingReport()` |
| §10.5 resource accounting | existing allowances reused; `maxProjectedNodes` bounds toolbar inspection; existing transaction budgets bound dispatch; reports are fitted to the response budget |
| §10.6 artifact and CI verification | `tools/verify-production-isolation.mjs` re-run unchanged; the playground runner verifies served assets against on-disk SHA-256 |

### 10.1 Inherited assertions this plan expects to change

Five inherited assertions encode behaviour this directive explicitly supersedes. Each is changed **with its justification
recorded in the test file**, and no test is weakened to make an implementation pass:

| # | File | Assertion | Why |
|---|---|---|---|
| 1 | `WebEditor.Tests/PlaygroundTests.cs` | the DOM-contract test asserted **no** element carried `data-role="playground-toolbar"` | WP5 adds a formatting toolbar; the replacement asserts the toolbar exists **and** that no toolbar control lives inside the projection root |
| 2 | `WebEditor.Tests/PlaygroundTests.cs` | the fixed command-name list | new toolbar commands are added alongside it rather than folded into it, so the original 10 remain exact |
| 3 | `browser/tests/selection.test.ts` | the selection counter shape | `SelectionCounters` gains two editing-context fields; the expected literal is widened, not relaxed |
| 4 | `e2e/playground/playground.spec.ts` | `querySelectorAll('[data-role="playground-toolbar"]').length === 0` | same as #1, from the browser side; the `[contenteditable] === 0` half is kept |
| 5 | `e2e/playground/selection.spec.ts` | the capture count after an ArrowRight | F-P3-01's ownership gate resolves the native caret through the capture path, so the key press costs exactly one capture; the behaviour under test (a delayed self-generated `selectionchange` adds nothing further) is still verified |

Five further inherited test files (`browser/tests/bridge.test.ts`, `limits.test.ts`, `session.test.ts`,
`playground/tests/host.test.ts`, `playground/tests/response-budget.test.ts`) needed their injected `ENGINE` module fixtures
**widened** with the newly declared entry points. Those are additive: no assertion in them was changed.

## 11. Deferred, and what this plan will not do

No canonical engine change and no DJSON specification change. No rich-text clipboard. No pending typing marks. No full IME
composition. No undo/redo or transaction history. No font family, font size or paragraph alignment authoring. No heading
conversion, list, image or table authoring. No visual-line or advanced navigation. No pagination. No incremental rendering
redesign. No production editor integration. No replacement of the v1 editor. **P.4, WE-M1.5, WE-M1.6 and M2 remain
unauthorized.**

Two limitations are recorded rather than designed around: full re-projection on an applied result is measured and reported
for P.4 rather than replaced with an unauthorized incremental rendering architecture, and horizontal scrolling and visual
wrapping remain the documented P.2c limitations (L-P2c-01, L-P2c-06).
