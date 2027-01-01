# WE-FUNCTIONAL-PARITY — v1 capability tracking

**Status:** **revision 1.4 — created by WE-M1.4-P.3 (WP7, directive §11); 1.1 records the WE-M1.4-P.4.2a navigation row; 1.2 records the WE-M1.4-P.4.2a-R1 Priority 1 preferred-position correction; 1.3 records the WE-M1.4-P.4.2a-R1 Priority 2 navigation architecture closure; 1.4 records the WE-M1.4-P.4.2a-R1 Priority 2 final correction (Home/End boundary direction, performed-work accounting, line-break readback equivalence), which strengthens the navigation row's implementation and evidence columns without closing the row**; 1.5 records the WE-M1.4-P.4.2a-R1 readback equivalence closure, which replaces character evidence at a line break with measured visual-line evidence in restoration verification and closes **F-P42a-05** without closing the row; 1.6 records the Project Lead's formal acceptance of **WE-M1.4-P.4.2a** and its entire **R1** corrective delivery on 2026-12-18, which closes the row's governance state while leaving the Manual column open; 1.7 records the **product owner's authorization to defer native IME reliability**, which moves the IME row's target from an unauthorized future milestone to **deferred with unresolved native functional acceptance** and registers the residual defect as **TD-72**, and opens the **foreground colour + highlight on one run** row for the **DJSON formatting interoperability** workstream, whose coordinated cross-repository proposal is recorded in `WE-M1.4-DJSON-Formatting-Interoperability-CP0.md` and which authorizes investigation and planning only; 1.8 records **WE-M1.4-A4**, the WebEditor adoption of the accepted DocumentPlatform **Amendment A4** (DJSON r0.4.1), which closes that row's engine, browser, UI and automated columns while leaving the Manual column open and leaving coordinated Amendment A4 acceptance to Project Lead review; 1.9 records the **WE-M1.4-A4 verification closure**, which adds the cross-implementation readback of a WebEditor-authored combined-mark document by DocumentPlatform's accepted A4 canonical reader and ten further targeted engine cases, and confirms the Manual column **pending until the product owner confirms the actual editor behavior**; 1.10 records the **WE-M1.4-A4 final evidence reconciliation**, in which the product owner confirms the actual editor behavior with **all six manual acceptance scenarios passing**, which closes that row's Manual column, and in which the C01 exported-JSON transcription is corrected and the actual canonical artifacts and interoperability harnesses are preserved under `verification/WE-M1.4-A4/` with their byte counts and SHA-256 digests re-verified; **1.11 records the WE-M1.4-A4 formal acceptance**, in which the Project Lead **accepts and closes WE-M1.4-A4 and its verification closure** at head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) verified, which closes that row's governance column and **formally closes the coordinated DocumentPlatform–WebEditor Amendment A4 workstream** with no production code, test or contract change and no further CI transcription cycle; **1.12 records the WE-M1.6-CP0 planning reconciliation**, which corrects the stale **Undo/redo** row — the capability is delivered and accepted at **WE-M1.5** under ADR-013, and what remains open is the **production editor UI** proposed at **WE-M1.6-C**, not the capability — and which records that **no production capability is declared complete by CP0**: WE-M1.6 is authorized at planning scope only and its checkpoints A–D remain unauthorized. This matrix is the single place the repository
tracks how far the v2 editor has to go before it can replace the v1 production editor. It is maintained by every subsequent
milestone that closes a gap.
**Date:** 2026-12-31
**Revision:** 1.12
**Baseline recorded:** `822c8c0d6b61d3673f4a89a3cdda7055ee90a383` (P.3 entry state, baseline CI run 107 `49086291862`).
**State recorded:** the WE-M1.4-A4 adoption checkpoint, with the WE-M1.4-P.3 rows as delivered and the WE-M1.4-P.4.2a navigation row updated to its delivered state.

## 1. Why this matrix exists

The v1 production editor works, is used, and is **not** being removed by any P-series milestone. The v2 engine is accepted
and correct but was, until P.3, a read-only projection: a person could open a document and look at it, and could construct
canonical transactions by typing JSON into a diagnostic control, but could not type, delete, format or paste with a mouse
and a keyboard.

Progress toward replacing v1 is therefore tracked on **seven independent axes**, because a capability can be available at
one layer and missing at another, and because "the button exists" is not the same claim as "a person has used it".

## 2. User-confirmed v1 capabilities

These five capabilities were confirmed by the product owner as **usable in practice**. "Confirmed usable" is not a claim
that they are defect-free, and it is not a claim that every other v1 control works.

