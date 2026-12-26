# WE-M1.4-P — Verification plan

**Status:** **accepted** at WE-M1.4-P.0 architectural review (revision 1.1, 2026-12-08) with the amendments recorded in
§8. This is the evidence WE-M1.4-P.1 through WE-M1.4-P.4 are required to produce. **P.1 is authorized** and produces the
P.1 subset recorded in §8; **P.2 through P.4 remain unauthorized**, as do WE-M1.5 and WE-M1.6.
**Date:** 2026-12-08
**Revision:** 1.43 (1.0 was the P.0 proposal; 1.1 records the accepted amendments; 1.2 records the P.1 evidence in §9; 1.3 records the WE-M1.4-P.1-R1 evidence in §10; 1.4 records the WE-M1.4-P.2-CP0 evidence in §11; 1.5 records the WE-M1.4-P.2a and WE-M1.4-P.2b evidence in §12; 1.6 records the WE-M1.4-P.2b-R1 evidence in §13; 1.7 records the WE-M1.4-P.2c-CP0 evidence in §14; 1.8 records the WE-M1.4-P.2c implementation evidence in §15, which closes the §14.4 interaction gaps; **1.9 records the WE-M1.4-P.2c-R1 evidence in §16, which supersedes two §15 claims and re-authors seven Playground cases; 1.10 records the formal architectural acceptance of WE-M1.4-P.2c and WE-M1.4-P.2c-R1 in §16.8 and corrects the §16.4 complexity wording per acceptance finding F-P3-04; 1.11 records the WE-M1.4-P.3 implementation evidence in §17; 1.12 records the WE-M1.4-P.3 correction delivery in §17.8 and the F-P3-10 timing interpretation in §17.5; 1.13 records the final architectural correction delivery in §17.9, which closes the two findings §17.8 recorded as pending input, and re-produces the whole P.3 evidence set against the resulting head; 1.14 records the final review confirmation in §17.10, which adds the three source-level properties the owner asked to confirm and the measures at that head; 1.15 records the ownership lifecycle closure in §17.11, which adds the two further properties that directive asks to be proved and re-produces the measures at the resulting head; 1.16 records the formal architectural acceptance of P.3 in §17.12, which adopts the §17.11 baseline as the accepted baseline and adds no case**; **1.17 records the WE-M1.4-P.4.1 Playground organization evidence in §18, which preserves the §17.12 accepted baseline unchanged and adds 19 layout, projection-containment and developer-panel-isolation cases taking the Playground browser suite to 133**; **1.18 records the Linux CI evidence for both P.4.1 delivered heads in §18.6**; **1.19 records the WE-M1.4-P.4.1-R1 document-management and editing-mode evidence in §19, which preserves the §17.12 accepted baseline, records the one authorized Playground artifact identity change and adds 10 cases taking the Playground browser suite to 143**; **1.20 records the R1 delivery-head Linux CI evidence in §19.6; 1.21 records the WE-M1.4-P.4.1-R1 closure evidence in §19.7, which closes F-P41R1-01 and F-P41R1-02, adds 4 TypeScript unit cases and 1 Playground browser case taking the inheritable figures to 2 657 and 144, and keeps the canonical engine and shared browser editing layer byte-identical; 1.22 records the closure delivery head's own green Linux CI run 130 (`49687022740`) in §19.7**; **1.23 records the WE-M1.4-P.4.2a keyboard and visual-line navigation evidence in §20, which adds 60 TypeScript unit cases and 41 Playground browser cases taking the inheritable figures to 2 718 in 112 files and 185, runs the navigation suite on both Chromium and Firefox, and keeps the canonical engine byte-identical; 1.24 records the WE-M1.4-P.4.2a-R1 Priority 1 preferred-position evidence in §21, which adds 14 unit cases and 9 browser cases taking the inheritable figures to 2 732 in 112 files and 194, and records the local Firefox suite's pre-existing failures as a coverage limitation; 1.25 records the WE-M1.4-P.4.2a-R1 Priority 2 navigation architecture closure evidence in §22, which adds 41 unit cases and 8 browser cases taking the inheritable figures to 2 773 in 112 files and 202, keeps the canonical engine byte-identical, runs the complete navigation suite green on both Chromium and Firefox at 58 each, records the verification-host ownership work against TD-71, and discloses the two environment limitations that blocked the .NET host build and therefore the default-production isolation re-execution**; **1.26 records the Priority 2 delivery-head Linux CI evidence in §22.6, which names run 141's launch-profile failure and the green run 142 at the corrected head, and re-executes the default-production isolation gate on the runner; 1.27 records the WE-M1.4-P.4.2a-R1 Priority 2 final correction evidence in §22.8, which adds 7 unit cases taking the inheritable figures to 2 780 and 108 navigation cases, re-executes the default-production isolation gate in the delivery workspace, resolves E-R2-01 and E-R2-04 with their corrected root causes, and narrows the TD-71 residual); 1.28 records the final-correction documentation head's own green Linux CI run 149 (`50379910041`) in §22.8; 1.29 records the WE-M1.4-P.4.2a-R1 **readback equivalence closure** evidence in §22.9, which supersedes the §22.8 line-break character evidence with a rendered-geometry decision, adds 3 net unit cases taking the inheritable figures to 2 783 in 112 files and 64 selection cases, introduces no allowance and no code, and is green on Linux CI run 151 (`50404193995`) at the closure head**; **1.30 records the formal architectural acceptance of WE-M1.4-P.4.2a and its entire R1 corrective delivery in §22.10, which adds no case and re-produces no measure**; **1.31 records the WE-M1.4-P.4.2b IME and composition input evidence in §23, which adds 24 unit cases and 2 Playground browser cases taking the inheritable figures to 2 807 in 113 files and 204, supersedes the one inherited all-composition-refusal browser case with a 1 to 3 split that preserves its safety guarantees, reproduces the 80-case navigation subset and the 3 composition cases green on both Chromium and Firefox, and keeps the canonical engine byte-identical**; **1.32 records the WE-M1.4-P.4.2b Linux CI evidence in §23.8, which names the inherited `layout.spec.ts` command-envelope flake that turned CI run 154 red, proves it by reproducing it at the inherited baseline, and records the test-only determinism correction that waits for the clicked control's own envelope kind**; **1.33 transcribes the green Linux CI run 155 (`50466460588`) at the corrected head in §23.8, where the Playground browser step that failed in run 154 and the default-production isolation step it skipped both succeed**; **1.34 records the WE-M1.4-P.4.2b-R1 IME functional correction and architectural closure evidence in §23.9, which resolves the five corrective findings F-P42b-05 through F-P42b-03, adds 35 unit cases and 4 Playground browser cases taking the inheritable figures to 2 842 in 113 files and 208, measures Chromium's real composition order and supersedes the §23.6 terminal-event shape, keeps the canonical engine byte-identical, and discloses that product-owner native Korean IME acceptance remains pending**; **1.35 transcribes the green Linux CI run 157 (`50537218647`) at the R1 delivered head in §23.9, where the Playground browser step succeeds at 208 cases and default-production isolation runs rather than being skipped**; **1.36 records the WE-M1.4-P.4.2b-R2 native IME composition commit reliability evidence in §23.10, which supersedes the §23.9 conclusion that the double projection rebuild was the Korean mechanism, establishes this layer's own refusal of a valid native commit as the mechanism, adds 6 unit cases and 6 Chromium-only DevTools-Protocol browser cases taking the inheritable figures to 2 846 in 113 files and 214, corrects the §23.9 probe-evidence claim, and discloses that product-owner native Korean IME acceptance remains pending**; 1.37 transcribes the green Linux CI run 159 (`50584466322`) at the R2 delivered head in §23.10, where the Playground browser step succeeds at 214 cases including the 6 DevTools-Protocol composition cases and default-production isolation runs rather than being skipped**; **1.38 records the WE-M1.4-A4 adoption evidence in §24, its verification closure in §24.6 and the WE-M1.4-A4 final evidence reconciliation in §24.7, which corrects the C01 exported-JSON transcription, preserves the canonical artifacts and interoperability harnesses under `verification/WE-M1.4-A4/` with their byte counts and SHA-256 digests re-verified, records the product owner's confirmed functional acceptance with all six manual acceptance scenarios passing, and transcribes the green Linux CI run 167 (`50930352740`) at the reconciliation head `1ffbedb6768d44271a77de8a60a8bffd1430a054`; **1.39 records the WE-M1.4-A4 formal acceptance** at head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) verified, which closes WE-M1.4-A4, its verification closure and the coordinated DocumentPlatform–WebEditor Amendment A4 workstream in §24.8 with **no case added and no measure re-run** and initiates no further CI transcription cycle; **1.40 records the WE-M1.4-P.4.3 performance and practical usability evidence in §25, which moves §4's seven-stage measurement contract from specified to implemented, adds 32 browser-layer and 12 Playground unit cases taking the inheritable figures to 2 936 in 116 files and 11 new Chromium Playground cases at 230, keeps the canonical engine byte-identical, opens TD-73 for the measured whole-document cost without optimizing it, and transcribes the green Linux CI run 174 (`51738132110`) at the final delivered head `3dd57d7b4d966c379c51193790eee4153ce7c36a` after the machine-dependent retention regression that turned run 173 red was corrected; **1.41 records the WE-M1.4-P.4.3-R1 measurement, evidence and lifecycle correction in §26, which corrects the benchmark's evidence integrity through fresh per-iteration preconditions, separated paste, split, merge and clear-formatting preconditions, per-cell applied / no-change / refused outcome accounting and per-iteration path verification with figures withheld on mismatch, replaces median-subtraction gap accounting with per-sample containment, aligns the implemented P-7 endpoint and the P-1 / P-2 spans with the documented contract, preserves the never-measured distinction through the renderer, gates performance recording so a disposed session cannot acquire new retained samples, publishes the corrected figures as a versioned evidence artifact under `verification/WE-M1.4-P.4.3-R1/` while retaining the P.4.3 baseline as historical record, and records TD-73 as acknowledged with its implementation resolution deferred to the WE-M1.5 history architecture without closing it, adding 10 deterministic browser-layer cases taking the inheritable figures to 2 946 in 116 files and keeping the canonical engine byte-identical**; **1.42 records the WE-M1.4-P.4.3-R1 final evidence closure in §27, which adds an outcome read-back to every cell whose operation has an observable product using only the interfaces the product already publishes and always outside the measured interval, proves that a merge removes a block boundary without deleting characters, that navigation moves the retained logical selection, that a multi-block selection crosses a block boundary and that loading and serialization return their own expected results, publishes NOT APPLICABLE for the three single-block fixtures that cannot exercise multi-block selection, replaces the clicked fixture open with a re-armed and projection-proven one after a session reset underneath the run was shown to let cells measure an empty page, re-measures only the 42 cells of the six affected operations while carrying the other 49 behind a served-artifact digest guard with per-cell provenance, publishes the 2 vertical-navigation cells as path mismatches with their figures withheld after ArrowDown was shown not to move either the layer's selection or Chromium's caret inside single paragraphs of 20 006 and 100 002 characters, records the merge costing 125.7 ms against the 37.1 ms split that reaches it without changing TD-73's disposition, corrects §26's containment sentence to 56 cells over 630 measured samples with 210 never measured and a 0.50 ms maximum residual, records the product owner's 10–20 page primary target and beyond-50-page desirable capability as planning objectives with no CI timing assertion, and changes only tools/measure-m1-4-p43-stages.mjs while leaving the engine, browser layer and Playground runtime byte-identical**; **1.43 records the formal architectural acceptance of WE-M1.4-P.4.3 and WE-M1.4-P.4.3-R1 including the R1 final evidence closure in §28, which adds no case, re-produces no measure and initiates no CI transcription cycle, and records the WE-M1.5-CP0 history planning delivery in §28.3 as proposed evidence requirements rather than authorized cases, with TD-72 and TD-73 preserved and TD-74 registered as deferred debt**
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. Baseline authority: `v2/ENGINE_API.md` revision 1.19 and the accepted WE-M1.4
verification record.

## 1. Baseline preservation

The accepted baseline must remain exactly as recorded. Nothing in WE-M1.4-P may change it; new tests are additive and are
reported as new counts.

