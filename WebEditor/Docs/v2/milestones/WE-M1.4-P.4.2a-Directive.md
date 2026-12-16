# WE-M1.4-P.4.2a — Keyboard and Visual-Line Navigation

**Directive revision:** 1.0  
**Status:** Authorized for implementation  
**Prerequisites:** WE-M1.4-P.3 and WE-M1.4-P.4.1-R1 architectural acceptance  
**Baseline repository head:** `b826eece79c3aa3322621d829f81be60536d7e1d`
**Baseline Linux CI:** Run 132 (`49691327745`), successful.

---

## 1. Objective

Extend WebEditor v2 with practical keyboard navigation comparable to conventional document editors.

The product owner reported that Up and Down arrow keys do not move the caret. This is an acknowledged limitation of the accepted P.3 implementation.

Implement vertical navigation, visual-line navigation, word navigation, document-boundary navigation and corresponding selection extension.

Preserve all accepted editing, selection, coordinate conversion, projection integrity and lifecycle guarantees.

This milestone introduces navigation capabilities only. It does not introduce new document mutation commands.

## 2. Architectural requirements

### 2.1 Canonical authority

- The canonical document remains the sole source of document content.
- Canonical positions and selections remain the authoritative editing coordinates.
- Browser geometry is presentation information, not canonical document state.
- Every navigation destination must be validated through the existing coordinate bridge and canonical engine.
- Do not fabricate, clamp or silently normalize invalid canonical coordinates.
- Do not introduce DOM geometry or visual-line concepts into the canonical engine.
- Do not modify the DJSON specification.

### 2.2 Navigation is not mutation

A successful navigation operation may update:

- The current canonical selection.
- The native browser selection.
- Bounded browser-local navigation state.
- Scroll position where necessary.
- Bounded diagnostic information.

It must not:

- Invoke `applyTransaction`.
- Modify canonical document content.
- Create a new canonical snapshot.
- Increment the snapshot generation.
- Rebuild the document projection.
- Increment the projection generation.
- Create undo/redo history.
- Modify authored DOM content.

### 2.3 Layer responsibilities

The browser editing layer owns:

- Keyboard intent classification.
- Visual-line discovery.
- Caret geometry.
- Preferred horizontal caret position.
- Word-navigation policy.
- Selection extension orchestration.
- Navigation-related scrolling.

The existing coordinate bridge owns validated conversion between native DOM coordinates and canonical positions.

The canonical engine owns canonical coordinate validity, grapheme boundaries, logical document ordering and selection construction.

The Playground provides verification and diagnostics only. Navigation must not be implemented as Playground-specific behavior.

## 3. WP0 — Source investigation and navigation contract

Before implementation, inspect:

- The accepted P.3 interaction contract.
- The existing keyboard event dispatcher.
- The selection controller.
- The DOM coordinate bridge.
- Projection integrity and generation checks.
- Existing logical Left/Right navigation.
- Existing native selection restoration and scrolling behavior.
- Existing canonical engine position and selection APIs.
- Existing v1 keyboard navigation behavior where useful.

Identify which browser APIs are appropriate for visual navigation and caret geometry.

Evaluate relevant APIs, including:

- DOM Range geometry.
- `caretPositionFromPoint`.
- `caretRangeFromPoint`, where supported.
- Native Selection navigation facilities, where appropriate.
- `Intl.Segmenter` for word segmentation.

Do not assume that these APIs have identical behavior across browsers.

Native selection navigation may be used only as a controlled, qualified browser mechanism. It must not become an independent editing authority or bypass canonical validation.

Document the selected approach, browser compatibility assumptions, resource limits and refusal behavior.

Establish a normative navigation contract before implementing the remaining work packages.

If the selected approach requires changing the canonical engine or weakening an accepted P.3 contract, stop and request architectural guidance.

## 4. WP1 — Keyboard intent classification

