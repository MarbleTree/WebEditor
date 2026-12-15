# WE-M1.4-P.4.1 — Playground Organization and Editing UI: completion record

**Status:** **implementation complete, locally verified and Linux CI green on both delivered heads.** The reorganised Playground preserves every accepted P.3
behaviour: the full inherited verification baseline is green, the canonical engine artifact is byte-identical, and the
Playground browser suite has grown from 114 to 133 cases with no behavioural assertion removed or weakened. **Product-owner
usability verification has since been performed** — its five observations and their dispositions are recorded in §15, and
**WE-M1.4-P.4.1-R1** resolves two of them and supersedes this record's document-toolbar and editing-mode sections (§5, §7,
§12) where it does.
**Date:** 2026-12-15 — the delivery commits (`dd56b44e…` and `f4a017a8…`) and both Linux CI runs are dated 2026-12-15; an
earlier revision of this record carried 2026-12-16, corrected here per P.4.1-R1 WP4
**Revision:** 1.3 (1.0 recorded the delivery with Linux CI pending; 1.1 records the green runs 123 and 124 on both delivered
heads; 1.2 corrects §14's reconciliation table to the final delivered revision numbers; **1.3 applies the WE-M1.4-P.4.1-R1
WP4 corrections** — the duplicated baseline row, the report date, the two statements that still described Linux CI as pending,
the §4 layout dimensions re-measured against the implemented CSS, and the §12 launch command — **and adds §15**, the product-owner
feedback register and the acceptance-status distinction)
**Directive:** `milestones/WE-M1.4-P.4.1-Directive.md` revision 1.0, preserved verbatim by this checkpoint's WP0.
**Prerequisite:** WE-M1.4-P.3 architectural acceptance at `9c349547c3b8ffa67baba07a5488a5a8edbba7d2` (Linux CI run 121).

## 1. Commit identities

| Role | Commit |
|---|---|
| Baseline | `b2da4b7f4ed5aecb3c473fd2a8f0ec2ff9edd12a` — `master`, clean working tree, the head the directive names, recorded green by baseline Linux CI run 122 (`49459843098`) |
| Implementation head | `dd56b44e35a8e7ce18357d6a89d49d8da8e644be` — the Playground page reorganisation, the four e2e harness adjustments and the new `layout.spec.ts`; **Linux CI run 123 (`49522352020`)** is green on it, recorded in §10 |
| Documentation head | `f4a017a8a1eb25692ca01628598be72d55465376` — the following commit in the same push, containing the directive preserved verbatim, this record, the three screenshots and the four reconciled governance documents; **Linux CI run 124 (`49524774090`)** is green on it, recorded in §10 |

The baseline was re-verified before any edit: the tree was clean at `b2da4b7f…`, the canonical engine artifact already
measured **389 556 bytes / SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, and the inherited
suites were run green (**2 653** unit tests across **111** files, **130** .NET tests, **53** fixtures, **4** engine browser
tests, **9** live Blazor integration tests, **114** Playground browser tests) before the first line of P.4.1 source was
written.

## 2. Work-package dispositions

| WP | Disposition |
|---|---|
| WP0 existing UI and placement investigation | **Complete.** The reported placement problem is a presentation defect, not a projection, attachment or focus defect. See §3. |
| WP1 Playground layout | **Complete.** Six regions in the directive's order, with the projected document inside the editing surface. See §4. |
| WP2 document management toolbar | **Complete.** Five grouped document controls; the five separate sample buttons replaced by one grouped menu. See §5. |
| WP3 formatting toolbar | **Complete.** Three logical groups, glyph affordances with tooltips and accessible names, canonical state readout, undo/redo shown as explicitly unavailable. See §6. |
| WP4 developer tools | **Complete.** One collapsible panel, closed by default, grouped into inspection / coordinate-and-selection / diagnostics-and-lifecycle. See §7. |
| WP5 interaction and usability verification | **Complete** for the 13 required scenarios, verified in a real browser. See §8. |
| WP6 regression verification | **Complete.** Full baseline green, engine artifact byte-identical, 19 new focused regression cases added, and **Linux CI green on both delivered heads** — runs 123 (`49522352020`) and 124 (`49524774090`), recorded in §10. |