| Measure | Accepted value | Preservation check |
|---|---|---|
| TypeScript tests | 2,181 across 99 files | vitest summary; file count asserted in the playground job |
| .NET tests | 123 | `dotnet test WebEditor.slnx` in the `host` job |
| Pinned upstream fixtures | 53 (19 accept / 34 refuse) | `npm run fixtures:verify` provenance check |
| Canonical byte-stability tests | 64 | named suite |
| Revision-family protection tests | 68 | named suite |
| Multi-command R1 and closure tests | 77 | named suite |
| CP0-A counting-boundary tests | 24 | named suite |
| Playwright engine tests | 4 | `npm run test:e2e` |
| Live Blazor interop tests | 9 | `npm run test:blazor` |
| Production bundle | 389,556 bytes, SHA-256 `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **new** CI assertion that the engine bundle byte length and digest are unchanged after Playground additions |

The last row is new: the Playground adds a second artifact, so the accepted figure needs an explicit guard rather than
reliance on nobody touching it.

## 2. Method requirements

| # | Requirement |
|---|---|
| M-01 | Browser interaction tests use **actual browser interactions in Playwright** — `page.mouse`, `page.keyboard`, drag, real `beforeinput`/`selectionchange` observation — **not only direct JavaScript function calls**. Reading engine state through `page.evaluate` for assertion is allowed; driving the edit through `page.evaluate` is not. |
| M-02 | Expected outcomes are **independently specified**: literal expected logical coordinates, literal expected canonical JSON fragments, literal expected refusal codes. No test may compute its own expectation by calling the same function it asserts on. |
| M-03 | Every refusal test asserts **both** the typed code **and** that the document is unchanged (byte comparison against the pre-command serialization). |
| M-04 | Every applied-command test asserts the resulting canonical document **and** the resulting logical selection. |
| M-05 | New Playwright specs live under `e2e/playground/**` with their own config and runner; the existing `e2e/engine` and `e2e/blazor` suites are not modified. |
| M-06 | DOM-free decision logic (coverage tables, offset maps, intent tables, post-selection policies) is additionally unit-tested under `browser/tests/**` in vitest, with `maxWorkers: 8` preserved. |
| M-07 | Measurements record document size, shape, iteration count, environment and methodology (Architecture §12). |

## 3. Scenario groups

### V-01 Real browser DOM selection mapping

| # | Scenario | Independently specified expectation |
|---|---|---|
| 01.1 | Click at a known pixel inside a known paragraph; read the session's logical selection. | exact `{ container, offset, affinity }` for that paragraph and offset |
| 01.2 | Drag from one paragraph to a later paragraph; read the selection. | exact anchor and focus, direction `forward`, no reordering |
| 01.3 | Drag backwards; read the selection. | direction `backward`, anchor/focus preserved in the same order as the DOM selection |
| 01.4 | Double-click word selection. | refusal `playground.intentUnsupported`, no selection change |
| 01.5 | Click on a placeholder for an unsupported block. | refusal `playground.positionUnmappable`, no selection change |
| 01.6 | Click outside the projection. | ignored with `playground.outsideProjection`; selection unchanged |

### V-02 UTF-16 and code-point conversion

| # | Scenario | Expectation |
|---|---|---|
| 02.1 | Paragraph containing astratic-plane characters (surrogate pairs); click after each visible character. | offsets equal **code-point** counts, never UTF-16 unit counts |
| 02.2 | Select across a surrogate pair by drag; delete. | exactly one code point removed; export matches the hand-written expected JSON |
| 02.3 | Round-trip: for every DOM caret position in a mixed BMP/astratic paragraph, resolve → project back. | exact identity for every position |
| 02.4 | Insert text containing astratic characters. | inserted logical length equals code-point count; caret lands at `start + codePoints` |

### V-03 Grapheme-safe navigation

| # | Scenario | Expectation |
|---|---|---|
| 03.1 | Right-arrow through a combining-sequence cluster and an emoji ZWJ sequence. | one cluster per keystroke, matching `moveCursor` results; no mid-cluster caret ever observed |
| 03.2 | Backspace once on a multi-code-point cluster. | the engine's own caret semantics apply; the resulting document equals the hand-written expectation |
| 03.3 | Assert the browser layer contains **no** segmentation implementation. | a source-level guard test: no `Intl.Segmenter`, no regex-based grapheme splitting in `browser/src/**` |

### V-04 Empty paragraphs and zero-length runs

| # | Scenario | Expectation |
|---|---|---|
| 04.1 | Click into an empty paragraph. | `{ container, offset: 0 }`, caret visible |
| 04.2 | Type into an empty paragraph. | text inserted at offset 0; export matches expectation |
| 04.3 | Enter in an empty paragraph. | `splitBlock` applied; two empty paragraphs; caret at tail start |
| 04.4 | Backspace at offset 0 of an empty paragraph with a merge-compatible predecessor. | `mergeBlocks` applied; caret at the join |
| 04.5 | Paragraph containing a zero-length `text` run between two non-empty runs. | the zero-length run is not a distinct caret target; offsets resolve to the boundary; B-06 holds |

### V-05 Multiple formatted text runs

| # | Scenario | Expectation |
|---|---|---|
| 05.1 | Paragraph with adjacent runs of different marks; click at each formatting boundary. | each boundary is a distinct caret position; no snapping across it (B-08) |
| 05.2 | Select across three adjacent runs; set a mark. | `setMarks` applied; selection preserved (not collapsed) per §6 |
| 05.3 | Clear a mark over a partial run boundary. | applied or refused per the accepted engine rules; either way the document matches the hand-written expectation |
| 05.4 | Set a deferred mark kind from the toolbar. | refusal `playground.markUnsupported`, document unchanged, no dispatch reached |
| 05.5 | Set a payload attribute on a `BARE_MARK_TYPES` kind. | engine refusal `transaction.markInvalid`, document unchanged |

### V-06 Forward and backward selections

| # | Scenario | Expectation |
|---|---|---|
| 06.1 | Shift-right then shift-left past the anchor. | direction transitions `forward` → `collapsed` → `backward`, anchor/focus never reordered |
| 06.2 | Delete with a backward selection. | same document result as the equivalent forward selection; caret per §6 `deleteSelection` policy |
| 06.3 | Collapse with explicit `COLLAPSE_TARGET` to anchor and to focus. | two distinct caret positions, matching `collapseSelection` semantics (B-13) |

### V-07 Stale DOM and stale snapshot rejection

| # | Scenario | Expectation |
|---|---|---|
| 07.1 | Resolve a coordinate captured before a re-render. | refusal `playground.staleNode` or `playground.projectionStale`; no coordinate produced |
| 07.2 | Resolve a coordinate against a non-owned snapshot. | refusal `playground.snapshotStale`; `isOwnedSnapshot` consulted |
| 07.3 | Resolve at generation *g*, then advance the generation, then dispatch. | refusal `playground.staleGeneration`; no command reaches the engine |
| 07.4 | Feed a public `MappingStepRecord`'s offsets back into the bridge as positions. | rejected — step offsets are not replayable positions (B-17) |

### V-08 All seven mutation commands

Each command is exercised through a **real browser interaction**, and the adopted caret is asserted against InteractionContract §6.

| # | Command | Browser path | Caret expectation |
|---|---|---|---|
| 08.1 | `insertText` | `page.keyboard.type` | collapsed at `start + insertedCodePoints` |
| 08.2 | `deleteSelection` | `Backspace` and `Delete` with a selection | collapsed at the mapped start |
| 08.3 | `replaceSelection` | typing over a selection | collapsed at `startOffset + insertedLength`, affinity `downstream` |
| 08.4 | `splitBlock` | `Enter` | collapsed at tail start, affinity `downstream` |
| 08.5 | `mergeBlocks` | `Backspace` at offset 0 with compatible predecessor | collapsed at the join |
| 08.6 | `setMarks` | toolbar control | selection preserved, direction kept |
| 08.7 | `clearMarks` | toolbar control | selection preserved, direction kept |
| 08.8 | `no-change` | type an empty string / paste empty text | origin snapshot identity preserved, `commandsApplied: 0`, no re-projection forced |
| 08.9 | dispatch count | each of 08.1–08.7 | exactly one `applyTransaction` dispatch per intent |

### V-09 Refusal atomicity

| # | Scenario | Expectation |
|---|---|---|
| 09.1 | Split a paragraph carrying `listFormat`. | engine refusal `transaction.resultInvalid`; serialization byte-identical to pre-command; selection preserved |
| 09.2 | Split with a `newId` that collides. | `transaction.identityInvalid`; document unchanged |
| 09.3 | Split with an invalid `newId` shape (outside `[A-Za-z0-9_-.:]`, or > 64 chars). | `transaction.identityInvalid`; document unchanged |
| 09.4 | Insert exceeding `maxInsertedCodePoints`. | `transaction.budgetExceeded`; document unchanged; the Playground did not raise the allowance |
| 09.5 | Split a `heading`. | `playground.intentUnsupported`; no dispatch reached |
| 09.6 | Any refusal | the pre-command selection is preserved or safely restored, and no partial edit is published |

### V-10 Unexpected DOM mutation recovery

| # | Scenario | Expectation |
|---|---|---|
| 10.1 | Mutate a projected text node from the console while the guard is not held. | `playground.domMutationRecovered`; re-projection restores the authored text; serialization unchanged |
| 10.2 | Delete a projected block element. | recovered; the block is present again; the logical selection is restored |
| 10.3 | Let the browser complete an uncancelled `input` mutation. | treated as unexpected mutation, recovered, and **not** imported |
| 10.4 | Drive real IME composition. | `playground.compositionUnsupported`; after `compositionend` the projection is re-projected and the serialization is byte-identical |
| 10.5 | Mutation observer firing during session rendering. | ignored with `playground.reentrant`; no recursive dispatch |

### V-11 Repeated editing and selection restoration

| # | Scenario | Expectation |
|---|---|---|
| 11.1 | Type 200 characters one keystroke at a time in a real browser. | final document equals the hand-written string; caret at the end; no caret drift at any sampled step |
| 11.2 | Alternate typing, selecting, deleting and re-selecting 100 times. | document and selection match the scripted expectation at every sampled step |
| 11.3 | Type across a paragraph boundary (Enter, then type). | two paragraphs with the expected split of text |
| 11.4 | Assert no `selectionchange` from the session's own restoration is classified as user intent. | reentrancy guard observed; dispatch count unchanged |

### V-12 Import/export canonical byte stability

| # | Scenario | Expectation |
|---|---|---|
| 12.1 | Open each built-in sample, export immediately. | byte-identical to the sample source |
| 12.2 | Open a sample, edit, export, re-import, export again. | the second export is byte-identical to the first |
| 12.3 | Open a document containing unsupported and opaque content, export. | byte-identical (R-07) |
| 12.4 | Open an invalid document. | refused at the canonical boundary; the current session document is unchanged; no silent repair |
| 12.5 | Open an oversized document. | refused at the canonical boundary; no limit raised; no truncation |

### V-13 Unsupported content preservation

| # | Scenario | Expectation |
|---|---|---|
| 13.1 | Open a document with `opaque` blocks and inlines, `ext:` names, and an extension payload. | placeholders shown; serialization byte-identical; the extension payload is not interpreted |
| 13.2 | Attempt to edit inside a placeholder. | refused per the coverage matrix; document unchanged |
| 13.3 | Assert the placeholder displays only the authored kind name. | no authored attribute values, text, `styleId`s, resource ids or payloads appear in the DOM |

### V-14 Malicious document content

| # | Scenario | Expectation |
|---|---|---|
| 14.1 | Text containing `<script>alert(1)</script>`, `<img onerror=...>`, and `]]>`-style fragments. | rendered as literal text; no script executes; no element with those names exists in the projection |
| 14.2 | A `link` mark with `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `about:` hrefs. | projected as plain text with a link affordance, **no anchor element** (L-01) |
| 14.3 | A `link` mark with an `https:` href. | anchor created with `rel="noopener noreferrer"` and no document-derived `target` (L-02) |
| 14.4 | A document whose `resources` registry declares `source.href` values. | **no network request is issued**; Playwright request interception asserts zero outbound requests attributable to the document (L-03) |
| 14.5 | Authored `styleId`, `style`, `title`, `alt`, `description` values containing CSS/HTML fragments. | none appear in a `style` or `class` attribute; no authored value reaches `setAttribute` (S-03/S-04) |
| 14.6 | Authored content containing a CSS `url()` or `@import`. | no stylesheet fetch (L-04) |
| 14.7 | Diagnostic display of a refusal whose message would otherwise echo authored text. | bounded, escaped summary only (S-07) |
| 14.8 | Assert no authored content ever reached `innerHTML`/`insertAdjacentHTML`/`outerHTML`/`document.write`. | a guard instrumentation test over the projection build |

### V-15 Session replacement and disposal

| # | Scenario | Expectation |
|---|---|---|
| 15.1 | Open sample A, then open sample B. | session owns B's snapshot; A's snapshot is unreachable; generation advanced |
| 15.2 | Open sample A, then attempt an invalid document. | A remains current and valid; typed refusal published |
| 15.3 | Dispose, then attempt every session operation. | typed refusal for each; no throw; no console error |
| 15.4 | Dispose twice. | idempotent |
| 15.5 | After disposal, interact with the page (keyboard, mouse). | no dispatch reaches the engine; listeners are gone |
| 15.6 | Replace the document while a selection is active. | the old selection is not carried onto the new document; initial selection established per Architecture §3.3 |

### V-16 Bounded inspector retention

| # | Scenario | Expectation |
|---|---|---|
| 16.1 | Perform 5,000 edits with all inspectors open. | diagnostic record count stays at the ring-buffer bound; each record's payload stays bounded |
| 16.2 | Measure retained snapshots and mappings after a long session. | exactly one owned snapshot and at most one current mapping |
| 16.3 | Heap comparison across a long session at sampled intervals. | no monotonic growth attributable to inspector records, closures or listeners |
| 16.4 | Assert no listener accumulates: listener count before and after a long session. | equal |

### V-17 Development-only deployment isolation

| # | Scenario | Expectation |
|---|---|---|
| 17.1 | `dotnet publish WebEditor/WebEditor.csproj -o dist-verification` in the CI `host` job. | the playground route artifacts, playground scripts and sample documents are **absent from, or restricted in**, the publish output |
| 17.2 | Request the playground route in a production-configuration host. | not served, or served with the reviewed restriction; **not** merely absent from the navigation menu |
| 17.3 | Assert the accepted engine asset is still published and unchanged. | `dist-verification/wwwroot/js/engine/index.mjs` present, 389,556 bytes, digest unchanged |
| 17.4 | Assert no production page references the playground artifacts. | static reference check over the published HTML/JS graph |
| 17.5 | Consistency with TD-67 | the same assertion style is applied to the playground as TD-67 requires for the verification harness; the register entry is referenced, not silently amended |

## 4. Performance evaluation protocol

The Playground must distinguish these stages and must never present engine transaction latency as complete user-visible
editing latency:

| Stage | What is timed |
|---|---|
| P-1 | browser event processing (event handler entry → intent resolved) |
| P-2 | DOM-to-logical selection resolution (bridge forward direction) |
| P-3 | engine transaction execution (`applyTransaction` call span) |
| P-4 | position and selection mapping (`mapPosition` / `mapSelection` span) |
| P-5 | rendering (projection rebuild and index rebuild) |
| P-6 | selection restoration (logical → DOM selection) |
| P-7 | total **interaction-processing** interval (event entry → selection restored) |

| # | Requirement |
|---|---|
| PF-1 | Representative measurements are recorded for typing, deletion, formatting, paragraph splitting and paragraph merging. |
| PF-2 | Each recorded figure carries document size, document shape, iteration count, environment (browser, version, host OS) and measurement methodology. |
| PF-3 | P-3 alone is never labelled as user-visible editing latency. P-7 is the **interaction-processing interval** and is
never labelled as complete user-visible latency either: it excludes browser paint, compositing and network, and no stage in this
table measures those. Any user-visible-latency claim would require a different, separately reviewed measurement. |
| PF-4 | Measurements are evidence artifacts, not assertions with tolerances, so CI does not become flaky on timing. Thresholds, if any, are advisory and recorded separately. |
| PF-5 | No retained WE-M1.4 technical debt is optimized on the strength of these numbers. |

## 5. CI wiring

| Job | Change |
|---|---|
| `engine` | unchanged for the accepted suites; gains the engine-bundle byte-length and digest assertion |
| `host` | unchanged for `dotnet restore/build`, `dotnet publish … -o dist-verification` and `dotnet test WebEditor.slnx`; gains the V-17 deployment-isolation assertions |
| new `playground` | `npm ci` → `npm run typecheck` → browser-layer vitest → `playwright install chromium` → `e2e/playground` against a started Blazor host |

The existing publish-output-at-checkout-root BLAZOR106 caution recorded in the workflow comment must be respected: any
new publish-output assertion continues to write outside `WebEditor/`.

## 6. Manual scenarios

Permanent manual editing scenarios are recorded at P.4 as a checklist with expected outcomes, covering at least: free typing
for two minutes; editing a document with astratic text and combining marks; editing a document with unsupported blocks;
paste and cut; keyboard-only editing without ever using the mouse; and recovery after deliberately corrupting the projection
from the console. Manual scenarios supplement, and never replace, the automated Playwright scenarios.

## 7. What verification does not cover in this milestone

No undo/redo behaviour. No inverse mapping. No IME composition correctness (only safe refusal). No layout or pagination
correctness. No rich clipboard. No collaboration. No cross-container mutation. No production editing UI. No performance
optimization claims.

## 8. P.0 architectural disposition and the P.1 verification subset (accepted, 2026-12-08)

**F07 — presentation allowances are verified as gates, not observations.** The allowances fixed in
`WE-M1.4-P-ImplementationPlan.md` §9 (import size 2 MiB, projected DOM nodes 20,000, projected text 1,000,000 UTF-16 code
units, placeholder label 64 characters, JSON inspector display 64 KiB (reduced from the proposed 200 KiB — see
`WE-M1.4-P-ImplementationPlan.md` §10 D-P01-06), diagnostic records 200, diagnostic payload 512 characters)
are each verified by a test that **crosses the boundary** and asserts refusal, not by a test that merely reports a size. Each
allowance test must also assert that the canonical document is **not** truncated and that the previously owned snapshot is still
owned after the refusal. Retention is verified through the session's own reachable state — record counts, retained result
references — never through garbage-collection timing.

**F08 — terminology.** Every recorded figure uses the **interaction-processing interval** name from §4 `P-7`. Reports must state
explicitly that browser paint and compositing are outside the measured interval. No test may assert a timing threshold as a
correctness condition.

### 8.1 P.1 verification subset

P.1 produces the following scenario groups, and **only** these. The remaining groups remain future-checkpoint evidence.

| Group | P.1 status |
|---|---|
| V-01 canonical loading | **in P.1** |
| V-02 empty document construction | **in P.1** |
| V-03 refused import | **in P.1** (invalid and oversized) |
| V-04 rendering of supported flow content | **in P.1** |
| V-05 nested structural projection | **in P.1** |
| V-06 unsupported and opaque placeholders | **in P.1** |
| V-07 canonical import/export byte stability | **in P.1** |
| V-08 content-security rendering | **in P.1** (malicious authored content, inert links, zero external resource loading) |
| V-09 presentation resource allowances | **in P.1** |
| V-10 session replacement and disposal | **in P.1** |
| V-11 bounded inspector and diagnostic retention | **in P.1** |
| V-12 read-only posture | **in P.1** |
| V-13 deployment isolation | **in P.1** |
| V-14 selection bridge | **not in P.1** — P.2 |
| V-15 all seven mutation commands | **not in P.1** — P.3 |
| V-16 refusal atomicity under mutation | **not in P.1** — P.3 |
| V-17 repeated editing and restoration | **not in P.1** — P.3/P.4 |

P.1 must additionally prove, and must not assume, that the host page, the browser layer and any Playground code share **one**
engine module instance — the same `registeredRootCount` technique the existing `/engine-interop` harness uses, applied to the
Playground route. P.1 must not claim P.2 selection coverage or P.3 editing coverage.

## 9. P.1 verification evidence actually obtained (2026-12-08)

Counts and identities as measured on the P.1 working tree. New tests are additive; no accepted count changed.

| Suite | Command | Result |
|---|---|---|
| TypeScript unit | `npx vitest run` | **2,258 tests across 103 files** (baseline 2,181 across 99 files, plus 77 across 4 new files: `browser/tests/session.test.ts` 28, `browser/tests/renderer.test.ts` 17, `playground/tests/samples.test.ts` 9, `playground/tests/host.test.ts` 23) |
| TypeScript typecheck | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| Engine browser | `npm run test:e2e` | **4 passed** (unchanged) |
| Live Blazor interop | `npm run test:blazor` | **9 passed** (unchanged) |
| Playground browser | `npm run test:playground` | **22 passed** — real browser, real engine, real Blazor host, buttons clicked through the page |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **129 passed** (baseline 123, plus 6 in `WebEditor.Tests/PlaygroundTests.cs`) |
| Production isolation | `npm run test:production-isolation` | exit 0 — a default `dotnet publish` excludes `wwwroot/js/browser/**`, `wwwroot/js/playground/**` and `wwwroot/js/engine-interop/**`; the published app answers 404 for `/playground`, `/engine-interop` and all three module URLs, and still serves the engine asset |

Asset identities on disk after `npm run publish:playground`:

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **unchanged** |
| `WebEditor/wwwroot/js/browser/index.mjs` | 25,560 | `3da5b226df113b86e1c852483cbcd3ac5a31c94c7d63c32a093ace29af00b5ee` |
| `WebEditor/wwwroot/js/playground/index.mjs` | 38,505 | `c742c09fd88e6de06528197eb840f3cba32a0ea91a023804865358cef4435264` |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — unchanged |

Neither the browser nor the Playground artifact contains `@marbletree/webeditor-engine` or `js/engine/index.mjs`, which is the
artifact-level half of the single-instance proof; the behavioural half is the registered-root count moving through the page's
own engine reference.

### 9.1 What P.1 does **not** yet evidence

| Gap | Why |
|---|---|
| F02 asynchronous event suppression | P.1 registers no mutation or selection listeners at all. Deferred to P.2/P.3 as the disposition states. |
| Selection bridge, keyboard navigation, mouse selection | P.2. |
| The seven mutation commands, refusal atomicity under mutation, repeated editing | P.3. |
| The interaction-processing interval table | P.4. P.1 records no latency figures and makes no performance claim. |
| The exact Blazor interop message-size threshold | Measured only as "about 360 KB survives, about 640 KB kills the WebSocket". The design response is to bound every return, not to tune against a threshold that could move with the framework. |
| Why the Razor compiler emits no `data-bind` for the Playground textarea | Unexplained. The workaround is complete and is itself better aligned with AD-P03, but the cause is not understood. |

## 10. WE-M1.4-P.1-R1 verification evidence actually obtained (2026-12-09)

The P.1 baseline in §9 is **preserved, not redefined**: every inherited count still holds, new tests are additive, and the
accepted engine artifact is byte-identical. Three inherited **assertions** changed, each because a correction changed the behaviour
being asserted — two `browser/tests/session.test.ts` cases that expected a projection rebuild after a refused replacement now
expect the projection generation and root preserved (F03 replaces rollback with non-mutation), and one `browser/tests/renderer.test.ts`
case's expected accounting figures changed because F02 distinguishes structural occurrences from generated DOM nodes.

| Suite | Command | Result |
|---|---|---|
| TypeScript unit | `npx vitest run` | **2,321 tests across 104 files** (P.1 baseline 2,258 / 103, **+63**: `browser/tests/limits.test.ts` 19 new, `browser/tests/renderer.test.ts` 17 → 27, `browser/tests/session.test.ts` 28 → 34, `playground/tests/host.test.ts` 23 → 51) |
| TypeScript typecheck | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| Engine browser | `npm run test:e2e` | **4 passed** (unchanged) |
| Live Blazor interop | `npm run test:blazor` | **9 passed** (unchanged) |
| Playground browser | `npm run test:playground` | **32 passed, exit 0** — 22 inherited plus 10 R1 (F04 ×5, F05 ×3, F06 ×2), against a real `dotnet run` host with each served asset SHA-256-compared to the artifact on disk |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** (P.1 baseline 129, plus 1 component-disposal test); without the property the test project emits its intentional `RequireDevelopmentTooling` error |
| Fixtures | `npm run fixtures:verify` | 53 fixtures, 19 accept / 34 refuse, provenance verified (unchanged) |
| Production isolation | `npm run test:production-isolation` | exit 0, all six exclusions `ok` (unchanged) |

Asset identities on disk after `npm run publish:playground`, reported separately as the R1 directive requires:

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `WebEditor/wwwroot/js/engine/index.mjs` | 389,556 | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **unchanged**, the accepted artifact |
| `WebEditor/wwwroot/js/browser/index.mjs` | 32,719 | `5b0a0799b40a41d5767e9f2e26e57ef923709ec0b7b939f412be3187ddbd204d` — **new** (allowance ownership, bounded traversal, node ledger) |
| `WebEditor/wwwroot/js/playground/index.mjs` | 51,326 | `ac196a1b83b7f5249d4876d125c3f5756f8eb3173ba687cc297bd8676f19946b` — **new** (file import, lifecycle, response shaping) |
| `WebEditor/wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — unchanged |

### 10.1 Correction-by-correction evidence

| Correction | Unit evidence | Real-browser / host evidence |
|---|---|---|
| F01 | `browser/tests/limits.test.ts`: attempted mutation of the default and effective records, caller-owned override mutation, invalid values, ceiling boundaries, and identity idempotence of the resolver | `session.presentationAllowances()`, `renderer.allowancesEnforced()` and `diagnostics.allowancesEnforced()` asserted to be the *same* record |
| F02 | `browser/tests/renderer.test.ts` +10: exact-boundary and boundary-plus-one for structural, inline, table and placeholder projections, including documents where the structural occurrence count differs from the generated DOM node count | The renderer verifies its own node ledger against its output on every projection, so a mismatch is a refusal rather than a silent under-count |
| F03 | `browser/tests/session.test.ts` +6: canonical refusal, presentation refusal, first-open refusal, successful replacement and same-snapshot refresh, each asserting snapshot identity, both generations, the projection root and live handles | e2e refused-import scenarios assert the previous document and its rendered content intact |
| F04 | `playground/tests/host.test.ts`: `File.size` pre-check, allowance enforcement, canceled selection, read failure, superseded asynchronous read, disposed session | 5 e2e tests driving the actual `<input type="file">` with valid, invalid and oversized files and asserting replacement atomicity |
| F05 | `playground/tests/host.test.ts` and `WebEditor.Tests/PlaygroundTests.cs`: idempotent detach, component disposal, replaced-host disposal | 3 e2e tests: navigate away and return, reattach to a different container and engine module URL, and prove old roots/sessions/Blob URLs released against a **distinct** engine module instance |
| F06 | `playground/tests/host.test.ts` +7: worst-case escaping, maximum diagnostic records, long diagnostic paths, oversized inspector output, successful large-document download, unsuccessful serialization handling, and the property `JSON.stringify(envelope).length <= envelope.responseBytes` across budgets from 256 upward | 2 e2e tests: a 30,000-code-unit CJK inspector view trimmed to the byte budget while the download stays whole, and a diagnostic window filled past its record allowance publishing 102 of 200 records inside 64 KiB with every detail capped at 512 characters |

### 10.2 CI evidence

Workflow `WE-M1 toolchain verification` **run 81** (`48426105504`) concluded `success` on `ubuntu-24.04` for the R1 implementation
head `e42c07654a6ccc667120605e85d517261a43be87`. Both jobs passed; the `host` job's steps include the .NET tests, "Install Chromium
for Playwright", "Playground browser integration tests" (job log: `32 passed (58.6s)`) and "Default-production isolation (WE-M1.4-P.1,
WP1, Q-P04, TD-67)". Linux CI success is therefore established for the corrected head, not only locally.

### 10.3 What R1 still does not evidence

| Gap | Why |
|---|---|
| Pre-materialization prediction for inline content | The accepted public query surface cannot express a narrower bound than a whole inline subtree; the limitation is reported rather than worked around, and no private engine dependency or new engine API was introduced |
| Selection bridge, keyboard navigation, mouse selection | P.2, still unauthorized pending review of R1 |
| The seven mutation commands and refusal atomicity under mutation | P.3 |
| The interaction-processing interval table and any performance claim | P.4; R1 makes no latency or throughput claim |
| The exact Blazor interop message-size threshold | Still deliberately not tuned against — R1 bounds responses by a conservative serialized-byte budget instead, which is the point of F06 |
| A degenerate interop budget below roughly 186 bytes | `fitTextResponse` cannot fit a record's own overhead, so it yields empty text with `responseBytes` above the budget; documented as a floor with an explicit test rather than silently widened |

## 11. WE-M1.4-P.2-CP0 verification evidence actually obtained (2026-12-09)

CP0 is a closure milestone, so the R1 baseline is preserved exactly and every new test is additive. The counts below are the
**actual** observed results of the full inherited and new pipeline run locally against the CP0 working tree.

| Suite | Command | Result |
|---|---|---|
| TypeScript unit | `npx vitest run` | **2,352 tests across 106 files** — R1 baseline 2,321 / 104 **+31**: `browser/tests/limits.test.ts` 19 → 25 (C01 provenance), `playground/tests/attachment.test.ts` 11 new (C02), `playground/tests/response-budget.test.ts` 14 new (C03) |
| TypeScript typecheck | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| Engine browser | `npm run test:e2e` | **4 passed** (unchanged) |
| Live Blazor interop | `npm run test:blazor` | **9 passed** (unchanged) |
| Playground browser | `npm run test:playground` | **36 passed, exit 0** — 32 inherited plus 4 CP0 (pending-attachment disposal, same-ID container replacement, delayed obsolete disposal, shared module identity) |
| .NET | `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | **130 passed** (unchanged from R1) |
| Fixtures | `npm run fixtures:verify` | 53 fixtures, 19 accept / 34 refuse, provenance verified (unchanged) |
| Production isolation | `npm run test:production-isolation` | exit 0, all six exclusions `ok`, re-run **after** the shared-module change |

### 11.1 New evidence classes

| Class | What it proves |
|---|---|
| Provenance regression (`limits.test.ts`) | An **externally frozen** record carrying accessors that answer differently on each read is rebuilt from a single capture rather than adopted by identity; a faulting accessor or key list becomes a configuration fault; a legitimately resolver-created record still takes the fast path. |
| Deterministic attachment races (`attachment.test.ts`) | Disposal during engine import, removal during attachment, same-id container replacement, competing attachments and delayed obsolete disposal. Determinism comes from the fact that `wePlaygroundAttach` suspends at `await import(url)` while the detach path contains no `await`, so an un-awaited detach is guaranteed to land inside the import window — no production seam or timer was introduced. |
| Independent byte accounting (`response-budget.test.ts`) | The budget is checked against a **test-side** UTF-8/JSON escape encoder written from the escaping rules, not against the same helper that implements the budget, plus exact-boundary and boundary-plus-one cases for export, inspector, diagnostics and refusal envelopes. |
| Real-browser lifecycle (`playground.spec.ts`) | The two critical C02 cases — disposal while an attachment is in flight, and a same-id replacement container — are verified against a real `dotnet run` host, not only in jsdom. |
| **Shared runtime identity** | The required proof is behavioural and artifact-based together: the served Playground artifact contains exactly one `from "../browser/index.mjs"` import and does **not** contain the browser layer's own payload marker, while the served browser artifact does; and patching `EditorSession.prototype.render` on the **fingerprinted browser URL the page itself loaded** makes the Playground's next render carry a marker element. Artifact size and specifier search alone are explicitly **not** accepted as evidence. |

### 11.2 Inherited assertions changed at CP0

Three inherited assertions changed, each because a correction changed the behaviour being asserted:

| Test | Change | Reason |
|---|---|---|
| `browser/tests/limits.test.ts` "an override may narrow any gate" | The narrowing sweep now excludes `maxInteropResponseBytes` | C03 establishes a **supported minimum** of 4 KiB for that key, so "any gate may be narrowed" is no longer true for it; a separate test asserts the floor is refused. |
| `playground/tests/host.test.ts` R1 F06 fitted-size pair (×2) | Expected fitted sizes changed | R1 measured the **payload**; C03 measures the **complete envelope** including discriminator and wrapper fields, so the retained-record count at a given budget legitimately differs. |

The detach-after-detach expectation in the CP0-authored `attachment.test.ts` and in the CP0-authored e2e scenarios was written to
match the **accepted** R1 contract from the start — a detach with nothing live is a `playground.notAttached` refusal — and the
inherited R1 F05 e2e spec's three direct interop calls were updated for the new attachment-token parameter without changing what
they assert.

### 11.3 What CP0 still does not evidence

| Gap | Why |
|---|---|
| Pre-materialization prediction for inline content | Carried forward unchanged from R1 §10.3; CP0 neither resolved nor widened it |
| Selection bridge, coordinate conversion, mouse/keyboard selection | P.2, still unauthorized pending review of CP0 and `WE-M1.4-P.2-ImplementationPlan.md` |
| The seven mutation commands and refusal atomicity under mutation | P.3 |
| The interaction-processing interval table and any performance claim | P.4; CP0 makes no latency or throughput claim |
| Exact transport framing of an interop message | The budget remains a **conservative encoded-byte estimate** of the interop encoder. CP0's contribution is that the estimate now covers the whole envelope and has a documented minimum; it is still not measured WebSocket framing, and is not described as such |

The §10.3 row about a degenerate budget below ~186 bytes is **closed by C01/C03**: `maxInteropResponseBytes` now has a supported
minimum of 4 KiB and a configuration below it is refused as a configuration fault, so no caller can request a budget smaller than
the fixed part of the response it asked for.

---

## 12. WE-M1.4-P.2a and WE-M1.4-P.2b evidence record (appended)

**Date:** 2026-12-10. **P.2a** (coordinate offset maps) and **P.2b** (bidirectional DOM position bridge) are both
architecturally accepted. P.2a's evidence is recorded in `WE-M1.4-P.2a-Completion.md`; this section records the **new
evidence classes P.2b added** and the inherited assertions it changed, in the same form as §11.

### 12.1 New evidence classes

| Class | What it proves |
|---|---|
| Hand-authored coordinate tables in **both** directions (`browser/tests/bridge.test.ts`) | Every expected value — logical offsets, DOM nodes, DOM offsets, refusal codes — is written from the document's own arithmetic, never produced by calling the opposite direction. Round-trip equality is asserted **in addition**, never as the source of an expectation. |
| Engine-answer cross-check | The same fixtures are fed to the **published** engine `resolvePosition` in a scratch probe, and the hand-authored caret legality, grapheme bounds and offsets are confirmed against it before being committed, so the tests are not asserting a private invention of the bridge. |
| Ownership and lifecycle refusal | Valid renderer-owned node; foreign node outside the projection; foreign node **injected inside** the projection; disconnected current-generation node; superseded-projection node; stale snapshot or generation handle; refused replacement preserving handles; successful same-snapshot refresh invalidating handles; successful unrelated replacement; disposal; repeated projection without retained-index accumulation. |
| Aggregate index accounting boundary | Exact aggregate allowance **and** allowance-plus-one across **multiple individually valid runs**, plus a refusal-before-allocation case proving no oversized map is built and then measured. |
| Aggregate conversion-work accounting | Exact `maxConversionSteps` and allowance-plus-one for one complete coordinate conversion, with the charge spanning provenance lookup, ancestor walk, container/run lookup, child-slot resolution and offset-map comparisons rather than restarting per stage. |
| Caret legality without snapping | A code-point coordinate that exists in the canonical text but falls inside a grapheme cluster is refused with the cluster bounds reported; no test accepts a changed coordinate, and `normalizePosition` is never called by the bridge. |
| Empty-paragraph affordance in both directions | The affordance maps to logical offset zero and offset zero maps back to it, while remaining distinguishable from authored text and authored inline items and never entering canonical serialization. |
| Bounded probe envelope (`playground/tests/response-budget.test.ts`) | The developer probe report is measured against the test-side encoder under the same complete-envelope rule CP0 established, at the exact boundary and boundary-plus-one. |
| Real-browser bridge verification (`e2e/playground/playground.spec.ts`) | Both directions are exercised against the **served and fingerprinted** browser and Playground artifacts on a real `dotnet run` host, using independently authored DOM child-index paths, UTF-16 offsets and canonical logical coordinates, plus the retained shared-module runtime identity probe. |

### 12.2 Inherited assertions changed at P.2b

Four inherited assertions changed, each because P.2b changed the behaviour being asserted:

| Test | Change | Reason |
|---|---|---|
| `browser/tests/renderer.test.ts` empty-block shape | `children.length` 0 → 1, plus affordance attribute checks (`we-caret`, `data-we-role="caret-affordance"`, `aria-hidden="true"`, empty child, empty `textContent`) | The approved empty-paragraph caret affordance is now a real child of the empty block. |
| `browser/tests/renderer.test.ts` node ledger | `caret-affordance` 0 → 1, with `placeholder-element` asserted still 0 | The category was reserved and measured at zero at P.2a; P.2b **populates** it. The placeholder row is pinned at zero to prove the affordance is not being counted as a placeholder. |
| `browser/tests/session.test.ts` two fixtures | `maxProjectedNodes: 3` → `4` | The affordance is a projected node and is charged against the existing node allowance, as required by the directive. |
| `e2e/playground/playground.spec.ts` P.1 empty-paragraph test | "has no children" → "every child is `aria-hidden` and `textContent` is empty" | The affordance is presentation-only, so the canonical statement being preserved is that the paragraph carries no authored content. |

Two inherited **stubs** (not assertions) gained a `resolvePosition` member — `browser/tests/session.test.ts` and
`browser/tests/limits.test.ts` `EngineModule` literals — because the bridge requires that member on the engine interface.

### 12.3 What P.2b still does not evidence

| Gap | Why |
|---|---|
| Native browser `Selection` ownership and restoration | P.2c |
| `selectionchange`, pointer, keyboard and `beforeinput` handling | P.2c and P.3 |
| Contenteditable editing behaviour and any interactive document mutation | P.3 |
| Selection extension and affinity-driven navigation as a user-facing feature | P.2c; P.2b only accepts explicit affinity at the bridge boundary |
| IME composition | Not implemented in this milestone; unsupported composition is refused without corrupting the document |
| Undo/redo, inverse mapping, snapshot history, typing grouping | Explicitly out of scope for the whole of WE-M1.4-P (AD-P07) |
| Wall-clock latency or interaction-interval performance | P.4; the conversion-work allowance bounds charged steps, not engine work or latency |

## 13. WE-M1.4-P.2b-R1 evidence record (appended)

R1 is an implementation-correction milestone, so its verification obligations are **method** obligations: the inherited
baseline had to be preserved, the corrected bounds had to be proven **independently of the counters that were themselves
suspect**, and the integrity policy had to be proven against deliberately adversarial DOM state. Every new test is additive;
**eleven** inherited assertion sites changed, each with a recorded reason, and no resource-boundary assertion was weakened.

### 13.1 Method requirements R1 adds

| Requirement | How it is met |
|---|---|
| Bounded execution proven independently of the reported step counter | The wide-container case is run twice with different allowances: the same request refuses with `projectionStale` / `container-child-foreign` at the default allowance and with `oversizeProjection` at a narrowed allowance, so the **refusal kind** changes with the allowance. A counter that merely reported a larger number while doing all the work could not produce that difference. |
| Work reserved before it is performed | Each stage is tested at exact allowance and allowance-plus-one, and the offset-map stage is proven to receive the **remaining** allowance: a conversion whose earlier stages consume all but a few steps refuses at the map stage rather than after completing a full search. |
| Retained allocation bounded before it happens | Aggregate overflow is asserted to refuse **before** the child-slot table exists, and the six-kind inventory is recomputed independently in the test from the document's own structure rather than read back from the implementation. |
| Integrity proven against adversarial state, not merely correct state | All ten directive DOM modifications are applied to a live projection and the conversion is asserted to refuse, in both directions where applicable, with the canonical snapshot re-serialized and compared byte-for-byte afterwards. |
| Refusal bounds stated in a declared scale | Every bound assertion names its `boundScale`, and the surrogate boundaries are asserted as independently authored expected values (`s`, `s + 2`, interior `s + 1`) rather than derived from the implementation. |
| Construction refusal preserved | A build-time refusal is induced with an unstamped child inside the paragraph, and a subsequent conversion is asserted to report the original typed refusal rather than a generic `oversizeProjection`; the no-index-yet case is asserted separately. |

### 13.2 Counts actually obtained

| Layer | Count |
|---|---|
| TypeScript unit tests | **2,521 across 108 files** (from 2,488; +33 in `browser/tests/bridge.test.ts`, 48 → 81) |
| Playground real-browser tests | **50** (from 46; +4 R1 bridge tests against the served, fingerprinted artifacts) |
| Engine Playwright tests | 4, unchanged |
| Live Blazor interoperability tests | 9, unchanged |
| .NET tests | 130, unchanged |
| Pinned upstream fixtures | 53, provenance-verified |
| Inherited protection suites | 64 canonical byte-stability, 68 revision-family protection, 77 multi-command R1 and closure, 24 CP0-A counting-boundary — all unchanged and green |
| Production isolation | `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all HTTP 404; `/js/engine/index.mjs` served |
| Canonical engine artifact | 389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, unchanged |
| Development artifacts | browser 72 213 bytes `6e68507aab56bd221f6ef0bc42ba55b42873c7368911c97dacb841e91aba7db7`; Playground 31 338 bytes `4a297659f2c488c003d6fc95ce54f944bbd73e1856f57349cbd33e5408b27b7b`; verification harness 14 568 bytes unchanged — all gitignored and regenerated by CI |
| Linux CI | run 91 `48927469710` **success** on the R1 implementation head |

### 13.3 Inherited assertions changed by R1

| Test | Change | Reason |
|---|---|---|
| `browser/tests/bridge.test.ts` step-count assertions (nine sites) | Retargeted to **larger** charged figures | Ancestor hops, integrity checks and the text-divergence scan are now charged, and the offset-map stage is charged against the remaining allowance. The allowance-plus-one refusals at each site are re-asserted, so the boundary moved with the accounting rather than being relaxed. |
| `browser/tests/bridge.test.ts` entry-count assertions | Retargeted to the six-kind identity | Child-slot and cumulative-prefix entries were previously uncounted; text-run records alone could not cover non-text occurrences. |
| `playground/tests/host.test.ts` `indexEntriesUsed` | 10 → 16 | The probe reports the corrected aggregate inventory for the same document. |
| `playground/tests/host.test.ts` surrogate `upperBound` | 2 → 3 | The upper addressable boundary of a pair starting at UTF-16 offset 1 is `1 + 2 = 3`; the previous value was the defect F04 names. |

### 13.4 What R1 still does not evidence

| Gap | Why |
|---|---|
| Whole-projection integrity | The integrity policy verifies the **relevant path**; unrelated DOM damage may go unnoticed (L-R1-01). |
| Cryptographic text-identity assurance | Divergence detection uses 64-bit digests — vanishing but non-zero collision probability (L-R1-02). |
| Mutation observation / generation invalidation | Explicitly permitted as a candidate strategy by the directive and **not** implemented; no synchronous path depends on an observer that has not fired. |
| Interaction recovery and native selection restoration | P.2c; R1 registers no listener and restores nothing. |
| Editing, clipboard, formatting, history | P.3 and later; out of scope for the whole of WE-M1.4-P under AD-P07. |
| Wall-clock latency and interaction-interval performance | P.4; the allowance bounds charged browser-layer steps, not delegated engine work or latency. |

R1 authorizes no P.2c, P.3, P.4, WE-M1.5 or WE-M1.6 work, and records no final P.2b acceptance pending architectural review.

## 14. WE-M1.4-P.2c-CP0 evidence (2026-12-11)

CP0 closes three integrity and accounting defects inside the accepted bridge and adds a planning deliverable. It evidences
no interaction behaviour.

### 14.1 What CP0 evidences

| Obligation | Evidence |
|---|---|
| Deterministic text integrity (CP0-A) | Two **real collisions** of the retired digest scheme are constructed and pinned as test data: `'Aa\u0320a'` ↔ `'Ab\u027E\u103E'` (k = 1, 4 UTF-16 units and 4 code points each, both digesting to `[1579241146, 2722288224]`) and `'Aa\uE077\u0FD4'` ↔ `'An\uD83D\uDE0D'` (k = 13, 4 UTF-16 units each but **4 versus 3 code points**, both digesting to `[1581001654, 2729715032]`). Both pairs digest identically under the retired algorithm, and the replacement is asserted to refuse each differing text. The algebraic lattice δ = (0, k, −162k, 4061k) is recorded so the construction is reproducible rather than incidental. |
| Delegated canonical read | The comparison's engine read is charged as `delegatedCalls`, not as conversion steps; the inherited `delegatedCalls` assertions are retargeted per branch rather than relaxed, and the aggregate conversion allowance is unchanged. |
| Refusal *unproved* under a tight allowance | A run whose canonical read cannot be reserved is refused without a coordinate, and the canonical snapshot is asserted byte-identical before and after. |
| Structural relocation (CP0-B) | Eight adversarial cases: an owned flow container moved to a different structural parent **inside** the projection root, container reordering, nested-container relocation, and boundary-adjacent variants. Two of the eight are recorded as already caught by a **narrower** pre-existing check (`outsideProjection`, `run-child-order-diverged`) — the report says so rather than claiming the drain caught them. |
| Synchronous detection | The drain is `takeRecords()`, performed before coordinate-sensitive operations and before each success return, so the evidence does not depend on callback delivery. A path-preserving child-list change is used to isolate the drain's cost (1 record, 21 steps, `counted` 22) from an unrelated change in ancestor-walk length. |
| Attempted versus performed work (CP0-C item 3) | HELLO at allowance 20 refuses with `steps: 16`, `counted: 21`, `limit: 20`; at 21 it succeeds. The refusal metadata therefore separates performed from attempted work. |
| Canonical engine unchanged | 389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, absent from `git status`. |

### 14.2 Counts actually obtained

| Layer | Count |
|---|---|
| TypeScript unit tests | **2,532 across 108 files** (from 2,521; +11 in `browser/tests/bridge.test.ts`, 81 → 92 tests in that file) |
| Playground real-browser tests | **50**, unchanged |
| Engine Playwright tests | 4, unchanged |
| Live Blazor interoperability tests | 9, unchanged |
| .NET tests | 130, unchanged |
| Pinned upstream fixtures | 53, provenance-verified |
| Inherited protection suites | 64 canonical byte-stability, 68 revision-family protection, 77 multi-command R1 and closure, 24 CP0-A counting-boundary — all unchanged and green |
| Production isolation | all development routes HTTP 404; `/js/engine/index.mjs` served |
| Development artifacts | browser 73 959 bytes `548cca9540949b9c89785fe74fd9e171d88990277f42da26fb6fe337649f74af` (changed); Playground 31 338 bytes `4a297659…` (unchanged); verification harness 14 568 bytes (unchanged) |
| Linux CI | run 95 `48936681399` **success** on head `af95552c8b818e85b018f223f4625c1f5028b109`, the P.2c directive baseline; the CP0 implementation commit is verified by its own subsequent run |

### 14.3 Inherited assertions changed by CP0

| Test | Change | Reason |
|---|---|---|
| `browser/tests/bridge.test.ts` branch-matrix `delegatedCalls` (success loop) | 1 → per-branch value | The deterministic comparison performs one canonical engine read per conversion; the branch table pins the value each branch actually produces rather than a single constant. |
| `browser/tests/bridge.test.ts` branch-matrix `delegatedCalls` (refusal loop) | `direction === 'logical' ? 1 : 0` → per-branch value | Same reason on the refusal side; a refusal that never reaches the comparison still reports 0. |
| `browser/tests/bridge.test.ts` four single-site `delegatedCalls` | 1 → 2 and 0 → 1 | The comparison read is charged where the comparison runs. |
| `playground/tests/host.test.ts` `delegatedCalls` | 1 → 2 | The probe path through the Playground document performs the canonical read; the change is annotated in place with its reason. |

No step-count assertion was lowered. The drain costs **0** steps when no mutation is pending, which is why the inherited
step-count figures did not move.

### 14.4 What CP0 still does not evidence

| Gap | Why |
|---|---|
| Native selection capture, restoration, ownership | P.2c implementation, gated on CP0 acceptance. |
| Keyboard navigation, `selectionchange` handling, the selection inspector | P.2c implementation; `WE-M1.4-P.2c-ImplementationPlan.md` §7 lists the 20 real-browser cases that will be required. |
| Long-run interaction performance | Planned in §9 of that plan as **counts**, not wall-clock; representative measurements are a P.2c deliverable, not CP0 evidence. |
| Whole-projection structural proof | The drain detects pending records anywhere in the root; it does not re-prove the whole tree on every conversion, and the per-node checks remain relevant-path checks. |
| Editing, clipboard, formatting, history | P.3 and later; out of scope for the whole of WE-M1.4-P under AD-P07. |

**§13.4 rows superseded by CP0:** "Cryptographic text-identity assurance" (digests are gone; integrity is deterministic) and
"Mutation observation / generation invalidation" (implemented, with synchronous draining). "Whole-projection integrity" is
narrowed, not closed. "Interaction recovery and native selection restoration" remains open **at CP0 — §15 closes it**.

CP0 authorizes no P.2c implementation, no P.3, P.4, WE-M1.5 or WE-M1.6 work, and records no final P.2b acceptance: the
WE-M1.4-P.2c directive records P.2b acceptance as **conditional** pending CP0 review. *(That condition closed at
`ad80cd60afcd3205633e3c744e443023b20a5c88`; §15 records the implementation evidence that followed.)*

---

## 15. WE-M1.4-P.2c implementation evidence (2026-12-12)

### 15.1 Counts, as actually obtained

| Suite | Count | Change from the CP0 head |
|---|---|---|
| TypeScript unit tests | **2 590 across 109 files**, all passing | +37 (`browser/tests/selection.test.ts`, new file) +14 (`playground/tests/host.test.ts` selection-inspector cases) |
| .NET tests | **130**, all passing | unchanged in count; one inherited assertion reconciled (§15.3) |
| Pinned upstream fixtures | **53** — 19 accept, 34 refuse, provenance verified | unchanged |
| Engine Playwright | **4** | unchanged |
| Live Blazor interop Playwright | **9** | unchanged |
| Playground Playwright | **70** — 50 inherited + 20 new | +20 (`e2e/playground/selection.spec.ts`, new file) |
| Production-isolation check | passes — browser, Playground and engine-interop verification modules are not published by a default build | unchanged |

Every new test is additive. The inherited 50 Playground specs were not modified; the new 20 live in a separate spec file
discovered by the same Playwright configuration, which is what keeps the inherited count auditable.

### 15.2 The 20 required real-browser cases

All 20 run against the **served, fingerprinted** Playground with real mouse and keyboard input, and all 20 pass. Expected
canonical coordinates are independently authored in the spec rather than read back from the implementation; round-trip
agreement is used only as supplementary evidence.

| # | Case | What it actually proves |
|---|---|---|
| 1 | Mouse click and caret placement | A real click yields a captured collapsed canonical selection at the authored coordinate. |
| 2 | Forward and backward drag | Both directions survive capture: anchor, focus and `direction: backward` are preserved, with the authored text extent. |
| 3 | Selection across formatted runs | Endpoints in a plain run and a bold run of the same paragraph resolve to different containers. |
| 4 | Supported cross-container selection | Endpoints in two paragraphs resolve across containers. |
| 5 | Empty-paragraph caret | The caret at the empty paragraph's affordance captures at the authored coordinate (established through the Selection API — see L-P2c-05). *(Re-authored by R1-06: a real mouse click on the affordance's measured box. See §16.2.)* |
| 6 | Supplementary characters, combining marks, emoji ZWJ sequences | Authored UTF-16 offsets 1 / 9 / 10 in a 10-unit, 7-code-point run resolve to logical 1 / 6 / 7. |
| 7 | Invalid grapheme-interior coordinates | Refused with `playground.positionUnmappable` and the cluster's bounds reported; nothing relocated. |
| 8 | Left/right navigation and Shift extension | Engine cursor movement, grapheme-safe, with deterministic collapse of a noncollapsed selection before a non-Shift arrow. |
| 9 | Restoration preserving direction | A backward canonical selection is restored backward through `setBaseAndExtent`. |
| 10 | Equivalent DOM boundary representations | The caret may land at a container boundary rather than a text-node offset; the position is proved by read-back, not by node identity. |
| 11 | Stale snapshot and projection-generation refusal | A selection qualified by superseded generations is refused and reported unavailable. |
| 12 | Refused replacement preserving the current selection | A rejected replacement leaves the valid selection intact. |
| 13 | Successful replacement releasing obsolete state | After a replacement the old selection's generations are gone and the new ones are recorded. |
| 14 | Unexpected DOM mutation and controlled recovery | A DOM tamper is drained, refused, and recovered from the accepted canonical document; the tampered text is gone and generations advanced. |
| 15 | Delayed self-generated `selectionchange` | Self-events are classified by the ownership token; the event-class totals show no recursive capture, restoration or recovery. |
| 16 | Long text-run behaviour | Cumulative counters prove one text comparison and one memo miss for a whole caret walk of a 2 000-unit run, and the 5 000-unit run is refused at the allowance. *(Cases 8, 9, 16, 17 and 18 are re-authored by R1 — see §16.3.)* |
| 17 | Repeated interaction without retained-state accumulation | Repeated captures leave the retained inventory fixed; counters grow, state does not. |
| 18 | Selection outside the editor | A selection in a page control is refused as `playground.outsideProjection` and the browser's own behaviour is left alone. |
| 19 | Disposal and listener cleanup | After detach the session is disposed, the engine root count is 0, a further command is refused `playground.notAttached`, and a later `selectionchange` changes nothing. |
| 20 | Canonical byte stability | The exported canonical bytes are unchanged across the whole read-only interaction. |

### 15.3 Inherited assertions changed by P.2c

| Test | Change | Reason |
|---|---|---|
| `browser/tests/bridge.test.ts` — one budget-refusal step count | `steps: 21` → `steps: 17` at `limit: 21`, `counted: 22` unchanged | WP1 charges the drain's pending records once at the start of the operation instead of re-walking them, so the performed-work figure falls. The refusal, its code, its reason and its bound are identical. Annotated in place. |
| `WebEditor.Tests/PlaygroundTests.cs` — `FixedCommandNames` | 9 → **10** names, with the button-count assertion following | WP6 adds the Playground selection-inspector button, so the panel's fixed-command inventory grows. The count assertion is `FixedCommandNames.Length`, so it moves with the list. Additive assertions pin the new control's `id`, `type` and `data-role`. |

No other inherited assertion changed. In particular every inherited refusal code, reason string and bound value in the
bridge suite still passes unchanged, which is the check that WP1's drain **notes** rather than reports.

### 15.4 Long-run measurements, reported as counts

No timing threshold is used as a correctness assertion anywhere in P.2c. The figures below are charged counts read back
from the published report surface.

| Measurement | Value |
|---|---|
| First coordinate conversion in a generation, 2 000-unit run | `steps: 2 032`, `delegatedCalls: 4`, `verificationTextComparisons: 1`, `verificationMemoMisses: 1`, `verificationMemoHits: 1` |
| A warm conversion in the same generation | `steps: 32`, `delegatedCalls: 3` |
| After five further arrow keys in the same unchanged projection | still exactly **1** text comparison and **1** memo miss, `verificationMemoHits` above 3, and the per-operation `steps` below 100 |
| A 5 000-unit run | refused at the allowance: `limit: 4 096`, `counted` above 4 096, coordinate-local — the rest of the document stays addressable. *(Superseded by §16.4: R1-01 makes runs beyond 4 096 units addressable within the existing allowances.)* |

**Attribution limit worth recording.** The inspector report describes the **most recent** controller operation, and opening a
document already delivers a `selectionchange` whose capture is the first (cold) conversion. The cold whole-run cost is therefore
not reliably observable from a single report read, and `steps: 32` is ambiguous on its own — it can be a small-document capture
with one miss or a long-run capture with only hits. Case 16 asserts the once-per-generation claim through the **cumulative**
counters for exactly this reason.

### 15.5 Artifact and isolation evidence

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** — unchanged | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| `wwwroot/js/browser/index.mjs` | 93 188 (from 73 959 at CP0) | `6147786c5767febb0b8ec63d569dd3ea901eb947242bfaf0d4b5d7f3239bca98` |
| `wwwroot/js/playground/index.mjs` | 37 837 (from 31 338 at R1/CP0) | `62125cab6bb7f186c075d47818f1d19f579ccfc55cfc4fc6c079eb3e6fc08ba4` |

The Playground artifact contains **exactly one** `from "../browser/index.mjs"` import and no browser-layer payload marker, so
the browser layer is imported and not embedded; the new identifiers inside it are the session call sites
`attachSelection`, `selectionCapture`, `selectionRestore`, `selectionNavigate`, `selectionSummary` and `projectionVerification`.
The isolation check was re-run rather than inherited: `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and
`/js/engine-interop/verification.mjs` are HTTP 404 in a default publication while `/js/engine/index.mjs` is served.

### 15.6 What P.2c still does not evidence

| Gap | Why |
|---|---|
| Up/down, visual Home/End, bidirectional-visual and platform word navigation | Refused by name with `playground.navigationUnsupported`; the engine publishes no visual navigation, and P.2c does not approximate it. |
| A real user click placing a caret in an empty paragraph | L-P2c-05 — the affordance paints no box in the served page. |
| Clicking far into a very long run | L-P2c-06 — the stage scrolls horizontally; long-run cases click near the start and navigate by keyboard. |
| Wall-clock or frame-rate guarantees | Not claimed. All figures are charged counts. |
| Whole-projection structural proof on every conversion | Unchanged from CP0: the drain sees pending records, the per-node checks remain relevant-path checks. |
| Editing, clipboard, formatting, history, IME | P.3 and later; out of scope for the whole of WE-M1.4-P under AD-P07. |

**§14.4 gaps closed by this section:** native selection capture, restoration and ownership; keyboard navigation;
`selectionchange` handling; the selection inspector; long-run interaction performance. **Still open:** whole-projection
structural proof (narrowed, not closed) and everything in the last row above. *(The empty-paragraph click row is closed by
§16.2; the long-run row is superseded by §16.4.)*

### 15.7 Linux CI

**Run 99 (`49046460059`)** on head `9db9ed5c5bb0dd369431cbab0ca6c4037224d7f8` concluded **success** on `ubuntu-24.04`
attempt 1, completed 2026-12-13T00:41:02Z. Both P.2c commits were pushed in one push, so run 99 is the single run that
verifies the combined head and the implementation commit `af23a422b2f6ed87f09a6f42302ed63c535afbf6` has no run of its
own. The `engine` job is green through the strict type check, the engine build, fixture provenance, the Vitest unit run,
the Playwright browser smoke tests and the live Blazor host interop test; the `host` job is green through the dev-tooling
build and publish, the .NET test run, the **Playground browser integration tests** (1 min 49 s for the 70 specs — the step
that failed in run 96) and the **default-production isolation** step. Recorded by the CI transcription commit, since a
commit cannot record its own run.

---

## 16. WE-M1.4-P.2c-R1 evidence (2026-12-15)

### 16.1 Counts, as actually obtained

| Suite | Count | Change from the P.2c head |
|---|---|---|
| TypeScript unit tests | **2 605 across 109 files**, all passing | +5 (`browser/tests/bridge.test.ts`, R1-01/R1-02 cases) +9 (`browser/tests/selection.test.ts`, R1-03/04/05 cases) +1 (`browser/tests/renderer.test.ts`, R1-06 stylesheet case) |
| .NET tests | **130**, all passing | unchanged in count and content — R1 adds no Playground command |
| Pinned upstream fixtures | **53** — 19 accept, 34 refuse, provenance re-verified | unchanged |
| Engine Playwright | **4** | unchanged |
| Live Blazor interop Playwright | **9** | unchanged |
| Playground Playwright | **70** — 50 inherited + 20 selection | unchanged in count; 6 selection cases and 1 inherited case re-authored (§16.3) |
| Production-isolation check | passes — re-run, not inherited | unchanged |

The strict TypeScript check (`tsc -p tsconfig.json --noEmit`) is clean across every source and test file.

### 16.2 Focused regression coverage for R1-01 … R1-06

| Directive item | New test | What it proves |
|---|---|---|
| R1-01 | `a text run longer than the per-run allowance is addressable once integrity is proven at preparation` (5 000 units) | The coordinate resolves, with `verificationPreparationRuns: 1`, `verificationPreparationTextUnits: 5 000` and **zero** per-operation text comparisons. |
| R1-01 | `a 20 000-unit run stays addressable within the existing allowances` | Same shape at 20 000 units; `maxConversionSteps` is not raised and no new allowance exists. |
| R1-01 | `repeated navigation inside one long run reuses the generation proof` | 12 caret moves: preparation stays at 1, per-operation comparisons stay at 0, `verificationProofReuses` grows by 12. |
| R1-01 | `alternating navigation between two long runs reuses both proofs` | Preparation covers 2 runs / 12 000 units; every operation reuses rather than re-compares. |
| R1-01 | `an unexpected same-length text mutation invalidates the generation proof` | Same-length replacement detected; the generation is refused and the accepted snapshot preserved. |
| R1-01 | `a mutation that changes the Unicode coordinate mapping invalidates the generation proof` | Grapheme-cluster change detected by the deterministic comparison. |
| R1-02 | `the observer is attached for the whole generation and drained before coordinate work` | No unobserved integrity-proof publication window. |
| R1-02 | `a refused replacement releases candidate resources and preserves the active projection, observer and selection` | Observer count returns to 1; generations unchanged. |
| R1-02 | `projection-root ownership is validated against its expected host` | A relocated root is refused; the check is charged as one step. |
| R1-03 | `a native selection that straddles the projection clears the canonical selection` | `available: false`, `retained: false`, generations reported −1 — no obsolete selection survives as active state. |
| R1-03 | `a refused navigation preserves the previous selection only while it remains valid` | Valid → preserved; unmappable → cleared. |
| R1-03 | `same-snapshot recovery revalidates before restoring, and clears when revalidation fails` | Requalification answers from the bridge rather than assuming success. |
| R1-04 | `a stale token is discarded and the current native selection is then evaluated` | Delayed, duplicated and coalesced self-events remain harmless. |
| R1-04 | `a mismatching token is cleared before external reconciliation` | An external selection is evaluated rather than suppressed. |
| R1-04 | `a failed restoration verifies the native selection before publishing` | The previous selection is retained only when still valid, otherwise selection-unavailable with a typed diagnostic; `removeAllRanges` is not called unconditionally. |
| R1-05 | `affinity is positional: interior, container start and empty container resolve downstream, nonempty container end resolves upstream` | The position table is asserted directly; direction never contributes. |
| R1-05 | `equivalent native representations produce the same coordinate and affinity` | Boundary and text-node-offset representations agree on **both** values. |
| R1-05 | `an unmodified arrow collapses a noncollapsed selection without moving an extra grapheme` | Left → ordered start, Right → ordered end. |
| R1-05 | `the capability declaration lists only the entry points actually called` | 8 declared names, each with a live call site; `createPosition`, `normalizePosition`, `getSelectionRange` removed. |
| R1-06 | `the renderer stylesheet gives the caret affordance a non-zero box and no content` | Rule present, affordance still empty, no authored placeholder text. |
| R1-06 | Playground case 5 | The affordance's measured `getBoundingClientRect()` is non-zero **and a real mouse click** places the caret. |

### 16.3 Inherited assertions changed by R1

Every change below encodes behaviour the directive explicitly supersedes, and each is annotated in place in the test file.

| Test | Change | Reason |
|---|---|---|
| `browser/tests/bridge.test.ts` — 5 accounting rows | `steps: 21` → **17** (and 21 → **18** for the surrogate case), `delegatedCalls: 2` → **1**, refusal bound `22` → **23** | R1-01 replaces the per-operation memo with a generation proof established at preparation, so the charged per-operation cost falls and the conservative reservation for the delegated canonical read rises. Codes, reasons and refusal shape are unchanged. |
| `browser/tests/bridge.test.ts` — CP0-A reservation case | `steps: 18`, `limit: 20`, `counted: 23` | Same accounting shift; it still refuses with `run-text-budget-exhausted` and still preserves the snapshot. |
| `browser/tests/bridge.test.ts` — CP0-B relocation case | `steps: 18`, `limit: 21`, `counted: 23` | Same accounting shift; the refusal still fires at the allowance that sufficed before the change. |
| `browser/tests/bridge.test.ts` — allowance-shape tests | expected `counted` values re-measured | The reservation is now charged at preparation; the tests assert the same relationship (refusal at the allowance that just sufficed). |
| `browser/tests/selection.test.ts` — 3 groups | outside/straddling selection now asserts `available: false` **and** `retained: false`; the affinity table is positional; collapse lands on 4 / 1 rather than 5 / 2 | R1-03 clearing, R1-05 positional affinity, R1-05 collapse-only arrow semantics. |
| `browser/tests/limits.test.ts`, `browser/tests/session.test.ts` | capability fixture trimmed from 11 to the 8 entry points actually called | R1-05's requirement to reconcile the declaration with the APIs in use. |
| `playground/tests/host.test.ts` — 5 assertion groups | verification field names and values follow the preparation-based inventory (`verificationPreparationRuns`, `verificationPreparationTextUnits`, `verificationPreparationStructuralChecks`, `verificationProofReuses`) | The single-slot memo fields no longer exist; the inspector reports preparation and reuse counts instead. |
| `e2e/playground/selection.spec.ts` — case 8 | collapse expectation 5 → **4** | R1-05: collapse to the ordered end without an extra grapheme. |
| `e2e/playground/selection.spec.ts` — case 9 | rewritten as a backward drag **inside** one run, restored at an equivalent in-projection boundary | R1-03 clears a selection straddling the projection, so direction preservation must be demonstrated inside it; equivalent DOM representations remain acceptable (S-12). |
| `e2e/playground/selection.spec.ts` — case 18 | the outside selection is now expected to **clear** the canonical selection | R1-03. |
| `e2e/playground/selection.spec.ts` — cases 16 and 17 | long-run assertions rewritten around preparation verification; case 17 asserts no per-operation comparison | R1-01 replaces the memo counters. |
| `e2e/playground/playground.spec.ts` — same-length tampering case | refusal code `run-text-content-diverged` → **`projection-mutation-detected`** | R1-02 drains the observer before coordinate work, so mutation is detected first. The deterministic text comparison still fires at candidate preparation and is still proven in `bridge.test.ts`; the reason-level distinction is preserved. |

### 16.4 Long-run measurements, reported as counts

No timing threshold is used as a correctness assertion anywhere. The figures are charged counts read back from the published
report surface, captured with a temporary probe and re-verified after the probe was removed.

| Measurement | Value |
|---|---|
| Per-operation conversion in an unchanged generation | **17 steps**, **1 delegated call** — the figure does **not** grow with run length for a BMP-only run, whose offset map is the identity and needs **no** comparison; where pairs are indexed the search is binary, so its steps grow logarithmically in the **surrogate-pair count**, and the ancestor walk grows with **DOM depth**. No constant *total* complexity is claimed (acceptance finding **F-P3-04**) |
| First conversion in a 5 000-unit generation (served page) | `steps: 34`, `delegatedCalls: 3`, `verificationPreparationRuns: 1`, `verificationPreparationTextUnits: 5 000`, `verificationPreparationStructuralChecks: 1`, `verificationProofReuses: 4`, `verificationTextComparisons: 0` |
| After a click plus five arrow keys in the same unchanged projection | `steps: 34`, `delegatedCalls: 3`, `verificationProofReuses: 16`, `navigations: 5`, `verificationTextComparisons: 0` |
| A 20 000-unit generation (served page) | `steps: 36`, `delegatedCalls: 4`, `verificationPreparationTextUnits: 20 000`, `verificationProofReuses: 8`, `verificationTextComparisons: 0` |
| Two 6 000-unit runs, alternating navigation | `verificationPreparationRuns: 2`, `verificationPreparationTextUnits: 12 000`, `verificationPreparationStructuralChecks: 2`, `verificationProofReuses: 16`, `verificationTextComparisons: 0` |
| Retained verification state | bounded and generation-qualified: one proof per generation plus the offset map the bridge already built — no duplicate authored text, no retained mutation records, no selection history |

Preparation verification is charged against the **existing** projection allowances and reported separately from per-operation
conversion work; `maxConversionSteps` is unchanged and no new configurable allowance was introduced.

### 16.5 Artifact and isolation evidence

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** — unchanged | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| `wwwroot/js/browser/index.mjs` | 97 081 (from 93 188 at P.2c) | `b15320329f6d69872213935b9f6e102eb3ed1af066eb1035dda0e673e3bf42fb` |
| `wwwroot/js/playground/index.mjs` | 38 171 (from 37 837 at P.2c) | `79a64815f2f40b428ce44ac9e3bdd2adf16cc3feeb145eeec26c9195312ee70e` |
| `wwwroot/js/engine-interop/verification.mjs` | 14 568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

The served Playground artifact still contains **exactly one** `from "../browser/index.mjs"` import and no browser-layer
payload marker, so the browser layer is imported and not embedded; its session call sites are `attachSelection`,
`projectionVerification`, `selectionCapture`, `selectionNavigate`, `selectionRestore` and `selectionSummary`. Requalification
is internal to `session.recoverProjection()` and is not a Playground call site. Shared browser-module runtime identity is
preserved, and the isolation check confirms `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and
`/js/engine-interop/verification.mjs` are HTTP 404 in a default publication while `/js/engine/index.mjs` is served.

### 16.6 What R1 still does not evidence

| Gap | Why |
|---|---|
| Up/down, visual Home/End, bidirectional-visual and platform word navigation | Still refused by name with `playground.navigationUnsupported` (L-P2c-01). |
| Clicking far into a very long run | L-P2c-06 — the stage scrolls horizontally; long-run cases click near the start and navigate by keyboard. No minimal stage change was necessary for the required verification. |
| Wall-clock or frame-rate guarantees | Not claimed; all figures are charged counts. |
| Whole-projection structural proof | The drain sees pending records anywhere in the root and the per-node checks remain relevant-path checks; the projection-root host relationship is now checked explicitly. |
| Editing, clipboard, formatting, history, IME, production integration | P.3 and later; out of scope for the whole of WE-M1.4-P under AD-P07. |

### 16.7 Linux CI

Recorded after the push in a follow-up transcription commit, since a commit cannot record its own run. **Run 102
(`49076930643`)** on head **`4601aaee5d09382e33ffd944570c4385e7618b46`** concluded **success** on `ubuntu-24.04` attempt
1, with the `engine` job green through the strict type check, the engine build, fixture provenance, the Vitest unit run,
the Playwright browser smoke tests and the live Blazor host interop test, and the `host` job green through the dev-tooling
build and publish, the .NET test run, the **Playground browser integration tests** (about 1 min 50 s for the 70 specs) and
the **default-production isolation** step. The full job detail is in `WE-M1.4-P.2c-R1-Completion.md` §12; the transcription
head is itself green on **run 103 (`49078987331`)**.

### 16.8 Acceptance (2026-12-15)

The architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head
**`b2e1fb942173868792f3f7bfbf372c293416eb20`**, independently confirming **run 105 (`49079847505`)** — the run on that head —
as **success** on `ubuntu-24.04` attempt 1, started 2026-12-13T07:03:53Z and completed 2026-12-13T07:08:53Z. The intermediate
transcription head `f9b9a99e2f13382bc1a0212379f26da9f0e93500` is green on **run 104 (`49079740209`)**, so every pushed head
from the R1 documentation commit to the acceptance head has a successful run.

All six R1 corrections are accepted and **TD-68 is resolved**; no further P.2 corrective milestone is required. The evidence
this plan required of P.2c and R1 is therefore **closed**, and the §16.6 gaps above stand as **accepted limitations** rather
than open review questions. Four findings are carried into **P.3 planning** — native selection ownership before event
interception, deferred-navigation event cancellation reconciled with the interaction contract, preparation accounting wording,
and the refusal to claim constant total navigation complexity — and are recorded in
`milestones/WE-M1.4-P.2c-R1-Acceptance.md` and `WE-M1.4-P.2c-R1-Completion.md` §15. **P.3, P.4, WE-M1.5 and WE-M1.6 remain
unauthorized for implementation.**
## 17. WE-M1.4-P.3 implementation evidence (2026-12-18)

`milestones/WE-M1.4-P.3-Directive.md` authorized the P.3 implementation at baseline **`822c8c0d6b61d3673f4a89a3cdda7055ee90a383`**
(baseline CI run 107, `49086291862`, success). The evidence this plan requires of P.3 is recorded below. The full narrative,
including the changed inherited assertions and the manual usability instructions, is in `WE-M1.4-P.3-Completion.md`.

### 17.1 Inherited baseline preserved

| Inherited suite | Baseline | P.3 |
|---|---|---|
| TypeScript unit tests | 2,605 across 109 files | **2,606 across 109 files** — one test added (unsupported navigation cancellation inside the owned editing context), none removed |
| .NET tests | 130 | **130** |
| Pinned upstream fixtures | 53 | **53** — 19 accept, 34 refuse, every one matching its recorded upstream SHA-256 |
| Engine Playwright tests | 4 | **4** |
| Live Blazor integration tests | 9 | **9** |
| Playground browser tests | 70 | **103** — the 33 required §10.2 scenarios added, all 70 inherited cases still running |

### 17.2 Local verification, all green on the implementation tree

| Command | Result |
|---|---|
| `npm run typecheck` | clean, including the `e2e/` specs |
| `npm run test:unit` | 109 files / 2,606 tests passed (22.5 s) |
| `npm run fixtures:verify` | 53 fixtures, provenance verified |
| `npx playwright test --config playwright.config.ts` | 4 passed (3.4 s) |
| `npm run test:blazor` | 9 passed (8.2 s) |
| `npm run test:playground` | **103 passed (2.4 m)** |
| `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` | 130 passed, 0 failed (26 s) |
| `npm run test:production-isolation` | Playground, browser layer and verification harness absent from the default publication; `/playground`, `/engine-interop` and all three development assets 404; `/js/engine/index.mjs` 200 |

### 17.3 Artifact and runtime identity

| Asset | Bytes | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389,556** | **`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`** — byte-identical to the accepted identity the directive requires |
| `wwwroot/js/browser/index.mjs` | 154,533 | `2e7b6de4949e5e4e5cce91524004170f5d3a2473e0f84fe9631826dd69cf861a` |
| `wwwroot/js/playground/index.mjs` | 46,935 | `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404` |
| `wwwroot/js/engine-interop/verification.mjs` | 14,568 | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

The engine asset is unchanged in the working tree, in the served development app (`/js/engine/index.mjs` measured 389,556 bytes
live) and in the default-production publication the isolation tool publishes. Shared browser-module runtime identity is
verified by the inherited Playground cases that read `registeredRootCount()` through a second import of the same resolved
URL: the host, the browser layer and the Playground hold **one** engine module instance, and a second import of a *different*
URL produces a separate registry — which is why the host resolves one fingerprinted URL rather than a specifier.

### 17.4 §10.2 scenario coverage

All 33 required scenarios are implemented as real-browser Playwright cases in `e2e/playground/editing.spec.ts`, driving the
served Playground with `page.mouse` clicks, `page.keyboard` keystrokes and real toolbar `mousedown` presses. Where a browser
state cannot reliably be produced by ordinary interaction — clipboard payloads with specific MIME combinations, composition
flags, non-cancelable `input`, native undo/redo — a synthetic event supplements the coverage, as the directive permits. Every
applied scenario asserts independently authored expected canonical content, marks, block identities, snapshot-generation
change and post-transaction selection; every refused scenario asserts the canonical content is unchanged.

Scenarios 21–26 exercise the clipboard without depending on the OS clipboard, which headless Chromium does not reliably
expose: a listener registered after the layer's own reads what the layer wrote, and synthetic `ClipboardEvent`s carry
`DataTransfer` payloads. `page.keyboard.press('Control+c')` and `Control+x` do fire real `copy` and `cut` events in headless
Chromium and are used where they work.

### 17.5 Performance observations (printed, never asserted)

No machine-dependent timing assertion exists in the suite. The figures below are the representative elapsed observations the
completion record quotes, printed by the suite from the layer's own `TransactionTiming` record. They measure **synchronous
processing inside the layer**; they do not include browser paint and they do not guarantee an interactive frame rate.

| Workflow | dispatch | transaction | mapping | projection | restoration | total |
|---|---:|---:|---:|---:|---:|---:|
| Type into a short paragraph | 20 | 14 | 2 | 1 | 3 | 20 |
| Repeated deletion in a short paragraph | 5 | 3 | 0 | 1 | 1 | 5 |
| Paragraph split | 9 | 6 | 1 | 0 | 2 | 12 |
| Paragraph merge | 17 | 12 | 2 | 1 | 2 | 17 |
| Format a selected range (bold apply) | 18 | 13 | 2 | 1 | 2 | 19 |
| Type into a 5,000-unit paragraph | 9 | 5 | 1 | 1 | 2 | 9 |
| Edit a 20,000-unit paragraph | 20 | 10 | 6 | 0 | 4 | 21 |

One millisecond is the clock's resolution, so a `0` means "not separately measurable at that resolution", not "free". The
 5,000-unit and 20,000-unit rows show that full re-projection of an accepted result stays inside a single millisecond at those
 sizes on this machine, which is why no incremental rendering architecture was introduced; if a larger document makes full
 re-projection a practical usability limitation, it is to be documented for P.4 rather than designed around here.

 **How the columns relate (F-P3-10).** The six figures are not six independent measurements. `dispatch` is a *derived sum*:
 the session computes it as `transaction + mapping + projection + restoration`, so the dispatch column is exactly the other
 four added together and never a fifth reading. `total` is the only independent figure — a wall-clock delta taken from the
 moment `transact` is entered to the moment it returns a value. It follows that `total − dispatch` is the unmeasured remainder
 of the call: the dispatcher's own validation, outcome and diagnostic construction, and the clock's resolution. A row where
 `total` equals `dispatch` means that remainder was below one millisecond, not that it is zero. Every figure is a single
 sample on a single machine, printed once per scenario; no percentile, no median, no minimum, no cross-run aggregate and no
 frame-rate or interactivity claim is made from them, and none is asserted by the suite.

### 17.6 Resource and retained-state accounting

All accepted projection, import, conversion, diagnostic and interop allowances are preserved and none was raised. Canonical
transaction budgets are the engine's own. Toolbar selection-content inspection is bounded by `maxProjectedNodes`, the
applicable allowance — `PresentationAllowances` carries no selection-content allowance of its own and inventing one would be
an unauthorized budget — and an inspection that cannot complete reports `unavailable` rather than an inaccurate formatting
state. Work is reserved before allocation or enumeration. The layer retains no complete transaction results, mappings,
obsolete snapshots, DOM references or selection histories after their authorized use: the session keeps the current snapshot,
the current projection generation, one bounded intent slot, one bounded command target and bounded counters. Inspector and
diagnostic output is fitted to the response budget.

### 17.7 Gaps this plan required of P.3, closed

| Requirement | Evidence |
|---|---|
| Actual browser typing modifies canonical content | scenarios 1–4, 31 |
| Deletion and replacement through canonical transactions | scenarios 3–6, 22, 24 |
| Supported paragraph split and merge | scenarios 7–10 |
| Required basic formatting visibly functional | scenarios 11–18, with measured colour and highlight classes |
| Real toolbar interaction preserves the command target | scenarios 11–17 via `mousedown`, 19–20 for state and refusal |
| Plain-text clipboard workflows | scenarios 21–25 |
| Unsupported inputs fail safely | scenarios 26–28 |
| Edited DJSON exports and re-imports | scenario 32 |
| P.2 selection and navigation intact | all 70 inherited Playground cases, including the 20 in `selection.spec.ts` |
| Canonical engine identity unchanged | §17.3 |
| Development tooling isolated | §17.2 production-isolation row |

### 17.8 Correction delivery (F-P3-07, F-P3-08, F-P3-10)

Two corrections were made to the browser layer after the §17 evidence above was produced. Both bring the implementation back
in line with the already-accepted contract §22.6; neither changes any contract.

| Correction | What the contract required | What changed |
|---|---|---|
| F-P3-07 — stale formatting command targets | The command target is released after completion, **cancellation**, unrelated document replacement or disposal | `FormattingController.refuse` releases the retained target before it reports, so a refused formatting command cannot leave a target alive for a later command at the same generation pair to consume |
| F-P3-08 — central transaction validation | The dispatcher retains the collapsed-selection formatting refusal as a backstop, independently of whether the control disabled itself | `EditorSession.transact` refuses a `setMarks`/`clearMarks` command over a collapsed owned selection before the engine is reached. The backstop is command-scoped: a collapsed selection is the ordinary state for a caret insertion, so a text command at the same selection still dispatches |
| F-P3-10 — timing documentation | The printed figures must be interpretable | §17.5 now states that `dispatch` is the derived sum of the four stage columns and `total` is the independent wall-clock envelope |

| Measure | Before | After |
|---|---|---|
| TypeScript unit tests | 2,606 across 109 files | **2,616 across 110 files**, all passing (+10: new `browser/tests/formatting.test.ts`, plus four cases in `browser/tests/session.test.ts`), none removed |
| Playground browser tests | 103 | **103**, unchanged, all passing against the corrected browser artifact |
| `npm run typecheck` | exit 0 | exit 0 |
| Canonical engine artifact | 389,556 bytes `ab2cf4e5…` | unchanged |
| Playground driver artifact | 46,935 bytes `757511bc…` | unchanged |
| Browser layer artifact | 154,533 bytes `2e7b6de4…` | **154,751 bytes `859abe478d67be9fed50e7b536e65d52774411fa1d22484b2067f2b44d55fbbe`** — the only artifact these corrections touch |

**Still open at this delivery.** Findings F-P3-06 (secondary event ownership) and F-P3-09 (payload-bearing formatting
semantics) are not implemented here: the architectural review directive that states their required behaviour is not present
in `Docs/v2/`, and neither correction can be authored faithfully against a requirement that has not been recorded. They are
listed as pending input, not as closed. **Superseded by §17.9:** the directive has since arrived, both findings are implemented there, and the counts in the table above are the pre-correction baseline rather than the final figures.

### 17.9 The final architectural correction delivery

The review then supplied a self-contained final directive (`Docs/v2/milestones/WE-M1.4-P.3-Review-Directive.md`, revision
1.1) which closes F-P3-01 through F-P3-05 and F-P3-10, accepts the corrections at `95ef68fe3ccff1373700226d0bd6e8cf029e8abc`,
and leaves exactly four findings outstanding: **F-P3-06** secondary event ownership, **F-P3-07** stale formatting command
targets, **F-P3-08** central transaction validation and **F-P3-09** payload-bearing formatting semantics. Each is implemented
against the directive’s own stated required behaviour, and each has its own disposition in
`WE-M1.4-P.3-Completion.md` §20.

| Finding | Required evidence | Produced | Result |
|---|---|---|---|
| F-P3-06 | Secondary event from an unrelated editable control; secondary event after focus leaves the editor; editor-targeted event with a straddling selection; legitimate duplicate after an accepted primary; unexpected editor-owned native mutation recovery; no duplicate canonical dispatch | 8 unit cases in `browser/tests/editing.test.ts` driving the real `EditingContext` seam, plus the inherited Playground tamper and foreign-node cases | 8 pass; the foreign and post-blur cases assert the shared intent slot is untouched and no recovery is initiated |
| F-P3-07 | Capture selection A, invalidate its command target, establish a different valid selection B, invoke the original request: typed refusal, no canonical transaction, neither selection modified, no stale target usable, a subsequent independent request operates normally | 4 unit cases in `browser/tests/formatting.test.ts` (three distinct target states; stale target refused while a different valid selection is current; unrelated selection change releases; document replacement releases) | 9 pass in that file, the 5 accepted §17.8 target-release cases included |
| F-P3-08 | Prove that a stale snapshot generation, a stale projection generation, an invalid canonical selection, an invalidated projection, disabled or suspended editing and an unauthorized command target cannot reach `applyTransaction()`, with an engine invocation counter; prove that valid caret insertion, deletion, paragraph editing and noncollapsed formatting still work | 11 unit cases in `browser/tests/session.test.ts`, 8 through a counting engine and 3 against a staged real projection | 11 pass; every rejection reports `status: ‘not-dispatched’` with `engineCalls === 0`, every accepted case `applied` with `engineCalls === 1` |
| F-P3-09 | Red then blue, yellow then green, hyperlink URL replacement, explicit removal of each payload mark, explicit removal of each payload mark, application to a mixed-format selection, unrelated marks and metadata preserved, visible rendering and exported canonical values, hyperlinks inert | 6 real-browser cases in `e2e/playground/editing.spec.ts` against the rebuilt artifact, each asserting both the projected marks and the exported canonical marks | 6 pass; the removal case proves the cleared runs carry no marks at all rather than a re-applied value |

**Method notes.** The F-P3-08 counter is a wrapper around the real engine’s `applyTransaction` that delegates unchanged and
only counts, so the evidence is that the canonical entry point was not reached rather than that some local flag was set. The
command-target cases stage a genuine projection through `mountPlaygroundHost` and `session.render()` before mutating the
staged coordinates, because the dispatcher’s attestation compares a command-target request against the live selection and a
projection-less session would short-circuit on `projectionStale` first. The F-P3-09 removal case uses three separate runs,
because the pinned contract protects a run that carries `color` and `highlight` simultaneously (`validation.markConflict`)
and refuses a command that would create that pair: stacking payload marks on one run is not a legal fixture.

**Measures at the resulting head.**

| Measure | Before | After |
|---|---|---|
| TypeScript unit tests | 2,616 across 110 files | **2,644 across 111 files**, all passing (+28: 9 formatting, 8 editing, 11 session), none removed |
| Playground browser tests | 103 | **109**, all passing (the 6 new F-P3-09 cases), none removed or weakened |
| .NET tests | 130 | **130**, unchanged |
| Engine browser tests | 4 | **4**, unchanged |
| Live Blazor integration tests | 9 | **9**, unchanged |
| Pinned upstream fixtures | 53 | **53**, unchanged |
| `npm run typecheck` | exit 0 | exit 0 |
| Canonical engine artifact | 389,556 bytes `ab2cf4e5…` | **unchanged** |
| Playground driver artifact | 46,935 bytes `757511bc…` | **unchanged** |
| Browser layer artifact | 154,751 bytes `859abe47…` | **160,290 bytes `fb9f1de9…`** — the only artifact these corrections touch |

The full chain was re-run at the resulting head rather than inherited: `npm run build`, `npm run build:browser`,
`npm run publish:playground`, `npm run fixtures:verify` (54 recorded files, 19 accept / 34 refuse), `npm run test:e2e` (4
passed), `npm run test:unit`, `npm run test:blazor` (9 passed, with the engine served by Blazor re-hashed identical to the
bundle built in the same run), `npm run test:playground` (109 passed) and `npm run test:production-isolation` (404 on
`/js/browser`, `/js/playground` and `/js/engine-interop/verification.mjs`, engine served 200). `dotnet test WebEditor.slnx
-p:WebEditorDevTooling=true` reports 130 passed.

**Authorization at §17.** WE-M1.4-P.3 is implemented and its required evidence is produced. It authorizes no further work:
**P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized**, and P.3 is submitted for architectural review and product-owner
usability verification rather than continued automatically.

### 17.10 The final review confirmation

The review then confirmed the repository head at **`6bb092e936fc5ea0f6fb098ca91ecd476a1604f9`** with Linux CI run **116
(`49387674519`)** independently confirmed successful, accepted **F-P3-06** and **F-P3-09**, and asked for source-level
confirmation of three properties before final architectural closure. The audit was read-only first; two properties were
genuine gaps and one was partial, so source corrections and focused regression coverage were required rather than a bare
disposition. Each property has its own disposition in `WE-M1.4-P.3-Completion.md` §21 and its own clause in
`milestones/WE-M1.4-P-InteractionContract.md` §24.

| Property | Audit result | Produced evidence | Result |
|---|---|---|---|
| F-P3-07 — an unrelated selection change or document replacement cannot turn an invalidated toolbar request into an ordinary uncaptured request that formats a different selection | Partially satisfied: the native selection-change path was already safe, the document-replacement path retired the target as `none` rather than `stale` | 1 unit case in `browser/tests/formatting.test.ts` (replacement, then a different selection, then the original request) and 1 real-browser case in `e2e/playground/editing.spec.ts` (replacement, then a different selection, then the original command) | Both pass: `ok: false`, `playground.selectionStale`, `commandsApplied: 0`, neither selection modified, and a subsequent independent request applies normally |
| F-P3-08 — an ordinary editing intent with no current native selection cannot reach `applyTransaction`; only the attested command-target path may operate without one | Genuine gap: the ownership test passed on a null current selection | 1 unit case in `browser/tests/session.test.ts` staging a real projection, setting the native selection to `null`, and dispatching a `delete` intent through a counting engine | Passes: `status: 'not-dispatched'`, `engineCalls === 0`, document unchanged, and the same request accepted once a caret the session owns is established |
| F-P3-08 — the central dispatcher checks current projection integrity, including pending unauthorized DOM mutations, before canonical transaction execution | Genuine gap: the dispatcher checked the projection generation and projected identity but never the projection's own verdict | 1 unit case in `browser/tests/session.test.ts` (page changes the projected text, request carries an already-canonical selection, counting engine) and 1 real-browser case in `e2e/playground/editing.spec.ts` (tamper the projection, route a formatting command through a retained target, then recover) | Both pass: `playground.projectionStale` with `engineCalls === 0` in the unit case; `ok: false` with `commandsApplied: 0` in the browser case, and the projection returns to its canonical text after recovery |

**Method notes.** The counting engine is the same wrapper §17.9 describes: it delegates to the real engine's `applyTransaction`
unchanged and only counts, so the evidence is that the canonical entry point was not reached. The projection-integrity unit
case must stage a real projection mounted in `document.body`, because the bridge refuses a root that is not on the page for a
different reason. In the browser, ordinary editing resolves coordinates through the bridge, which drains the observer records
and recovers first — so the inherited §17.9 tamper case proves the bridge's check, and the new case routes the request through
a retained command target, which needs no coordinate conversion and can therefore be refused only by the dispatcher. A real
toolbar press captures a fresh command target on `mousedown`, which is correct behaviour and would hide a retired target, so
the F-P3-07 browser case reaches the command through the command button instead.

**Measures at the resulting head.**

| Measure | Before | After |
|---|---|---|
| TypeScript unit tests | 2,644 across 111 files | **2,647 across 111 files**, all passing (+3: two session, one formatting), none removed or weakened |
| Playground browser tests | 109 | **111**, all passing (the 2 new cases above), none removed or weakened |
| .NET tests | 130 | **130**, unchanged |
| Engine browser tests | 4 | **4**, unchanged |
| Live Blazor integration tests | 9 | **9**, unchanged |
| Pinned upstream fixtures | 53 | **53**, unchanged |
| `npm run typecheck` | exit 0 | exit 0 |
| Canonical engine artifact | 389,556 bytes `ab2cf4e5…` | **unchanged** |
| Playground driver artifact | 46,935 bytes `757511bc…` | **unchanged** |
| Browser layer artifact | 160,290 bytes `fb9f1de9…` | **161,653 bytes `5aaef0b749839c9249df997afbda1cc174676131cae284020e072f224aee3c21`** — the only artifact these corrections touch |

The full chain was re-run at the resulting head rather than inherited: `npm run build`, `npm run build:browser`,
`npm run publish:playground`, `npm run fixtures:verify` (54 recorded files, 19 accept / 34 refuse), `npm run test:e2e` (4
passed), `npm run test:unit`, `npm run test:blazor` (9 passed, with the engine served by Blazor re-hashed identical to the
bundle built in the same run), `npm run test:playground` (111 passed, with every served module reported byte-identical to the
artifact on disk) and `npm run test:production-isolation` (404 on `/js/browser`, `/js/playground` and
`/js/engine-interop/verification.mjs`, engine served 200). `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` reports
130 passed. **Authorization is unchanged by §17.10:** P.3 remains submitted for architectural review and product-owner
usability verification, and **P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized.**

### 17.11 The ownership lifecycle closure

The review then baselined the closure directive at **`a3607f363e33acedec725147451161e0ff639239`**, whose Linux CI run **118
(`49417388343`)** was independently confirmed successful, and asked for two further properties to be established at source
level. Both were genuine gaps, so both required source corrections and focused regression coverage rather than a bare
disposition. Each has its own disposition in `WE-M1.4-P.3-Completion.md` §22 and its own clause in
`milestones/WE-M1.4-P-InteractionContract.md` §25; the directive itself is preserved verbatim at
`milestones/WE-M1.4-P.3-Ownership-Lifecycle-Directive.md`.

| Property | Audit result | Produced evidence | Result |
|---|---|---|---|
| F-P3-07 — toolbar-state inspection must not consume command-target invalidation evidence, repeated inspection must not authorize a stale request, and retained targets must be invalidated by unrelated selection changes including changes inside the same generation pair, while expected toolbar focus transitions must not | Genuine gap: `toolbarSummary()` resolved through the consuming `currentTarget()`, and revalidation compared only the generation pair and the snapshot identity behind the coordinates | 3 unit cases in `browser/tests/formatting.test.ts` (the inherited repeated-read case re-expressed, a same-generation unrelated selection change, and the expected focus transition) and 2 real-browser cases in `e2e/playground/editing.spec.ts` (replacement then selection B with three toolbar reads; same-document drag elsewhere) | All pass: every inspection reports `unavailable` with the invalidation in `detail` and leaves `targetRejections` at zero; the request that follows is refused `playground.selectionStale` with `commandsApplied: 0` and an unchanged export; the next independent request applies to the selection actually in force |
| F-P3-08 — a retained canonical selection cannot authorize a transaction after the native selection has been removed, moved outside the editor or replaced, before the corresponding `selectionchange` event is delivered | Genuine gap: `currentSelection()` is generation-qualified, not native-qualified, and nothing re-read the browser's selection at the dispatch boundary | 5 unit cases in `browser/tests/session.test.ts` driven through the counting engine: native selection removed, native selection moved to a node outside the editor, native selection re-dragged onto another run, a control that restores the native selection, and the attested command-target route with no native selection at all | Passes: the three invalid ordinary requests refuse `selectionStale` with `engineCalls === 0` and an unchanged snapshot identity; the restored-selection request dispatches exactly once; the command-target request still dispatches once with no native selection in force |

**Method notes.** The counting engine is the wrapper §17.9 and §17.10 describe, so the evidence is that the canonical entry
point was not reached. The native-proof cases must stage a real projection mounted in `document.body` and set a real native
selection, because the ownership gate and the bridge both refuse a projection that is not on the page for unrelated reasons.
The browser cases cannot wait between toolbar reads: the page publishes only its most recent envelope, so two identical
reports are indistinguishable and the harness's change-detection wait would never resolve — the presses are issued together
and the case inspects the report the last one produced, which is still sufficient because a consuming first read would have
made the report describe selection B instead. The F-P3-08 property is proven in the unit harness rather than in the served
page: a real browser delivers `selectionchange` before the next input event, so a Playground case cannot hold a native
selection change back from the session, and the only browser-reachable route without a native selection is the command-target
path the directive keeps exempt.

**Measures at the resulting head.**

| Measure | Before | After |
|---|---|---|
| TypeScript unit tests | 2,647 across 111 files | **2,653 across 111 files**, all passing (+6: four session, two formatting), none removed or weakened |
| Playground browser tests | 111 | **114**, all passing (the 3 new cases above), none removed or weakened |
| .NET tests | 130 | **130**, unchanged |
| Engine browser tests | 4 | **4**, unchanged |
| Live Blazor integration tests | 9 | **9**, unchanged |
| Pinned upstream fixtures | 53 | **53**, unchanged |
| `npm run typecheck` | exit 0 | exit 0 |
| Canonical engine artifact | 389,556 bytes `ab2cf4e5…` | **unchanged** |
| Playground driver artifact | 46,935 bytes `757511bc…` | **unchanged** — no Playground source changed |
| Browser layer artifact | 161,653 bytes `5aaef0b7…` | **164,036 bytes `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`** — the only artifact these corrections touch |

The full chain was re-run at the resulting head rather than inherited: `npm run build`, `npm run publish:playground`,
`npm run fixtures:verify` (54 recorded files, 19 accept / 34 refuse), `npm run test:e2e` (4 passed), `npm run test:unit`
(2 653 passed), `npm run test:blazor` (9 passed), `npm run test:playground` (114 passed, with every served module reported
byte-identical to the artifact on disk — engine `ab2cf4e5…`, browser `baeb99bd…`, playground `757511bc…`) and
`npm run test:production-isolation` (404 on `/playground`, `/engine-interop`, `/js/browser`, `/js/playground` and
`/js/engine-interop/verification.mjs`, engine served 200). `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` reports
130 passed. **Linux CI** is green on both pushed heads: run **119 (`49440325526`)** on the source head
**`f9ad12fc9897076d128511615621841f0722d575`** and run **120 (`49440612278`)** on the documentation head
**`0b7c904882eb332369df41ee3c3a68e7f784b839`**, both on `ubuntu-24.04` attempt 1, with the `engine` job's unit and browser
steps and the `host` job's .NET tests, **Playground browser integration tests** and
**Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green. **Authorization is unchanged by §17.11:**
P.3 remains submitted for final architectural closure and product-owner usability verification, and **P.4, WE-M1.5,
WE-M1.6 and M2 remain unauthorized.**

### 17.12 Acceptance — the §17.11 baseline becomes the accepted baseline

The owner accepted P.3 at repository head `9c349547c3b8ffa67baba07a5488a5a8edbba7d2` on Linux CI run **121
(`49442362391`)**, with the implementation closure at `f9ad12fc9897076d128511615621841f0722d575`. **No verification case is
added, removed or weakened** by the acceptance, and no measure is re-run: no artifact changed, so the §17.11 figures are
adopted as the **accepted baseline** — **2 653** unit tests across **111** files, **130** .NET tests, **53** pinned upstream
fixtures, **4** engine browser tests, **9** live Blazor integration tests, **114** Playground browser tests, Linux CI green,
shared runtime identity confirmed, default-production isolation confirmed, and the artifact identities engine
**389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`**, browser runtime
**164 036 bytes `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`** and Playground runtime
**46 935 bytes `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404`**.

Any later milestone must **inherit** these gates rather than re-derive them, and must **re-run** rather than inherit the
evidence wherever its own artifact changes. **Architectural acceptance is not product acceptance:** the owner's usability
verification of the Playground remains pending, and **P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized** until that verification
and the next implementation directive are issued. The §17.10 requirement that a future milestone define the interoperability of
simultaneous foreground colour and highlighting remains open and unmet.

## 18. WE-M1.4-P.4.1 Playground organization and editing UI evidence (2026-12-16)

**Baseline:** `b2da4b7f4ed5aecb3c473fd2a8f0ec2ff9edd12a`, whose Linux CI run **122 (`49459843098`)** is the inherited green
baseline. **Scope:** presentation and control organization only — the directive authorizes no new canonical editing capability,
no engine change, no DJSON change and no production v1 change.

### 18.1 The accepted §17.12 baseline is preserved, not re-derived

Every gate the §17.12 acceptance adopted is **re-run** rather than inherited, because this milestone changes Razor markup and
e2e specs — files that are part of the measured surface — and the plan's own rule is that a milestone re-runs wherever its own
artifact changes:

| Gate | Result at the P.4.1 head |
|---|---|
| TypeScript unit tests | **2 653 across 111 files**, exit 0 — unchanged |
| .NET tests | **130**, exit 0 — unchanged |
| Pinned upstream fixtures | **53** (19 accept, 34 refuse) with `PROVENANCE.json` hashes verified — unchanged |
| Engine browser tests | **4**, exit 0 — unchanged |
| Live Blazor integration tests | **9**, exit 0 — unchanged |
| Playground browser tests | **133** — the inherited **114** all green, **19** new cases added, **none removed or weakened** |
| Strict type check | `npm run typecheck` exit 0 |
| Default-production isolation | exit 0 — `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404 while `/js/engine/index.mjs` is served |
| Served artifact identity | engine, browser and Playground served bytes identical to the on-disk published artifacts |

### 18.2 Artifact identity — nothing in the canonical or shared layer moved

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| `wwwroot/js/browser/index.mjs` | **164 036** | `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5` |
| `wwwroot/js/playground/index.mjs` | **46 935** | `757511bc0fc196d9abf5069926357e6639003964826f2cc0b5ef4a1c2f956404` |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` |

All four are **byte-identical to the §17.12 accepted baseline**. The engine identity is the value the directive requires
(**389 556 bytes**, `ab2cf4e5…57c2d`), and shared browser-module runtime identity and default-production isolation are
re-confirmed rather than asserted from history. This is the expected result: the milestone touched only Razor presentation
markup and e2e specs, and the Playground module's published bytes are produced from the browser layer's unchanged exports.

### 18.3 New verification cases (`e2e/playground/layout.spec.ts`, 19)

The directive requires focused regression coverage for projection containment, toolbar interaction, developer-panel isolation,
responsive layout and any confirmed placement or focus defect. Each case is listed against the property it proves:

| Property | Cases |
|---|---|
| **Projection containment** | the editing surface contains the projected document box; the canonical-JSON textarea is **not** inside the editing surface; the developer panel is **not** inside the editing surface; a caret placed by a real click lands inside the surface; an empty paragraph remains clickable inside the surface |
| **Region order and compactness** | the six regions appear in the directive's order; the header is compact and carries the development-only indicator; the status bar is one line |
| **Toolbar interaction** | every formatting control carries an accessible name and a tooltip; the disabled future controls carry **no** `data-command`; a real mouse press of a formatting control preserves the in-editor selection; the state chips are refreshed only from the browser layer's report and read `unavailable` at a caret even with a formatted run on screen, proving the readout is **not** DOM-derived |
| **Developer-panel isolation** | the panel is closed by default; opening it does not move the caret or change the document; pressing a developer control leaves the canonical document text unchanged; closing it restores the pre-open document and selection state |
| **Responsive layout** | at 1440, 1100 and 720 px the editing surface remains inside the page, remains wider than tall, and the document box stays inside the surface box |
| **Confirmed placement defect** | the editing surface is a real painted region with a distinct background, padding and a minimum height, and the projected document box sits inside it — the exact symptom the product owner reported |

### 18.4 Mechanical adjustments to inherited cases — no assertion weakened

Twenty-nine inherited Playground cases pressed controls that are now inside the closed-by-default developer panel. They are
corrected by opening the panel first through a shared `openDeveloperTools(page)` helper in each affected `beforeEach`, which
preserves the original `fill()`/`click()` interaction and the original assertion. One case asserted a hard-coded
`http://localhost:5190/` origin prefix; it now derives the origin from `PAGE_URL`, which is **strictly stronger** — it asserts
the resource URL belongs to whatever origin actually served the page rather than to a literal. No behavioural assertion was
removed, relaxed or replaced with a weaker one.

### 18.5 Placement investigation disposition

The reported "document content appears in an unexpected location" symptom is **closed as a presentation defect**, not deferred
and not masked. At the baseline head, `.we-playground-stage` has **no CSS rule anywhere in the repository** — not in the page's
own `<style>` block, not in `wwwroot/app.css`, not in `wwwroot/css/editor.css` — so the projection host painted no box and
measured **x282 y336 w1134 h137**, identical to the projected `div.we-flow` box, while the canonical-JSON textarea
(`#we-playground-open`, **x470 y699 w181 h150**) was the only visually boxed element on the page. Projection attachment,
focus behaviour and layout widening were each measured and **ruled out**; **no genuine browser interaction defect was found**, and
no CSS was added to mask a caret or focus problem. After the change the stage measures **x297 y334 w1104 h340** with the flow
inset at **x324 y357 w1050**. **TD-68 is re-measured but neither reopened nor credited to P.4.1**: the empty-paragraph caret
affordance measures **8 × 19 px** and is hit-testable at **both** the baseline and the P.4.1 layout, and was resolved by
**WE-M1.4-P.2c-R1 R1-06**.

### 18.6 Governance

**WE-M1.4-P.4.1 is delivered, locally verified and Linux CI green on both delivered heads:** run **123 (`49522352020`)** on
the implementation head **`dd56b44e35a8e7ce18357d6a89d49d8da8e644be`** and run **124 (`49524774090`)** on the documentation
head **`f4a017a8a1eb25692ca01628598be72d55465376`** — both `ubuntu-24.04` attempt 1 with conclusion **success**, the first
completed 2026-12-15T10:55:25Z and the second **11:09:13Z**, with the `host` job's **Playground browser integration tests**
and **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green. Because that step invokes the documented
`npm run test:playground` runner unchanged, the local port-5191 workaround in §18.4's harness note did not change what CI
verified. The §17.12 accepted baseline remains the baseline this milestone inherits; the Playground browser figure a later P
milestone must inherit becomes **133**. **Product-owner usability verification remains pending**, and **WE-M1.4-P.4.2, WE-M1.4-P.4.3, WE-M1.5, WE-M1.6 and M2 remain unauthorized**; the §17.10 colour-plus-highlight interoperability requirement remains open and unmet.

## 19. WE-M1.4-P.4.1-R1 document management and UI refinement evidence

**Baseline:** the §17.12 accepted baseline remains inherited, and the refinement's own named baseline is **`116dc81a9cc544874dab681f027deef4a9b7c47f`**, confirmed green by Linux CI run **126 (`49528700417`)**. **Scope:** presentation and document management only — the accepted P.3 architecture, the P.4.1 six-region layout and every interaction contract are unchanged.

### 19.1 Suites re-produced at the R1 head

| Gate | Result |
|---|---|
| TypeScript unit | **2 653 passed across 111 files**, 0 failures — unchanged |
| .NET tests | **130**, exit 0 — unchanged |
| Pinned upstream fixtures | **53** (19 accept, 34 refuse) with `PROVENANCE.json` hashes verified — unchanged |
| Engine browser tests | **4**, exit 0 — unchanged |
| Live Blazor integration tests | **9**, exit 0 — unchanged |
| Playground browser tests | **143** — the inherited **133** all green, **10** new cases added, **none removed or weakened** |
| Strict type check | `npm run typecheck` exit 0 |
| Default-production isolation | exit 0 — `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404 while `/js/engine/index.mjs` is served |
| Served artifact identity | engine, browser and Playground served bytes identical to the on-disk published artifacts |

The figure a later P milestone must inherit becomes **143**.

### 19.2 Artifact identity — one authorized change

| Artifact | Bytes | SHA-256 | Change |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, exactly the identity the directive requires |
| `wwwroot/js/browser/index.mjs` | **164 036** | `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5` | **unchanged** — the shared browser editing layer needed no correction |
| `wwwroot/js/playground/index.mjs` | **47 453** | `ddfd5a6915e603514c318239298dc972dac067140cc5769efaa5847adaf500b1` | **changed** from **46 935** / `757511bc…56404` (**+518 bytes**) |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

The single change is confined to the **Playground-specific runtime**, which directive §7 authorizes for document management: the picker selection read from the control in `openFile`, the new `releaseFileControl()`, the selector read in `openSample`, `setEditing(true)` at the end of `PlaygroundHost.attach()`, and the `sample` command case. The engine and shared browser layer being byte-identical is the **proof** that no canonical or browser-layer behaviour moved, rather than a claim. Shared browser-module runtime identity (the Playground artifact imports the browser layer exactly once and carries no browser-layer payload) and default-production isolation were **re-verified on the served page**, not inherited.

### 19.3 New verification cases (10)

| Property | Cases |
|---|---|
| **Default editing state** (`editing.spec.ts`, 6) | the Playground attaches as a controlled editing host **without an Edit on press**; ordinary typing works without pressing Edit on; the developer controls disable and re-enable editing around an unchanged document; a read-only Playground still refuses every mutation; opening a file through the picker retires the command target it captured; document replacement respects the explicitly selected editing mode |
| **Document opening workflow** (`playground.spec.ts`, 4) | a real click on the document toolbar's **Open** control produces a native `filechooser` event and the toolbar holds no second Open button; choosing the same file again opens it again and leaves the control holding no selection; pasted DJSON still opens through the named developer-panel action; every sample document is reachable through the sample selector |
| **Isolation** | the §18 containment case is extended with `fileInDevTools: false` and `fileInDocToolbar: true`, so the picker control is proved to sit in the document toolbar and never inside the developer panel or the projection |

The document-opening workflow is verified in **real Chromium** using Playwright's `filechooser` interception against the served page — not through a simulated interop call — which is what proves the picker is invoked inside browser-local user activation.

### 19.4 Mechanical adjustments to inherited cases — no assertion weakened

| Adjustment | Effect |
|---|---|
| Read-only initial state | three inherited cases asserted behaviour that requires a **read-only** Playground and inherited it from the old default. Each now establishes that state explicitly through a `disableEditing(page)` helper that presses **Edit off** inside the developer panel, then runs the **original** assertions unchanged |
| Sample loading | 45 call sites switched from the removed per-sample buttons to a `loadSample(page, name)` helper that chooses through the dropdown; the interaction is still a real control selection and the assertions are unchanged |
| Superseded cases | two P.4.1 cases written for the old button-plus-textarea flow are replaced by picker-as-control cases carrying the same guarantees (cancel preserves the document, invalid and oversized files are refused without replacement). **No behavioural guarantee was dropped** |
| One expected value corrected | the read-only refusal case asserted the wrong sample text; it now asserts the sample's actual text, which makes the case **strictly more accurate** |

### 19.5 Document-opening disposition (F-P41-01)

**Closed.** The old flow required the user to press a button, then locate a textarea, then paste — and its button-driven picker lost browser user activation across the server round trip. The correction makes the **Open control itself the browser's own `<input type="file">`**, so the click *is* the user activation and no round trip can consume it; the Playground browser layer reads the chosen file from the control, so **no file contents and no document ever travel through C# interop**. Cancel fires no `change` and therefore runs nothing, leaving the document and session state untouched; invalid and oversized files are refused through the unchanged size, lifecycle, candidate-preparation, validation and atomic-replacement path; and the selection is spent after every attempt so choosing the same file again works. Raw JSON import remains available inside the developer panel behind the explicitly named **Open pasted DJSON** action.

### 19.6 Governance

**WE-M1.4-P.4.1-R1 is delivered, locally verified and Linux CI green on the delivery head `bccd8163ed712ebc1b230685125e2912c39f3f7f` at run 127 (`49654652171`)** — `ubuntu-24.04` attempt 1, started 2026-12-15T21:42:50Z, completed **21:50:20Z** with conclusion **success**, the `host` job's **Playground browser integration tests** (21:46:55 → 21:50:15) and **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green — while the baseline head `116dc81a9cc544874dab681f027deef4a9b7c47f` is confirmed green by run **126 (`49528700417`)**. Because that step invokes the documented `npm run test:playground` runner unchanged, the local alternate-output and port-5191 deviations recorded in `WE-M1.4-P.4.1-R1-Completion.md` §16 did not change what CI verified. The §17.12 accepted baseline remains the baseline this refinement inherits, and the Playground browser figure a later P milestone must inherit is **143** at the R1 head — **superseded to 144 by §19.7, which records the closure**. **Product-owner usability verification remains pending.** Product-owner observations **1** (Korean input), **3** (up/down caret movement) and **4** (highlight over character colour) are **recorded and deferred** to the product-owner-approved **P.4.2b**, **P.4.2a** and the **DJSON formatting interoperability** workstream respectively; **P.4.2a, P.4.2b, DJSON formatting interoperability, P.4.3, WE-M1.5, WE-M1.6 and M2 remain unauthorized**, and the §17.10 colour-plus-highlight interoperability requirement remains open and unmet.

### 19.7 Closure evidence (F-P41R1-01, F-P41R1-02)

**Closure baseline:** **`c5483d9d4950707110600b8e590d8925bf8b778e`**, confirmed green by Linux CI run **129 (`49662009296`)**. **Scope:** the two Playground-runtime defects the closure instruction names; the §17.12 accepted baseline, the accepted P.3 architecture, the P.4.1 six-region layout and every interaction contract remain unchanged, and no new milestone, canonical capability, architectural redesign or production integration is authorized.

| Gate | Result |
|---|---|
| TypeScript unit | **2 657 passed across 111 files**, 0 failures — the inherited **2 653** plus **4** closure cases |
| .NET tests | **130**, exit 0 — unchanged |
| Pinned upstream fixtures | **53** (19 accept, 34 refuse) with `PROVENANCE.json` hashes verified — unchanged |
| Engine browser tests | **4**, exit 0 — unchanged |
| Live Blazor integration tests | **9**, exit 0 — unchanged |
| Playground browser tests | **144** — the inherited **143** all green, **1** closure case added, **none removed or weakened** |
| Strict type check | `npm run typecheck` exit 0 |
| Default-production isolation | exit 0 — `/playground`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP 404 while `/js/engine/index.mjs` is served |
| Served artifact identity | engine, browser and Playground served bytes identical to the on-disk published artifacts |

| Artifact | Bytes | SHA-256 | Change |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, byte-for-byte as the closure requires |
| `wwwroot/js/browser/index.mjs` | **164 036** | `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5` | **unchanged** — no browser-layer correction was necessary |
| `wwwroot/js/playground/index.mjs` | **47 699** | `095c0d5c6abf11806561c14910b435de19759c018990b471e478e282e98a2ce1` | **changed** from **47 453** / `ddfd5a69…500b1` (**+246 bytes**), confined to the two Playground-runtime corrections |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

**F-P41R1-01 — closed.** `openFile()` claims its import attempt before any await or early return, and `releaseFileControl(control, file, attempt)` returns early unless the attempt is current and clears the picker only while the control still holds that file. The closure instruction asks whether existing command serialization already prevents the sequence; it does not, and the source-level evidence is recorded rather than assumed: `PlaygroundPanel.RunAsync` serializes **commands** through `_commandGate`, while a picker **selection** is not a command — the browser writes the new `File` into the control and fires `change`, which the browser layer caches, while the older read is in flight and the newer command is still queued. Two deterministic unit cases reproduce the interleaving through the existing `slowFile` timing helper rather than wall-clock sleeps, and reverting `releaseFileControl` to its unconditional form fails both.

**F-P41R1-02 — closed.** The sample `<select>` publishes a neutral **`Choose sample...`** placeholder option with an empty value, and `releaseSampleSelect(control, chosen)` returns the dropdown to it after a completed attempt — qualified so an attempt that did not make that choice cannot retire it, and programmatic value setting fires no `change`, so the reset cannot re-enter the open command. The real-browser case in `e2e/playground/editing.spec.ts` chooses `flow-basic`, edits its contents with a real caret and real keystrokes, and chooses the same sample again **with no test-side clearing**, asserting the reopened document is byte-identical to the pristine sample; neutering `releaseSampleSelect` fails that case. All five built-in samples remain reachable, and the `loadSample` harness helper no longer clears the selector anywhere.

The figure a later P milestone must inherit becomes **144** Playground browser tests and **2 657** TypeScript unit tests. **The closure delivery head `5fb7e5ba2150506f64e4016d25bb45d2474b2bb9` is Linux CI green on run 130 (`49687022740`)** — `ubuntu-24.04` attempt 1, started 2026-12-16T00:49:26Z, completed **00:56:14Z** with conclusion **success**, the `host` job's **Playground browser integration tests** (00:52:35 → **00:56:06**) and **Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)** steps green, and the `engine` job's **Vitest unit tests** step (00:49:39 → 00:50:10) green — which is the head's own execution rather than the baseline's, and the step invokes the documented `npm run test:playground` runner unchanged.

---

## 20. WE-M1.4-P.4.2a keyboard and visual-line navigation evidence (2026-12-16)

The P.4.2a contract is §27 of `WE-M1.4-P-InteractionContract.md`, with its full normative form in `WE-M1.4-P.4.2a-NavigationContract.md`. This section records the evidence that gates it.

| Gate | Result |
|---|---|
| TypeScript unit tests | **2 718 passed** in **112 files** — the inherited **2 657 / 111** plus **60** cases in `browser/tests/navigation.test.ts` and **1** new Playground sample case |
| Strict type check | `npm run typecheck` exit 0 |
| .NET tests | **130 passed**, unchanged |
| Pinned upstream fixtures | **53 verified**, unchanged |
| Engine browser tests | **4 passed**, unchanged |
| Live Blazor integration tests | **9 passed**, unchanged |
| Playground browser tests | **185 passed** — the inherited **144** plus **41** navigation cases |
| Cross-browser navigation suite | **63 passed on Chromium and 63 passed on Firefox** (`playwright.playground.config.ts`, `-g "navigation"`) |
| Default-production isolation | exit 0, unchanged |
| Served artifact identity | engine, browser and Playground served bytes identical to the on-disk published artifacts |

| Artifact | Bytes | SHA-256 | Change |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **unchanged**, byte-for-byte as the directive requires |
| `wwwroot/js/browser/index.mjs` | **197 016** | `226b4fcd9bc93fb6b5fc4d030bc787730e7721706515bcd1f90109362b834f7a` | **changed** from **164 036** / `baeb99bd…dfa5` (**+32 980 bytes**) — the authorized shared-browser-layer navigation mechanism |
| `wwwroot/js/playground/index.mjs` | **51 673** | `3818a3d83a32562ffde36eafb9138b17a6dbb48289d40c9782d04c695cfb025a` | **changed** from **47 699** / `095c0d5c…2ce1` (**+3 974 bytes**) — navigation wiring, the bounded navigation event log and the verification sample |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

**Cross-browser coverage.** The navigation suite runs under both Playwright projects configured in `playwright.playground.config.ts`. Three behaviours were found to differ between engines and are handled in the implementation rather than in the tests: Firefox attributes a collapsed caret at a soft wrap to the line **above** the wrap while Chromium returns two client rectangles for the same caret; Firefox anchors a caret at the end of a text node on the parent block element, whose rectangle spans the whole block; and Firefox wraps the sample fixture at a different column from Chromium, so the real-browser cases identify lines by **document-order span keys** rather than by comparing raw offsets across blocks. The caret-line record is therefore stored **relative to the projected block's own client rectangle**, because keyboard navigation scrolls the document between keypresses and a viewport-relative record names the wrong line after a scroll. **No claim is made for Safari, for macOS or for any browser not executed.**

**Navigation coverage.** The directive's §14.2 scenario list (items 1–44) is covered by **41** real-browser cases in `e2e/playground/navigation.spec.ts`, which dispatch actual keyboard events and read the real native selection, plus **60** synthetic cases in `browser/tests/navigation.test.ts` for the deterministic lifecycle, resource and failure paths. Expected destinations come from fixtures with independently specified canonical coordinates and from document-order span keys, never from the implementation's own geometry.

**Independence evidence.** Every navigation case asserts that the canonical serialized bytes, the snapshot identity and generation, the projection identity and generation, the authored DOM content and the transaction invocation count are unchanged by navigation. The transaction count assertion is the load-bearing one: it fails immediately if navigation is routed through `applyTransaction`.

**Measured workload table (WP9).** The table below is emitted by the unit case in `browser/tests/navigation.test.ts` and is reproduced here as the recorded performance evidence. Timings are synchronous execution measured in the test host and are **not** correctness gates; the resource columns are.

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

The load-bearing readings are that a vertical move costs **two to four** geometry queries and **two** bridge conversions regardless of document length — the 20 000-character row is identical to the 137-character row in every resource column — and that a repeated vertical sequence drops to **two** geometry queries and **zero** bridge conversions from the second press onward, because the caret-line record and the generation-qualified line cache absorb the work. Word navigation performs **no** geometry query at all. No row approaches an allowance ceiling, and the resize row re-measures rather than scanning the document.

**Linux CI.** The first implementation head's run **133 (`49850545023`)** concluded **failure**: the `engine` job is green end to end and the `host` job is green through the .NET tests, but its Playground browser integration tests step reports **184 passed, 1 failed**, and Default-production isolation is consequently **skipped** rather than re-run. The failure is the CJK soft-wrap fixture guard in real-browser case 21 — 160 code points wrap onto at least three rendered lines on the Windows workstations but only two on the Linux runner, whose CJK font fallback fits roughly twice as many characters per line — and not a navigation behaviour. The fixture is lengthened to 384 code points, no product source, contract, allowance, bound or assertion changes, and the navigation suite is re-run green on both local browsers. The corrected head **`2b6de942f2c5dcc3ed3c140cabfa14065bb72476`** is green on **run 134 (`49863446507`)** — attempt 1, ubuntu-24.04, started 2026-12-16T17:46:56Z, completed 2026-12-16T17:56:14Z — with **Playground browser integration tests** (17:50:41 → 17:56:08) and **Default-production isolation** both green, so the isolation gate ran rather than being skipped. Step evidence is in `WE-M1.4-P.4.2a-Completion.md` §21, which also records **run 135 (`49870666720`)** green on the CI-evidence head `5244b251d00bf3aa123f07d16af824ecdce2c15e` (started 2026-12-16T18:21:07Z, completed 2026-12-16T18:29:24Z), so the repository head carries green CI.

The figure a later P milestone must inherit becomes **185** Playground browser tests, **2 718** TypeScript unit tests in **112** files, and a shared browser layer of **197 016** bytes.

## 21. WE-M1.4-P.4.2a-R1 Priority 1 — preferred horizontal caret position (2026-12-16)

**Baseline:** the P.4.2a delivery head `6bd6fb913c3f4c5ccaf5d3c5f56b4d49f9b45ed0`, green on Linux CI run **135 (`49870666720`)**.
**Directive:** WE-M1.4-P.4.2a-R1 revision 1.0, Priority 1, addressing architectural finding **F-P42a-02**.
**Evidence record:** `WE-M1.4-P.4.2a-R1-Priority1-Completion.md`.

### 21.1 Gate table

| Gate | Result |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 732 passed** across **112 files** (the inherited 2 718 plus 14 R1 cases in `browser/tests/navigation.test.ts`, which grows that file from 60 to 74 cases) |
| .NET tests | **130 passed**, 0 failed, run with `--no-build` (no C# changed; a host belonging to another session locks `WebEditor/bin`) |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, driven through `playwright.blazor.config.ts` with `BLAZOR_INTEROP_URL` pointed at the development host serving the freshly published artifacts |
| Playground browser suite, Chromium | **194 passed** (the inherited 185 plus 9 R1 cases) |
| Navigation suite, Chromium | **50 passed** |
| Navigation suite, Firefox | **50 passed** |
| Default-production isolation | exit **0**, re-run at this head: `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` HTTP **404**, `/js/engine/index.mjs` HTTP **200** |
| Served artifact identity | the bytes served by the development host match the on-disk published artifacts by SHA-256, checked before any browser work |

### 21.2 Artifact identities at this head

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **byte-identical**, as the directive requires |
| `wwwroot/js/browser/index.mjs` | **197 645** | `b2607755d370618ccd116283a57bc13b20c5521b6919c606eada9e1d839d1f89` — **+629 bytes** over P.4.2a's 197 016, from the two endpoint-comparison predicates and the two release points in the shared browser editing layer |
| `wwwroot/js/playground/index.mjs` | **51 936** | `7bc5cb942b2acfb94b617bb8475baf5102933dcd2d1b177c289055c728f4528c` — **+263 bytes**, the three `navigation-verification` sample paragraphs that make the defect reproducible by hand |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — **unchanged** |

### 21.3 What the new cases prove, and how independently

The 14 unit cases and 9 real-browser cases reproduce the product-owner report before the correction: the 8-step sequence over
three visual lines of 11, 9 and 15 characters fails at the baseline head in the unit model and in a real browser, and passes
after it. Mandatory scenario IDs **N-R1-01 … N-R1-14** are each named by a case, with **N-R1-12** (proportional fonts) covered
in the browser only, since the unit model is monospaced by construction.

Independence is structural, not asserted: the browser cases measure the rendered line structure **one character at a time**
with their own `Range` objects and take every expected caret from that measurement, never from the navigator's line
enumeration; the fixture's character width is measured and the pixel tolerances derived from it; and the fixture is guarded —
a case refuses to run unless the three lines really render at the intended widths. Every case still asserts the navigation-only
invariants: canonical serialized bytes, snapshot identity and generation, projection identity and generation, authored DOM
content and the **transaction invocation count**.

**Stated tolerance.** At an exact character boundary Chromium's hit test resolves the boundary on the left while the unit
model resolves it on the right, so the browser cases accept **±1 character** at a destination with the pixel tolerance derived
from the measured character width. The load-bearing shorter-line row — an aim of 10 characters against a 9-character line,
expected to land at offset 9 — is asserted exactly, and the defect itself is 4–5 characters wide.

### 21.4 Coverage limitation recorded, not absorbed

A **full** Playground browser suite on Firefox fails 13–15 cases in `editing.spec.ts`, `layout.spec.ts` and `playground.spec.ts`
(drag mismatches, `NetworkError when attempting to fetch resource`, Juggler internal errors, timeouts), with a different failure
set between runs. This is **proven pre-existing**: the working tree was stashed, the baseline artifact rebuilt — its digest
matched the recorded `226b4fcd…f7a` — and `editing.spec.ts` on Firefox failed with the **identical 11 cases** at the baseline
head `6bd6fb91…`. The navigation suite itself is green on Firefox at **50/50**. The **185** figure inherited from P.4.2a §13.1
is therefore the Chromium figure, and the **194** figure recorded here is the Chromium figure for the same reason. No assertion
was relaxed for these cases and no new debt item is opened; the limitation is recorded so a later milestone does not mistake it
for a regression introduced here.

### 21.5 Linux CI on the delivery head

**Run 137 (`49955933173`)** on the Priority 1 delivery head **`28707a2b6dd1c87036b23c8b1344029fb966dda1`** concluded
**success** — workflow **WE-M1 toolchain verification**, `master` push, attempt 1, `ubuntu-24.04`, started
2026-12-17T02:03:10Z, completed 2026-12-17T02:11:43Z. The `engine` job (02:03:13 → 02:04:41) is green end to end, including
the strict type check, upstream fixture provenance, **Vitest unit tests** (02:03:31 → 02:03:57), the Playwright smoke tests
and the live Blazor interop test. The `host` job (02:04:43 → 02:11:43) is green through **.NET tests** (02:05:32 → 02:05:55),
**Playground browser integration tests** (02:06:03 → **02:11:38**) and **Default-production isolation (WE-M1.4-P.1, WP1,
Q-P04, TD-67)** (→ **02:11:41**), which therefore ran rather than being skipped. The isolation step re-confirms the canonical
engine artifact on the runner: `the engine asset is published unchanged: 389556 bytes sha256
ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. The CI-evidence commit that added this section is
evidence-only and its own run is not transcribed, following the P.4.1, P.4.1-R1 and P.4.2a precedent.

The figure a later P milestone must inherit becomes **194** Playground browser tests, **2 732** TypeScript unit tests in **112**
files, and a shared browser layer of **197 645** bytes.

---

## 22. WE-M1.4-P.4.2a-R1 Priority 2 navigation architecture closure (2026-12-18)

**Directive:** `milestones/WE-M1.4-P.4.2a-R1-Priority2-Directive.md` (revision 1.0, authorized 2026-12-16).
**Baseline:** `0200a3f9c0ffde18e907ab641586db5b6f3c3247`, baseline CI run **140 (`49964455804`)**, successful.
**Completion record:** `WE-M1.4-P.4.2a-R1-Priority2-Completion.md`.

### 22.1 Verification executed at the delivery head

| Gate | Result |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 773 passed** across **112 files** (the inherited 2 732 plus **41** Priority 2 cases: 29 in `browser/tests/navigation.test.ts`, 11 in `browser/tests/selection.test.ts`, 1 in `browser/tests/limits.test.ts`) |
| Navigation unit file | **103 cases** (the inherited 74 plus 29) |
| .NET tests | **130 passed**, 0 failed, run with `--no-build` — the only installed .NET SDK, **11.0.101**, is newer than the project's `net10.0` target and fails inside the SDK's own generated intermediate files (see §22.4) |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, against a host the runner owns on isolated port **5198**, with the served engine asset and verification harness digest-verified before any browser work |
| Playground browser suite, Chromium | **202 cases: 201 passed, 1 failed** — the failure is the served-artifact fingerprint case `e2e/playground/playground.spec.ts:1821`, caused by the host being un-rebuildable in the delivery workspace (E-R2-04 below) and green on Linux CI, where the host is built from current source |
| Navigation suite, Chromium | **58 passed** |
| Navigation suite, Firefox | **58 passed** |
| Full Firefox Playground attempt | **188 passed, 14 failed** — see §22.3 |
| Served-artifact identity | the bytes served by the owned host are identical to the on-disk published artifacts by SHA-256, checked before any browser work |
| Default-production isolation | **not executable in the delivery workspace** — blocked by the SDK mismatch above, recorded rather than substituted (see §22.4) — but **executed and green on Linux CI run 142**, see §22.6 |
| Linux CI | **run 142 (`50228467738`) success** on the corrected head `cd5754a13f0fac0d9e671498b4c83d37600acaf6`, both jobs green — see §22.6 |

### 22.2 Artifact identities at this head

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — **byte-identical**, as directive §10 requires |
| `wwwroot/js/browser/index.mjs` | **209 553** | `621b6afc13e5d30a2af2403556d35713c84afcc860f129d0609148a99e1d82f9` — **+11 908 bytes** over the accepted 197 645, carrying all four Priority 2 corrections in the shared browser layer |
| `wwwroot/js/playground/index.mjs` | **52 115** | `07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a` — **+179 bytes**, the two new report fields `navigationLineGroupComparisons` and `navigationLineCacheMisses` |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` — **unchanged** |

### 22.3 Firefox coverage, restated for this head

The **complete navigation suite is green on Firefox** — measured as an **80-case** `--grep navigation` run in which **all 80 pass**, comprising the **58** `navigation.spec.ts` cases (44 inherited P.4.2a cases, 9 Priority 1 cases and 8 Priority 2 cases) plus the 22 inherited selection and foundation cases the grep also selects. The same subset is green on Chromium.

The **full** Firefox Playground suite is **188 passed / 14 failed**: the **identical 11** `editing.spec.ts` cases already recorded as inherited at the baseline head in §21.4 (lines 1072, 1121, 1418, 1527, 1631, 1646, 1665, 1692, 1863, 1900, 2002), **2** `layout.spec.ts` cases (lines 322 and 363) whose membership **changes between runs of the same tree**, which is the run-variance §21.4 already describes, and the **1** served-artifact fingerprint case from E-R2-04. **No navigation case fails on Firefox.** No assertion was weakened and no failing case was excluded, and the residual Firefox coverage limitation is recorded in `WE-TECHNICAL-DEBT.md` §37. **A green navigation subset is not a green full Firefox suite.**

### 22.4 Environment limitations at the delivery workspace

| ID | Limitation | Consequence |
|---|---|---|
| **E-R2-01** | The only installed .NET SDK is **11.0.101** while the host targets **`net10.0`**; the build fails with `CS0579 Duplicate … attribute` and `CS0101 … already contains a definition` inside the SDK's own generated intermediate files, and deleting the stale intermediate does not change the outcome. No 10.x SDK is installed. | `dotnet test` ran with `--no-build` against the pre-built 130-passing assembly; `dotnet publish` could not run, so **default-production isolation verification was not re-executed in the delivery workspace** — it **is** executed and green on Linux CI run 142, see §22.6 |
| **E-R2-02** | A development host belonging to another session holds `WebEditor/bin/Debug`. Per directive §8.3 it was **not** terminated. | Both browser verification runners were pointed at their own isolated ports (5197, 5198) and at the already-compiled assembly through the opt-in, reported `PLAYGROUND_HOST_ASSEMBLY` / `BLAZOR_HOST_ASSEMBLY` escape hatch |
| **E-R2-03** | No macOS, Linux-interactive or Safari environment was executed. | No claim is made for those platforms; Linux CI covers toolchain gates, not interactive browser behaviour |
| **E-R2-04** | The pre-compiled host's Razor markup emits **unhashed** asset URLs, because E-R2-01 and E-R2-02 prevent rebuilding it; ASP.NET reports `The static asset '/js/browser/index.mjs' was not found in the built time manifest`. | The served-artifact fingerprint case `e2e/playground/playground.spec.ts:1821` fails locally and is the only Chromium Playground failure at this head. It is a host-build artifact rather than a product defect — the case is green on Linux CI — and the served bytes are still proven identical to disk by SHA-256 before any browser work |

### 22.5 Verification-host ownership (TD-71)

Both browser verification runners now satisfy the directive §8.3 requirements: **explicit host ownership** (each spawns and
stops only its own process and confirms that shutdown), an **isolated verification port** where practical (**5197** and
**5198**, replacing the shared development port **5190**), a **port-ownership probe** that refuses to proceed against an
occupied port rather than borrowing or terminating it, **detection of a host that died during startup** reported as an exit
code rather than a timeout, and **served-artifact identity verification** by SHA-256 before any browser work. **No unrelated
user process is ever terminated.** The residual limitation — a run using the escape hatch verifies against a host compiled from
source it did not build, and the Razor markup and host binary are not digested — keeps **TD-71 open** with its wording narrowed
in `WE-TECHNICAL-DEBT.md` §37.

### 22.6 Linux CI evidence

| Run | Id | Head | Conclusion |
|---|---|---|---|
| 140 | `49964455804` | `0200a3f9c0ffde18e907ab641586db5b6f3c3247` | **success** — the inherited green signal the Priority 2 directive baselined on |
| 141 | `50224034893` | `a11a4e831972a1f045deb6b3ec9a79dac4d5f620` | **failure** — `engine` job step 12 "Live Blazor host browser interop test" (04:22:28 → 04:27:30); `host` job skipped |
| 142 | `50228467738` | `cd5754a13f0fac0d9e671498b4c83d37600acaf6` | **success** — `engine` job 13/13 steps, `host` job 15/15 steps, first attempt, 04:57:11 → 05:06:41 |
| 143 | `50240738653` | `74403029bc91caa25abe84de14d4f81855d324a2` | **success** — the head carrying the completion record and the reconciled contracts, first attempt, 06:32:01 → 06:41:32 |
| 144 | `50244305576` | `21a01fead220343ecd55dace9476c4ffca5d5696` | **success** — documentation and evidence head, first attempt, 06:58:55 → 07:08:10 |
| 145 | `50247069055` | `c41ba318ebc76a2e6da67a41655b15f61335d05b` | **success** — documentation and evidence head, first attempt, 07:18:48 → 07:28:23 |
| 146 | `50251225565` | `4bc6eec5165ffbb33d253a8ed0f2506ff79282fb` | **success** — documentation and evidence head, first attempt, 07:48:50 → 07:58:30 |

**Run 141 is this milestone's own verification-infrastructure failure, and it is owned rather than absorbed.** The runner set `ASPNETCORE_URLS` to its isolated port, but `dotnet run` applies `WebEditor/Properties/launchSettings.json` by default and that profile's `applicationUrl` is handed to the application as `ASPNETCORE_URLS`, so the host reported `Now listening on: http://localhost:5190` while the runner probed **5198** for the whole 300 s. The isolated port TD-71 introduced was therefore never bound; the inherited runs were green only because they used **5190**, the launch profile's own port. The correction passes **`--no-launch-profile`** in both runners, keeps `ASPNETCORE_ENVIRONMENT=Development` explicit because the suppressed profile would have set it, and retains the addresses the host reports listening on so an unexpected bind is named in the failure instead of being waited out. **No product source, allowance, bound or assertion changed by it.** The defect reached CI rather than the local runs because the local runs used the `*_HOST_ASSEMBLY` escape hatch, which bypasses `dotnet run` and therefore the launch profile — a limitation worth remembering when a verification change is only exercised through that hatch.

**Run 142, as observed.** `engine` job: strict type check, engine build, fixture provenance (**19 accept / 34 refuse**, conformance table **53 fixtures**), Vitest **112 files / 2 773 tests**, Chromium install, Playwright smoke **4 passed**, and the live Blazor interop test **9 passed (5.2 s)** against a host the runner owns on **5198** started as `dotnet run --project WebEditor/WebEditor.csproj --property:WebEditorDevTooling=true --no-launch-profile`, live after **21 s**, with the served engine asset digest-verified at **389 556** chars `ab2cf4e5…57c2d` and the served verification harness identical to that checkout's own copy. `host` job: restore, development-tooling build and publish; **.NET tests `Failed: 0, Passed: 130, Skipped: 0, Total: 130`** built from current source; **Playground browser integration tests 202 of 202 passed (6.1 m)** against a host owned on **5197** with all three served artifacts digest-identical to the artifacts that job published; and **Default-production isolation success** — the browser layer, Playground artifact and verification harness are neither published nor served, the published app in `Production` answers 404 for `/playground` and `/engine-interop`, and the engine asset is published unchanged at **389 556 bytes `ab2cf4e5…57c2d`**.

**What that supports.** Directive §9.4 item 12 is **executed and green**, so TD-67 is closed at this head on re-executed evidence rather than inheritance; the Chromium Playground suite is **202/202 green** on the runner, which confirms the single local failure (E-R2-04) is a host-build artifact of this workspace and not the delivered code; and the local `--no-build` limitation is compensated because the runner builds the .NET suite from current source. **Line endings:** the runner's LF checkout measures the verification harness at **14 202** chars / `a380dd9f…` where this workspace's CRLF working copy measures **14 568** / `d96ca5ed…` — the same content, and each run compares served bytes with its own checkout.

**Not transcribed:** the run belonging to the commit that adds this sentence. Runs 142 through 146 are all green on the first attempt, so directive §9.4 item 13 is satisfied at the delivered head; §22.8 extends the record to runs 147, 148 and 149 at the Priority 2 and final-correction heads.

### 22.7 The figure a later P milestone must inherit

**202** Playground browser tests, **2 780** TypeScript unit tests in **112** files, **108** navigation unit cases, **61** selection
unit cases, **58** navigation browser cases per engine, and a shared browser layer of **209 921** bytes — the figures at the
WE-M1.4-P.4.2a-R1 Priority 2 **final correction** head recorded in §22.8.

### 22.8 WE-M1.4-P.4.2a-R1 Priority 2 final correction (R1-FINAL) evidence

Three residual acceptance findings from the Project Lead's review were corrected inside corrections that had already landed: the
**boundary-direction** requirement for visual Home/End fallback candidates (F-P42a-01), the **performed-work** semantics of the
geometry counter (F-P42a-04), and **line-break character evidence** in native readback equivalence (F-P42a-05). No allowance
value changed, no existing assertion was weakened, and no canonical engine, DJSON or production v1 file was touched.

**Regression proof.** Seven new unit cases (5 in `browser/tests/navigation.test.ts`, 2 in `browser/tests/selection.test.ts`) were
run against the pre-correction sources with the two source files reverted: **7 failures** — the seven new cases plus the
inherited geometry-exhaustion case whose expected counter was itself the defect (`counted: 5` naming a query the host never
issued, corrected to **4**). With the corrections restored the same two files report **169 passed** (108 + 61).

| Gate | Result at the final-correction head |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 780 passed** across **112 files** (2 773 + 7) |
| Navigation unit file | **108 cases**; selection unit file **61 cases** |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| .NET tests | **130 passed**, 0 failed, run with `--no-build` — the compile blocker is now understood as stale generated intermediates (E-R2-01, corrected below), and the remaining blocker is the locked default output path (E-R2-02) |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, host owned on isolated port **5198**, served engine asset and verification harness digest-verified before any browser work |
| Playground browser suite, Chromium | **202 passed, 0 failed** — the served-artifact fingerprint case at `e2e/playground/playground.spec.ts:1821` is green locally now that the host is built from current source |
| Navigation suite, Chromium / Firefox | **58 passed** each; the 80-case `--grep navigation` subset is green on both engines |
| Full Firefox Playground attempt | **189 passed, 13 failed** — the identical inherited `editing.spec.ts` set of §21.4 plus the two run-varying `layout.spec.ts` cases; the fingerprint case no longer fails |
| Served-artifact identity | served bytes identical to the on-disk published artifacts by SHA-256, checked before any browser work |
| Default-production isolation | **executed and green in the delivery workspace** — `npm run test:production-isolation` publishes with the default tooling setting, confirms the browser layer, Playground artifact and verification harness are neither published nor served, confirms the published app in `Production` answers 404 for `/playground` and `/engine-interop` and 200 for `/js/engine/index.mjs`, and confirms the engine asset published unchanged at **389 556 bytes `ab2cf4e5…57c2d`** |

**Artifact identities at this head.** Engine **389 556** / `ab2cf4e5…57c2d` (**byte-identical**); browser layer **209 921** /
`a728c25339f9f3c62c9983d8a194ad1f70bf056ebda17701eb48658d5ed3a37b` (**+12 276** over the accepted 197 645, carrying all four
Priority 2 corrections plus the three final corrections); Playground **52 115** /
`07aee152633484f6cfdf5e75657b0fd4b84f969145cb08a8646c1ee8922daa1a` (**unchanged** at this revision); verification harness
**14 568** / `d96ca5ed…4d153` (**unchanged**).

**Two §22.4 statements are corrected by this round.** **E-R2-01** was not an SDK-version blocker: the SDK **11.0.101** builds
the `net10.0` target. The `CS0579` / `CS0101` failures came from **stale generated intermediate files** under
`WebEditor/obj/{Debug,Release}/net10.0` being globbed as compile inputs; moving them aside (they regenerate) makes
`dotnet build -p:WebEditorDevTooling=true -o WebEditor\bin\p2verify` and `dotnet publish … -o dist-production-isolation`
succeed with **0 errors**, which is what unlocked the isolation gate above. **E-R2-04** is **resolved**: the mechanism was the
stale prebuilt host's **precompressed asset cache** having no `.gz` entry for the current fingerprints, so a request carrying
`Accept-Encoding: gzip, deflate, br` was answered **200 with `Content-Length: 0` and no media type** and Chromium rejected the
dynamically imported module — every Playground case then timed out, while the same URL with `identity` returned the full artifact.
**E-R2-02 remains**: the user's own `WebEditor.exe` holds `WebEditor/bin/Debug/net10.0/WebEditor.exe`, so default-output builds and
`dotnet run` still fail at `MSB3027`, and the runners continue to use the reported `*_HOST_ASSEMBLY` escape hatch against an
assembly this workspace built from current source. **TD-71's residual is therefore narrowed but not closed**: the run still does
not build the host it verifies, and the Razor markup and host binary are still not digested.

**Linux CI at this head.** Run **147 (`50254335234`)** on the Priority 2 delivery head `dfcd50d06254d44f68ba76d96e48c7a2ae2e3426` is **success**. Run **148 (`50376949250`)** on the final-correction implementation head **`2215b3bce5c4547d8704a5634c480c8bf6b9adf4`** is **success on the first attempt**, both jobs green: the `engine` job (19:58:37 → 20:00:04) through strict type check, engine build, fixture provenance, Vitest **112 test files / 2 780 tests passed**, Playwright smoke **4 passed** and live Blazor interop **9 passed (5.9 s)** against a runner-owned host on **5198** with the served engine asset digest-verified at **389 556** chars `ab2cf4e5…57c2d`; the `host` job (20:00:09 → 20:08:04) through the **.NET tests built from current source**, the **Playground browser integration tests 202 passed (6.1 m)** against a runner-owned host on **5197**, and **Default-production isolation** with the engine asset published unchanged at **389 556 bytes `ab2cf4e5…57c2d`** and the published app answering 404 for `/playground` and `/engine-interop`. Directive §9.4 item 13 is therefore satisfied at the final-correction head. Run **149 (`50379910041`)** on the final-correction documentation head **`d5986e71c363a86cc294b7a066ad179d814a0cfd`**, which carries this section, is likewise **success on the first attempt** (20:16:31 → 20:26:28): the `engine` job `155429425196` through strict type check, engine build, fixture provenance, Vitest **112 test files / 2 780 tests passed**, Playwright smoke **4 passed** and live Blazor interop **9 passed**; the `host` job `155430388536` through the **.NET tests**, the **Playground browser integration tests** and **Default-production isolation**. The run belonging to the commit that records this evidence is not transcribed, following the precedent above.

### 22.9 WE-M1.4-P.4.2a-R1 readback equivalence closure evidence (F-P42a-05, final round)

**Closure baseline:** `0e4a6ae31a2753b96db729aeb1c0d35004a8b009`, green on Linux CI run **150 (`50382955836`)**. **Implementation head:** `803958d630e236c3dab6c0b6f638ddc088f610bf`, green on Linux CI run **151 (`50404193995`)**. Scope is F-P42a-05 alone: no canonical engine, DJSON specification, resource allowance or previously accepted navigation behaviour changed, and no new refusal code was introduced.

**What was corrected.** §22.8's **line-break character evidence** is an unsound proxy for visual-line equivalence: different adjacent characters do not establish that a line break exists, because two boundaries naming one canonical position arise both at a soft wrap (two visual lines, must be refused) and at a formatting-run boundary inside one line (a browser normalisation, must be accepted). The readback now decides the question from **rendered geometry**: `caretLineEquivalence()` in `browser/src/navigation.ts` measures one caret box per boundary through the existing `caretBox()` and applies the **same vertical-overlap test `lineBoxesOf()` uses to group a block's rects into lines**, under each caret's own affinity; `sameVisualCaret()` in `browser/src/selection.ts` consumes that decision at step 7 of the publication sequence. The probe charges through `chargeGeometry()` against the **existing** `maxNavigationGeometryQueries` allowance and costs **at most two geometry queries** regardless of paragraph length.

**Verdicts, as verified.** Same node and offset, or one identical pointed character, or no navigator in this layer → equivalent with **0** geometry queries. `same-line` → equivalent. `different-lines` → refused, with the reason naming the other side of a line break. A host reporting no caret box → `undecided`, equivalent, **1** query charged. Allowance closed → refused as `navigationBudgetExceeded` with `limit` = the allowance and `counted` = the work performed, never allowance + 1, and `publicationStage: 'restore-failed'`.

**Regression proof.** Four new cases in `browser/tests/selection.test.ts` (wrapped refusal, same-line formatting-run equivalence, no-caret-box host, exact-limit/beyond-limit allowance pair), and the §22.8 character-evidence case **rewritten** into the wrapped-paragraph fixture rather than deleted — its formatting-run fixture names a position the corrected policy must accept. With the superseded character rule temporarily reinstated, `tests/selection.test.ts` reports **4 failed | 60 passed (64)**: the two legitimate-caret cases report `expected false to be true` (a caret refused that must verify), and the wrapped and allowance cases fail their diagnostic assertions because no probe and no exhaustion classification exist. With the corrected sources restored the two files report **172 passed** (108 navigation + 64 selection), and the temporary edit was reverted before commit.

| Gate | Result at the closure head |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 783 passed** across **112 files** (2 780 + 3 net: four new cases, one rewritten) |
| Navigation / selection unit files | **108** and **64** cases |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse) |
| .NET tests | **130 passed**, run with `--no-build` (E-R2-02) |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, host owned on **5198**, engine asset **389 556 bytes `ab2cf4e5…57c2d`** and harness **14 568 bytes `d96ca5ed…4d153`** digest-verified before any browser work |
| Playground browser suite, Chromium | **202 passed, 0 failed** |
| Navigation suite, Chromium and Firefox | **80 passed** each (`--grep navigation`, comprising the 58 `navigation.spec.ts` cases plus 22 inherited selection and foundation cases) |
| Full Firefox Playground attempt | **189 passed, 13 failed** — the inherited §21.4 signature, **no navigation case failing**; a concurrent first attempt's three navigation failures were traced to shared `test-results/` cleanup and CPU contention, and are recorded as a TD-71 residual: browser suites in this repository must be run one at a time |
| Served-artifact identity | served bytes digest-identical to the on-disk artifacts before any browser work, on both runners |
| Default-production isolation | **executed and green** in the delivery workspace |

**Artifact identities at the closure head.** Engine **389 556** / `ab2cf4e5…57c2d` (**byte-identical**); browser layer **212 330** / `9d7bb56b56af1fb87cbe40e1077dff9b28131d876ba30cd9ea43c421456d8971` (**+14 685** over the accepted 197 645, **+2 409** over the §22.8 figure); Playground **52 115** / `07aee152…daa1a` and verification harness **14 568** / `d96ca5ed…4d153`, both **unchanged** by this round.

**Linux CI at the closure head.** Run **151 (`50404193995`)**, `WE-M1 toolchain verification` on `ubuntu-24.04`, **success on the first attempt** (22:44:30 → 22:54:36): `engine` job `155514053698` through strict type check, engine build, fixture provenance, Vitest unit tests, Chromium install, Playwright smoke tests and live Blazor interop; `host` job `155514951119` through the publish-and-engine-asset check, the **.NET tests**, the **Playground browser integration tests** (22:48:06 → 22:54:30) and **Default-production isolation**. Directive §9.4 item 13 is satisfied at the closure head; the run belonging to the commit that records this evidence is not transcribed, following the precedent above.

### 22.10 WE-M1.4-P.4.2a and WE-M1.4-P.4.2a-R1 formal acceptance

The Project Lead formally accepted **WE-M1.4-P.4.2a** and the whole **WE-M1.4-P.4.2a-R1** corrective delivery — Priority 1,
Priority 2, the Priority 2 final correction and the readback equivalence closure — on **2026-12-18** at acceptance head
**`51a8d064aa3973e963f5fd93b6e06badc06f2c9b`**, on that lead's confirmation of Linux CI run **152 (`50411384013`)**, which
concluded **success on the first attempt** on `ubuntu-24.04` (23:34:51 → 23:44:08; `engine` job `155538417134`, `host`
job `155539250698`, failure-diagnostics upload skipped because no test failed). All five findings **F-P42a-01 … F-P42a-05**
are closed and no further corrective milestone is required.

**Acceptance adds no case and re-produces no measure.** The acceptance instruction authorizes documentation reconciliation
only, so every figure in §§22–22.9 stands unchanged: **2 783** TypeScript unit tests across **112** files, **53** pinned
upstream fixtures, **130** .NET tests, **4** engine browser tests, **9** live Blazor integration tests, **194** inherited
Playground browser tests (**202** on Chromium once the 8 navigation cases added by Priority 2 are counted), navigation
subset **80 on Chromium and 80 on Firefox**, and the
full Firefox Playground attempt **189 passed / 13 failed** with all failures inherited and none navigation. The canonical
engine remains byte-identical at **389 556 bytes** `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`, and
the §9.4 execution environments remain as recorded: the **Firefox full-Playground suite is not green** and that limitation
stays disclosed rather than resolved. **Product-owner usability verification of the wider P.4.2a capability set is a
separate gate and is still pending** — architectural acceptance does not close it, and **P.4.2b**, the DJSON formatting
interoperability workstream, **P.4.3**, **WE-M1.5**, **WE-M1.6** and **M2** remain unauthorized.

## 23. WE-M1.4-P.4.2b IME and composition input (2026-12-18)

**Directive:** `milestones/WE-M1.4-P.4.2b-Directive.md` (revision 1.0, authorized for implementation).
**Baseline:** `9212353ea426c64042385f069d699b54839b62ca`, the WE-M1.4-P.4.2a / P.4.2a-R1 formal acceptance head of §22.10;
inherited CI baseline run **153 (`50420269514`)**.
**Contract:** `milestones/WE-M1.4-P.4.2b-CompositionContract.md` revision 1.0.
**Completion record:** `WE-M1.4-P.4.2b-Completion.md`.

### 23.1 Verification executed at the delivery head

| Gate | Result |
|---|---|
| Strict type check | `tsc --noEmit -p tsconfig.json` exit **0** |
| TypeScript unit tests | **2 807 passed** across **113 files** — the inherited 2 783 across 112 plus **24** cases in the new `browser/tests/composition.test.ts`. No inherited unit case was removed or weakened |
| Navigation / selection unit files | **108** and **64** cases, unchanged from §22.9 |
| .NET tests | **130 passed**, 0 failed, `dotnet test WebEditor.slnx -p:WebEditorDevTooling=true` **built from current source** — no `--no-build` was needed at this head |
| Pinned upstream fixtures | **53 verified** (19 accept, 34 refuse), provenance unchanged |
| Engine browser tests | **4 passed** |
| Live Blazor integration tests | **9 passed**, against a host the runner owns on an isolated port, with the served engine asset digest-verified before any browser work |
| Playground browser suite, Chromium | **204 passed, 0 failed** — the inherited 202 plus the **2** cases the §23.5 case-27 supersession adds |
| Composition cases, Chromium and Firefox | **3 passed** on each (`--grep composition`), with **identical expectations on both engines** |
| Navigation suite, Firefox | **80 passed** (`--grep navigation`) — the inherited §22.9 figure, reproduced unchanged |
| Full Firefox Playground attempt | **204 run: 193 passed, 11 failed** — see §23.3 |
| Served-artifact identity | the bytes served by the owned host are digest-identical to the on-disk published artifacts, checked before any browser work |
| Default-production isolation | **executed and green** — `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and `/js/engine-interop/verification.mjs` all **404** while `/js/engine/index.mjs` is **200**, and the engine asset is published unchanged at **389 556 bytes `ab2cf4e5…57c2d`** |

### 23.2 Artifact identities at this head

| Artifact | Bytes | SHA-256 | Change and justification |
|---|---:|---|---|
| `wwwroot/js/engine/index.mjs` | **389 556** | `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` | **byte-identical** to the acceptance head. This is the proof that directive §10's "no canonical engine changes" held, not an assertion that it did |
| `wwwroot/js/browser/index.mjs` | **225 108** | `0903b91dd8e0ee8f470cfe33b9c6ac431646755ccd0c82d494ab676a052e8604` | **changed** from 212 330 / `9d7bb56b…8971` (**+12 778 bytes**). Confined to the shared browser layer the directive authorizes: the composition state machine in `editing.ts`, the single-slot composition record in `session.ts`, the intent-table rows and supersession comment in `intents.ts`, the new allowance in `limits.ts`, the six new codes in `codes.ts` and the composition-context gate in `selection.ts` |
| `wwwroot/js/playground/index.mjs` | **52 536** | `f33b038d00af05d94e7b6b40380a6152379b17d48d8edd32b1bdfff308ed1881` | **changed** from 52 115 / `07aee152…daa1a` (**+421 bytes**). The eight bounded composition fields on the development report — scalars only, no text or node retention |
| `wwwroot/js/engine-interop/verification.mjs` | **14 568** | `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153` | **unchanged** |

### 23.3 Firefox coverage, restated for this head

The **complete navigation suite is green on Firefox**: the **80-case** `--grep navigation` run reproduces the §22.9 figure
exactly, all **80** pass, comprising the **58** `navigation.spec.ts` cases plus the 22 inherited selection and foundation
cases the grep also selects. **All three composition cases pass on Firefox with the same expectations as on Chromium**, which
is the cross-engine requirement directive §11 states for composition and navigation coverage.

The **full** Firefox Playground suite is **193 passed / 11 failed** out of 204. All **11** failures are the `editing.spec.ts`
cases already recorded as inherited in §21.4 and §22.3, identified by **test title** rather than line number because the
case-27 supersession shifts their lines by **+143**: the eight at lines 1072, 1121, 1418, 1527, 1631, 1646, 1665 and 1692,
plus the three formerly at 1863, 1900 and 2002, now at 2006, 2043 and 2145. **No navigation, selection or composition case
fails on Firefox.** The two run-varying `layout.spec.ts` cases counted in §22.3 did not reproduce in this run; at this head they are made deterministic by the **§23.8** correction, and the full Chromium suite is green in repeated runs. **A green navigation and
composition subset is not a green full Firefox suite**, and that residual limitation stays disclosed rather than resolved.

### 23.4 The 15 mandatory regression cases

Directive §9 items 1–15 and what decides each. Unit cases are in `browser/tests/composition.test.ts` (jsdom, deterministic,
synthetic events); browser cases are the three in `e2e/playground/editing.spec.ts` (real Chromium and real Firefox, real
contenteditable, real native selection API).

| # | Case | Decided by |
|---|---|---|
| 1 | Multiple updates followed by one committed insertion | unit "several updates followed by one committed insertion"; browser "a composition over a caret commits exactly one insertion", which asserts `compositionUpdates: 2` against `compositionCommits: 1` and `dispatched: 1` |
| 2 | Composition replacing selected text | unit "a composition replacing selected text uses `replaceSelection`, not `insertText`"; browser "a composition over a selection replaces it" |
| 3 | Cancellation with no document change | unit "cancelling a composition changes nothing"; the Escape half of the browser case above, which asserts the serialized bytes are unchanged |
| 4 | Empty cancellation over a noncollapsed selection | unit "an empty cancellation over a selection does not delete it" |
| 5 | Consecutive identical composed strings | unit "two consecutive identical composed strings both commit"; the browser case above runs two compositions and commits the second |
| 6 | Duplicate terminal and follow-on input events | units "a terminal input followed by compositionend commits once", "compositionend arriving before the terminal input still commits once", and the negative control "a plain insertion with the same text as the last commit is not suppressed" |
| 7 | Chromium and Firefox event-order variations | the two ordering units above, plus the three browser cases carrying **identical** expectations on both engines |
| 8 | IME-owned Backspace, Enter, Escape and arrow keys | units "candidate deletion and candidate confirmation stay with the browser", "arrow keys never reach this host, and the selection controller is already in a composition context", "Escape cancels, and the terminal event a browser sends afterwards is suppressed" |
| 9 | Stale snapshot and projection generations | unit "a generation that moved underneath the composition refuses the commit" |
| 10 | Foreign editor and foreign input events | units "a composition event naming a foreign control is left completely alone", "a composition cannot start while another session holds the record", "a composition whose caret sits outside this projection cannot start"; the foreign-node half of browser case 27 |
| 11 | Document replacement and session disposal during composition | units "a document replacement terminates the composition without recovering or committing", "session disposal mid-composition releases the record and commits nothing" |
| 12 | Non-cancelable composition-related input | unit "a non-cancelable terminal event is refused without pretending to cancel it" |
| 13 | Resource exhaustion without partial publication | unit "exhausting the retained-text allowance publishes nothing" |
| 14 | Transaction refusal and projection recovery | units "a refused transaction leaves the selection and the projection intact", "a projection that cannot be recovered suspends editing rather than committing" |
| 15 | Ordinary typing and navigation immediately after composition | unit "ordinary typing and navigation resume the moment the composition ends"; and the **80**-case navigation subset is green on both engines in the same run that executes the composition cases |

Two further cases harden the entry path rather than mapping to a directive item: "a composing event that arrives without
compositionstart opens the session late" and "a terminal event with no composition behind it at all is refused".

### 23.5 The superseded unsupported-composition assertions

Directive §9's closing paragraph requires explicitly superseding inherited tests whose required behaviour was refusal of
**all** valid composition, while preserving their original safety guarantees. There is exactly one such case, and the
reconciliation is a **1 → 3** split rather than a deletion:

| File | Change | Why the original safety guarantee is preserved, and preserved more strongly |
|---|---|---|
| `e2e/playground/editing.spec.ts` case 27 | the single "every composition event is refused" case becomes two: a **foreign-node** sequence staged outside the projection, and an **owned-target / outside-caret** sequence | the inherited case asserted that a synthetic composition triple was `preventDefault()`-ed and changed nothing. That posture is no longer the requirement, but every property it pinned is now asserted positively: a composition event naming a node this session does not own is left **completely alone** (all three events keep their browser default, and `compositionStarts`, `compositionCommits`, `compositionRefusals` and `dispatched` are all **0**); a composition whose caret this layer cannot own is refused at `compositionstart` with the typed code `playground.compositionOwnershipLost`, counted once in `compositionRefusals` and once in `ownershipRefusals`, with **no transaction dispatched**; and no composition path ever dispatches more than one canonical transaction |
| `e2e/playground/editing.spec.ts` case 27's event shape | the three synthetic events are no longer all marked cancelable | only `compositionstart` is cancelable in the Composition Events specification, and cancelling it ends the browser's own composition. The inherited shape asked the layer to cancel two events a real browser would never allow to be canceled, and its `compositionRefusals: 3` expectation was an artifact of that shape rather than a behaviour |

Four further inherited assertions moved as **structural facts about an inventory**, with no behavioural assertion removed:

| File | Change | Why |
|---|---|---|
| `browser/tests/bridge.test.ts` | the allowance inventory assertion moves **16 → 17** keys | `maxCompositionTextUnits` bounds a new resource class — the temporary text one composition session retains — and bounds nothing that was already bounded. No inherited allowance moved, and the bridge still enforces the same index and conversion gates it did when P.2b closed |
| `browser/tests/limits.test.ts` | the complete-key inventory gains `maxCompositionTextUnits` | the assertion is by equality over the whole list, which is exactly what catches a declared-but-unregistered gate |
| `browser/tests/selection.test.ts` | the interaction counter inventory moves **19 → 20** keys, and `compositionSuppressed` is asserted **0** on read-only interaction | the protected property — repeated interaction retains nothing but scalars — is unchanged; the new counter holds no text, node or event, and read-only interaction never composes |
| `browser/tests/editing.test.ts` | the `Rig` gains the four composition seams (`beginComposition`, `endComposition`, `compositionTextUnits`, `setCompositionContext`) | test scaffolding only; no inherited assertion in that file moved |

### 23.6 What the real-browser composition cases do and do not prove

The three served-browser cases dispatch **synthetic** `CompositionEvent`s and assert counters, canonical text, transaction
count and native selection. Directive §9 requires exactly this and simultaneously forbids reporting it as proof of
operating-system IME support. **It is not such a proof.** What the browser cases establish beyond the jsdom units is that
the layer behaves correctly **inside a real Chromium and a real Firefox**: the events reach the handlers on a real
contenteditable, the ownership boundary interacts with real node retirement as contract §4 describes, the native selection
API is the real one, and the expectations hold on both engines. **Native IME support is a product-owner gate**, verified by
the manual procedure in `WE-M1.4-P.4.2b-Completion.md` §16.

The behavioural difference the two paths expose is recorded in contract §5 and is worth inheriting deliberately. In a real
browser, a refusal that cancels the cancelable `compositionstart` **ends the browser's own composition**, so the later events
never arrive; and a commit that re-projects **retires the nodes** the follow-on events name, so the **ownership boundary**
declines them before the bounded terminal record is consulted. The browser cases therefore report `compositionEventsSuppressed:
0` and `compositionRefusals: 1` where jsdom reports larger numbers. Both paths satisfy the invariant that matters — **exactly
one commit** — and the e2e expectations pin the browser path rather than the synthetic one.

### 23.7 The figure a later P milestone must inherit

**204** Playground browser tests, **2 807** TypeScript unit tests in **113** files, **24** composition unit cases, **3**
composition browser cases per engine, **80** navigation subset cases per engine, **108** navigation and **64** selection unit
cases, and a shared browser layer of **225 108** bytes. The canonical engine remains **389 556 bytes**
`ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`. The full Firefox Playground attempt remains **193 passed
/ 11 failed** with every failure inherited.

### 23.8 Linux CI evidence, and the Playground command-envelope determinism correction

| Run | Head | Result |
|---|---|---|
| 153 (`50420269514`) | `9212353ea426c64042385f069d699b54839b62ca` | the directive's inherited CI baseline, **green** |
| 154 (`50457626106`) | `6baf3c3da293e422129d26af49d2be699c652859` | engine job **155689646142 success** — typecheck, engine build, fixture provenance, **2 807** unit tests, Chromium install, engine smoke and live Blazor interop all success; host job **155690116117 failure** at step 14 "Playground browser integration tests": **1 failed, 203 passed**, `e2e/playground/layout.spec.ts:363 › clicking a developer control cannot mutate the document`, `Error: the inspect control answered`, `Expected: not "export"`; step 15 default-production isolation **skipped** because the step before it failed |
| 155 (`50466460588`) | `093fa3533ade7886c3af645ea059e54820300c96` | **green** — engine job **155717607959 success** and host job **155718136630 success**, with step 14 "Playground browser integration tests" **success** (08:43:41 → 08:49:57) and step 15 default-production isolation **success** rather than skipped |

**The failure is inherited, and the proof is a baseline reproduction rather than an argument.** With the engine sources,
Playground sources, e2e specs and unit tests reverted to the inherited baseline `9212353…` — every P.4.2b file removed, 8
files — the full Chromium suite was run six times: **202 passed**; then a run failing at `layout.spec.ts:322`; then three
further runs failing at `:322`; then a run failing at `:363` with the **identical** `the inspect control answered` /
`Expected: not "export"` signature; then **202 passed**. The same case, the same message and the same expectation occur with
no P.4.2b code present at all, so the red run cannot be attributed to this milestone. §§21.4 and §22.3 already recorded these
two cases as run-varying; CI is where that variance became blocking, and leaving it there would have left a latent red CI.

**Root cause, in the inherited helper rather than in the product.** `layout.spec.ts`'s `clickCommand` and `pressToolbar` waited
for "the report changed" and then re-read the report. Neither half of that wait did its job. The change test compared
`JSON.stringify(value)` against the report's **raw text**, which the Blazor page escapes as `\u0022`; the two forms can never
be equal, so the test was **always true** and the wait accepted whatever envelope was on screen at that moment — usually the
one a previously clicked control had produced. The page can also re-publish that earlier envelope while the clicked control's
envelope is still in flight, which is what the failure's accessibility snapshot shows: at the moment the assertion ran the
report held the `inspect` envelope the click had actually produced, one read after the helper had taken the stale `export`
one. The same mechanism produced `the export control did not answer` in an earlier local run and, once only the kind was
waited for, `page.evaluate: TypeError: Failed to fetch` — a stale export envelope whose blob URL had already been revoked.

**Correction (test-only, meaning-preserving, and following an accepted precedent).** Both helpers now wait for the envelope
**the clicked control produces**: the report's top-level `kind` must equal the kind that command answers with, **and** the report
text must differ from the text read before the click, compared **as text** so the escaping no longer defeats the comparison.
The expected kind is supplied at every call site: `openSupplied`, `editOn`, `refresh` and `captureTarget` answer `outcome`;
`export` answers `export`; `inspect`, `diagnostics`, `probe`, `selection`, `toolbar`, `editing` and `clipboard` answer their
own name; the toolbar formatting control answers `format`. This is the pattern already accepted in `playground.spec.ts`'
`clickCommandAwaitingKind`. **No assertion was weakened**: the `not.toBe('export')` expectation, the byte-identical
canonical-document comparison and the projection node-count comparison all remain, and the Playground case count is unchanged
at **204**.

**Evidence at the corrected head:** `layout.spec.ts` alone **19 passed** in five consecutive runs; the full Chromium Playground
suite **204 passed, 0 failed** in six consecutive runs (one earlier run reported **203 passed** with no failure line, which
did not reproduce in six later runs and is recorded rather than explained); the full Firefox suite **193 passed / 11 failed**,
the identical inherited `editing.spec.ts` set, with **no** `layout.spec.ts` failure on Firefox; `tsc --noEmit -p tsconfig.json`
exit **0**. **Run 155 (`50466460588`) is the run belonging to the commit that carries this correction, and it is green**;
the run belonging to the commit that transcribes it stands where the §18.6, §19.6, §22.6 and §22.8 precedent leaves it.

### 23.9 WE-M1.4-P.4.2b-R1 IME functional correction and architectural closure

**Directive:** `milestones/WE-M1.4-P.4.2b-R1-Directive.md` (revision 1.1). **Directive baseline:** `0210d713c797fd50320466d6aaf3270321dab5a0`,
whose Linux CI run **156 (`50469193588`)** is green. **Implementation head:** `0563a9f34be8538f05c6d40f89af9f294d714002`.
**Evidence record:** `WE-M1.4-P.4.2b-R1-Completion.md`.

**What the R1 delivery had to produce, and produced.** The five corrective findings each have a source change and at least one
case that fails without it:

| Finding | Evidence |
|---|---|
| F-P42b-05, continuous Korean composition loses characters | the mechanism was **measured**, not assumed: a CDP probe against the served Playground artifact showed the browser writing into the projected text node in place (`characterData` only), and the previous commit replacing the published `div.we-flow` element and its whole subtree **twice inside one `compositionend`**, so the next syllable's first keystroke arrived at a retired node and was classified `foreign`. The commit now performs exactly one rebuild. Unit case "back-to-back Korean syllables commit separately with no caret repositioning between them"; browser case "two syllables composed back to back commit twice without the caret moving" |
| F-P42b-02, terminal-event authority and duplicate insertion | the measured Chromium terminal pair carries `isComposing: true`, so the §23.6 event shape is superseded and `compositionend` is Chromium's sole commit; two distinct discriminators (`isDuplicateComposition` for a second terminal event, `isCompositionFollowOn` for the keydown-less echo, keyed on the absence of a printable keydown rather than on text equality or retired target identity); a refused commit recovers the projection the browser wrote into. Browser case "a composition the browser wrote into the projection in place commits once and leaves the projection canonical" performs the actual temporary DOM mutation |
| F-P42b-01, ownership and focus lifecycle | the ownership test runs ahead of composition keyboard handling; `body`/`documentElement` are neutral focus and do not decline native selection restoration, while a real foreign control does. Unit cases "a foreign Escape during an owned composition is neither cancelled nor acted on" and "a foreign control that cannot restore focus has its focus left alone"; browser case "Escape cancels this editor's composition and never a foreign control's event" |
| F-P42b-04, transaction attestation and restoration | `compositionCommandFault` at the dispatcher verifies one permitted command, `insertText` against a collapsed captured selection, `replaceSelection` against a noncollapsed one, identity and generations, and single-use consumption, **before the canonical engine is reached**; `restoreAndVerifyNativeSelection()` proves the native caret by readback rather than by canonical requalification alone. Six new dispatcher cases in `session.test.ts` |
| F-P42b-03, resource accounting | the reviewed `maxCompositionTextUnits` allowance is applied before retention on all five paths, including the late-initialization path that previously stored `event.data` unchecked, with exact-limit and beyond-limit cases for the late path and the terminal path. No allowance increased |

**Measures at the implementation head.**

| Measure | Value |
|---|---|
| Strict type check | exit **0** |
| TypeScript unit tests | **2 842** in **113** files (**+35**: 17 composition, 12 session, 6 bridge) |
| .NET tests | **130** passed |
| Pinned DJSON fixtures | **53** verified, provenance unchanged |
| Engine browser tests | **4** passed |
| Live Blazor integration tests | **9** passed |
| Chromium Playground suite | **208 passed, 0 failed** (**+4** cases), served-artifact identity proved for all three assets |
| Firefox composition cases | **7** passed |
| Firefox navigation subset | **81** passed (the inherited figure quoted 80; the extra match is a title match) |
| Firefox full suite attempt | **196 passed / 12 failed** — the 11 inherited `editing.spec.ts` failures reproduced by title, plus one `playground.spec.ts:914 (R1 F05)` page-load timeout that passes in isolation and under no concurrent build. An uncontended earlier run was **197 passed / 11 failed**, exactly the inherited set |
| Canonical engine | **byte-identical** at 389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Shared browser editing layer | **229 887** bytes `32a152cb2adb6d488531256ad92089110d9b01eeb3087271144da7aaf317bff5` (was 225 108), Playground **52 840** bytes `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` (was 52 536) |
| Default-production isolation | executed and green on the runner |

**Superseded assertions, with the guarantees preserved.** The §23.6 browser case's terminal `isComposing: false` event shape is
replaced by the measured Chromium order; the inherited unit case that a keydown-less insertion with the committed text must not
be suppressed is replaced by the keystroke-initiated form plus a positive echo case, because a keydown-less insertion at the
terminal generation pair **is** the browser's echo. Neither replacement weakens a safety guarantee: foreign events are still
declined, nothing reaches the document except through one canonical transaction, the projection is never read back as an
authority, and the accepted integrity gate still refuses every non-composition request against a deviated projection.

**Limitations this section does not close.** No Firefox composition ordering is measured (CDP is Chromium-only); one rebuild is
proved sufficient for the measured mechanism, not for a real Windows Korean IME; and the full Firefox suite is not green.
**Product-owner usability acceptance — typing the directive's Korean sentence continuously on the actual Windows Korean IME —
is pending and cannot be produced by any test in this repository.** The bounded composition trace and the four new counters
(`compositionRestarts`, `compositionCommitRecoveries`, `compositionSelectionRestored`, `compositionSelectionRestoreFailed`)
exist so that the product owner's trace can settle the first question.

**Linux CI at the delivered head.** Both commits were pushed in one push, so a single run covers the implementation and documentation heads: run **157 (`50537218647`)** at `8cd6abe292e32af68e65f184d622a09c21b147f1` is **green on both jobs** — engine `155936723303` and host `155937163277`, both `ubuntu-24.04`, attempt 1, started `2026-12-19T20:41:03Z`, host completed `20:50:36Z`. The engine job reports **`Tests 2842 passed`** across **`Test Files 113 passed`**, the **4** engine browser smoke tests and the **9** live Blazor interop tests, and logs the served engine asset as **389 556 bytes `ab2cf4e5…57c2d` — identical to the bundle built this run**. Host step 14 "Playground browser integration tests" reports **`208 passed (6.3m)`** and step 15 "Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)" **succeeds rather than being skipped**, logging the five development paths as **HTTP 404**, the engine asset as **HTTP 200** and `the engine asset is published unchanged: 389556 bytes sha256 ab2cf4e5…`. Against inherited run **156 (`50469193588`)** at `0210d71…` — green at **2 807** unit tests and **204** Playground cases — this is **+35 unit cases and +4 browser cases with no inherited case removed**, and the same engine identity on both runs. **CI exercises no operating-system IME and no Firefox suite**, so it neither advances nor blocks either acceptance gate.

### 23.10 WE-M1.4-P.4.2b-R2 native IME composition commit reliability

**Directive:** `milestones/WE-M1.4-P.4.2b-R2-Directive.md` (revision 1.0, priority P0). **Directive baseline:** `25bd7409ba93c9f20096cba977fcf5edef5d5b13` — the R1 delivered head, whose Linux CI run **158 (`50540309300`)** is green. **Evidence record:** `WE-M1.4-P.4.2b-R2-Completion.md`.

**What R2 had to produce, and what it supersedes.** Phase A root-cause evidence, Phase B a targeted correction, Phase C verification with the native IME gate kept separate from every automated gate. The §23.9 conclusion that the double projection rebuild was the mechanism of the reported Korean failure is **superseded**: at the R1 head a composition commit never reached a second rebuild, because the attributed integrity gate §23.9 introduced could not be satisfied by a real browser at all. The §23.9 probe-evidence claim is also corrected (F-P42b-R2-04): the R1 probe called `Input.enable` and `Input.imeCommitComposition`, which are not available CDP methods, so the order it recorded was not obtained that way. The order itself stands — R2 re-measured it with `Input.imeSetComposition {text, selectionStart, selectionEnd}` and `Input.insertText {text}`, both of which returned successfully.

| Defect | Evidence |
|---|---|
| F-P42b-R2-01, the deviation the browser wrote is unobservable when the commit asks for it | the observer callback is delivered at a microtask checkpoint between the terminal `input` event and `compositionend`, and it emptied the record queue, so the bridge held only `mutationDetected` and the attribution clause saw `kinds=0/0/0` with `held=1`. The commit was refused with `projectionStale`, recovery rebuilt the projection from the pre-composition snapshot, and the composing text vanished from the surface while canonical still held it — the directive's **Case B**, with a Case D-shaped consequence: focus left on `body`, so every later keystroke produced no events. The classification is now taken from every record the callback receives and retained for the generation. Unit cases "a deviation the observer callback delivered is still classified (WE-M1.4-P.4.2b-R2)" and "the classification belongs to the generation, so it outlives the record queue"; the served-browser case "a composition the browser wrote into the projection in place commits, and the next syllable composes" |
| F-P42b-R2-02, a text node the browser creates refused as a structural deviation | composing where the caret's projected run has no text node produces one `childList` record whose only addition is a `#text` node; §23.9's clause required `childList === 0`, so it refused exactly the caret positions where Korean input was expected. The gate now admits a generation whose every structural record is a pure text creation, bounded by `maxCompositionTextUnits`, and still refuses any record that removes, replaces or adds an element. Unit cases "a composition into a run with no text node creates that node, which is text creation (WE-M1.4-P.4.2b-R2)" and "a structural deviation that removes or replaces a node is never text creation (WE-M1.4-P.4.2b-R2)"; the served-browser case "a native composition places at a caret inside text, at the end of text, and over a selection" |
| F-P42b-R2-03, the accounting regression the R2-01 fix initially introduced | the drain path keeps charging `drainRecords` and invalidating `proofEstablished`; the callback path only witnesses and classifies. The accepted tamper cases in `playground.spec.ts` are green, which is the check that the diagnostic still works |
| F-P42b-R2-04, R1's probe evidence | recorded in §23.9 as corrected, with the R2 method named. No new case: this is evidence integrity, not behaviour |

**Measures at the R2 head.**

| Measure | Value |
|---|---|
| Strict type check | exit **0** |
| TypeScript unit tests | **2 846** in **113** files (**+4** net: 6 new bridge cases, 2 retargeted in place) |
| .NET tests | **130** passed |
| Pinned DJSON fixtures | **53** verified, provenance unchanged |
| Engine browser tests | **4** passed |
| Live Blazor integration tests | **9** passed |
| Chromium Playground suite | **214 passed, 0 failed** (**+6** cases), served-artifact identity proved for all three assets |
| Firefox composition cases | **7** passed (the 6 R2 cases are Chromium-only and report **skipped**) |
| Firefox navigation subset | **81** passed |
| Firefox full suite attempt | **197 passed / 11 failed / 6 skipped** — the 11 are the inherited `editing.spec.ts` failures reproduced by title; the `playground.spec.ts:914 (R1 F05)` page-load timeout did not recur in this run |
| Canonical engine | **byte-identical** at 389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` |
| Shared browser editing layer | **231 200** bytes `a11c75e7c7706ae4d5dcb39e89f74562092230e2d828f5e848acc1cf01b388a3` (was 229 887, +1 313); Playground **52 840** bytes `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` **unchanged** |
| Default-production isolation | executed and green |

**Superseded assertions, with the guarantees preserved.** The §23.9 statement that a `characterData`-only deviation is the attributable shape is replaced by `characterData` plus pure text-node creation, bounded by the reviewed allowance; the two §23.9 bridge cases that asserted the classification was queue-scoped are retargeted at the generation, because the queue is the mechanism R2 proved unreliable. The §23.9 attribution of the Korean mechanism to the double rebuild is superseded by the refusal evidence. Nothing is weakened: a record that removes, replaces or adds an element still refuses a commit, every non-composition request against a deviated projection is still refused, the projection is still never read back as an authority, and the accepted tamper and integrity cases still pass.

**Limitations this section does not close.** No operating-system IME was exercised: the 6 new browser cases drive **Chromium's own composition pipeline** over CDP, which is a native *pipeline*, not a native *IME*. No Firefox composition ordering is measured. The composition surface remains transient. **Product-owner usability acceptance — typing the directive's Korean sentence continuously on the actual Windows Korean IME — remains pending and cannot be produced by any test in this repository.**


**Linux CI at the R2 head.** Both commits were pushed in one push (`25bd740..2a48067`), so a single run covers the implementation head `5d5d5f86f21157483d1022efc9a1955d9071619f` and the documentation head: run **159 (`50584466322`)** at `2a480679f867f3727aa2c95278a21e4748909cdc` is **green on both jobs** — engine `156084576748` and host `156084996341`, both `ubuntu-24.04`, attempt 1, started `2026-12-20T05:09:56Z`, host completed `05:19:55Z`. The engine job reports **`Tests 2846 passed`** across **`Test Files 113 passed`**, the **4** engine browser smoke tests and the **9** live Blazor interop tests, and logs the served engine asset as **389 556 bytes `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d` — identical to the bundle built this run**. Host step 12 ".NET tests (xUnit, bUnit, Blazor JS interop)" reports **`Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130`**, step 14 "Playground browser integration tests" reports **`214 passed (6.5m)`** after printing the served identity of the browser layer (**231 198 chars** `a11c75e7c7706ae4d5dcb39e89f74562092230e2d828f5e848acc1cf01b388a3`) and the Playground runtime (**52 766 chars** `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7`) as identical to the artifacts on disk, and step 15 "Default-production isolation (WE-M1.4-P.1, WP1, Q-P04, TD-67)" **succeeds rather than being skipped**, with the five development paths **HTTP 404**, the engine asset **HTTP 200** and `the engine asset is published unchanged: 389556 bytes sha256 ab2cf4e5…`. Against inherited run **158 (`50540309300`)** at `25bd7409ba93c9f20096cba977fcf5edef5d5b13` — green at **2 842** unit tests and **208** Playground cases — this is **+4 unit cases and +6 browser cases with no inherited case removed**, and the same engine identity on both runs. **CI exercises no operating-system IME and no Firefox suite**, so it advances neither acceptance gate; the 6 CDP composition cases are Chromium-only and CI runs Chromium.

---

## 24. WE-M1.4-A4 DJSON formatting interoperability adoption evidence (2026-12-21)

**What this section covers.** The WebEditor adoption of the accepted DocumentPlatform **Amendment A4** (DJSON specification revision **r0.4.1**), which declares the canonical `color` and `highlight` marks independent so that one text run may carry both at once. The scope is the amended contract end to end: the pinned fixture corpus, the canonical validator, the protection predicate, the mark and text/structural transaction surface, the browser rendering layer, and the served Playground page. No new verification method is introduced — every measure below is one the P-series already runs.

### 24.1 Canonical contract verification

| Check | Result |
|---|---|
| Fixture provenance | `EditorEngine/fixtures/upstream/` re-pinned to DocumentPlatform implementation revision `c7fbb991b8acfafd642e355a09ce659c658a4041`; **61** pinned files (60 fixtures + `manifest.json`), each verified against its authoritative Git blob content and digest; the manifest's own blob is `9a82a76721a9c70e85313dc56dc2a483eb97182a` |
| Corpus size | **60** fixtures — **23** `accept-*`, **37** `refuse-*` (inherited 53 / 19 / 34, with all 53 inherited fixtures and their expectations byte-unchanged) |
| Corpus conformance | `tests/fixtures-conformance.test.ts` runs all 60 against the pinned validator and asserts each fixture's recorded `accepted`, `classification`, `codes` and `schemaValid` |
| Colour pair accepted alone and together | `accept-mark-color-highlight-both` — one run carrying both marks in object form, `accepted: true`, `codes: []`, `schemaValid: true` |
| Per-run scope | `accept-mark-color-highlight-partial-selection` — one run with both, the neighbour with `color` only |
| Unrelated marks and metadata | `accept-mark-color-highlight-with-unrelated-marks` — the pair plus `bold`, `link`, `styleId` and non-empty `x`/`unknown` carriers |
| Round-trip | `accept-mark-color-highlight-roundtrip` — the writer emits both marks, a second read yields an identical model hash |
| Duplicate marks still refused | `refuse-mark-duplicate-color` → `validation.markDuplicate`, `schemaValid: true` |
| Subscript/superscript still refused **with the pair present** | `refuse-mark-color-highlight-plus-sub-sup` → `validation.markConflict` only |
| Invalid highlight payload still refused | `refuse-mark-highlight-payload-invalid` → `validation.colorInvalid` **and** `schemaValid: false` — the fixture's own expectation, adopted verbatim rather than the CP0 proposal's earlier `validation.markPayloadInvalid` wording |
| Wire format unchanged | `schema: "djson"`, `version: 2`, the `m1-flow` profile, the JSON schema shape and contents, and the schema identifier `urn:djson:schema:v2:r0.4:profile:m1-flow` are unchanged; the fixture manifest header stays `"spec": "djson-r0.4"` because it names the **schema**, not the prose revision **r0.4.1** |

### 24.2 Engine verification of the formatting matrix

`tests/m14-a4-formatting-matrix.test.ts` (**30** cases) covers the directive's §7.2 matrix at the canonical layer: canonical-contract independence including the four negative controls; applying, replacing and clearing either property while the other is preserved; partial and mixed-format selection run boundaries; compatible-run merging under the existing equivalence rule and distinctness when either value differs; palette-external values preserved rather than substituted; protection and atomicity for opaque, unknown, extension and revision-family content unchanged; and canonical readback with byte-stable round-trip. Text and structural participation — insertion, deletion, selection replacement, partial-run formatting, run splitting, compatible merging, paragraph split and merge — is asserted over combined-mark runs in the same file and in the migrated `m14-4-*` suites.

### 24.3 Browser verification

| Case group | Assertion |
|---|---|
| Both marks on one run | the projected element carries the foreground class **and** the highlight class, and the **computed `color` and `backgroundColor` are each compared to their own exact expected value** — `rgb(255, 0, 0)` and `rgb(255, 255, 0)` — never merely to each other |
| Yellow foreground correction | an imported `color: ffff00` run renders `rgb(255, 255, 0)` as **text colour** with a background equal to the measured unmarked baseline, and carries no `.we-highlightYellow` wrapper |
| Identical foreground and highlight values | both canonical marks present, both computed properties equal to the same authored value |
| Unsupported foreground, supported highlight | the highlight renders at its exact value while the foreground element carries `we-mark-deferred` with `data-we-color="unmapped"` |
| Supported foreground, unsupported highlight | the mirror case, with `data-we-highlight="unmapped"` |
| Removal independence | clearing one property leaves the other's computed value and canonical mark unchanged |

No arbitrary authored CSS is emitted: unsupported values keep the existing deferred mechanism and its `data-we-*` affordance.

### 24.4 Measures at the A4 head

| Measure | Value |
|---|---|
| Strict type check | exit **0** |
| TypeScript unit tests | **2 882** in **114** files at the delivered head (**+36** net: **30** in the new matrix file, the remainder across the migrated suites and the accepted-fixture loop, which now iterates **23** rather than **19** fixtures); **2 892** in **114** files at the verification-closure head (§24.6, **+10** targeted cases added to the same matrix file) |
| .NET tests | **130** passed (`dotnet test WebEditor.slnx -p:WebEditorDevTooling=true`) |
| Pinned DJSON fixtures | **60** verified against the re-pinned provenance, **23** accept / **37** refuse |
| Engine browser tests | **4** passed |
| Live Blazor integration tests | **9** passed |
| Chromium Playground suite | **219 passed, 0 failed** (**+5** cases over the inherited 214), served-artifact identity proved for all three assets |
| Firefox full suite attempt | **219 run: 202 passed / 11 failed / 6 skipped** — the 11 are the **inherited** `editing.spec.ts` failures reproduced by title (§§21.4/22.3/23.3, E-R1-03); **all 5 new A4 cases pass on Firefox**; the 6 CDP composition cases report skipped *(corrected: an earlier wording said "213 run", which does not reconcile with 202 + 11 + 6)* |
| Canonical engine | **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` (was 389 556 bytes `ab2cf4e5…`; the bundle necessarily changes because the canonical validator and the protection predicate changed) |
| Shared browser editing layer | **231 227** bytes `431596372f7c7eb87e5008f774fd2019a6c396f7477567285032ea7037ce7514` (was 231 198 bytes `a11c75e7…`); Playground runtime **52 840** bytes `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7` **unchanged** |
| Default-production isolation | executed and green, with the pinned accepted-engine identity re-recorded at the A4 revision and the three development assets absent from the publication |
| Linux CI | run 162 (`50871368067`) **green** at the delivered head `521f4332fa6645f57b05fc852f0a7771f3d99e9b` — engine job `157018793943`, host job `157019950877`, both `ubuntu-24.04` |

### 24.5 Linux CI transcription

The `WE-M1 toolchain verification` workflow (`.github/workflows/we-m1-toolchain.yml`) ran at the
delivered head on attempt 1 and both lanes succeeded.

| Lane | Job | Runner | Window | Measures |
|---|---|---|---|---|
| Engine | `157018793943` | `ubuntu-24.04` | 18:38:19Z–18:40:04Z | fixture provenance `files recorded: 61 \| files present: 61`, `accept fixtures: 23`, `refuse fixtures: 37`, `provenance verified: every committed fixture matches its recorded upstream SHA-256`; `Test Files 114 passed` / `Tests 2882 passed` (40.45s); `4 passed (1.8s)`; `9 passed (6.3s)` |
| Host | `157019950877` | `ubuntu-24.04` | 18:40:07Z–18:48:28Z | `Passed! - Failed: 0, Passed: 130, Skipped: 0, Total: 130, Duration: 11 s - WebEditor.Tests.dll (net10.0)`; `219 passed (6.8m)`; isolation `ok the engine asset is published unchanged: 389325 bytes sha256 fb1c5ba4…` |

The provenance step names the pinned upstream revision explicitly
(`upstream: MarbleTree/DocumentPlatform@c7fbb991b8acfafd642e355a09ce659c658a4041`,
`corpus: djson-v2-m2 | spec: djson-r0.4 | profile: m1-flow`), so the corpus identity is proved on
Linux as well as locally. Served-artifact identity was proved in both lanes: engine
`389325` chars `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` (identical to the
bundle built in the run), browser `231225` chars `431596372f7c7eb87e5008f774fd2019a6c396f7477567285032ea7037ce7514`,
Playground `52766` chars `03e56ec5a3dc6ceef6c2756d733e7fe79d66bbf7b4d41cf5b2a4ab76c78d1da7`, and the
verification harness `14202` chars `a380dd9f3ab74630c1a4f85d3a8b139886b55181743da51a4628b3ecc8a8b763`. The isolation
lane additionally proved the five development routes return HTTP 404 while `/js/engine/index.mjs`
is served HTTP 200. The only step that did not run is `Upload browser failure diagnostics`, skipped
because no browser failure artifacts were produced.

Movement against the inherited green run 159 (`50584466322`) at the WE-M1.4-P.4.2b-R2 head is **+1**
unit file, **+36** unit tests, **+7** canonical fixtures (**19 → 23** accepted, **34 → 37** refused)
and **+5** Playground cases; the .NET, engine browser and live Blazor counts are unchanged and no
inherited case was removed. Firefox remains outside CI and is reported above as an inherited limitation.

**Inherited browser limitation, reported separately.** The 11 Firefox `editing.spec.ts` failures are the same set recorded at §§21.4, 22.3 and 23.3 and in `WE-FUNCTIONAL-PARITY.md`; none is an A4 case, and the A4 cases are green on Firefox. The full Firefox Playground suite remains **not green** and is not part of CI.

**What this section does not close.** Product-owner functional verification that foreground colour and highlight can be applied independently to one selection remains a separate pending gate, and coordinated Amendment A4 acceptance across both repositories remains reserved for Project Lead review. §24.6 records the verification closure requested by the PL review of the delivered head; it closes neither of those gates.

### 24.6 WE-M1.4-A4 verification closure

The PL / Architecture review of head `5a89642a34488a9d20d24a8feac41a3cc63bedd6` accepted the implementation architecture and requested verification closure — **C01** cross-implementation interoperability, **C02** targeted verification coverage with claim corrections, and **C03** governance reconciliation — with **no production architecture change requested**. The only source change in the closure is the test file `EditorEngine/tests/m14-a4-formatting-matrix.test.ts`.

**C01 — cross-implementation interoperability.** A document authored by an **actual WebEditor `setMarks` transaction** carrying both marks was read by **DocumentPlatform's accepted A4 canonical reader at implementation revision `c7fbb991b8acfafd642e355a09ce659c658a4041`**. The WebEditor side drives the **published production engine artifact** (`wwwroot/js/engine/index.mjs`, `389 325` bytes `fb1c5ba4…`), and the DocumentPlatform side is a scratch console project referencing `src/DocumentPlatform.Core/DocumentPlatform.Core.csproj` at the accepted revision; **both harnesses live outside this repository**, so no production dependency is added to WebEditor and no DocumentPlatform production code is modified. The full reproducible commands and identities are recorded in `WE-M1.4-A4-Completion.md` §12.1.

| Check | Result |
|---|---|
| WebEditor export | `status: applied`, `commandsApplied: 1`, `diagnostics: []`; **379** bytes `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf`, one text run carrying `color: #ff0000` and `highlight: #ffff00` |
| DocumentPlatform acceptance | `Accepted: True`, `Classification: accepted`, `EncodedBytes: 379`, `NodeCount: 4` |
| Both marks, exact values | `color value=hex:ff0000::1` and `highlight value=hex:ffff00::1` |
| No conflict diagnostic | **`Diagnostics: []`** — no `validation.markConflict`, no `validation.colorInvalid`, nothing else emitted |
| Canonical read/write round-trip | `Written: True`, **413** bytes `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697`, re-read `Accepted: True` and **byte-stable** |
| Reverse direction | DocumentPlatform's canonical output is accepted by the WebEditor engine with **zero** diagnostics and re-serializes with both marks intact |
| Byte identity across implementations | **Not claimed.** DocumentPlatform emits empty optionals (`"minor": 0`, `"meta": {}`) that WebEditor omits, so the WebEditor re-serialization of that document is **393** bytes rather than 413. Byte identity is proved **within** each implementation; cross-implementation identity is document acceptance, both marks, exact values and the absence of the conflict diagnostic |

**C02 — targeted coverage.** **10** cases were added to the matrix file (**30 → 40** cases, **2 882 → 2 892** tests in the same **114** files), covering each named requirement: merging compatible adjacent runs carrying identical colour and highlight marks; preserving distinct runs when either property differs (foreground and highlight separately); removing one mark from an actual combined-mark run; splitting a combined-mark run at an interior position; paragraph merging with combined-mark runs; and transaction-authored canonical byte stability across read and write, asserting both mark values, text boundaries, unrelated metadata (`title`, `styleId`, `attrs`, `version`, `revision`, `annotations`) and the existing protection guarantee.

Two behavioural facts were established by execution rather than assumption and are now what the tests assert: a newly applied mark is **appended after** the marks already on a run, and `mergeBlocks` **concatenates** the paragraphs' runs **without blending** adjacent runs even when their mark sets are identical — compatible-run merging remains a property of the text-mutation paths, not of paragraph merge.

**C03 — governance reconciliation.** Product-owner functional acceptance was recorded as **pending until the product owner confirms the actual editor behavior**, replacing the earlier "is demonstrated by the Playground cases" wording in `WE-M1.4-A4-Completion.md` §11 and `migration-log-v2.md`; `WE-FUNCTIONAL-PARITY.md` already recorded it as pending. *(Superseded by §24.7: the product owner has since confirmed the actual editor behavior with all six manual acceptance scenarios passing.)* The R3 archival inventory is reconciled: the archive branch `archive/WE-M1.4-P.4.2b-R3-ime-prototype` (`c92e3d8`) carries **13** paths including the modified `browser/src/index.ts`, and **`session-probe.mjs` is not among them** — it was never tracked in any revision and is not on disk, so it is unrecoverable and its loss is recorded rather than reconstructed. **TD-72 and all existing IME deferral decisions are preserved unchanged** and the IME investigation is not restarted.

**Closure measures.** Strict typecheck exit **0**; provenance `files recorded: 61 | files present: 61` with **23** accept / **37** refuse; **114 files / 2 892 tests**; .NET **130 passed**; engine browser **4 passed**; live Blazor interop **9 passed**; Chromium Playground **219 passed, 0 failed**; default-production isolation and served-artifact identity green with the engine asset unchanged at `389 325` bytes `fb1c5ba4…`; Firefox **219 run: 202 passed / 11 failed / 6 skipped** with the inherited failure set and all 5 A4 cases green. The inherited browser limitation remains separate from new failures, and the full Firefox suite remains **not green**.

**Closure Linux CI.** Run 164 (`50899982079`) is **green** at the closure head `a744314a104f2e3b8a6f1734b18f8098aa6366e9` on attempt 1, engine job `157117677376` (21:11:02Z–21:12:49Z) and host job `157118895415` (21:12:52Z–21:20:37Z), both `ubuntu-24.04`, with only `Upload browser failure diagnostics` skipped for want of failure artifacts. The engine lane reports `Test Files 114 passed` / `Tests 2892 passed` (37.78s) over the same verified **61** pinned upstream files, `4 passed (1.8s)` and `9 passed (7.1s)`, with the served engine asset identical to the bundle built in the run; the host lane reports `Failed: 0, Passed: 130, Skipped: 0, Total: 130, Duration: 9 s - WebEditor.Tests.dll (net10.0)`, `219 passed (6.2m)` with all three served identities matching disk, and the isolation gate preserving the engine asset at `389325` bytes `fb1c5ba4…` with the five development routes HTTP 404. Movement against run 163 (`50878546999`) is **+10 unit tests only** — files, .NET, engine browser, live Blazor, Playground, fixture counts and all three artifact identities unchanged — which is the expected signature of a closure that changes no production source. The transcription of that run is itself a documentation-only commit, `edb80605a9c5622cff024da34462d2c34592f683`, and is also green: run 165 (`50903306326`), engine job `157129069090` (21:28:18Z–21:29:32Z) and host job `157129884516` (21:29:34Z–21:37:18Z), both `ubuntu-24.04`, with `Upload browser failure diagnostics` the only step not run and every measure identical to run 164. That transcription head is itself green on **run 166 (`50909015374`)**, engine job `157148590596` (21:58:32Z–22:00:04Z) and host job `157149571038` (22:00:06Z–22:07:54Z), with identical measures. The final evidence reconciliation head `1ffbedb6768d44271a77de8a60a8bffd1430a054` is green on **run 167 (`50930352740`)**, engine job `157220865346` (23:58:22Z–00:00:14Z) and host job `157221868514` (00:00:17Z–00:09:28Z), again with identical measures: the verification-only `verification/WE-M1.4-A4/` tree adds no lane step and changes no lane measure, and the transcription head `57596e7f088dd8c4c7d08d8765fac44100aa3134` is green on **run 168 (`50935094199`)** (engine job `157236912857`, host job `157237640255`) with the same step lists and identical measures.

### 24.7 WE-M1.4-A4 final evidence reconciliation

**Reviewed head:** `c21a5e72995c5f133c3a0a0531ebc86c6db32f32`. **Disposition:** C02 and C03 accepted; **product-owner functional acceptance confirmed — all six manual acceptance tests passed.** The reconciliation authorizes **documentation and evidence work only**; no production implementation change is authorized or required, none was made, and no additional corrective milestone is opened. **No case is added and no measure is re-run**, so the inheritable figures stand exactly where §24.6 left them: **114 files / 2 892 tests**, **130** .NET tests, **4** engine browser tests, **9** live Blazor integration tests, **219** Chromium Playground cases, **61** pinned fixture files (**23** accept / **37** refuse), engine asset **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`.

**Evidence now held in the repository.** The C01 artifacts and harnesses are preserved under **`verification/WE-M1.4-A4/`** — `webeditor-a4-export.json`, `documentplatform-a4-reexport.json`, `export-from-webeditor.mjs`, `read-back-in-webeditor.mjs`, `interop/Program.cs`, `interop/InteropA4.csproj` and `README.md` — so the §24.6 C01 claims are re-derivable from the checkout rather than from a session working area. The tree is verification-only by construction: it is **outside `WebEditor/`** because `WebEditor/WebEditor.csproj` keeps default compile items enabled and would otherwise compile the C# harness into the production host; it is referenced by no solution, project, package manifest, test configuration or workflow; the DocumentPlatform checkout is supplied through the `DocumentPlatformA4Dir` MSBuild property rather than a committed path, so **no dependency on DocumentPlatform is added**; and `.gitattributes` pins `verification/** text eol=lf` so the digests below hold on any checkout.

| Check | Recorded | Re-verified |
|---|---|---|
| WebEditor export | `379` bytes `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf` | **identical** — re-run reports `status=applied commandsApplied=1 diagnostics=[]`, `bytes=379`, same digest, `byteStable=true` |
| DocumentPlatform canonical re-export | `413` bytes `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697` | **identical** — re-run reports `Accepted: True`, `Classification: accepted`, zero diagnostics, `color value=hex:ff0000::1` and `highlight value=hex:ffff00::1`, `write written: True bytes: 413`, `roundtrip byte-stable: True`, **`RESULT: PASS`** |
| Engine bundle | `389 325` bytes `fb1c5ba4…` | **identical** |
| Cross-implementation asymmetry | WebEditor re-serialization of the DocumentPlatform document is `393` bytes | **reproduced**; byte identity remains claimed only within an implementation |
| DocumentPlatform checkout | `c7fbb991b8acfafd642e355a09ce659c658a4041`, clean | **confirmed** by `git rev-parse`; no production code modified |

**Transcription correction.** The §12.1 exported-text row of `WE-M1.4-A4-Completion.md` omitted the untouched neighbour paragraph's run content (`content: []` instead of the run `untouched neighbour`), and the recorded command shape, base-document description and re-export filename case were inaccurate; all four are corrected against the artifact. The recorded byte counts and digests were already accurate.

**Product-owner functional acceptance.** Confirmed with **all six manual acceptance scenarios passing**, closing the `WE-FUNCTIONAL-PARITY.md` Manual column for the combined-mark row. **Scope of this record:** the six scenarios are the product owner's own manual acceptance list and are not reproduced verbatim in this repository; the automated counterparts are the 5 A4 Playground cases in `EditorEngine/e2e/playground/editing.spec.ts` and the §7.2 matrix rows that require a human operating the editor. *(Superseded by §24.8: the Project Lead has since issued the formal acceptance.)*

### 24.8 WE-M1.4-A4 formal acceptance

**Reviewed head:** `a771b40942373f0eedbeeac2ea249d737fc56e63`. **Disposition:** **WE-M1.4-A4 and its verification closure are formally accepted and closed**, and the **coordinated DocumentPlatform–WebEditor Amendment A4 workstream is formally closed**. **Verified Linux CI: run 170 (`50941503995`)**, `success`, attempt 1, on two `ubuntu-24.04` jobs — engine `157258463939` (`01:06:56Z`–`01:08:30Z`) and host `157259330459` (`01:08:33Z`–`01:17:06Z`) — with `Upload browser failure diagnostics` the only step that did not run. **No production code, test or contract change is authorized by the acceptance and none was made**, so **no case is added and no measure is re-run**: the inheritable figures stand exactly where §24.7 left them — **114 files / 2 892 tests**, **130** .NET tests, **4** engine browser tests, **9** live Blazor integration tests, **219** Chromium Playground cases, **61** pinned fixture files (**23** accept / **37** refuse), engine asset **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — and run 170 reproduces all of them on the runner.

| Acceptance condition | Verification in this repository |
|---|---|
| All implementation and verification findings resolved | WP1–WP5 (`WE-M1.4-A4-Completion.md` §§2–6), closure C01–C03 (§12) and reconciliation items 1–5 (§13) are recorded as delivered against the reviewed heads `5a89642a…` and `c21a5e72…`; no finding remains open |
| Both committed interoperability artifacts independently parsed and hash-verified | `verification/WE-M1.4-A4/webeditor-a4-export.json` **379** bytes `b62bc44f767acdfce47abc0c871cc2b6fa32b89820ef8dd4bad76fc46a4059cf` and `verification/WE-M1.4-A4/documentplatform-a4-reexport.json` **413** bytes `8c4bd736e2fbf569a75968e324554ee114c5b14e6fe72b5b7e3cf503753be697` both parse as valid JSON with `schema=djson`, `version=2`, `layoutMode=flow`, `features=["styles","sections"]` and blocks `p1,pZ`; in both, the formatted run carries `color=#ff0000` and `highlight=#ffff00` and the neighbour run carries no marks |
| All six product-owner manual acceptance tests passed | Recorded at `WE-M1.4-A4-Completion.md` §13.4 and §14, with the §24.7 scope caveat preserved: the owner's list is not reproduced verbatim here and maps to the §7.2 rows requiring a human |
| Accepted DocumentPlatform A4 baseline unchanged | `c7fbb991b8acfafd642e355a09ce659c658a4041` (final acceptance revision `84af3e69af3a066ec1e4167cb1eb2c6bbe3bf2ee`, verified CI run `50744462184`); the harness checkout is clean at that revision, no DocumentPlatform production code is modified and no production dependency is added |
| TD-72 and inherited Firefox limitations open without affecting A4 acceptance | **TD-72 stays 🟠 MEDIUM and open** with every IME deferral decision preserved and the investigation not restarted; the inherited Firefox Playground limitation (**219 run: 202 passed / 11 failed / 6 skipped**) remains disclosed as the inherited `editing.spec.ts` set, with all **5** A4 cases green on both engines |

**Documentation correction made while recording acceptance.** The `WE-M1.4-A4-Completion.md` §12.1 "Exported text" row was still **one character short** of the artifact — its **final closing brace** was missing, so the transcription ended `…}]}]}]` where the committed bytes end `…}]}]}]}`. The row is corrected to the artifact's exact bytes and annotated in place. The artifact itself is unchanged and its byte count and digest are unaffected, so this is a transcription correction rather than new evidence, and the §24.7 re-verification above was produced from the unchanged bytes.

**Governance after acceptance.** WE-M1.4-A4 is **accepted and closed**, product-owner functional acceptance is **confirmed**, and the coordinated Amendment A4 workstream is **closed**. **No further CI transcription cycle is initiated** — the acceptance record does not require a subsequent commit merely to transcribe its own CI result, so **run 170 is the last run recorded** for this milestone. **WE-M1.4-P.4.3, WE-M1.5, WE-M1.6 and M2 remain unauthorized:** the acceptance removes the A4 precondition that gated P.4.3 but authorizes nothing in its place, and each later milestone requires its own directive. **TD-72 remains open**, no IME development is resumed and the composition architecture is unchanged.

## 25. WE-M1.4-P.4.3 implementation evidence

**Directive supersession recorded here, not applied to §24.8.** The paragraph above is the A4 acceptance record as it
was written, and it is left unchanged. The **WE-M1.4-P.4.3 directive (revision 1.0)** delivered after that acceptance
supplies the authorization §24.8 said was missing, and it authorizes **implementation only** — this section records
that the milestone is implemented and CI verified, and **makes no acceptance claim**; formal architectural acceptance
remains reserved for review.

**What the milestone added, and the contract it completes.** §4's seven-stage table is now implemented rather than
specified: P-1 browser event processing and P-2 DOM-to-logical selection resolution were **absent before** and are
added here, and **P-7 is measured independently** from the handler's own entry to the end of selection restoration
instead of being derived from the dispatcher. The instrument lives in `browser/src/performance.ts` (stage vocabulary,
canonical 16-field timing shape, handler timer, clock probe, bounded collector), the stages are wired through
`session.ts` and through every handler entry in `editing.ts`, `clipboard.ts` and `formatting.ts`, and the figures
reach the developer through a new Playground `performance` control in the developer panel's diagnostics group.
**PF-1** is honoured by construction: the benchmark discards its warm-up through the page's own window control before
the recorded figures. **PF-4** is honoured by construction: no automated case compares a duration against a threshold,
and the only duration assertions are attribution and containment relations (a stage reports the work installed inside
it; P-7 contains the stages it is defined to contain). **F08** is carried **inside the published payload** — the panel's
`excludes` field states that the figures are not paint, not compositing, not network and not user-visible latency —
so neither P-3 nor P-7 can be read as complete user-visible latency from the artifact itself.

**"Never measured" is reported, not zeroed.** Every duration is paired with a call count and the collector stores
`null` at a count of 0, so a stage a path never reached is excluded from the aggregate and reported as `notMeasured`.
A toolbar formatting command therefore reports P-1 as never measured while P-2…P-7 report real figures, and the
navigation, selection, document-loading and serialization cells report **no applicable stage** rather than a row of
zeros — they dispatch no canonical transaction. The absence of a measurement is stated as the absence of a measurement.

**Measured baseline (descriptive, not a verdict).** Seven shapes — 8/523, 40/5 090, 1/5 000, 120/20 148, 1/20 006,
400/100 960 and 1/100 002 text characters, both long-paragraph and multi-block at every size, with bold and italic
runs in every eighth paragraph — at 5 warm-up and 25 measured iterations per cell, nearest-rank percentiles, on
`win32 10.0.26300 x64` with Chromium 159.0.8154.6 headless, node v26.14.0 and a measured clock resolution of 0.1 ms,
against hash-proven served artifacts. **P-7 median per keystroke: 4.9 / 12.5 / 7.2 / 36.7 / 18.6 / 132.2 / 79.5 ms**
respectively, maxima 7.7 / 16.3 / 8.5 / 66.4 / 22.4 / 187 / 94.1 ms. **The extended 100 000-character category is
supported by the existing allowances** — all seven shapes loaded and edited, no cell skipped, and `maxProjectedNodes`
20 000, `maxProjectedTextCodeUnits` 1 000 000 and `maxImportBytes` 2 MiB were not reached. The full record is
`WE-M1.4-P.4.3-Performance-Baseline.md`, produced by `node tools/measure-m1-4-p43-stages.mjs`, which publishes the
artifacts, owns its host on port 5198, refuses to borrow an occupied port, proves each served asset's SHA-256 against
disk before measuring, and stops only the process tree it started. The machine-readable report it writes is
**not committed** — it describes the machine that produced it — and `.gitignore` records why.

**The one change made, with before and after.** Measurement located an interval inside P-7 that no stage accounted
for: **51.8 ms** on the 400-block shape, being the editing-host and observer reattachment of the new root and the
host's paint of it. §4's own row names P-5 "rendering (projection rebuild and index rebuild)", so the implementation's
span was narrower than the contract's wording; the span was widened to match it. **P-5 median on `extended-multi`
11.5 → 61.0 ms; P-7 135.9 → 132.2 ms (unchanged within run-to-run variation); the unattributed gap +51.8 → +0.6 ms.**
This is a measurement attribution: no behaviour, contract or architecture changed and the engine artifact is
byte-identical before and after. Regression coverage is the browser-layer case that installs a host painter
performing observable work and asserts the P-5 row reports it. **The dominant costs — P-3 engine transaction and P-5
projection rebuild, reattachment and paint — were deliberately not optimized:** reducing them requires incremental
projection or transaction-mechanics changes, which the directive forbids without separate authorization, so **the
finding is submitted for architectural review** and no retained technical debt was touched because a measurement
became available.

**Bounded retention, asserted deterministically.** The collector is bounded by a reviewed allowance —
**`maxPerformanceSamples`, default 200, ceiling 1 000, the 18th key of the presentation-allowance inventory** — and
260 real keystrokes in Chromium yield `total ≥ 260`, `retained ≤ 200`, `dropped ≥ 60`, `retained + dropped = total`,
with no stage's `measured` count exceeding the retained window; a narrowed allowance of 4 yields `retained 4 / dropped
2 / basis 'retained-window'`; three open/edit cycles hold exactly the six edits that followed them and nothing from
the loads; a projection this layer refused to trust adds **no** samples. A sample is the fixed stage vocabulary plus a
gesture and a status — no document, selection, DOM reference or payload — the window is emptied only by the explicit
control or by `dispose()`, and **no implicit document history was introduced**: the collector keeps no snapshot and
exposes no replay.

**Measures at the P.4.3 head.** Strict typecheck exit **0**; **116 files / 2 936 tests** (the inherited **114 / 2 892**
plus **32** browser-layer and **12** Playground performance cases in **2** new files); .NET **130 passed**; engine
browser **4 passed**; live Blazor interop **9 passed**; Chromium Playground **230 passed, 0 failed** (the inherited
**219** plus **11** new); canonical fixtures **61** pinned files verified, **23** accept / **37** refuse; default-production
isolation green with the five development routes HTTP **404**. **Artifact identities:** engine **389 325** bytes
`fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — **unchanged, since no engine source was touched**;
browser layer **236 680** chars `b8207122786932455a0a3b7bed233b506f54d71f3dc1fbd63da13f663052f6fc` (superseding
**231 225** `43159637…`); Playground runtime **54 520** chars `314ed6eb586afaa2aeb36894d0cd3c75ee8ca326c1ff029470d3db5f7bc79a31`
(superseding **52 766** `03e56ec5…`). **Linux CI at the final delivered head `3dd57d7b4d966c379c51193790eee4153ce7c36a`
is run 174 (`51738132110`), `success`** on attempt 1, on two `ubuntu-24.04` jobs — engine `159942490123`
(`06:16:33Z`–`06:18:03Z`) and host `159943132366` (`06:18:06Z`–`06:27:24Z`) — with `Upload browser failure diagnostics`
the only step that did not run and every other step in both lanes `success`, so the runner reproduces the unit,
fixture, .NET, Playground and isolation measures above. The sequence is recorded rather than smoothed: run **172**
(`51729981116`) was `success` at the implementation head `e334317…`, run **173** (`51734218561`) **failed** at the
documentation head `8334cb9…` in `Vitest unit tests` — the browser-layer retention case drove **500** real
transactions to exceed the default **200**-sample window, which passed on a warm workstation and exceeded the **5 000
ms** per-test budget on the shared runner — and run **174** is green after commit `3dd57d7…` narrows the window under
test to **12** samples and drives **60** transactions, asserting `total 60 / retained 12 / dropped 48 / basis
'retained-window'`. The correction removes machine dependence without weakening the assertion; no timeout was raised.

**Inherited behaviour reported apart from new regressions.** No new failure was introduced and no test was weakened to
obtain a green run. One inherited case (`playground.spec.ts` "navigating away and back leaves one host, one root and
one projection (R1 F05)") failed once in a full 230-case run on a host under measurement load, with the page's own log
showing HTTP requests failing after 4–26 s; the same file run in isolation is **54 passed** and the case passed in the
subsequent full run. It is recorded as an observed flake of the shared-host harness under load, not as a behaviour
change. The full Firefox Playground run remains the inherited **219 run: 202 passed / 11 failed / 6 skipped** set at
§§21.4, 22.3 and 23.3; **Firefox was not re-run for this milestone and no Firefox claim is made.** **TD-72 remains 🟠
MEDIUM and open**, no IME development was resumed, the composition architecture is unchanged and no Korean-specific
fix was attempted; **paragraph alignment authoring still does not exist** (deferred to M2), so the directive's
"paragraph formatting" row is measured as split, merge and clear formatting and labelled as that.

**Governance.** WE-M1.4-P.4.3 is **implemented and Linux CI verified**; **formal architectural acceptance is not
claimed and remains reserved for review**. Every previously accepted contract is preserved — DJSON v2 canonical
document authority, engine-owned mutation, transaction-based editing, logical selection with position mapping, browser
projection and selection restoration, Unicode-safe editing, A4 formatting semantics, P.4.2a keyboard navigation and
development-only Playground isolation — and **the DOM did not become an alternative document model**: the only new
browser-side state is a fixed-shape sample of durations. **WE-M1.5, WE-M1.6 and M2 remain unauthorized.**

## 26. WE-M1.4-P.4.3-R1 measurement, evidence and lifecycle correction (2026-12-25)

**Scope, and what this corrective deliberately is not.** Reviewed head **`d9944b2027b5ab740b7a179cce5c2027c2e9a34c`**.
The directive asked for the measurement, evidence and lifecycle deficiencies found in the architectural review of
WE-M1.4-P.4.3 to be corrected, and asked for none of the rest. **No editor performance optimization was performed**:
no incremental rendering, no document virtualization, no change to transaction mechanics, no change to snapshot
architecture, and **no history or undo/redo functionality** — the last being WE-M1.5, which remains unauthorized. What
changed is the measuring instrument, the stage-accounting contract it publishes, one lifecycle gate in the session, and
the records that describe them. **The engine artifact is byte-identical before and after** — **389 325** bytes
`fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69` — because no engine source was touched.

**F01 — the five ways the P.4.3 run could report a figure for a path it had not measured, and how each is closed.**
The original run measured **13 operations × 7 shapes** into a single document per run and reported one aggregate per
cell. Each defect below was a way the aggregate could be true of something other than the named operation:

| Defect | Correction |
|---|---|
| Operations mutated one shared document, so later cells measured a shape that had drifted from the fixture | **Every measured iteration reloads a fresh fixture** and the cell's declared shape is re-asserted before timing, so each operation starts from a valid, representative precondition |
| Clear formatting was measured against content that was not formatted, so the path it names had nothing to clear | The precondition is now **established by applying the operation's own inverse and verifying it**, and clear formatting is measured against formatted content |
| A paste cell was preceded by an insertion, so the figure included an unrelated mutation | **Paste measurements are separated from intervening insertion measurements** |
| Paragraph split and merge were averaged into one "paragraph formatting" figure | **Split and merge are separate operations** with separate cells |
| Refusals and no-change transactions were averaged together with applied ones, and a report was accepted as this milestone's evidence on the strength of its `kind` field | **Applied, no-change and refused outcomes are counted separately per cell**, and **publication requires fresh command-completion evidence from the run that produced it** — the artifact is written by the process that measured, and carries `generatedAt`, `supersedes`, `environment`, `reproduction`, `methodology` and `artifactDigests` inside it |

**Path verification, and the two real defects it found.** Each iteration is checked against the browser layer's own
editing diagnosis: the cell records whether the intended command actually ran and ended in the outcome the cell names,
and **a cell whose iterations did not verify has its figures withheld rather than published**. Running the corrected
tool surfaced two genuine measurement bugs rather than cosmetic ones: **cumulative document drift** across cells, and a
**caret target positioned below the 900 px viewport** on the long single-paragraph shapes, where the host had scrolled
the target out of the region it would act on. Both were fixed in the tool. The delivered run reports **91 cells, 91/91
iterations verified and 0 path mismatches**, with **every transaction cell reporting `applied ×15`**.

**Non-transaction interactions are reported as wall time, not as stages.** Navigation (horizontal and vertical),
multi-block selection, document loading and serialization have no transaction behind them, so their **35** cells carry
wall-time figures with an explicit note that the figure includes Playwright automation and host overhead, and **no
transaction-stage measurements are invented for them**. The **56** transaction cells carry the full seven-stage
figures. Paragraph alignment authoring still does not exist and remains excluded, deferred to M2.

**F02 — the stage-accounting contract.** Four corrections, all in the instrument rather than the product. **(1)** P-1
and P-2 were overlapping spans, so summing them double-counted selection resolution; the handler envelope now
subtracts the resolution interval it also reports, making the two **disjoint** and the stage sum additive in the way the
contract implies. **(2)** The implemented P-7 endpoint did not match its documented contract: `StageSpan` gained an
`endedAt`, assigned at the end of the last stage that actually ran — including the restoration stage on the refusal
path, and derived from the handler envelope for a transaction refused before dispatch. **(3)** The distinction between
*never measured* and *measured zero* was correct in the collector but lost in the renderer, which printed a never-reached
stage as `0.00 / 0.00 / 0.00 (0)`; the report now prints **`never measured`**, and a cell that never produced a complete
set of seven figures says so rather than publishing a residual computed from an incomplete set. **(4)** Host DOM
attachment is labelled as attachment and **not** as browser paint. **The artificial clock-spin attribution tests were
replaced with deterministic clock-controlled tests** where the behaviour can be driven that way. **No machine-dependent
performance threshold was introduced into CI** — nothing in the suites asserts a duration bound.

**Per-sample containment replaces median subtraction, and it is the empirical half of F02.** The P.4.3 baseline
computed an "unattributed gap" by subtracting independently calculated stage *medians* from a median taken from a
*different* set of samples, and published **−0.8, −0.4, −0.2 and −0.1 ms** — durations that cannot exist, which is the
signature of an invalid additive interpretation. The corrected instrument instead measures containment **within each
sample**: for every interaction that produced a complete stage set, `P-7 − (P-1…P-6)`. Across the delivered run that is
**56 cells reporting containment over 630 measured samples, with median residual 0.00 ms, maximum 0.50 ms — five ticks of
the 0.1 ms clock — and 0 cells with a negative residual**, while the **210** samples belonging to the 14 formatting cells
are reported as **never measured** rather than as zero, because those cells never produced a complete set of seven figures.
On every shape and every transaction operation the seven-stage contract contains itself within five clock ticks of the
measured clock's resolution. Differences between independently calculated stage medians are no longer interpreted as exact
per-interaction unattributed time anywhere in the documentation.

**F03 — the disposal lifecycle.** A session that has been disposed could still be asked to transact, and the refusal
path recorded a performance sample for it, so a disposed session could acquire new retained samples after teardown.
`EditorSession.transact` now records only when the session is live. **Refusal semantics and diagnostics are unchanged**
— the same statuses, the same messages, the same stage spans. Regression coverage is five deterministic cases: disposal
after a populated performance window; a transaction attempted after disposal; repeated disposal; the unchanged disposed
refusal behaviour; and an **empty performance collector throughout the disposed lifecycle**.

**TD-73 is acknowledged, not closed.** The widening of P-5 with block count is a valid architectural performance
concern and the register now records it as such, with its **implementation resolution deferred until the WE-M1.5
history architecture has been established** — the deferral is conditional on that architecture existing, not a claim
that the cost is acceptable. **TD-73 remains 🟠 MEDIUM and open; no item was opened or closed by this corrective, and
TD-72 remains deferred and unchanged.** The register revision is **1.71**.

**Measures at this head.** Strict typecheck exit **0**; **116 files / 2 946 tests** passed (the inherited **116 / 2 936**
plus **10** new deterministic browser-layer cases in `browser/tests/performance.test.ts`); engine browser smoke
**4 passed**; live Blazor interop **9 passed**; Chromium Playground **230 passed, 0 failed**; canonical fixtures
**61** pinned files verified, **23** accept / **37** refuse; default-production isolation green with the engine asset
published unchanged and `/playground`, `/engine-interop`, `/js/browser/index.mjs`, `/js/playground/index.mjs` and
`/js/engine-interop/verification.mjs` all HTTP **404**; .NET **130 passed, 0 failed**. **A4 and P.4.2a regressions are
green inside those suites and no formatting or navigation behaviour was touched.** **Artifact identities:** engine
**389 325** bytes `fb1c5ba4…` **unchanged**; shared browser layer **238 146** chars
`9717b2e8c6487b962e03879d09d3924759f435176654b9a79dfa9db88ee211cc` (superseding **236 680** `b8207122…`); Playground
runtime **55 332** chars `02bdd8072fef22f1df82c662c4079acaa38ca85c9b7f5f1c4e8cd1f530ffabd3` (superseding **54 520**
`314ed6eb…`). The bundles are generated and not committed, so these are measures rather than blobs. **Linux CI at the
delivered head `638f4a404c376e1968ca252d79c15ed37e8923df` is run 178 (`51833497054`), `success` on attempt 1**, on two
`ubuntu-24.04` jobs — engine `160247507035` (`19:03:28Z`–`19:05:21Z`) and host `160248259649` (`19:05:23Z`–`19:14:23Z`) —
with `Upload browser failure diagnostics` the only step that did not run and every other step in both lanes `success`, so
the runner reproduces the unit, fixture-provenance, engine-browser, Blazor-interop, .NET, Playground and isolation measures
above; the run of the commit that records it is confirmed green out-of-band rather than transcribed into a further commit.

**The evidence artifact is versioned and published, and the original is retained.** `verification/WE-M1.4-P.4.3-R1/`
holds `p43-stages-r1.json` (**283 835** bytes `77b7885d80fefac6ff7a4d34ae3ac9f871c5629f4cf0324c68d0952958d9fb89`) and
`p43-stages-r1.md` (**31 223** bytes `9ca35ab8e6734753252f2406de9902d135faf99f53df200528a8d0e5a34d2790`) — the run §27
supersedes, whose identities §27 records; both files are pinned to LF by `.gitattributes` so the digests hold on every
checkout. They carry **median, p95, maximum, sample counts, outcome
counts, environment and artifact identities** for all **7** shapes and all **13** operations, the exact reproduction
command and configuration, and the disclaimer that the bytes are not reproducible across machines while the shape of
the claims is. **The P.4.3 baseline and its tool are retained unchanged as historical evidence**; the corrected baseline
is `WE-M1.4-P.4.3-R1-Performance-Baseline.md` and names what it supersedes rather than replacing it.

**Governance.** WE-M1.4-P.4.3-R1 is **implemented and Linux CI verified**; **formal architectural acceptance is not
claimed** — the directive stops at delivery and awaits review. The measurement contract the plan names is unchanged in
vocabulary and stage identity; what changed is that the implementation now ends where the contract says it ends, and
that the published figures are traceable to a run that verified them. **WE-M1.5, WE-M1.6 and M2 remain unauthorized.**

## 27. WE-M1.4-P.4.3-R1 final evidence closure (2026-12-26)

**What was accepted, and what was not.** The reviewing architect accepted **F02** (the stage-accounting contract), **F03**
(the disposal lifecycle) and the **TD-73** disposition recorded in §26. **F01 was not accepted**, and the remaining work it
named is the whole scope of this section: the benchmark had to show, per operation, that the *product* did what the cell
claims, not merely that a command was dispatched and ended in a status. **Closure reviewed head `c622a4ab2efeba777045a60f0df7c233e796df82`**,
the §26 delivery's transcription commit. **One file was changed: `tools/measure-m1-4-p43-stages.mjs`.** The engine artifact
is **byte-identical** at **389 325** bytes `fb1c5ba468e6b28ac00650feaf4d00db2c32cca0900cf6ec67aa016e874a3c69`, and the shared
browser layer (**238 148** bytes `9717b2e8…`) and Playground runtime (**55 406** bytes `02bdd807…`) are unchanged from §26's
head, because the tool is not compiled, published or imported by any product artifact or test. **No editing engine, transaction
architecture, projection architecture or history functionality was touched, and no test's assertions were changed. The browser layer and Playground runtime digests are the ones §26 records; the tool reports them in **bytes** (238 148 and 55 406) where §26
recorded the same artifacts in **characters** (238 146 and 55 332), because both bundles carry non-ASCII label text — the SHA-256
values are identical, which is the identity that matters.**

**27.1 — A status is not an outcome, and the §26 check could not see the difference.** §26's path verification proved that
the named command ran and ended in the status the cell names. The closure adds an **outcome read-back** to every cell whose
operation has an observable product, using **only interfaces the product already publishes** — the projection's own
`data-we-role="block"` roles, the P.2c selection inspector (`#we-playground-selection`, `{"action":"inspect"}`) and the
export envelope — and **every read is dispatched after the measurement window has been read and outside the timed span**,
so no figure now includes an inspection round trip and the window is still proven empty for every non-transaction iteration.

| Operation | Outcome the cell must now prove | Example of the published evidence |
|---|---|---|
| Paragraph merge | The block count falls by exactly one **and** the projected character count is unchanged, so no character was deleted to make the count look right | `blocks 401 -> 400, projected text unchanged at 100960 character(s)` |
| Horizontal / vertical navigation | The layer's **retained logical selection** actually moved, with its before and after positions named | `sections/0, blocks/0 @0 -> sections/0, blocks/1 @0` |
| Multi-block selection | The selection's two endpoints sit in **different blocks** | `selection crosses a block boundary: sections/0, blocks/0 @255 -> sections/0, blocks/1 @0 (forward)` |
| Document loading | The reloaded projection holds the fixture's own block and character counts | `reloaded projection holds the fixture's 400 block(s) and 100960 character(s)` |
| Serialization | The export envelope reports its own success, with the exported length and byte count | `canonical export ok: 135971 character(s), 135971 byte(s), preview 512 of them (truncated view, the document itself is not)` |

**27.2 — What the read-back found, and how each finding is held.** Three things, none of them smoothed over.

1. **Multi-block selection was not selecting across a block on the multi-block shapes.** Placing the caret at offset 0 and
   pressing Shift+ArrowRight then ArrowDown stays inside block 0 whenever the first paragraph wraps, so the cell measured a
   within-block selection under a name that means otherwise. The cell now places the caret at the **last character of block
   0** and extends by two forward steps, and publishes the boundary it crossed.
2. **Vertical navigation does not move the caret inside a single paragraph long enough to span many viewports.** On
   `large-long` (20 006 characters in one block) and `extended-long` (100 002 characters in one block), `ArrowDown` moves
   **neither the layer's retained logical selection nor Chromium's own caret** — both stay at offset 0, and offset 1 000 fails
   as well as offset 0 — while it works at 5 000 characters and on every multi-block shape. Those **2** cells publish a
   `pathMismatch` with their reason and **no figures of any kind**, and the behaviour is recorded as an open question rather
   than answered: **no navigation behaviour was changed by this closure.**
3. **A paragraph merge costs materially more than the split that made it reachable** — **125.7 ms** against **37.1 ms** on
   `extended-multi`, **35.0 ms** against **11.2 ms** on `large-multi`, reproduced across two independent runs. The §26 merge
   figures sit at the value a character deletion produces and were published without a read-back, so they cannot be claimed to
   have removed a boundary. The corrected figures are supported by the read-back and are published; the asymmetry belongs to
   **TD-73**, whose disposition is unchanged.

**27.3 — Not applicable is now an answer.** Multi-block selection on `medium-long`, `large-long` and `extended-long` publishes
**NOT APPLICABLE** naming the fixture's single projected block and its character count, with no figure of any kind, rather than
a zero or a within-block measurement.

**27.4 — A fixture open has to be proven, not clicked.** The closure's first full run skipped two cells because the page's
session had been reset underneath it: the projection *generation* moves **before** the rebuilt DOM is attached, and once the
session is gone the open control's payload is empty, so the click opens nothing while the generation still changes — every
later cell of that shape then measures an empty page, with `session-initialize / session initialized with no document` as the
page's last diagnostic. The tool now **re-arms the control from the fixture text, presses it, and waits for both the generation
change and a projection whose block and character counts equal the fixture's**, retrying up to three times and failing with
per-attempt evidence rather than measuring an empty page; a cell that cannot complete is reported as skipped and cannot end the
run. The cause of the reset is inferred (a Blazor reconnection against an empty control), and what is claimed here is only the
observable symptom and the fix.

**27.5 — Only affected cells were re-measured, and the merge is guarded by artifact identity.** The closure run measured the
**42** cells of the six affected operations across all **7** shapes and carried the other **49** from the §26 run, behind a
check that **throws unless the two runs' served artifact triples (asset, byte count, SHA-256) are identical** — carrying a
figure across runs is only valid if the bytes that produced it are the bytes being served. Every cell carries `provenance`
(`measured` or `carried`), and the report carries a `coverage` block: **91 cells, 42 measured by this run, 49 carried, 86
publishing figures, 56 with seven-stage figures, 3 not applicable, 2 path mismatches, 0 skipped, 37 outcome read-backs**.
**All 91 cells that publish figures ran 15 measured iterations after 3 warm-up iterations**, recorded in `environment`.
The report's schema `revision` is **1.1**, which is what distinguishes it from the §26 run's **1.0**.

**27.6 — Reconciled records.** The completion record and the performance baseline now state the containment facts the committed
JSON actually holds — **56** containment cells over **630** measured samples, **210** samples in the 14 formatting cells reported
as never measured, maximum residual **0.50 ms** at `large-multi/pastePlainText`, median-of-medians **0**, **0** negative residuals
— replacing §26's "maximum 0.20 ms" and "0 samples excluded", which were wrong about the run they described. The product owner's
performance objectives are recorded in `WE-M1.4-P.4.3-R1-Performance-Baseline.md` as **planning objectives**: a primary target of
comfortable editing of **10–20 US Letter page equivalents (≈30 000–60 000 characters)** and a desirable capability of usable
editing **beyond 50 pages**. They are **not** enforced document limits and **no CI timing assertion was added**; the band falls
between the two largest measured shapes, so the honest statement is that it is *bracketed*, not measured.

**27.7 — The published artifact at the closure head.** `verification/WE-M1.4-P.4.3-R1/` now holds `p43-stages-r1.json`
(**295 801** bytes `261df69bef7575efaf5b4a0d12987dd6d0b1edac9d6dde8055820ac7d4aea527`) and `p43-stages-r1.md` (**39 800**
bytes `31be03f45d279c05ddc7a235d80c67dad53c3d8e83c331efea6fe76f84c9c78c`), both pinned to LF by `.gitattributes`, generated
`2026-12-26T08:35:45.997Z` on HeadlessChrome `159.0.8154.6`, Node `v26.14.0`, Playwright `1.65.1`, `win32 10.0.26300 x64`,
with `supersedes` naming the §26 run's `generatedAt`. The §26 artifact's own identities remain in §26 above as the historical
record of the run that produced them, and **the P.4.3 baseline and its tool remain retained unchanged**.

**27.8 — Measures at the closure head.** No product source changed, so the §26 measures are the measures at this head and
**were not re-run locally**: strict typecheck exit **0**, **116 files / 2 946 tests**, engine browser smoke **4**, live Blazor
interop **9**, Chromium Playground **230 passed / 0 failed**, canonical fixtures **61** pinned files with **23** accept / **37**
refuse, default-production isolation green with the five development-only routes HTTP **404**, and .NET **130 passed / 0 failed**.
The Linux CI run of the closure commit re-executes all of them on both `ubuntu-24.04` lanes and is confirmed green; following this
repository's convention a run is recorded one commit behind itself, and because the closure changes no product artifact **no
further documentation-only CI transcription commit is initiated**.

**27.9 — Governance.** **TD-73 remains 🟠 MEDIUM and open** with its implementation resolution deferred to the WE-M1.5 history
architecture, and **TD-72 remains deferred and unchanged**; the technical debt register was not edited by this closure. **No
incremental rendering, document virtualization, transaction-architecture change, snapshot-architecture change or history/undo-redo
functionality was introduced, and no machine-dependent performance threshold was added to CI.** The closure is **delivered and
Linux CI verified**; **formal architectural acceptance of WE-M1.4-P.4.3-R1 as a whole is not claimed here** — delivery stops and
awaits review. **WE-M1.5, WE-M1.6 and M2 remain unauthorized.**

## 28. WE-M1.4-P.4.3 and WE-M1.4-P.4.3-R1 formal acceptance, and the WE-M1.5-CP0 planning delivery (2026-12-26)

**This section adds no case, re-produces no measure and initiates no CI transcription cycle.** It records the accepted
governance state of the P.4.3 measurement layer and the evidence requirements WE-M1.5 would have to satisfy, so that the
accepted plan and the proposed WE-M1.5 plan can be read together without either appearing to modify the other.

**28.1 — What is accepted.** **WE-M1.4-P.4.3** and **WE-M1.4-P.4.3-R1**, including the R1 **final evidence closure**, are
**formally accepted and closed** at head `d6778386ab5956fbfd9c1fea35b344be9984fa4c` by `milestones/WE-M1.4-P.4.3-Acceptance.md`.
Findings **F01**, **F02** and **F03** are closed — **F02**, **F03** and the **TD-73** disposition were accepted by the reviewing
architect at the R1 round (§26), and **F01** was closed by the outcome read-back work recorded at §27. The acceptance record
re-verified the committed evidence by re-hashing it on disk rather than restating its digests: `p43-stages-r1.json` **295 801**
bytes `261df69b…` and `p43-stages-r1.md` **39 800** bytes `31be03f4…` both match, and the engine is byte-identical at **389 325**
bytes `fb1c5ba4…`.

**28.2 — The verification rules this acceptance adopts for this layer.** They are the §26 and §27 rules, now binding on any
future measurement work in this repository rather than being that milestone's preference: a transaction **status is not an
outcome**, so every cell with an observable product reads that product back through the product's own published interfaces and
always **outside** the measured interval; a shape that cannot exercise an operation publishes **NOT APPLICABLE**; a cell that
did not exercise its path publishes a **path mismatch with its figures withheld**; gap accounting is **per-sample containment**,
never subtraction of independently calculated medians; a stage a path never reached renders as **never measured**; a
disposed session cannot acquire new retained samples while its refusal semantics are unchanged; and a measurement tool must
prove each served asset's SHA-256 against disk before measuring and refuse to measure against anything else.

**28.3 — WE-M1.5-CP0: proposed evidence requirements, not authorized cases.** WE-M1.5 is authorized at **planning scope only**
(2026-12-26). `milestones/WE-M1.5-VerificationPlan.md` states the cases WE-M1.5-A through -D would have to produce — byte-
identical restore per command kind, the **differential case** requiring chain replay and checkpoint adoption to agree exactly,
a negative fixture per certification condition, atomicity per refusal code, retention budgets with observable truncation,
selection restoration that refuses rather than relocates, the adversarial case in which the DOM is deliberately corrupted before
an undo, per-session independence, and a committed retention measurement at the primary workload in **both** the sparse-prose
and the run-mark-heavy shapes. **None of these cases exists, and none is authorized.** The inherited prohibitions in §2
of that plan are this plan's prohibitions unchanged: **PF-4** forbids any duration threshold in CI, **F08** forbids inferring
acceptability from the absence of a timing failure, and a figure from an unverified path remains worse than no figure.

**28.4 — What this section does not change.** **TD-73 remains 🟠 MEDIUM and open**, its implementation resolution deferred
until the WE-M1.5 history architecture has been established — **WE-M1.5-CP0 supplies that architecture without resolving TD-73
and without claiming it is resolvable**. **TD-72 remains 🟠 MEDIUM, deferred and unchanged.** **TD-74** — vertical navigation
inside a single paragraph spanning more than the viewport moving neither the layer's retained logical selection nor Chromium's
own caret, at **20 006** and **100 002** characters and at offsets **0** and **1 000**, working at **5 000** characters and on
every multi-block shape — is registered as deferred technical debt in `WE-TECHNICAL-DEBT.md` **§49** with **no resolution
milestone allocated**, and its two benchmark cells remain published as **path mismatches with no figures at all**. **No case,
expectation, allowance, refusal code or assertion in this accepted plan was changed**, no measure was re-run, and **no CI run
was initiated or transcribed.** **WE-M1.6 and M2 remain unauthorized.**