Extend the existing keyboard dispatcher to recognize the following navigation intents.

| Input | Intent |
|---|---|
| Left / Right | Existing logical grapheme movement |
| Shift + Left / Right | Existing logical selection extension |
| Up / Down | Previous/next visual line |
| Shift + Up / Down | Vertical selection extension |
| Home / End | Current visual-line start/end |
| Shift + Home / End | Extend to visual-line boundary |
| Ctrl + Left / Right | Previous/next word boundary |
| Ctrl + Shift + Left / Right | Extend to word boundary |
| Ctrl + Home / End | Document start/end |
| Ctrl + Shift + Home / End | Extend to document boundary |

The primary required modifier behavior is Windows Ctrl-based navigation.

Document macOS modifier behavior separately. Do not claim macOS support without corresponding verification.

### Ownership requirements

Before handling an intent:

1. Establish the active browser session and projection.
2. Verify event ownership and relevant focus.
3. Verify current projection integrity.
4. Obtain and validate both native selection endpoints.
5. Verify snapshot and projection generations.
6. Establish the authoritative canonical selection.

Preserve the accepted P.3 event ownership and refusal rules.

Foreign events must remain untouched.

Owned navigation intents must not fall through to uncontrolled native navigation when the implementation refuses them.

Preserve existing handling of unsupported keyboard combinations, IME composition and mutation-related events.

Do not intercept ordinary keyboard interaction with toolbar controls or other non-document inputs.

## 5. WP2 — Visual geometry and line resolution

Implement a bounded browser-local visual geometry mechanism.

The mechanism must support:

- Wrapped text.
- Multiple formatted runs on one visual line.
- Explicit line breaks.
- Empty paragraphs.
- Ordinary paragraph boundaries.
- Different supported font sizes and line heights in rendered content.
- Supported inline atomic elements.
- Responsive document widths.
- Scrolled document positions.

A visual line is a rendered presentation concept. It is not equivalent to a canonical paragraph, text run or structural block.

### Geometry requirements

- Measure geometry from the current valid projection.
- Distinguish viewport-relative coordinates from document-relative coordinates.
- Handle browser subpixel geometry.
- Account for different line heights.
- Do not assume that each DOM text node occupies one visual line.
- Do not assume a fixed character width.
- Do not assume that all text runs share the same baseline or height.
- Do not depend on authored text length as a substitute for visual geometry.

Any browser hit-test result must be converted and validated through the existing coordinate bridge.

A hit-test result outside the active projection, inside an unsupported placeholder or at an invalid canonical boundary must not be accepted as a caret destination.

Where a visual line contains no eligible caret destination, follow the explicitly documented structural navigation policy or return a typed refusal.

Do not silently jump to an unrelated document location.

## 6. WP3 — Vertical navigation

Implement Up and Down navigation using the current visual caret location.

### 6.1 Preferred horizontal position

Maintain a bounded browser-local preferred horizontal caret position.

When a vertical navigation sequence begins:

- Establish the preferred horizontal position from the current validated caret geometry.
- Find the previous or next eligible visual line.
- Select the valid caret destination nearest the preferred horizontal position.
- Preserve the preferred horizontal position across successive vertical movements.

Moving through a shorter line must not permanently replace the preferred horizontal position with that line's endpoint.

### 6.2 Preferred-position lifecycle

Reset or invalidate the preferred horizontal position when appropriate, including:

- Mouse-driven caret or selection changes.
- Horizontal navigation.
- Home/End navigation.
- Word navigation.
- Document-boundary navigation.
- Canonical document mutation.
- Document replacement.
- Projection replacement.
- Relevant layout changes.
- Loss of selection ownership.
- Session disposal.

Do not reset the preferred position merely because a delayed native `selectionchange` event reports the selection just restored by vertical navigation.

Integrate with the existing restoration-event qualification mechanism.

The preferred position must not retain obsolete DOM references, snapshots or projection objects.