| Feature | v1 status |
|---|---|
| Bold | Working, user-confirmed |
| Undo/redo | Working, user-confirmed |
| Paragraph alignment | Working, user-confirmed |
| Image insertion | Working, user-confirmed |
| Table editing | Working, user-confirmed |

**Untested v1 toolbar controls are not user-confirmed functionality** and are not listed here. A control that exists in the
v1 UI but has not been exercised by the product owner is recorded as *v1 availability: present, unconfirmed* wherever it
appears in the matrix below, and it does not create urgency on its own.

## 3. The tracking columns

| Column | Meaning |
|---|---|
| **v1 availability** | `present, user-confirmed` / `present, unconfirmed` / `absent` |
| **v2 canonical engine capability** | whether the accepted engine can already express the operation in its command vocabulary |
| **v2 browser implementation** | whether the browser layer dispatches it through a canonical transaction |
| **v2 UI availability** | whether the development Playground exposes a control a person can operate |
| **Automated verification** | unit / Playwright / .NET coverage that gates CI |
| **Product-owner manual verification** | whether the owner has personally used the v2 path |
| **Target milestone** | where the gap is planned to close |
| **Known limitations** | what still misbehaves, with the register identifier where one exists |

## 4. Editing and formatting parity matrix

| Capability | v1 availability | v2 engine | v2 browser | v2 UI | Automated | Manual | Target | Limitations |
|---|---|---|---|---|---|---|---|---|
| Type text into a paragraph | present, user-confirmed | yes — `insertText` | yes — `beforeinput` → dispatcher | yes — Playground, controlled `contenteditable` | yes — §10.2 cases 1–2 | no | P.3 | none known |
| Delete with Backspace / Delete | present, user-confirmed | yes — `deleteSelection` | yes — `keydown` → dispatcher | yes | yes — cases 5–6 | no | P.3 | none known |
| Replace a selection by typing | present, user-confirmed | yes — `replaceSelection` | yes | yes | yes — cases 3–4 | no | P.3 | none known |
| Split a paragraph (Enter) | present, user-confirmed | yes — `splitBlock` | yes, with a session-authored `newId` | yes | yes — cases 7–8 | no | P.3 | none known |
| Merge paragraphs | present, user-confirmed | yes — `mergeBlocks` | yes | yes | yes — cases 9–10 | no | P.3 | merge is refused where the engine contract does not authorize the neighbour |
| Bold | present, user-confirmed | yes — `bold` | yes — `setMarks`/`clearMarks` | yes — toolbar | yes — cases 11–12 | no | P.3 | none known |
| Italic / underline / strikethrough | present, unconfirmed | yes | yes | yes | yes — case 13 | no | P.3 | none known |
| Superscript / subscript | present, unconfirmed | yes | yes | yes | yes — case 14 | no | P.3 | none known |
| Text colour | present, unconfirmed | yes — `color` with `ColorValue` | yes | yes — palette + removal | yes — case 15 | no | P.3 | only the 8 palette values the renderer can display are offered; arbitrary custom colour is deferred |
| Highlight | present, unconfirmed | yes — `highlight` | yes — corrected in P.3 to render the mark's own colour | yes — palette + removal | yes — case 16 | no | P.3 | only the 5 palette values the renderer can display are offered |
| **Foreground colour + highlight on one run** | **present, unconfirmed** | **yes — closed by WE-M1.4-A4.** The pair is an ordinary mark set under DocumentPlatform **Amendment A4** (DJSON r0.4.1): the canonical validator no longer reports it, `markSetSemanticallySafe()` no longer treats it as warning-bearing, and `resultingSetFault()` accepts a command that creates it. Duplicate marks, the subscript/superscript error, payload validation, opaque/unknown/extension and revision-family protection are unchanged | yes — the renderer emits a `color:*` class and a `background:*` class on the same element, and the `ffff00` foreground token now resolves to the independent `we-colorYellow` rule instead of the yellow **background** rule | yes — both Playground controls can be operated on the same selection | yes — 40 engine cases in `m14-a4-formatting-matrix.test.ts` (including paragraph merge and split of combined-mark runs and transaction-authored canonical byte stability), 5 real-browser cases in `e2e/playground/editing.spec.ts`, the 7 upstream A4 fixtures (60-fixture corpus, 23 accept / 37 refuse), and the cross-implementation check in which DocumentPlatform's accepted A4 canonical reader at `c7fbb991…` accepts a WebEditor-transaction-authored combined-mark document with zero diagnostics and a byte-stable canonical round-trip, with the artifacts and harnesses preserved under `verification/WE-M1.4-A4/` | **yes — confirmed by the product owner**, all six manual acceptance scenarios passing (WE-M1.4-A4 final evidence reconciliation) | **WE-M1.4-A4 — formally accepted and closed** by the Project Lead's review of head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) green, which also **closes the coordinated DocumentPlatform–WebEditor Amendment A4 workstream**; **WE-M1.4-P.4.3 remains unauthorized without its own directive** | the authoring palettes are unchanged (8 foreground, 5 highlight); canonical values outside them are preserved and reported through `we-mark-deferred` with their `data-we-*` affordance rather than substituted; DOCX/ODT/PDF conversion edges remain DocumentPlatform work outside this milestone |
| Hyperlink | present, unconfirmed | yes — `link` | yes, inert presentation only | yes — link entry control | yes — case 17 | no | P.3 | only `#`-fragment and `https://` targets pass the existing URI gate |
| Clear formatting | present, unconfirmed | yes — `clearMarks` | yes, scoped to the nine exposed kinds | yes | yes — case 18 | no | P.3 | deferred kinds, revision metadata and protected content are deliberately not cleared |
| Copy plain text | present, unconfirmed | yes — selection content | yes — canonical extraction | yes — native `Ctrl+C` | yes — case 21 | no | P.3 | single line only |
| Cut plain text | present, unconfirmed | yes | yes — write before delete | yes | yes — case 22 | no | P.3 | clipboard and document state are not externally atomic |
| Paste plain text | present, unconfirmed | yes — `insertText` / `replaceSelection` | yes | yes | yes — cases 23–25 | no | P.3 | single line only; multiline and HTML-only payloads refused |
| Empty paragraph editing | present, unconfirmed | yes | yes — TD-68 resolved | yes — caret affordance is presentation-only | yes — case 8 | no | P.3 | none known |
| **Undo/redo** | **present, user-confirmed** | **yes — closed by WE-M1.5.** ADR-013 (adopted at revision 1.3) establishes one session-owned bounded history over the accepted transaction records; the engine's public mutation surface is unchanged and export records nothing | **yes — WE-M1.5-B integrates the history into the accepted browser session.** `undo()`, `redo()`, `historySummary()` and `historyAvailability()` are session-owned, and a document replacement whose snapshot identity differs retires the history and starts a new one | **yes — Playground toolbar Undo/Redo, delivered at WE-M1.5-C and closed by WE-M1.5-C-R1.** The **production** editor surface does not exist yet and is proposed WE-M1.6-C scope | yes — the accepted WE-M1.5 history suites within the 3 207 unit tests and the 254 Chromium Playground tests | no — pending product-owner verification on the **production** editor surface | **WE-M1.6-C for the production UI; the capability itself is delivered and accepted at WE-M1.5** | the capability gap is closed; what remains open is the production UI and its verification. Formatting-heavy history retention stays bounded by the accepted ADR-013 allowances `maxHistoryUndoGroups` 50 / 200, `maxHistoryRetainedNodes` 32 768 / 131 072 and `maxHistoryRetainedPayloadBytes` 8 MiB / 32 MiB, beyond which `historyAvailability()` reports unavailability; word-level undo and advanced history architectures remain out of scope |
| **Paragraph alignment** | **present, user-confirmed** | partial — `style` marks exist but no alignment authoring coverage | no | no | n/a | n/a | **M2, extended formatting** | |
| **Image insertion** | **present, user-confirmed** | no — no image inline coverage in the m1-flow profile | no | no | n/a | n/a | **M2, image and table authoring** | |
| **Table editing** | **present, user-confirmed** | no — no table block coverage in the m1-flow profile | no | no | n/a | n/a | **M2, image and table authoring** | |
| IME composition (Korean / Japanese / Chinese) | present, unconfirmed | partial — ordinary Unicode editing works; composition is handled by the browser, with the engine accepting the resulting committed text through the composition session | yes — WE-M1.4-P.4.2b and its **R1** and **R2** correctives make composition reliable against **Chromium's own composition pipeline**, with the attributed projection-integrity gate classifying the deviation from every observer record retained for the generation and a pure text-node creation attributed to the owned composition within the unchanged `maxCompositionTextUnits` allowance | yes — Playground | yes — 6 DevTools-Protocol composition cases plus the P.4.2b and R1 cases | **no — not satisfied; product-owner native Korean IME verification was attempted and failed, and no synthetic, DevTools-Protocol or Chromium-pipeline substitute may be presented as satisfying it** | **deferred by product-owner decision — native IME reliability, with unresolved native functional acceptance (TD-72); the R3 investigation is suspended and no further IME implementation work is authorized** | ordinary Unicode editing support does **not** imply IME support, and driving Chromium's composition pipeline is a native *pipeline*, not a native *IME*; the composition surface remains transient, no Firefox composition ordering is measured, and the R3 diagnostic and prototype evidence is committed on the isolated archival branch `archive/WE-M1.4-P.4.2b-R3-ime-prototype`, outside the production build |
| Visual-line / vertical / word navigation | present, unconfirmed | no — the canonical engine is unchanged and holds no visual-line concept | P.4.2a — Up/Down, Home/End, Ctrl+Left/Right and Ctrl+Home/End with Shift extension, each destination resolved through the coordinate bridge, with the preferred horizontal caret position re-established for each new vertical sequence (P.4.2a-R1 Priority 1) and every visual destination additionally proved to belong to the intended target visual line, obsolete navigation geometry explicitly released, exhaustion typed as itself, and every native selection write verified by independent readback before publication (P.4.2a-R1 Priority 2), with a Home/End candidate additionally required to sit on the requested edge of that line, performed-work counters excluding work refused before execution, and readback rejecting a caret on the wrong side of a line break by measured visual-line evidence rather than character evidence (P.4.2a-R1 Priority 2 final correction, closed by the readback equivalence closure) | yes — Playground keyboard navigation | yes — 80 real-browser cases on Chromium and 80 on Firefox plus 108 navigation and 64 selection unit cases | no — pending product-owner usability verification | **P.4.2a — architecturally accepted with its R1 corrective delivery** | Page Up/Down, table-specific navigation, bidirectional and vertical-writing navigation remain deferred; word segmentation depends on the host browser's `Intl.Segmenter` locale; the full Firefox Playground suite is not green (inherited `editing.spec.ts` failures) |
| Rich-text clipboard (HTML in, HTML out) | present, unconfirmed | no — needs canonical insertion of converted content | refused | no | yes — case 26 | n/a | **M2, rich-text clipboard interoperability** | see §5 |
| Font family / font size | present, unconfirmed | yes — `font`/`fontSize` marks are stored and preserved | no authoring path | no | n/a | n/a | **M2, extended formatting** | readable and preserved, not editable |

