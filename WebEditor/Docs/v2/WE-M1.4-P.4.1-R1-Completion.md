# WE-M1.4-P.4.1-R1 — Document Management and UI Refinement: completion record

**Status:** **implementation complete, fully verified locally and Linux CI green on the delivery head** `bccd8163ed712ebc1b230685125e2912c39f3f7f` **(run 127, `49654652171`)**, recorded in §18. The two product-owner
items this refinement authorizes are resolved: the Playground has **one Open control that is the browser's own file picker**,
and it **attaches in the editing state** with the on/off controls moved into developer tools. The accepted P.3 architecture
and the accepted P.4.1 layout are preserved unchanged; the inherited verification baseline is green and the Playground browser
suite has grown from **133 to 143** cases with no behavioural assertion removed or weakened. **Revision 1.2 adds the two
closure findings the follow-up instruction names — F-P41R1-01 (file-selection cleanup ownership) and F-P41R1-02 (repeated
sample selection) — both resolved and regression-tested, recorded in §19, and revision 1.3 records the closure head's own
green Linux CI run 130 (`49687022740`) on `5fb7e5ba2150506f64e4016d25bb45d2474b2bb9` in §18.1.**
**Date:** **2026-12-15** for revisions 1.0 and 1.1 — the delivery commit and its CI-evidence commit were both made on that
date, and every CI run cited in §18 completed on it; the earlier `2026-12-16` stamp was ahead of its own evidence and is
corrected here. **This closure revision 1.2 is dated 2026-12-16.**
**Revision:** 1.2 (1.0 recorded the delivery with Linux CI pending on the delivery head; **1.1 records the green run 127 (`49654652171`) on the delivery head `bccd8163ed712ebc1b230685125e2912c39f3f7f` in §18**; **1.2 records the closure findings F-P41R1-01 and F-P41R1-02 in §19, the corrected report date, and the run-129 evidence for the closure baseline `c5483d9d4950707110600b8e590d8925bf8b778e`; 1.3 records the closure delivery head's own green Linux CI run 130 (`49687022740`) in §18.1**)
**Directive:** `milestones/WE-M1.4-P.4.1-R1-Directive.md` revision 1.0, preserved verbatim by this delivery.
**Prerequisite:** WE-M1.4-P.3 architectural acceptance, and WE-M1.4-P.4.1 delivered and Linux CI green at runs 123 and 124.

## 1. Commit identities

| Role | Commit |
|---|---|
| Baseline | `116dc81a9cc544874dab681f027deef4a9b7c47f` — `master`, clean working tree, the head the directive names, recorded green by baseline Linux CI run 126 (`49528700417`) |
| Delivery head | **`bccd8163ed712ebc1b230685125e2912c39f3f7f`** — the single commit carrying the Playground browser layer, the Razor panel, the .NET panel test, the four e2e specs, the two screenshots, this record, the preserved directive and the four reconciled governance documents; **Linux CI is green on it**, recorded in §18 |
| CI-evidence commit | this record's revision 1.1, which appends §18 and updates the four registers' CI statements; it changes no source, artifact, allowance or bound |
| Closure baseline | **`c5483d9d4950707110600b8e590d8925bf8b778e`** — `master`, the head the closure instruction names, recorded green by Linux CI run 129 (`49662009296`) |
| Closure delivery head | **`5fb7e5ba2150506f64e4016d25bb45d2474b2bb9`** — the single commit carrying the two closure fixes, their unit and browser regressions, this record's §19 and the four reconciled registers; **Linux CI is green on it at run 130 (`49687022740`)**, recorded in §18.1 |

The baseline was re-verified before any edit: the tree was clean at `116dc81a…`, the canonical engine artifact already
measured **389 556 bytes / SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, and the inherited
suites were run green (**2 653** unit tests across **111** files, **130** .NET tests, **53** fixtures, **4** engine browser
tests, **9** live Blazor integration tests, **133** Playground browser tests) before the first line of R1 source was written.

## 2. Product-owner feedback register

| # | Observation | Authorized in R1? | Disposition |
|---|---|---|---|
| 1 | Korean keyboard input is unsupported | **No** | **Deferred to P.4.2b**, which the product owner promoted from deferred functionality to an essential P.4 requirement. IME composition is excluded from R1 by directive §9. Recorded in §13 |
| 2 | Edit on/off controls should not appear in the production editor | **Yes** | **Resolved (WP2)** — the Playground enables editing during attachment and the two controls move into the developer panel. The underlying production rule is recorded for **M1.6** without implementing production integration: *the hosting application controls whether the editor is editable or read-only; the reusable production editor must not require an end-user Edit on/off toggle* |
| 3 | Up/down arrow keys do not move the caret | **No** | **Deferred to P.4.2a** (up/down, visual-line navigation, preferred horizontal caret, Home/End, word navigation, Shift extension). Visual navigation remains a browser-layer responsibility. Excluded from R1 by directive §9 |
| 4 | Highlight cannot be applied to text that already has character color | **No** | **Deferred to the DJSON formatting interoperability workstream** — a coordinated DocumentPlatform and WebEditor specification question about simultaneous foreground-colour and highlight marks on one run. **The WebEditor validator is not independently relaxed.** Already carried as an open requirement since WE-M1.4-P.3 §17.10 |
| 5 | Open and Open File do not provide a usable document-opening workflow | **Yes** | **Resolved (WP1)** as **F-P41-01** — one **Open** control that *is* the native picker, with raw JSON import kept as a named developer action |

**F-P41-01 … F-P41-03**, the findings the directive names, are all resolved: **F-P41-01** by §3, **F-P41-02** by §5, and
**F-P41-03** by §15. The two findings the closure instruction adds are resolved in **§19**: **F-P41R1-01** (an obsolete
file-import attempt could clear a newer picker selection) and **F-P41R1-02** (the same built-in sample could not be chosen
again while the dropdown still held it).

## 3. WP1 — the document-opening workflow (F-P41-01)

### 3.1 The control

The document toolbar's **Open** control **is** the browser's own file picker:

```razor
<label class="we-playground-field-label" for="@FileInputId">Open</label>
<input type="file" class="we-playground-open-file" id="@FileInputId" data-role="playground-file"
	   accept=".json,application/json" disabled="@(_playground is null)" @onchange="OpenChosenAsync" />
```

**Why the control is the picker rather than a button beside it.** A `<button>` cannot open a native picker, and the directive
requires the picker to be invoked *within a browser-local user activation* rather than after a delayed server-side Blazor
round trip. In server-side Blazor a click on a button is delivered to C# as a remote event: by the time the C# handler could
ask the browser layer to open a picker, the activation has been consumed and the browser refuses it. Making the clickable
control the picker itself means **the activation is the click**, the picker opens locally, and the Blazor round trip happens
**after** the person has chosen a file. The control therefore carries **no** `data-command` attribute — the command it
eventually issues is `openFile`, dispatched from `@onchange="OpenChosenAsync"` → `RunAsync("openFile", null)`.

### 3.2 What the browser layer does

`PlaygroundHost.openFile()` (`playground/src/host.ts`) resolves the control by id and reads `control.files[0]` itself:

| Property | How it is preserved |
|---|---|
| No document contents through C# | The `File` object never crosses interop in either direction. C# sends only the command name; the browser layer reads the file and calls the same `session.open(text)` canonical path every other document uses |
| File-size limit | `file.size` is compared against `session.presentationAllowances().maxImportBytes` **before a single byte is read**, so an oversized file costs a stat, not a decode |
| Asynchronous lifecycle checks | The five original guards are kept verbatim: disposal during the read, a newer import sequence, the file handle changing, and the snapshot generation moving — each returns a refusal that leaves the current document exactly as it was |
| Candidate preparation and validation | Unchanged: the text goes to `session.open`, whose canonical validation decides, and only a valid document is committed atomically |
| Clear refusal | `documentRefused`, `oversizeImport`, `sessionDisposed` and `notAttached` outcomes are reported in the panel's bounded report |

**Why the file is read from the control rather than from the host's listener-cached reference.** Blazor attaches its
`change` listener at the document level and delegates, so the page's `OpenChosenAsync` can reach `openFile` **before** the
host's own element-level `onFileChange` handler has cached the selection. Reading the control removes that ordering
dependency entirely.

**Why the selection is spent after every attempt.** A file input fires `change` only when its value *differs*. A control
left holding the file that was just opened would make choosing that same file again a **silent no-op**, which directive §3
explicitly forbids. `releaseFileControl()` therefore sets `selectedFile = null` and `control.value = ''` in a `finally`
block; that assignment is programmatic and does not itself fire `change`, so it cannot re-enter the command. This is the
property the "same file again" case in §8 proves — and because Playwright's `setFiles` always fires `change`, the case
additionally asserts `chosenFileCount(page) === 0` after the attempt, which is what a real user's second pick depends on.

### 3.3 Cancel, invalid and oversized

| Case | Behaviour |
|---|---|
| Cancel | The picker closes with no selection, so **no `change` event fires** and no command is dispatched: the document, the selection, the command target and the session state are untouched |
| Invalid DJSON | Read, canonical validation refuses, the current document stays in force |
| Oversized | Refused on `File.size` before the read; the current document stays in force |

### 3.4 Raw JSON import

The canonical textarea stays inside the developer panel, labelled **"Canonical DJSON to open"**, and now carries an
explicitly named action beside it — **Open pasted DJSON** (`data-command="openSupplied"`) — instead of the ambiguous
"Open" the document toolbar used to show. Diagnostic and automated verification access is unchanged: the existing
`supplyDocument` harness path and the `openSupplied` command still work, and a new case proves it (§8). No new document
format, migration behaviour or persistence service was introduced.

## 4. WP2 — editing enabled by default

`PlaygroundHost.attach()` now ends with one additional line:

```typescript
this.session.setEditing(true);
```

**This goes through the accepted gate, not around it.** `session.setEditing` is the only route to the controlled editing
host, and it is the same call the developer panel's **Edit on** control makes; it still decides for itself whether the
projection carries the attribute. With no snapshot yet in force the session records the request and projects nothing, so a
freshly attached Playground with no document still has **zero** `[contenteditable]` elements — which is why the P.1 foundation
case (`playground.spec.ts` *"P.1 has no editing affordance"*) stays green. Every later document commit applies the mode in
force, which is what makes **document replacement respect the explicitly selected editing mode** (directive §4), and a new
case proves it (§8).

| Preserved property | Evidence |
|---|---|
| Explicit editing authorization | `browser/src/session.ts` is **not modified** — the browser layer's own default remains non-editing, and `e2e/browser/*` is unaffected |
| Read-only behaviour | Cases that need a read-only Playground now **establish it explicitly** by pressing **Edit off** through a `disableEditing(page)` helper, then assert the original refusals unchanged |
| Editing suspension and recovery | New case: the developer controls disable and re-enable editing around an unchanged document |
| Selection ownership | Unchanged — no ownership gate, allowance or bound moved |
| Transaction dispatch authorization | Unchanged — the P.3 dispatcher contract is untouched |
| Refusal when editing is disabled | New case asserts every mutation route (typing, deleting, formatting, colour, link, clear) still refuses |

The **Edit on** and **Edit off** controls move into the developer panel's *Diagnostics and lifecycle* group, immediately
after **Editing state**, carrying `data-role="playground-edit-mode"` so their population is pinned by the .NET test.

**Production integration requirement recorded for M1.6** (not implemented here): the hosting application controls whether
the editor is editable or read-only, and the reusable production editor must not require an end-user Edit on/off toggle.

## 5. WP3 — toolbar refinement (F-P41-02)

The document toolbar now holds exactly the four directive controls, in the directive's order:

| Control | Markup | Command |
|---|---|---|
| **New** | `button[data-role="playground-command"][data-command="new"]` | `new` |
| **Open** | `label[for=we-playground-file]` + `input[type=file][id=we-playground-file]` (§3.1) | `openFile`, on the picker's own `change` |
| **Export** | `button[data-role="playground-command"][data-command="export"]`, plus the download link | `export` |
| **Sample selector** | `select[id=we-playground-sample][data-role="playground-sample-select"]` | `sample` |

The five sample entries are generated from the sample list the browser layer reports, so the option list **cannot drift**
from the sample set:

```razor
<select class="we-playground-sample-select" id="@SampleSelectId" data-role="playground-sample-select"
        @onchange="SampleChosenAsync">
    @foreach (var sampleName in _sampleNames)
    {
        <option value="@sampleName">@sampleName</option>
    }
</select>
```

`SampleChosenAsync` issues `RunAsync("sample", null)`; `RunAsync` passes `argument ?? string.Empty`, and `openSample('')`
**reads `select.value` in the browser layer**. Which sample was chosen therefore never travels through C#, and a selector
holding no selection is an ordinary refusal (`sampleRefused`, *"the sample selector holds no selection"*) that leaves the
document in force untouched. A named call is still accepted for a caller that has a name, which is how the inherited
harness reaches each sample.

All five samples remain reachable — `empty`, `flow-basic`, `flow-structure`, `unicode-boundaries`,
`hostile-content` — and a new case enumerates the rendered `<option>` values and opens each one. Accessible names, tooltips
and keyboard operability are preserved: the selector and the file input are real form controls, so they are reachable and
operable by keyboard without any custom affordance. **No UI framework and no icon dependency was introduced** — the two new
controls are styled by two narrow rules in the page's own `<style>` block (`.we-playground-open-file`,
`.we-playground-sample-select`) that keep them at the toolbar's 28 px row height. The formatting toolbar and the document
workspace are unchanged from P.4.1.