No canonical capability gap and no contract conflict blocked implementation, so WP1–WP6 proceeded as the directive directed
and **no architectural checkpoint was created**.

## 3. WP0 — root cause of the reported placement problem

### 3.1 What was inspected

| Area | What was read |
|---|---|
| Playground Razor components | `WebEditor/Components/Pages/Playground.razor`, `WebEditor/Components/PlaygroundPanel.razor` at the baseline head |
| Playground presentation logic | the single `<style>` block inside `PlaygroundPanel.razor` (the only Playground stylesheet in the repository) |
| Host stylesheets | `WebEditor/wwwroot/app.css`, `WebEditor/wwwroot/css/editor.css` — searched for `we-playground` and `we-flow`: **no matches** |
| Projection host attachment | `ContainerId = "we-playground-stage"`, `PlaygroundHostRegistry` keyed by container id, `browser/src/renderer.ts` writing `div.we-flow` into the host |
| v1 toolbar and container styling | `css/editor.css` §`.toolbar` and its `.toolbar button.*` rules |
| Reusable icons | `.we-icon` exists as a CSS rule in `editor.css`; **no markup in the repository produces it** — there is no SVG icon component or icon sprite to reuse |

### 3.2 Root cause

**The projection host was never given a presentation of its own.** At the baseline, the page body was:

```razor
<p class="we-playground-note"> …three sentences of technical explanation… </p>
<style> …only .we-playground-report and `main { min-width: 0 }`… </style>
<div id="we-playground-stage" class="we-playground-stage" data-role="playground-stage"></div>
<div class="we-playground-controls"> …every button and input… </div>
```

`.we-playground-stage` has **no rule anywhere** — not in the page's own style block, not in `app.css`, not in `editor.css`.
The host is therefore an unstyled block-level `div` in the page's normal flow, sitting **below a paragraph of prose and
above the control rows**, with no background, no padding, no border and no minimum height. It collapses to exactly the
height of whatever the projection writes into it.

Measured on the baseline page with the `flow-basic` sample open (viewport 1440×1000):

| Element | Baseline box |
|---|---|
| `#we-playground-stage` | x 282, y 336, **w 1134, h 137** |
| `div.we-flow` (the projection) | x 282, y 336, w 1134, h 137 — **identical to the stage** |
| `#we-playground-open` (the JSON textarea) | x 470, y 699, **w 181, h 150** — a bordered, white, visibly boxed control |

So the document region had **no visual identity at all** (its box is indistinguishable from the page), while the
**only** visually distinct box on the page was the canonical-JSON textarea. That is the exact pair the product owner
reported: *"document content appears in an unexpected location"* and *"the editing surface is not visually distinguishable"*,
with the JSON input being the thing that reads like an editing surface.

### 3.3 What the investigation ruled out

| Candidate | Evidence |
|---|---|
| Incorrect projection attachment | **Ruled out.** The host is resolved once by container id and the projection root is its only child (`stageChildren: 1`); the coordinate bridge refuses paths the projection did not create, and those cases pass unchanged on the redesigned page. |
| Focus behaviour | **Ruled out.** A real click inside the projection puts `document.activeElement` inside the editing host and the caret's bounding box inside the document region, at the baseline as well as after the change. No caret or focus-placement defect was found. |
| Layout widening / scroll defect | **Already closed at P.3.** The report readout's wrap rule and `main { min-width: 0 }` are present at the baseline and were kept; `documentElement.scrollWidth` equals the viewport at 1440, 1100 and 720. |
| A genuine browser interaction defect | **None found.** No CSS was added to mask a caret or focus problem; the change is purely the presentation of a container that had none. |

### 3.4 Disposition

**Corrected within existing architectural contracts, narrowly scoped to the development-only page.** The projection host
keeps its identity, its container id, its single-attachment lifecycle and its role as the sole element the browser layer
writes into. What changes is that it now sits inside a styled editing-surface region with a distinct document background,
padding and a minimum height, and that the page's controls are organised around it rather than mixed with it. No engine,
browser-layer, contract, allowance or bound changed, so **no architectural guidance was required**.