## 5. Agreed future product direction

The product owner and the architecture agree on this order. It is a direction, not a schedule: **the exact future M2
sub-milestone assignments remain subject to architectural planning and product-owner priorities.**

1. Reliable basic editing.
2. Basic inline formatting.
3. Undo/redo.
4. Reusable editor integration.
5. Extended formatting and block operations.
6. Rich-text clipboard interoperability.
7. Image and table authoring.
8. Functional parity with v1.
9. Advanced document authoring.

Items 1 and 2 are delivered by WE-M1.4-P.3. Item 3 is WE-M1.5. Item 4 is the WE-M1.4-P.4 / production-integration line.
Items 5–9 fall in M2 and beyond.

### 5.1 Rich-text clipboard, as a high-priority product requirement

Recorded here so the shape is fixed even though the work is not: future rich-text clipboard support will **convert
supported external representations into canonical DJSON content** and dispatch that content through the accepted
transaction surface. It will not parse HTML into the DOM and read it back, and it will not extend the accepted mutation
contract to reach that end.

WE-M1.4-P.3 keeps the three concerns **logically separated** — clipboard format detection, content conversion, and
canonical transaction dispatch — so that adding rich text later does not require re-opening the P.3 clipboard contract
recorded in InteractionContract §22.7. Rich-text clipboard depends on the formatting and structured-insertion capabilities
that precede it, which is why it sits at step 6 rather than beside the plain-text work at step 1.

No speculative HTML-to-DJSON converter exists in P.3.

## 6. Rules for maintaining this matrix

* A capability moves to *user-confirmed* only when the product owner has personally used it.
* A v2 capability is not "done" because the engine can express it: the browser path, the UI and automated verification are
  separate claims with separate columns.
* A control that merely exists is not verified. Automated verification means something runs in CI.
* A stored value that is not visibly rendered is a limitation, not support (the P.3 highlight correction is the example).
* Driving a browser's **own** input pipeline is not the same as exercising the **operating system's** input method. A case that composes through `Input.imeSetComposition` or `Input.insertText` verifies the pipeline, not the IME, and may not move a Manual column on its own (the P.4.2b / R1 / R2 IME line is the example, and TD-72 is what registering that distinction looks like).
* The working v1 editor is not removed by any milestone in this matrix. Parity is a precondition for retirement, not
  a licence to retire early.