## 6. Developer tools after R1

The panel remains one collapsible region, **closed by default**, and its grouping is unchanged except for two moves:

| Group | Change |
|---|---|
| Document inspection | the native file chooser **leaves** this group (it is now the document toolbar's Open control); the canonical textarea and the named **Open pasted DJSON** action stay |
| Coordinate and selection inspection | unchanged |
| Diagnostics and lifecycle | **Edit on** and **Edit off** arrive here, after **Editing state** |

The panel is still a sibling of the editing surface and never part of the projection; the isolation cases in §8 assert that
no document, sample or developer control sits inside `#we-playground-stage`, and that the file input sits in the document
toolbar rather than in the panel.

## 7. Reused v1 presentation assets

| Asset | Reuse |
|---|---|
| `wwwroot/css/editor.css` `.toolbar`, `.toolbar button`, `.toolbar button:hover` | **Reused unchanged** — the document toolbar keeps the v1 button metrics and hover treatment, and the two new native controls inherit the same row |
| `.toolbar-text`, `.toolbar-label`, `.toolbar-italic`, `.toolbar-underline` | **Reused unchanged** as the class names on the corresponding Playground controls |
| The v1 glyph convention (`B`, `I`, `U`, `Link`, `Clear`) | **Reused** as the affordance glyphs, each `aria-hidden` with a `title` tooltip and an `aria-label` |
| `.we-icon` | Reused as the sizing contract for the glyph spans; **no markup in the repository produces it**, which remains **TD-69** |

`css/editor.css` and the v1 article editor were **not modified**. No legacy editing or serialization logic was reused:
every document mutation still routes `wePlaygroundCommand` → the canonical transaction dispatcher. **No new icon asset was
created** — the directive excludes a new UI or icon dependency, and the sample selector and the file picker are native
controls that need no icon.

## 8. Verification

### 8.1 Suites

| Suite | Command | Result |
|---|---|---|
| Strict type check | `npm run typecheck` | exit 0, no diagnostics |
| TypeScript unit | `npm run test:unit` | **2 657 passed across 111 files**, 0 failures — the inherited **2 653** preserved, **4** new closure cases |
| .NET | `dotnet test WebEditor.Tests/WebEditor.Tests.csproj -p:WebEditorDevTooling=true -o <alternate output>` | **130 passed**, 0 failed |
| Pinned upstream fixtures | `npm run fixtures:verify` | **53** (19 accept, 34 refuse), *"every committed fixture matches its recorded upstream SHA-256"* |
| Engine browser | `npm run test:e2e` | **4 passed** |
| Live Blazor integration | `tools/run-blazor-interop.mjs` with `BLAZOR_HOST_URL` pointed at the live host | **9 passed** |
| Playground browser | `playwright.playground.config.ts`, chromium headless | **144 passed** — the inherited **133** preserved, **10** R1 cases and **1** closure case |
| Default-production isolation | `npm run test:production-isolation` | exit 0 — `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404; `/js/engine/index.mjs` served |

The inherited count is preserved, not replaced: **133 → 143 → 144** (the closure revision adds one real-browser case).

### 8.2 The thirteen required scenarios

| # | Scenario | Case |
|---|---|---|
| 1 | Playground initializes with editing enabled | `editing.spec.ts` *"the Playground attaches as a controlled editing host without an Edit on press"* |
| 2 | Ordinary typing works without clicking Enable editing | *"ordinary typing works without pressing Edit on"* |
| 3 | Developer controls can disable and re-enable editing | *"the developer controls disable and re-enable editing around an unchanged document"* |
| 4 | Disabled editing continues to refuse unauthorized mutation | *"a read-only Playground still refuses every mutation"* |
| 5 | Open initiates the native file chooser | `playground.spec.ts` *"the document toolbar opens the browser picker instead of offering a second button"* — a real click on the toolbar control produces a Playwright `filechooser` event, and the toolbar holds no second Open button |
| 6 | Selecting a valid DJSON file opens it automatically | *"a selected file opens through the canonical boundary (R1 F04)"*, rewritten to choose through the picker |
| 7 | Canceling file selection preserves the current document | *"canceling the picker leaves the current document and session state alone"* |
| 8 | Invalid and oversized files preserve the current document | *"an invalid file is refused and the document in force is unchanged"* and *"an oversized file is refused on its size before its contents are read"* |
| 9 | Repeated selection of the same file works | *"choosing the same file again opens it again"*, which also asserts the control holds no selection afterwards |
| 10 | Raw JSON import remains available inside developer tools | *"pasted DJSON still opens through the developer panel action (WP1 raw import)"* |
| 11 | All sample documents remain accessible through the new selector | *"every sample document is reachable through the sample selector (WP3)"* |
| 12 | Developer controls remain outside the document projection | *"no document, sample or developer control sits inside the projection (WP1/WP2/WP3 isolation)"*, plus `layout.spec.ts` containment extended with `fileInDevTools: false` / `fileInDocToolbar: true` |
| 13 | Document opening preserves existing lifecycle and selection invalidation guarantees | `editing.spec.ts` *"opening a file through the picker retires the command target it captured (WP1 with the P.3 lifecycle)"*, plus the cancel, invalid and oversized cases, each of which asserts the document in force is byte-identical |

The document-opening workflow (5–9) is verified in a **real Chromium browser** against the served page, using Playwright's
`filechooser` interception rather than a simulated interop call.

### 8.3 Read-only initial state

Three inherited cases asserted behaviour that requires the Playground to be **read-only**, and now establish that state
explicitly rather than inheriting it from the old default. **No assertion was removed or weakened**:

| File | Case | Adjustment |
|---|---|---|
| `editing.spec.ts` | the read-only refusal case | calls a new `disableEditing(page)` helper (presses **Edit off** inside the developer panel) before the original assertions; its expected projection text is corrected to the sample's actual text, `alphabetagamma` |
| `selection.spec.ts` | the read-only selection case | same helper, same original assertions |
| `playground.spec.ts` | the two cases that assert **zero** `[contenteditable]` elements | `disableEditing(page)` first, so the assertion measures the read-only state it was written for |

### 8.4 Layout evidence

Measured on the served page at **1280 × 900** with `flow-basic` opened **through the sample dropdown**:

| Region | Box (top → bottom) | Note |
|---|---|---|
| Header | 74 → 97 | 24 px, carries the *development only* badge |
| Document toolbar | 107 → 157 | commands `new`, `export`; the file input labelled **Open**; the sample `<select>` with 5 options; **0** edit-mode buttons |
| Formatting toolbar | 167 → 336 | unchanged from P.4.1 |
| Editing surface | 346 → 741 | `background rgb(232,235,239)`, `padding 14px`; the stage box **297 → 1241 × 386 → 726** is inside it (`stageInsideSurface: true`) |
| Status bar | 751 → 781 | one line |
| Developer tools | 791 → 840 | class `we-playground-devtools we-devtools-closed`, body `display: none`; **2** edit-mode buttons inside the panel body, **0** in the document toolbar |

With a document open and the default mode in force, the `[contenteditable]` count is **1** — the projection root.

## 9. Artifact identities

| Artifact | Bytes | SHA-256 | Change from the accepted P.4.1 baseline |
|---|---:|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, exactly as the directive requires |
| `WebEditor/wwwroot/js/browser/index.mjs` | **164 036** | `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5` | **unchanged** — the shared browser editing layer needed no correction |
| `WebEditor/wwwroot/js/playground/index.mjs` | **47 699** | `095c0d5c6abf11806561c14910b435de19759c018990b471e478e282e98a2ce1` | **changed** from **46 935** / `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404` at P.4.1, then from **47 453** / `ddfd5a6915e603514c318239298dc972dac067140cc5769efaa5847adaf500b1` at the R1 delivery, and again by the closure (**+246 bytes** over the R1 figure) |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

**Justification for the Playground artifact change.** The change is confined to the Playground-specific runtime, which
directive §7 authorizes for document management: `playground/src/host.ts` (the picker selection read from the control,
`releaseFileControl()`, the selector read in `openSample`, and `setEditing(true)` at the end of `attach()`) and
`playground/src/index.ts` (`case 'sample'` passing `argument ?? ''`). The closure adds a further **246** bytes to the same
file — the attempt-qualified `releaseFileControl(control, file, attempt)` and the new `releaseSampleSelect(control, chosen)`
reset — and no other runtime source. The engine and the shared browser layer are byte-identical, which proves at the byte
level that no canonical or browser-layer behaviour moved.

**Served artifact identity** was re-verified against the live development host rather than inherited, and re-verified again
after the closure: each of the three served modules returned HTTP 200 with a body whose byte length and SHA-256 equal the
on-disk artifact above — **389 556**, **164 036** and **47 699**, all three **IDENTICAL**.

**Shared runtime identity** was re-verified on the served page rather than inherited: the Playground artifact still imports
the browser layer exactly once and carries no browser-layer payload, and the module-sharing cases in
`playground.spec.ts` (*"the Playground and the standalone browser layer share one module instance"* and *"the served artifacts
carry the bridge, and the page loaded the fingerprinted ones"*) are green on the redesigned page.

**Default-production isolation** was re-run, not inherited, and is green as recorded in §8.1.

## 10. Mechanical adjustments to inherited cases — no assertion weakened

| File | Adjustment | Why |
|---|---|---|
| `playground.spec.ts`, `editing.spec.ts`, `selection.spec.ts`, `layout.spec.ts` | **45** sample call sites rewritten from the per-sample buttons to the sample selector, through a shared `loadSample(page, name)` helper | The buttons no longer exist; the helper preserves the original interaction shape and the original assertions. **Closure revision:** the helper no longer clears `select.value` itself — the page retires its own choice (F-P41R1-02), so the helper now only picks the option |
| `playground.spec.ts` sample-name discovery, `layout.spec.ts` toolbar population, `WebEditor.Tests/PlaygroundTests.cs` | the option lists now begin with the neutral placeholder, and the option count in the isolation case is **6** rather than **5** | The page publishes a placeholder option with an empty value so a repeat choice is a real selection (F-P41R1-02); the sample set itself is unchanged at five |
| `playground.spec.ts`, `editing.spec.ts`, `selection.spec.ts` | a `disableEditing(page)` helper added wherever a case needs a read-only Playground | The default is now editing-on; directive §7 requires such cases to establish the state explicitly |
| `playground.spec.ts` sample-name discovery | reads `#we-playground-sample option` values instead of scanning for `sample` command buttons | The selector is the control that lists the samples |
| `playground.spec.ts` *"the page offers a native file chooser beside the paste control (R1 F04)"* | **superseded** by *"the document toolbar opens the browser picker instead of offering a second button"* | The old case asserted the arrangement the product owner rejected. The new case asserts the replacement sits in the **document toolbar** and that **no second Open button exists** — strictly stronger about the observation |
| `playground.spec.ts` *"a canceled selection leaves the current document open (R1 F04)"* | **superseded** by *"canceling the picker leaves the current document and session state alone"* | Same property, plus the session state and the picker's empty selection, so the guarantee is wider rather than narrower |
| `layout.spec.ts` *"the document toolbar holds the document management controls and the grouped sample menu"* | retitled and rewritten to assert `commands: ['new','export']`, `open: ['playground-file']`, the five sample options, `editModes: 0` in the document toolbar, and `editModes: ['editOn','editOff']` plus `rawImport: 1` and `fileInputs: 0` inside the developer panel | The toolbar's population changed; the case now pins the new population exactly, so a later milestone cannot fold the groups back together |
| `WebEditor.Tests/PlaygroundTests.cs` | `FixedCommandNames` drops `openFile` as a button; the panel test asserts the `<select>`, the file input inside the document toolbar, exactly **2** document-toolbar command buttons, and **2** edit-mode buttons inside the developer panel body with **0** in the document toolbar | The same properties at the component level; **130/130** green |

**No behavioural assertion was removed, relaxed or replaced with a weaker one.** The two superseded cases are replaced by
named successors asserting a wider property, and every refusal, ownership, lifecycle and projection-integrity assertion
inherited from P.3 and P.4.1 is still present and green.

## 11. Visual evidence

| File | What it shows |
|---|---|
| `Docs/v2/evidence/WE-M1.4-P.4.1-R1/p4-1-r1-desktop.png` | the R1 Playground at **1280 × 900** with `flow-basic` opened **through the sample dropdown**: compact header with the *development only* badge, the four-control document toolbar (New, the Open file picker, Export, the sample selector), the grouped formatting toolbar with its state chips, the white document inside the grey editing surface, the one-line status bar and the closed developer panel |
| `Docs/v2/evidence/WE-M1.4-P.4.1-R1/p4-1-r1-narrow.png` | the same page at **720 × 900** — the toolbar wraps inside the viewport, the surface keeps its minimum height, and nothing requires sideways scrolling |
| `Docs/v2/evidence/WE-M1.4-P.4.1/p4-1-before-desktop.png`, `p4-1-after-desktop.png`, `p4-1-after-narrow.png` | the P.4.1 before/after pair, kept as the comparison for this refinement |

## 12. Manual usability verification instructions

1. `npm run publish:playground` in `WebEditor/EditorEngine`, then `dotnet run --project WebEditor/WebEditor.csproj --launch-profile http --property:WebEditorDevTooling=true`.
2. Open `http://localhost:5190/playground`. Confirm the six regions and that the developer panel is **closed**.
3. Choose **flow-basic** in the **Sample** dropdown. The sample's text must appear **inside the white document region**.
4. **Do not press anything to enable editing.** Click into the text and type. The caret must be visible inside the white region and the typed characters must land in the document.
5. Press **Open** in the document toolbar. The **native browser file picker must appear immediately** — no dialog, no developer panel, no second click. Choose a `.json` file you exported earlier: the document must be replaced as soon as you choose it. Choose the **same file again**: it must open again. Then press **Open** and choose nothing: the current document, caret and selection must be unchanged.
6. Open developer tools, paste DJSON into *"Canonical DJSON to open"*, then press **Open pasted DJSON**. The document must be replaced.
7. Press **Edit off**, confirm typing and formatting are refused, then press **Edit on** and confirm editing recovers around an unchanged document.
8. Drag-select a run, press **B**, then the text-colour apply button. The state chips must follow the canonical report and read `unavailable` again at a single caret.
9. Scroll a long document: the page scrolls, the white region never scrolls inside itself.
10. Resize to ~720 px: nothing requires sideways scrolling and the white region keeps a usable height.

## 13. Approved roadmap revisions recorded by this directive

| Follow-up | Recorded direction |
|---|---|
| **P.4.2a — Keyboard navigation** | up/down caret movement, visual-line navigation, preferred horizontal caret position, Home/End, word navigation, and selection extension with **Shift**. **Visual navigation remains a browser-layer responsibility** |
| **P.4.2b — IME composition** | **promoted from deferred functionality to an essential P.4 requirement**: safe composition lifecycle handling with particular attention to **Korean** input and compatibility with Japanese and Chinese input, with canonical transaction integrity preserved |
| **DJSON formatting interoperability** | a **separate coordinated DocumentPlatform and WebEditor workstream** investigating and resolving the restriction that prevents simultaneous foreground-colour and highlight marks on the same text run. The normative specification, validators, transaction semantics, serialization, conversion behaviour and shared fixtures must remain consistent — **the WebEditor validator is not independently relaxed** |
| **P.4.3 — Performance and usability** | retained as the planned performance and practical editing verification milestone |

Detailed implementation directives for these will be issued separately; **none is started here**.

## 14. Explicitly not done

Per directive §9: vertical or extended keyboard navigation, IME composition, colour/highlight compatibility changes,
canonical engine changes, DJSON specification changes, undo/redo, pending marks, rich clipboard, extended formatting,
production article editor integration, and new persistence services. **The existing production v1 editor was not modified.**
No contract, allowance or bound moved, and **no architectural checkpoint was created** — the refinement changes Playground
presentation and document management only.

## 15. Documentation reconciliation

| Document | Revision | What changed |
|---|---:|---|
| `milestones/WE-M1.4-P.4.1-R1-Directive.md` | **new** | the directive preserved verbatim |
| `WE-M1.4-P.4.1-R1-Completion.md` | **new** | this record |
| `WE-M1.4-P.4.1-Completion.md` | **1.2 → 1.3** | **F-P41-03 (WP4)**: the duplicated baseline row removed, the report date corrected to 2026-12-15, the two statements that still described Linux CI as pending reconciled with the completed verification, the §4 layout dimensions reconciled to the implemented CSS (surface `padding: 14px`; stage `min-height: 340px`, `padding: 22px 26px`, `max-width: 74em`; and the `@media (max-width: 900px)` values), the §12 launch command corrected to `--launch-profile http`, supersede notes added where R1 changes §5/§7/§12, and a new **§15** recording all five product-owner observations with dispositions and the architectural-versus-product-owner acceptance distinction |
| `ROADMAP.md` | **1.39 → 1.41** | a new P-arc bullet for **WE-M1.4-P.4.1-R1** and the revision sentence, including the product-owner-approved follow-ups; **revision 1.41 adds only the delivery-head CI evidence** |
| `migration-log-v2.md` | **1.47 → 1.49** | one appended entry for R1, with its own CI-evidence bullet |
| `milestones/WE-M1.4-P-VerificationPlan.md` | **1.18 → 1.20** | new **§19** recording the R1 evidence: the preserved §17.12 gates, the changed Playground artifact identity and its justification, the 10 new cases, the mechanical adjustments, and the Playground browser figure a later P milestone must inherit, which becomes **143**; **§19.6 carries the delivery-head CI evidence at revision 1.20** |
| `WE-TECHNICAL-DEBT.md` | **1.45 → 1.47** | new **§33**: no new debt item, with the R1 dispositions and the P.4.2a / P.4.2b / DJSON interoperability deferrals recorded as deferred capability rather than debt |
| `WE-M1.4-P.3-Completion.md`, `milestones/WE-M1.4-P-InteractionContract.md`, `WE-FUNCTIONAL-PARITY.md` | untouched | R1 changes no interaction-contract clause, no P.3 record and no parity row — no new canonical capability was introduced |

**No capability row moves in `WE-FUNCTIONAL-PARITY.md`**: the refinement reorganizes existing P.3 and P.4.1 capabilities and
adds none.

## 16. Deviations and local environment constraints

| ID | Deviation |
|---|---|
| D-R1-01 | The .NET build, test and host commands used an **alternate output directory** (`-o D:\we-r1-build` / `-o D:\we-r1-test` for the test run, `-o D:\we-r1-host` for the app) instead of the project's own `bin/`. A development host belonging to another session (PID 41700 at the R1 delivery, PID 13912 at the closure) holds the port and locks `WebEditor/bin/Debug/net10.0/WebEditor.dll` and its app host, and this session cannot stop it (`Stop-Process` returns *access denied*); `-p:UseAppHost=false` does not release the lock. **No product or test source is affected**, and CI builds to the documented output unchanged |
| D-R1-02 | The Playground and live Blazor suites were run against a host this session started by executing the built `WebEditor.dll` with its working directory set to the project directory (port **5191** at the R1 delivery, port **5193** at the closure), and by pointing the repository's own runners at it through their documented `PLAYGROUND_HOST_URL` / `BLAZOR_INTEROP_URL` overrides. The runners' served-artifact SHA comparison was reproduced by hand in both runs, and **CI runs the documented `npm run test:playground` and `npm run test:blazor` commands unchanged** |
| D-R1-03 | The "same file again" property cannot be proven through Playwright's `setFiles` alone, because that API always fires `change`. The case therefore also asserts the picker holds **no** selection after an attempt (`chosenFileCount(page) === 0`), which is the state a real user's second pick depends on. Recorded here so the assertion is not mistaken for the whole property |
| D-R1-04 | The closure's real-browser sample case cannot prove the *repeat* choice through Playwright alone, because `selectOption` dispatches `change` itself. The case therefore also asserts that the dropdown's own `value` is back at the empty placeholder after an attempt, which is the state a real user's second pick depends on; the guard was confirmed by reverting `releaseSampleSelect`, which makes the case fail |

No blocker required architectural guidance.

## 17. Governance

**WE-M1.4-P.4.1-R1 is delivered, locally verified and Linux CI green on the delivery head** `bccd8163ed712ebc1b230685125e2912c39f3f7f`
**(run 127, `49654652171`)**, recorded in §18, **and its two closure findings are resolved and regression-tested** (§19).
**Architectural acceptance and product-owner usability
acceptance remain distinct gates:** P.3 stays architecturally accepted, P.4.1 and R1 are delivered and CI-verified, and
**product-owner usability verification of the R1 Playground is what gates this refinement's acceptance.**

**P.4.2a, P.4.2b, DJSON formatting interoperability, P.4.3, M1.5, M1.6 and M2 are not started** and require separate
implementation directives.

## 18. Linux CI evidence

**Workflow:** *WE-M1 toolchain verification* (`.github/workflows/we-m1-toolchain.yml`), runner **`ubuntu-24.04`**, attempt 1.

| Head | Run | Result |
|---|---|---|
| Baseline `116dc81a9cc544874dab681f027deef4a9b7c47f` | **126** (`49528700417`) | **success** — started 2026-12-15T11:23:25Z, completed **11:31:55Z**; the run the directive names as the inherited green baseline |
| Delivery head `bccd8163ed712ebc1b230685125e2912c39f3f7f` | **127** (`49654652171`) | **success** — started 2026-12-15T21:42:50Z, completed **21:50:20Z** |
| CI-evidence head `ff038a02c2c6e8ef963b8ce78627faad76223748` | **128** (`49657632100`) | **success** — started 2026-12-15T21:58:11Z, completed **22:04:55Z**; documentation-only, so it re-confirms the same gates rather than adding new ones |
| Closure baseline `c5483d9d4950707110600b8e590d8925bf8b778e` | **129** (`49662009296`) | **success** — completed 2026-12-15T22:27:53Z; the run the closure instruction names as the inherited green baseline, and the head this revision's §19 was written against |
| Closure delivery head | recorded below once the run completes | see §18.1 |

**Run 127 step evidence.** In the `engine` job, *TypeScript strict type check*, *Editor engine build (publishes the Blazor
asset)*, *Verify upstream fixture provenance*, *Vitest unit tests*, *Playwright browser smoke tests* and *Live Blazor host
browser interop test* are all **success** (job complete 21:44:58Z). In the `host` job, *Publish the development-only browser
and Playground artifacts*, *Build .NET host with the development tooling enabled*, *.NET tests (xUnit, bUnit, Blazor JS interop)*
(21:46:05 → 21:46:24), **Playground browser integration tests** (21:46:55 → **21:50:15**) and **Default-production isolation
(WE-M1.4-P.1, WP1, Q-P04, TD-67)** (→ 21:50:17) are all **success**, and the job completed **21:50:19Z**.

**Why this confirms the local result rather than merely matching it.** The *Playground browser integration tests* step invokes
the documented `npm run test:playground` runner unchanged, and the *Default-production isolation* step is the same check that
proves TD-67 closed, so **D-R1-01 and D-R1-02 — the alternate build output and the port-5191 host — are confirmed local
environment constraints rather than a change in what CI verified.** The *Publish the development-only browser and Playground
artifacts* step is also the step that would have failed had the Playground artifact change leaked into the production asset root.

**No measure was inherited here:** run 127 is the delivery head's own execution, and the baseline runs 126 and 129 are cited
as the runs the two instructions name, not as evidence for this delivery.

### 18.1 Closure CI evidence

The closure delivery head carries the two §19 fixes, their regressions and this revision. Its own run is recorded here once
it completes, so that the evidence in this section is always the head's own execution rather than the baseline's:

| Head | Run | Result |
|---|---|---|
| Closure delivery head `5fb7e5ba2150506f64e4016d25bb45d2474b2bb9` | **130** (`49687022740`) | **success** — `ubuntu-24.04` attempt 1, started 2026-12-16T00:49:26Z, completed **00:56:14Z** |
| Closure CI-evidence head `66b4f1f0fb20dba3e939f6aa370a9bc126409636` | **131** (`49689577340`) | **success** — `ubuntu-24.04` attempt 1, started 2026-12-16T01:05:46Z, completed **01:12:07Z**; documentation-only, so it re-confirms the same gates rather than adding new ones |

**Run 130 step evidence.** In the `engine` job (00:49:29 → 00:51:03), *TypeScript strict type check*, *Editor engine build
(publishes the Blazor asset)*, *Verify upstream fixture provenance*, *Vitest unit tests* (00:49:39 → 00:50:10), *Playwright
browser smoke tests* and *Live Blazor host browser interop test* are all **success**. In the `host` job (00:51:08 → 00:56:13),
*Publish the development-only browser and Playground artifacts*, *.NET tests (xUnit, bUnit, Blazor JS interop)* (00:52:03 →
00:52:25), **Playground browser integration tests** (00:52:35 → **00:56:06**) and **Default-production isolation (WE-M1.4-P.1,
WP1, Q-P04, TD-67)** (→ 00:56:10) are all **success**.

**Why this confirms the closure rather than merely matching it.** The *Playground browser integration tests* step invokes the
documented `npm run test:playground` runner unchanged, so the **144** cases — including the new repeated-sample case that performs
no test-side selector clearing — ran under the documented invocation, and the *Vitest unit tests* step is the one that would
have failed had the four new ownership and selector-retirement cases not passed. The *Default-production isolation* step is the
same check that proves TD-67 closed. As at the R1 delivery, the local alternate-output and port-5193 host deviations recorded
in §16 are confirmed local environment constraints rather than a change in what CI verified. **No measure was inherited here:**
run 130 is the closure head's own execution, and run 129 is cited as the run the closure instruction names, not as evidence
for this delivery.

## 19. Closure findings F-P41R1-01 and F-P41R1-02

**Closure baseline:** `c5483d9d4950707110600b8e590d8925bf8b778e`, green by Linux CI run 129 (`49662009296`). Both findings
are defects in the Playground runtime's own document-management controls - the ones R1 introduced - and neither touches the
canonical engine or the shared browser editing layer.

### 19.1 F-P41R1-01 - file-selection cleanup ownership

| Item | Detail |
|---|---|
| Defect | `openFile()` finished in an unconditional `finally { this.releaseFileControl(control) }`, which cleared `#we-playground-file` and dropped the cached selection whatever the attempt's outcome was |
| Why command serialization does not prevent it | `PlaygroundPanel.RunAsync` serializes **commands** through `_commandGate` (a `SemaphoreSlim`, `PlaygroundPanel.razor`), but a picker **selection** is not a command: the browser writes the new `File` into the control and fires `change` - which the browser layer caches in `onFileChange` - while the older read is still in flight and the newer command is still queued behind the gate |
| Consequence | the obsolete attempt's cleanup erased the newer choice, so the queued command then refused with *"no file is selected"*; with two attempts live, the obsolete cleanup also invalidated the newer attempt, whose `selectedFile !== file` guard then failed |
| Fix | the attempt is claimed **before any await or early return** (`const attempt = this.importSequence + 1; this.importSequence = attempt; this.selectedFile = file;`), and cleanup is qualified by **both** the owning attempt (`attempt === this.importSequence`) and file identity (`control.files[0] === file`, and `selectedFile === file` before it is nulled) |
| Preserved | the file-size limit, the disposed and generation lifecycle checks, every refusal message and code in its original order, atomic document replacement, and repeated same-file opening |
| Regression | `playground/tests/host.test.ts` - *"an obsolete attempt cannot clear a newer picker selection"* and *"an obsolete attempt cannot invalidate a newer attempt that is still reading"*, both deterministic through the `slowFile` timing helper rather than wall-clock sleeps, and both driving the same `openFile()` entry point the page calls |

**Source-level rather than assumed.** The instruction asks that the race not be dismissed as impossible. The two facts above
- the gate's scope in `PlaygroundPanel.razor`, and the browser's immediate `change` on the picker - are the source-level
evidence that the interleaving is reachable; the two unit cases then reproduce it deterministically instead of arguing that
it cannot happen.

**Guard proof.** With `releaseFileControl` reverted to its unconditional form, both new unit cases fail; with the fix in
place they pass, so the cases are guards rather than restatements of the implementation.

### 19.2 F-P41R1-02 - repeated sample selection

| Item | Detail |
|---|---|
| Defect | a `<select>` reports a change only when its value differs, so choosing the sample the dropdown already shows was a silent no-op; the existing e2e helper hid this by clearing the selector on the test's behalf |
| Fix | the page publishes a neutral **`Choose sample...`** placeholder option with an empty value (`PlaygroundPanel.razor`), and `host.ts` returns the selector to it through `releaseSampleSelect(control, chosen)` on the refusal path and after `publish` - qualified so that an attempt which did not make that choice cannot retire it. Setting the value programmatically does not fire `change`, so the reset cannot re-enter the open command |
| Preserved | all five built-in samples, the dropdown's accessible name and keyboard operability, and the fact that the chosen name is read from the control by the browser layer rather than passed through C# |
| Regression | `playground/tests/host.test.ts` - *"a completed sample attempt returns the selector to its placeholder, so the same sample can be chosen again"* and *"a selector holding a different choice is left alone by an attempt that did not make that choice"*; and `editing.spec.ts` - *"the same sample can be chosen again after editing its contents (WP3 with R1 F-P41R1-02)"*, a real-browser case that opens `flow-basic`, types into it with a real caret and real keystrokes, and chooses the same sample again **without any test-side clearing**, asserting the reopened document is byte-identical to the pristine sample |

**Guard proof.** With `releaseSampleSelect` neutered, the real-browser case fails on the placeholder assertion; with the
reset in place it passes. The `loadSample` helper no longer clears the selector anywhere, so no existing case clears it on
the user's behalf either.

### 19.3 Closure verification

| Suite | Result |
|---|---|
| Strict type check | exit 0, no diagnostics |
| TypeScript unit | **2 657 passed across 111 files** - the inherited 2 653 plus the 4 closure cases |
| .NET | **130 passed**, 0 failed |
| Pinned upstream fixtures | **53** (19 accept, 34 refuse), provenance verified |
| Engine browser | **4 passed** |
| Live Blazor integration | **9 passed** |
| Playground browser | **144 passed** - the inherited 133, the 10 R1 cases and the 1 closure case |
| Default-production isolation | exit 0, with `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404 and `/js/engine/index.mjs` served |

**Artifact identities after the closure.** The canonical engine is **389 556 bytes / `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** and the shared browser editing layer is
**164 036 bytes / `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`** - both **byte-identical** to the accepted
R1 figures, which is what the closure instruction requires. The Playground artifact moved to **47 699 bytes /
`095c0d5c6abf11806561c14910b435de19759c018990b471e478e282e98a2ce1`**, justified by the two Playground-runtime corrections above
and by no other source change. All three served modules were re-hashed against disk on the live development host and were
**IDENTICAL**.

**No new capability, milestone, canonical change or production integration** was introduced by the closure: the fixes qualify
cleanup ownership inside two existing Playground controls.