## 4. WP1 — Playground layout

The page body is now six regions, in the order the directive gives them:

| # | Region | Marker |
|---|---|---|
| 1 | Compact page header | `[data-role="playground-header"]` — title `[data-role="playground-title"]` plus a small `[data-role="playground-dev-badge"]` reading *"development only"* |
| 2 | Document management toolbar | `[data-role="playground-doc-toolbar"]` |
| 3 | Formatting toolbar | `[data-role="playground-toolbar"]` |
| 4 | **Document editing surface** | `[data-role="playground-surface"]`, containing `#we-playground-stage` |
| 5 | Compact status bar | `[data-role="playground-statusbar"]` |
| 6 | Collapsible developer tools | `[data-role="playground-devtools"]`, body `[data-role="playground-devtools-body"]`, toggle `[data-role="playground-devtools-toggle"]` |

The editing surface is a neutral workspace (`.we-playground-surface`, `background: #e8ebef` = `rgb(232,235,239)`, `border: 1px
solid #c9ced6`, `border-radius: 8px`) around a white document (`.we-playground-stage`, `background: #ffffff`, `border: 1px
solid #c9ced6`, `border-radius: 4px`, `box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08)`). The **implemented** metrics are surface
`padding: 14px` and stage `min-height: 340px` with `padding: 22px 26px`, `max-width: 74em` and `margin: 0 auto`; under
`@media (max-width: 900px)` they become surface `padding: 8px` and stage `min-height: 260px` with `padding: 14px`. There is
**no fixed paper dimension** and no pagination. Neither the surface nor the stage scrolls on its own (`overflow-y: visible`
on both), so ordinary editing scrolls the page rather than a nested pane — directive §4.2's "avoid unnecessary nested
scrolling containers". (An earlier revision of this record quoted 24 px / 16 px padding, a 240 px minimum height and
`max-width: 100%`; those were the design intent rather than the shipped rules, and are reconciled to the CSS above per P.4.1-R1
WP4.)

Measured after the change (viewport 1440×1000, `flow-basic` open):

| Element | After box |
|---|---|
| `#we-playground-stage` | x 297, y 334, **w 1104, h 340** — inset inside the surface, with its own height |
| `div.we-flow` | x 324, y 357, w 1050, h 137 — **inset inside the stage by the padding** |
| `#we-playground-open` | not rendered — inside the closed developer panel |

The header is 24 px tall; the three sentences of explanation that used to open the page moved into the developer panel's
*"What this page is"* note.

## 5. WP2 — document management toolbar

| Control | Command | Notes |
|---|---|---|
| New document | `new` | unchanged |
| Open pasted DJSON | `openSupplied` | unchanged; the textarea itself lives in the developer panel (§7) |
| Open file… | `openFile` | unchanged, native file chooser |
| Export DJSON | `export` | unchanged, download button beside the label |
| Sample selector | `sample` | **new grouping** — `[data-role="playground-sample-menu"]` holding one entry per built-in sample |
| Editing on / off | `editOn`, `editOff` | unchanged commands, moved into the toolbar |

The five separate `Load <sample>` buttons are replaced by one grouped menu, populated from the page's own sample index:
`empty`, `flow-basic`, `flow-structure`, `unicode-boundaries`, `hostile-content`. All five samples and both import and
export routes are preserved. Raw JSON import stays available as the developer panel's *"Canonical DJSON to open"* textarea.
No persistence service, automatic saving or format conversion was introduced.

**Superseded by WE-M1.4-P.4.1-R1 (WP1 and WP3).** The `Open file…` button and the grouped sample menu above are the P.4.1
arrangement, which the product owner found unusable (observation 5, F-P41-02). R1 replaces them with a single **Open** control
that *is* the browser's own file picker, and with a compact `<select>` sample selector, and labels the raw-JSON action **Open
pasted DJSON** beside the textarea. See `WE-M1.4-P.4.1-R1-Completion.md` §3 and §5.

## 6. WP3 — formatting toolbar

Three labelled groups, in the directive's order:

| Group | Controls |
|---|---|
| Basic | `bold`, `italic`, `underline`, `strike`, `superscript`, `subscript` — glyph affordances `B`, `I`, `U`, `S`, `x²`, `x₁` |
| Colour | text colour and highlight colour, each an apply button plus a swatch selector and a remove button (`colorRemove`, `highlightRemove`) |
| Links and clearing | `link` (apply or update) and `clear` |

Every control carries a `title` tooltip and an `aria-label`; the glyph spans are `aria-hidden` so the accessible name comes
from the label. A compact state readout (`[data-role="playground-state-chip"]`, one chip per control) shows
`applied` / `not-applied` / `mixed` / `unavailable`. **The chips are written only from the browser layer's
`wePlaygroundToolbarState` report** — the page never inspects the projection to decide a state. With no selection the chips
read `unavailable` even though a bold run is visibly on screen, which is the assertion that proves the readout is not
DOM-derived.

Undo and redo are shown as two disabled controls labelled *"not available in this build"*. They carry **no** `data-command`
attribute, so no handler exists and no history is implemented.

Collapsed-selection formatting remains unsupported: a caret click leaves every chip `unavailable`.

## 7. WP4 — developer tools

One collapsible panel, **closed by default**, opened by the page's own toggle. Its groups:

| Group | Contents |
|---|---|
| Document inspection | the canonical DJSON textarea, the native file chooser, canonical JSON inspection (`inspect`) |
| Coordinate and selection inspection | coordinate probe (`probe`), selection request (`selection`), command-target capture (`captureTarget`) |
| Diagnostics and lifecycle | diagnostics, toolbar state, editing state, clipboard state, re-projection (`refresh`), detach and lifecycle verification (`detach`), the report readout, and the engine-root / snapshot / projection-generation / measurement counters |

Every diagnostic capability, the bounded output rules and the automated verification access are preserved: the controls are
in the document whether the panel is open or closed, so the existing specs reach them by pressing the page's own toggle.
The panel is a sibling of the editing surface, never inside it — `layout.spec.ts` asserts that no command button, toolbar,
`input`, `textarea` or `button` is a descendant of `#we-playground-stage`, and that the projection root is.

**Superseded by WE-M1.4-P.4.1-R1 (WP2).** The **Editing on / off** controls move from the document toolbar into this panel,
and the native file chooser moves out of the panel into the document toolbar as the **Open** control. The panel's grouping
after R1 is recorded in `WE-M1.4-P.4.1-R1-Completion.md` §4 and §6.

## 8. WP5 — scenario verification

Each scenario is verified in a real Chromium browser against the served page.

| # | Scenario | Where verified |
|---|---|---|
| 1 | Sample content appears inside the editing surface | `layout.spec.ts` *"the projected document appears inside the editing surface"* — the first text run's range box is inside the surface box |
| 2 | Empty document, typed into directly | `editing.spec.ts` case 10.2-1 (unchanged, green) |
| 3 | Type, delete, split paragraphs | `editing.spec.ts` cases 10.2-2…10.2-12 (unchanged, green) |
| 4 | Mouse selection, then formatting | `layout.spec.ts` *"a real pointer press on a formatting control keeps the selection the person made"* |
| 5 | Text colour applied, replaced, removed | `editing.spec.ts` cases 10.2-15, F-P3-09-4 (unchanged, green) |
| 6 | Highlight colour applied, replaced, removed | `editing.spec.ts` case 10.2-16 (unchanged, green) |
| 7 | Hyperlink applied, updated, removed | `editing.spec.ts` cases 10.2-17, F-P3-09-6 (unchanged, green) |
| 8 | Selection preserved during toolbar interaction | `layout.spec.ts` (selection anchor still inside the projection after a real press) and `editing.spec.ts` F-P3-07/F-P3-08 cases |
| 9 | Developer controls do not mutate the document | `layout.spec.ts` *"clicking a developer control cannot mutate the document"* — export is byte-identical after `inspect`, `diagnostics`, `probe`, `selection`, `refresh`, `toolbar`, `editing`, `clipboard` and `captureTarget` |
| 10 | Scrolling and caret visibility during ordinary editing | `layout.spec.ts` *"a caret placed by a real click lands inside the editing surface"* and *"an empty paragraph is still clickable inside the surface"*; no nested scroller (§4) |
| 11 | Export the edited DJSON and reopen it | `editing.spec.ts` case 10.2-19 (unchanged, green) |
| 12 | Opening and closing developer tools does not corrupt state | `layout.spec.ts` *"opening and closing the developer panel leaves the document and the projection untouched"* — node count and export byte-identical across a close/open cycle |
| 13 | Normal desktop and narrower widths | `layout.spec.ts` at 1440, 1100 and 720 px — no horizontal document scroll, the stage stays inside the viewport, the stage keeps ≥ 200 px height |

