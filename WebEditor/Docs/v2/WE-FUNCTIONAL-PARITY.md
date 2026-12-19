# WE-FUNCTIONAL-PARITY — v1 capability tracking

**Status:** **revision 1.4 — created by WE-M1.4-P.3 (WP7, directive §11); 1.1 records the WE-M1.4-P.4.2a navigation row; 1.2 records the WE-M1.4-P.4.2a-R1 Priority 1 preferred-position correction; 1.3 records the WE-M1.4-P.4.2a-R1 Priority 2 navigation architecture closure; 1.4 records the WE-M1.4-P.4.2a-R1 Priority 2 final correction (Home/End boundary direction, performed-work accounting, line-break readback equivalence), which strengthens the navigation row's implementation and evidence columns without closing the row**; 1.5 records the WE-M1.4-P.4.2a-R1 readback equivalence closure, which replaces character evidence at a line break with measured visual-line evidence in restoration verification and closes **F-P42a-05** without closing the row; 1.6 records the Project Lead's formal acceptance of **WE-M1.4-P.4.2a** and its entire **R1** corrective delivery on 2026-12-18, which closes the row's governance state while leaving the Manual column open.** This matrix is the single place the repository
tracks how far the v2 editor has to go before it can replace the v1 production editor. It is maintained by every subsequent
milestone that closes a gap.
**Date:** 2026-12-18
**Revision:** 1.6
**Baseline recorded:** `822c8c0d6b61d3673f4a89a3cdda7055ee90a383` (P.3 entry state, baseline CI run 107 `49086291862`).
**State recorded:** the WE-M1.4-P.3 completion checkpoint, with the WE-M1.4-P.4.2a navigation row updated to its delivered state.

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
| Hyperlink | present, unconfirmed | yes — `link` | yes, inert presentation only | yes — link entry control | yes — case 17 | no | P.3 | only `#`-fragment and `https://` targets pass the existing URI gate |
| Clear formatting | present, unconfirmed | yes — `clearMarks` | yes, scoped to the nine exposed kinds | yes | yes — case 18 | no | P.3 | deferred kinds, revision metadata and protected content are deliberately not cleared |
| Copy plain text | present, unconfirmed | yes — selection content | yes — canonical extraction | yes — native `Ctrl+C` | yes — case 21 | no | P.3 | single line only |
| Cut plain text | present, unconfirmed | yes | yes — write before delete | yes | yes — case 22 | no | P.3 | clipboard and document state are not externally atomic |
| Paste plain text | present, unconfirmed | yes — `insertText` / `replaceSelection` | yes | yes | yes — cases 23–25 | no | P.3 | single line only; multiline and HTML-only payloads refused |
| Empty paragraph editing | present, unconfirmed | yes | yes — TD-68 resolved | yes — caret affordance is presentation-only | yes — case 8 | no | P.3 | none known |
| **Undo/redo** | **present, user-confirmed** | **no** — no inverse mapping or transaction history exists in the accepted engine | no | no | n/a | n/a | **WE-M1.5** | the largest confirmed gap: v1 users rely on this daily |
| **Paragraph alignment** | **present, user-confirmed** | partial — `style` marks exist but no alignment authoring coverage | no | no | n/a | n/a | **M2, extended formatting** | |
| **Image insertion** | **present, user-confirmed** | no — no image inline coverage in the m1-flow profile | no | no | n/a | n/a | **M2, image and table authoring** | |
| **Table editing** | **present, user-confirmed** | no — no table block coverage in the m1-flow profile | no | no | n/a | n/a | **M2, image and table authoring** | |
| IME composition (Korean / Japanese / Chinese) | present, unconfirmed | partial — ordinary Unicode editing works, composition does not | refused safely | no | yes — case 27 | n/a | **post-P.3, unauthorized** | ordinary Unicode editing support does **not** imply IME support |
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
* The working v1 editor is not removed by any milestone in this matrix. Parity is a precondition for retirement, not
  a licence to retire early.