### 6.3 Document boundaries

At the first or last eligible visual line, return a deterministic boundary no-change result when no further movement is possible.

Do not wrap navigation to the opposite end of the document.

### 6.4 Structural boundaries

Define the behavior when navigating:

- Between ordinary paragraphs.
- Into and out of headings.
- Into and out of supported code content.
- Across empty paragraphs.
- Around unsupported or read-only structural placeholders.
- Within existing addressable nested content.
- Across table cells and list items.

Do not infer canonical story adjacency solely from visual proximity.

Complex table-specific keyboard navigation is not authorized. Where the existing contracts cannot establish a valid structural destination, return a documented refusal.

## 7. WP4 — Visual-line Home and End

Implement:

- Home: move to the start of the current visual line.
- End: move to the end of the current visual line.
- Shift + Home: extend selection to the visual-line start.
- Shift + End: extend selection to the visual-line end.

For wrapped paragraphs, Home and End must target the current rendered line rather than the entire paragraph.

At an ambiguous soft-wrap boundary, preserve sufficient browser-local presentation information to distinguish the preceding line's end from the following line's start where the browser permits it.

Do not change canonical affinity semantics to represent visual layout.

Handle explicit line breaks, empty paragraphs and formatted-run boundaries.

Smart indentation navigation, repeated Home cycling and code-editor-specific behavior are excluded.

## 8. WP5 — Word navigation

Implement Ctrl + Left and Ctrl + Right using an explicitly defined Unicode-aware word-boundary policy.

Implement the corresponding Shift combinations.

Evaluate `Intl.Segmenter` with word granularity as the initial browser-local segmentation mechanism.

### Requirements

- Do not use ASCII-only regular expressions as the complete word-navigation algorithm.
- Do not split surrogate pairs.
- Do not split grapheme clusters.
- Do not normalize authored Unicode text.
- Do not treat formatting-run boundaries as automatic word boundaries.
- Preserve canonical document ordering.
- Validate every destination through existing engine APIs.
- Keep segmentation and text inspection within documented resource limits.

Define behavior for:

- Ordinary words.
- Whitespace.
- Consecutive whitespace.
- Punctuation.
- Apostrophes and hyphens.
- Numbers.
- Korean text.
- Japanese and Chinese text.
- Combining characters.
- Emoji.
- Explicit line breaks and tabs.
- Inline atomic elements.
- Paragraph boundaries.

Word-navigation behavior may differ from Microsoft Word or operating-system-specific editors. The selected policy must be deterministic within the supported browser and segmentation environment and documented with representative examples.

Do not claim locale-independent segmentation where the underlying browser implementation is locale-dependent.

Existing Unicode documents must support navigation even though IME text entry remains deferred to P.4.2b.

## 9. WP6 — Document-boundary navigation

Implement:

- Ctrl + Home.
- Ctrl + End.
- Ctrl + Shift + Home.
- Ctrl + Shift + End.

Use existing canonical story ordering and position APIs to identify the first and last eligible caret destinations in the active supported document story.

Do not assume that the first or last DOM text node is the correct canonical destination.

Do not cross unsupported story boundaries or select an inaccessible placeholder.

If the existing engine cannot establish the required boundary without an architectural change, document the limitation and request guidance rather than inventing a new canonical traversal contract.

## 10. WP7 — Selection semantics and restoration

### 10.1 Collapsed selection

Ordinary navigation moves the caret to a validated destination.

The resulting canonical selection remains collapsed.

### 10.2 Noncollapsed selection

Preserve the existing accepted Left/Right collapse behaviour.

For the newly introduced navigation operations, establish an explicit collapse-and-move policy before implementation.

Use the current focus endpoint as the reference for visual-line, word and document-boundary operations unless the approved navigation contract specifies a different behavior.

Do not accidentally perform an additional grapheme or line movement as a side effect of collapsing a selection.