## 9. Regression verification

| Suite | Command | Result |
|---|---|---|
| Strict type check | `npm run typecheck` | exit 0 |
| TypeScript unit | `npm run test:unit` | **2 653 passed across 111 files**, 0 failures |
| .NET | `dotnet test WebEditor.Tests/WebEditor.Tests.csproj -p:WebEditorDevTooling=true` | **130 passed**, 0 failed |
| Pinned upstream fixtures | `npm run fixtures:verify` | **53** (19 accept, 34 refuse), *"every committed fixture matches its recorded upstream SHA-256"* |
| Engine browser | `npm run test:e2e` | **4 passed** |
| Live Blazor integration | `npm run test:blazor` | **9 passed** |
| Playground browser | `npx playwright test --config playwright.playground.config.ts` | **133 passed** — the 114 inherited cases plus 19 new |
| Default-production isolation | `npm run test:production-isolation` | exit 0 — `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404; `/js/engine/index.mjs` served |

The inherited count is preserved, not replaced: **114 → 133**. No behavioural assertion was removed or weakened.

### 9.1 Mechanical harness adjustments (directive §9 permits these)

| File | Change | Why |
|---|---|---|
| `e2e/playground/playground.spec.ts`, `selection.spec.ts`, `editing.spec.ts` | a shared `openDeveloperTools(page)` step added to each `beforeEach`, which presses the page's own toggle and waits for the panel body | The panel is closed by default, which is the point of P.4.1. The controls are in the document either way, so this is an interaction step, not a change to what the page offers |
| `e2e/playground/playground.spec.ts` *"opening a document that references resources loads none of them"* | the allowed request origin is derived from `PLAYGROUND_URL` instead of the hard-coded `http://localhost:5190/` | The case rejected *every* request once the suite was pointed at a different port. The assertion is unchanged in strength — it still rejects anything outside the origin that served the page |

### 9.2 New focused regression coverage (`e2e/playground/layout.spec.ts`, 19 cases)

| Directive requirement | Cases |
|---|---|
| Projection containment | *"the projected document appears inside the editing surface"*, *"no developer or toolbar control is inside the document editing projection"* |
| Toolbar interaction | *"the document toolbar holds the document management controls and the grouped sample menu"*, *"the formatting toolbar groups the accepted controls and names each one accessibly"*, *"undo and redo are shown as explicitly unavailable and carry no command"*, *"a real pointer press on a formatting control keeps the selection the person made"*, *"the toolbar state readout reflects the canonical report, not the rendered appearance"* |
| Developer panel isolation | *"the developer panel is closed by default and its controls are still in the document"*, *"opening and closing the developer panel leaves the document and the projection untouched"*, *"the canonical JSON import control is not inside the editing surface"*, *"clicking a developer control cannot mutate the document"* |
| Responsive layout | *"the layout holds at 1440px / 1100px / 720px without a sideways scroll"* |
| Confirmed placement defect | *"the page presents the six regions in the order the directive gives them"*, *"the header is compact and carries the development-only indicator"*, *"the editing surface is a real region: distinct background, padding and a minimum height"*, *"a caret placed by a real click lands inside the editing surface"*, *"an empty paragraph is still clickable inside the surface"* |

## 10. Artifact identities

| Artifact | Bytes | SHA-256 | Change from the accepted P.3 baseline |
|---|---:|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, exactly as the directive requires |
| `WebEditor/wwwroot/js/browser/index.mjs` | **164 036** | `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5` | **unchanged** — no browser-layer source changed |
| `WebEditor/wwwroot/js/playground/index.mjs` | **46 935** | `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404` | **unchanged** — no Playground module source changed |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

**Served artifact identity** was re-verified against the live development host rather than inherited: each of the three
served modules returned HTTP 200 with a body whose SHA-256 equals the on-disk artifact at the figures above.

**Shared runtime identity** was re-verified on the served page rather than inherited: the Playground artifact still imports
the browser layer exactly once and carries no browser-layer payload, and the module-sharing case passes in the served page
(`playground.spec.ts` *"the Playground and the standalone browser layer share one module instance"* and *"the served artifacts
carry the bridge, and the page loaded the fingerprinted ones"* are both green).

**Default-production isolation** was re-run, not inherited, and is green as recorded above.

**Linux CI on the delivered head is green.** Run **123 (`49522352020`)** on `dd56b44e35a8e7ce18357d6a89d49d8da8e644be`,
workflow *WE-M1 toolchain verification*, `ubuntu-24.04` attempt 1, started 2026-12-15T10:47:45Z and completed
**10:55:25Z** with conclusion **success**. Both jobs are green:

| Job | Steps green |
|---|---|
| `engine` | TypeScript strict type check · Editor engine build · Verify upstream fixture provenance · Vitest unit tests · Playwright browser smoke tests · Live Blazor host browser interop test |
| `host` | Build .NET host with the development tooling enabled · Publish .NET host and verify the generated engine asset is in the publish output · .NET tests (xUnit, bUnit, Blazor JS interop) · **Playground browser integration tests** (10:50:42 → 10:55:19) · **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** |

The *Playground browser integration tests* step runs the documented `npm run test:playground` command unchanged, so
**D-P41-01 is confirmed a local environment constraint rather than a change in what was verified** — CI exercised the
canonical runner, including its served-artifact identity check, on the delivered head.

**The documentation head is green too:** run **124 (`49524774090`)** on `f4a017a8a1eb25692ca01628598be72d55465376`,
`ubuntu-24.04` attempt 1, started 2026-12-15T11:01:21Z and completed **11:09:13Z** with conclusion **success**. Both heads
of the delivery are therefore CI-verified; no further transcription follows, per the P.3 precedent.

## 11. Reused v1 presentation components

| Asset | Reuse |
|---|---|
| `WebEditor/wwwroot/css/editor.css` `.toolbar`, `.toolbar button`, `.toolbar button:hover`, `.toolbar button .we-icon` | **Reused unchanged.** `App.razor` already links `css/editor.css` for every page, so the Playground's formatting toolbar inherits the v1 button metrics, hover treatment and icon sizing without a new stylesheet |
| `.toolbar button.toolbar-label`, `.toolbar-text`, `.toolbar-italic`, `.toolbar-underline` | **Reused unchanged** as the class names on the corresponding Playground controls, so bold/italic/underline read the same way they do in the v1 article editor |
| The v1 glyph convention (`B`, `I`, `U`, `Link`, `Clear`) | **Reused** as the affordance glyphs, each wrapped in an `aria-hidden` span with a `title` tooltip and an `aria-label` |
| `.we-icon` | Reused as the sizing contract for the glyph spans |

`css/editor.css` and the v1 article editor itself were **not modified**. No legacy editing or serialization logic was reused:
the Playground's commands still go through `wePlaygroundCommand` → the canonical transaction dispatcher.

**No icon asset existed to reuse.** `.we-icon` is a CSS rule with no producing markup anywhere in the repository, and there is
no SVG icon component, sprite or font. Rather than introduce an icon library for a development-only page (directive §6.4
says to avoid a large external UI dependency), the toolbar reuses the v1 glyph convention. This is recorded as
**TD-69** in `WE-TECHNICAL-DEBT.md`.

**TD-68 is not claimed by this milestone.** The empty-paragraph caret affordance was re-measured at both the P.4 baseline head
`b2da4b7f4ed5aecb3c473fd2a8f0ec2ff9edd12a` and the P.4.1 layout: it measures **8 × 19 px** and is returned by
`document.elementFromPoint` at its own centre in **both**, so P.4.1 neither fixed nor regressed it. TD-68 was already resolved
by **WE-M1.4-P.2c-R1 finding R1-06**. The new `layout.spec.ts` empty-paragraph case is **additional coverage** of an
already-resolved item, and the register's §32 says so explicitly so the record cannot be misread as P.4.1 taking credit.

## 12. Manual usability verification instructions

1. `npm run publish:playground` in `WebEditor/EditorEngine`, then `dotnet run --project WebEditor/WebEditor.csproj --launch-profile http --property:WebEditorDevTooling=true` — `--launch-profile` (short form `-lp`) is the option `dotnet run --help` documents; an earlier revision of this record wrote `--profile http`, which is not the documented spelling and is corrected here per P.4.1-R1 WP4.
2. Open `http://localhost:5190/playground`. Confirm: a one-line header with a *"development only"* badge; a document toolbar; a formatting toolbar; a white document region inside a grey workspace; a one-line status bar; a closed developer panel at the bottom.
3. Press **Sample selector → flow-basic**. The sample's text must appear **inside the white region**, not beside or below the controls.
4. Press **Editing on**. Click into the text. The caret must be visible inside the white region; drag to select and confirm the selection is visible.
5. Press **B**, then the text-colour apply button. The toolbar's state chips must change to match what you see, and must read `unavailable` again once you click a single caret.
6. Scroll a long document. The page must scroll; the white region must not scroll inside itself.
7. Press the developer-panel toggle at the bottom. The panel opens below the status bar. Open it, note the caret and selection are unchanged, close it, and press **Export DJSON** — the export must be the same text as before the toggle.
8. Resize the browser to ~720 px. Nothing may require sideways scrolling; the white region must stay inside the window and keep a usable height.

**Steps 3 and 4 describe the P.4.1 arrangement** and are superseded by **WE-M1.4-P.4.1-R1**: the sample menu becomes a
dropdown, `Open file…` becomes the **Open** file picker in the document toolbar, and editing is enabled on attach so **Editing
on** no longer has to be pressed. The current steps are §12 of `WE-M1.4-P.4.1-R1-Completion.md`.

## 13. Deviations, blockers and deferred items

| ID | Deviation |
|---|---|
| D-P41-01 | The Playground browser suite was run by invoking Playwright directly against a development host this session started on port **5191**, rather than through `npm run test:playground`. A development host belonging to another session holds port 5190 and locks `WebEditor/bin/Debug/net10.0/WebEditor.dll`, and this session cannot stop it. The served-artifact identity check `tools/run-playground.mjs` performs was run separately and reported the same three identities. **CI runs the documented command unchanged.** |
| D-P41-02 | The .NET suite was run against `WebEditor.Tests/WebEditor.Tests.csproj` with `-p:OutputPath=bin/verify/` for the same locked-output reason. 130/130 green. |
| D-P41-03 | **Resolved, not a deviation.** Linux CI on the delivered implementation head was observed after the push: run **123 (`49522352020`)** on `dd56b44e35a8e7ce18357d6a89d49d8da8e644be` concluded **success**, with the `host` job's Playground browser integration and default-production isolation steps green. §10 records the evidence. |

No blocker required architectural guidance. No accepted contract, allowance or bound changed. The engine, browser layer and
Playground module sources are untouched, which the artifact identities in §10 prove at the byte level.

**Explicitly not done**, per directive §10: advanced visual-line or vertical navigation, Home/End or word navigation, undo
and redo, pending marks and collapsed-selection formatting, IME composition, extended paragraph or block formatting, rich-text
or multiline clipboard, image and table editing, pagination, incremental rendering redesign, production article editor
integration, DJSON schema changes. **P.4.2, P.4.3, M1.5, M1.6 and M2 are not started.**

## 14. Documentation reconciliation

| Document | Revision | What changed |
|---|---:|---|
| `milestones/WE-M1.4-P.4.1-Directive.md` | **new** | the directive preserved verbatim |
| `WE-M1.4-P.4.1-Completion.md` | **new** | this record |
| `ROADMAP.md` | **1.37 → 1.39** | the revision sentence and a new P-arc bullet for P.4.1 (1.38), then the Linux CI evidence for both delivered heads (1.39). Historical statements that *"P.4 … remain unauthorized"* are **not rewritten** — the header paragraph is a running record and the new sentences supersede them |
| `migration-log-v2.md` | **1.44 → 1.47** | one appended entry (1.45), its CI-evidence completion (1.46) and the revision-reference correction (1.47); the log's own rule is that historical entries are never edited retroactively |
| `milestones/WE-M1.4-P-VerificationPlan.md` | **1.16 → 1.18** | new **§18** recording the P.4.1 evidence — the preserved §17.12 gates, the unchanged artifact identities, the 19 new cases, the mechanical harness adjustments and the placement disposition — with **§18.6** carrying the CI evidence (1.18). The Playground browser figure a later P milestone must inherit becomes **133** |
| `WE-TECHNICAL-DEBT.md` | **1.43 → 1.45** | new **§32** opening **TD-69** (no reusable icon asset) and recording that **TD-68 is re-measured but neither reopened nor credited to P.4.1** (1.44), then the CI evidence paragraph (1.45) |
| `milestones/WE-M1.4-P.4.1-Directive.md`, `WE-M1.4-P.3-Completion.md`, `WE-M1.4-P-InteractionContract.md`, `WE-FUNCTIONAL-PARITY.md` | untouched | P.4.1 changes no interaction contract clause, no P.3 record and no parity row — no new canonical capability was introduced |

**No capability row moves in `WE-FUNCTIONAL-PARITY.md`**: the milestone reorganizes existing P.3 capabilities and adds none.

## 15. Product-owner feedback register (recorded by WE-M1.4-P.4.1-R1 WP4)

Product-owner usability verification of the reorganised Playground was performed after this delivery. It produced five
observations. They are recorded here because they are feedback **on the P.4.1 delivery**; their dispositions belong to
**WE-M1.4-P.4.1-R1** and are given in full in that record's §2.

| # | Observation | Disposition |
|---|---|---|
| 1 | Korean keyboard input is unsupported | **Deferred to P.4.2b**, promoted by the product owner to an essential P.4 requirement. Out of scope for P.4.1 and for R1 (directive §9 excludes IME composition) |
| 2 | Edit on/off controls should not appear in the production editor | **Resolved in R1 (WP2)** — editing is enabled on attach and the two controls move into developer tools; the M1.6 production-integration requirement is recorded without implementing production integration |
| 3 | Up/down arrow keys do not move the caret | **Deferred to P.4.2a** (keyboard and visual-line navigation, a browser-layer responsibility). Excluded from R1 by directive §9 |
| 4 | Highlight cannot be applied to text that already has character color | **Deferred to the DJSON formatting interoperability workstream** — a specification and validator question shared with DocumentPlatform, not a Playground presentation defect. The WebEditor validator is not independently relaxed |
| 5 | Open and Open File do not provide a usable document-opening workflow | **Resolved in R1 (WP1)** as F-P41-01 — one **Open** control that is the browser's own file picker |

**Architectural acceptance and product-owner usability acceptance are different gates, and this record keeps them apart.**
WE-M1.4-P.3 is **architecturally accepted** (run 121, `9c349547…`); WE-M1.4-P.4.1 was **authorized on that acceptance** and
is **delivered and CI-verified**, which is not the same as being accepted. The usability verification above is the product-owner
gate on P.4.1, and it is what produced the five observations; **WE-M1.4-P.4.1-R1** is the authorized response to the two of
them that are presentation and document-management issues. **No observation above is evidence of a P.3 architectural defect**, and
none reopened an accepted contract.

| Register | P.4.1 state after R1 WP4 |
|---|---|
| Architectural acceptance | **unchanged** — P.3 remains architecturally accepted; P.4.1 introduced no contract, engine, allowance or bound change and requested no architectural review |
| Product-owner usability acceptance | **performed**; two observations resolved by R1, three deferred to the product-owner-approved follow-ups in R1 directive §8 |
| Linux CI | **green on both delivered heads** (runs 123 and 124); no statement in this record now describes CI as pending |