Document the behavior and verify it with forward and backward selections.

### 10.3 Shift navigation

Shift-modified navigation must:

- Preserve the original canonical anchor.
- Move only the focus endpoint.
- Recompute canonical selection direction and ordered range.
- Support extension and reduction.
- Support crossing the anchor and reversing direction.
- Preserve valid affinity semantics.
- Restore the native selection in the correct direction.

Do not reconstruct a selection from an unordered DOM Range when doing so would lose anchor/focus direction.

### 10.4 Restoration failure

Validate both destination endpoints before publishing the new canonical selection.

Reuse the existing qualified native selection restoration path.

If restoration fails:

- Preserve the previous selection only when it remains independently valid.
- Otherwise clear the active selection and report a typed unavailable or refusal result.
- Do not fabricate a caret.
- Do not silently relocate the selection.
- Do not mutate canonical document content.

### 10.5 Toolbar and editing integration

Navigation must not leave a stale formatting command target active.

After navigation, toolbar state must reflect the current canonical selection.

Preserve the accepted command-target ownership, invalidation and consumption rules.

Verify that typing, deletion and formatting immediately after navigation operate at the newly established canonical position.

## 11. WP8 — Scrolling and caret visibility

Ensure that successful keyboard navigation keeps the active caret or selection focus reasonably visible.

Reuse the existing scrolling mechanism where practical.

Requirements:

- Scroll only when needed.
- Avoid unnecessary horizontal or vertical jumps.
- Do not scroll the document back to an obsolete caret.
- Preserve the user's preferred horizontal caret position during vertical scrolling.
- Avoid asynchronous smooth-scroll races during repeated keyboard navigation.
- Support the existing flow-based Playground workspace.
- Preserve normal scrolling outside the editor.

Do not introduce a new pagination or scrolling architecture.

Page Up/Down navigation and comprehensive horizontal scrolling improvements remain deferred.

## 12. WP9 — Resource bounds and performance

Visual navigation introduces browser geometry queries that may trigger layout work.

Establish explicit bounded resource accounting for:

- Geometry queries.
- Candidate caret positions.
- Visual-line searches.
- Text inspected for word segmentation.
- Structural traversal.
- Coordinate bridge conversions.
- Delegated engine calls.
- Retained geometry or navigation caches.

Do not perform an unrestricted full-document scan for every navigation keypress.

Do not create one DOM Range for every character of a long document on every keypress.

Prefer local and bounded discovery around the current caret.

If caching is introduced:

- Qualify it by the active snapshot and projection.
- Invalidate it when relevant layout changes occur.
- Account for its retained entries.
- Release obsolete DOM references.
- Do not retain unbounded historical geometry.
- Do not duplicate complete canonical text unnecessarily.

Existing engine and coordinate-bridge allowances must not be increased to conceal inefficient navigation.

If a new browser-local geometry allowance is necessary, document its purpose, accounting, default, hard maximum and typed exhaustion behavior.

Resource exhaustion must preserve canonical content and leave selection state either valid or explicitly unavailable.

## 13. WP10 — Diagnostics

Extend the existing bounded diagnostic facilities where necessary.

Navigation diagnostics should identify:

- Recognized intent.
- Ownership disposition.
- Navigation result: moved, no-change or refused.
- Refusal reason.
- Current snapshot and projection generations.
- Source and destination canonical coordinates.
- Preferred horizontal position, where applicable.
- Geometry-query and candidate counts.
- Relevant resource-limit information.

Diagnostics must not retain native DOM nodes, complete snapshots, unbounded geometry collections or full document content.

Do not add another permanent toolbar or developer panel solely for navigation.

## 14. WP11 — Regression verification

### 14.1 Inherited baseline

Preserve the complete accepted R1 closure baseline:

| Suite | Baseline |
|---|---:|
| TypeScript unit tests | 2,657 |
| TypeScript test files | 111 |
| .NET tests | 130 |
| Pinned upstream fixtures | 53 |
| Engine browser tests | 4 |
| Live Blazor integration tests | 9 |
| Playground browser tests | 144 |

All inherited P.3 ownership, editing authorization, transaction, clipboard, selection, integrity and lifecycle guarantees remain applicable.

Tests that previously asserted that an authorized navigation intent was unsupported may be updated to assert its newly authorized behavior.

Document each such change. Do not remove or weaken unrelated behavioral assertions.

## 14.2 Required navigation coverage

Add focused unit and real-browser coverage for at least the following scenarios.

**Vertical movement**

1. Down within a wrapped paragraph.
2. Up within a wrapped paragraph.
3. Movement between ordinary paragraphs.
4. Movement into and out of an empty paragraph.
5. Preferred horizontal position across a shorter line.
6. Preferred horizontal position across multiple formatted runs.
7. Movement across an explicit line break.
8. First and last visual-line boundaries.
9. Repeated navigation in a long document.
10. Navigation after viewport resizing.

**Selection extension**

11. Shift + Down extension.
12. Shift + Up extension.
13. Vertical selection reduction.
14. Crossing the anchor and reversing selection direction.
15. Navigation from an existing forward selection.
16. Navigation from an existing backward selection.

**Visual-line boundaries**

17. Home within a wrapped paragraph.
18. End within a wrapped paragraph.
19. Shift + Home.
20. Shift + End.
21. Ambiguous soft-wrap boundaries.
22. Empty-paragraph Home/End.

**Word and document boundaries**

23. Ctrl + Left/Right with ordinary words.
24. Word navigation across formatting-run boundaries.
25. Whitespace and punctuation behavior.
26. Korean, Japanese and Chinese text navigation.
27. Combining characters and emoji.
28. Ctrl + Shift word selection.
29. Ctrl + Home/End.
30. Ctrl + Shift + Home/End.

**Ownership and integration**

31. Navigation outside the editor remains untouched.
32. Navigation with invalid or straddling native selection is refused.
33. Navigation with stale projection ownership is refused.
34. Pending unauthorized DOM mutation cannot authorize navigation.
35. Resource exhaustion produces a bounded refusal.
36. Document replacement invalidates navigation state.
37. Projection replacement invalidates navigation state.
38. Session disposal releases navigation state.
39. Typing immediately after vertical movement.
40. Deletion immediately after word movement.
41. Formatting after keyboard selection extension.
42. Scrolling keeps the active caret visible.
43. Navigation respects the existing editing-disabled policy.
44. Navigation does not activate a stale toolbar command target.

Use actual keyboard events and native selection behavior in real-browser tests wherever practical.

Synthetic tests are appropriate for deterministic lifecycle, resource and failure-path verification.

### 14.3 Independent correctness evidence

Tests must not derive their expected destinations exclusively from the implementation under test.

Use controlled fixtures with independently specified canonical coordinates, expected selection direction and verifiable visual-line relationships.

For visual tests, account for legitimate font and viewport differences without accepting arbitrary caret destinations.

Assert that navigation-only operations preserve:

- Canonical serialized bytes.
- Snapshot identity.
- Snapshot generation.
- Projection identity.
- Projection generation.
- Authored DOM content.
- Transaction invocation count.

Verify that the transaction invocation count remains unchanged during navigation.

### 14.4 Browser compatibility

Run the repository's existing required browser verification environment.

Perform additional browser smoke verification where practical, particularly Microsoft Edge or Chromium and Firefox.

Document the actual browser and operating-system coverage.

Do not claim cross-browser compatibility solely from Chromium automation.

## 15. Artifact and packaging requirements

The canonical engine must remain byte-identical to the accepted baseline:

- Size: `389556`
- SHA-256: `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Inherited shared browser layer:

- Size: `164036`
- SHA-256: `baeb99bd1f87c59564e41dee26b91723c75002aac514e637aa1391c97d6bdfa5`

Inherited Playground runtime:

- Size: `47699`
- SHA-256: `095c0d5c6abf11806561c14910b435de19759c018990b471e478e282e98a2ce1`

Changes to the shared browser layer are authorized.

Playground changes are authorized only where needed for navigation verification, diagnostics or supporting presentation.

Report changed artifact sizes, hashes and justifications.

Preserve:

- Shared canonical runtime identity.
- Served artifact identity.
- Development-only tooling boundaries.
- Default-production isolation.
- Existing production v1 editor behavior.

Complete full local verification and successful Linux CI.

## 16. Manual product-owner verification

Provide a representative sample document containing:

- Long wrapped paragraphs.
- Short paragraphs.
- Empty paragraphs.
- Multiple formatted text runs.
- Explicit line breaks.
- Korean text.
- Mixed Latin and Korean text.
- Combining characters and emoji.

Provide instructions for verifying:

1. Repeated Up/Down navigation.
2. Preferred horizontal position through short lines.
3. Movement between paragraphs.
4. Shift + Up/Down selection.
5. Home/End on wrapped lines.
6. Ctrl + Left/Right.
7. Ctrl + Home/End.
8. Typing at a destination reached by navigation.
9. Formatting a keyboard-created selection.
10. Scrolling and viewport resizing.

Do not require Korean keyboard input during this milestone. Korean text may be loaded through a prepared sample or existing supported plain-text insertion.

IME composition is explicitly reserved for P.4.2b.

## 17. Explicit exclusions

The following are not authorized:

- Canonical engine changes.
- DJSON specification changes.
- IME composition.
- Pending marks.
- Undo/redo or history.
- Rich clipboard.
- New formatting capabilities.
- Foreground-color/highlight compatibility correction.
- Paragraph or block formatting extensions.
- Image editing.
- Table-specific editing or navigation commands.
- Page Up/Down navigation.
- Comprehensive bidirectional visual-navigation redesign.
- Pagination or fixed-layout editing.
- Incremental rendering redesign.
- Production article editor integration.
- Changes to the existing v1 editor.

Preserve existing logical Left/Right behavior, including its documented limitations.

Do not claim complete bidirectional or vertical-writing-mode navigation support without a separately approved contract.

## 18. Deliverables

Preserve this directive verbatim in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.4.2a-Directive.md`

Provide:

1. Navigation contract and browser API evaluation.
2. Completed shared browser navigation implementation.
3. Keyboard intent and modifier support matrix.
4. Visual-line and word-boundary behavior specification.
5. Preferred-position lifecycle specification.
6. Structural navigation support and refusal matrix.
7. Resource accounting and performance evidence.
8. Unit and real-browser regression evidence.
9. Manual product-owner verification sample and instructions.
10. Artifact identities.
11. Successful Linux CI evidence.
12. `WE-M1.4-P.4.2a-Completion.md`.

Reconcile the existing interaction contract, verification plan, functional parity matrix, roadmap, migration log, architecture records and technical-debt register where applicable.

Record any architectural decisions, implementation deviations, unsupported cases and unresolved limitations.

## 19. Acceptance and governance

P.4.2a is eligible for architectural acceptance when:

- The authorized navigation capabilities are implemented and verified.
- Navigation remains independent of canonical document mutation.
- Existing ownership and lifecycle guarantees remain intact.
- The canonical engine remains byte-identical.
- Resource usage is explicitly bounded.
- The complete inherited regression baseline remains satisfied.
- Linux CI passes.

Product-owner usability verification remains a separate acceptance gate.

If an architectural blocker is discovered, preserve the accepted baseline and request guidance.

Only P.4.2a is authorized under this directive.

Do not begin P.4.2b, DJSON formatting interoperability, P.4.3, M1.5, M1.6 or M2 without a subsequent implementation directive.
