# WE-M1.4-P.3 — Interactive Editing and Basic Formatting

**Revision:** 1.0
**Repository:** MarbleTree/WebEditor
**Baseline:** `822c8c0d6b61d3673f4a89a3cdda7055ee90a383`
**Baseline CI:** Run 107 (`49086291862`), successful
**Status:** Authorized for implementation

---

## 1. Objective

Deliver a genuinely interactive, browser-based document editor through the existing development Playground.

The user must be able to create and modify document content using normal mouse, keyboard, formatting toolbar and basic clipboard interactions.

This milestone consumes the accepted canonical transaction engine and P.2 interaction foundation. It is not another canonical engine development milestone.

The canonical DJSON snapshot remains the sole authoritative document state.

### 1.1 Governing documents

Read the current repository versions of:

- WE-M1.4 canonical transaction contracts.
- WE-M1.4-P Architecture.
- WE-M1.4-P InteractionContract.
- WE-M1.4-P RenderingCoverage.
- WE-M1.4-P VerificationPlan.
- WE-M1.4-P ImplementationPlan.
- WE-M1.4-P.2c-R1 Directive.
- WE-M1.4-P.2c-R1 Acceptance.
- ADR-012.
- Project governance, roadmap and technical-debt register.

This directive supplies the P.3 implementation authorization and explicitly resolves conflicting older interaction rules where identified below.

Do not infer missing architectural requirements from amendment identifiers.

### 1.2 Architectural constraints

- DJSON is authoritative; DOM is a projection.
- All document mutations go through accepted canonical transactions.
- Browser interaction remains browser-local.
- No per-keystroke Blazor or server round trip.
- No direct mutation of canonical document objects.
- No importing edited DOM as document content.
- No parallel document model.
- No competing Unicode segmentation implementation.
- No canonical engine or upstream DJSON specification changes.
- Development tooling remains excluded from default production publication.

---

## 2. WP0 — Preparation and inherited findings

Preserve this directive verbatim in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.3-Directive.md`

Create a P.3 implementation plan mapping the work packages and acceptance requirements to the existing source structure.

### 2.1 F-P3-01: Current editor ownership

Correct the inherited `ownsCaret()` behavior.

An existing canonical selection alone is insufficient to establish ownership of a keyboard or editing event.

Before intercepting an event, establish:

- Current session and projection availability.
- Current native selection ownership.
- Both endpoints inside the current projection.
- Valid snapshot and projection generations.
- Applicable event-target and focus ownership.
- Exact canonical selection resolution.

An outside or straddling native selection must not authorize a document mutation.

Formatting toolbar interaction is a separate, explicitly owned command path described in WP5.

### 2.2 F-P3-02: Event authority and cancellation

Establish one authoritative event path per editing intent.

Do not rely on listener registration order as the mechanism preventing duplicate dispatch.

Use the following policy:

| Event | Primary authority |
|---|---|
| Ordinary text insertion | `beforeinput` |
| Backspace and Delete | `keydown` |
| Enter | `keydown` |
| Left/Right and Shift navigation | `keydown` |
| Copy, cut and paste | Clipboard events |
| Formatting | Explicit toolbar commands |
| Unexpected native mutation | `input` and mutation observation |

For editor-owned mutation intents:

- Cancel supported cancelable events before dispatch.
- Cancel unsupported cancelable mutation events.
- Never allow native mutation as a fallback after engine refusal.
- Prevent duplicate dispatch from secondary events.
- Treat non-cancelable unexpected mutation as a recovery condition.

For editor-owned navigation:

- Left/Right and Shift variants use the accepted canonical navigation path.
- Cancel native default behavior when handling these keys, including typed refusals.
- Unsupported visual, vertical, word and page navigation must be explicitly diagnosed and canceled within the owned editing context.
- Home/End remain deferred for P.3; do not approximate visual-line behavior.

Outside the editor, do not intercept unrelated keyboard, navigation or clipboard events.

Reconcile the older conflicting InteractionContract rules accordingly.

### 2.3 F-P3-03 and F-P3-04

Preserve the accepted documentation corrections:

- Preparation-time text verification uses the projection text allowance.
- Offset-map construction uses the applicable index allowance.
- Generation-proof reuse is not a claim of constant total navigation complexity.

### 2.4 Scope and planning

WP0 does not require another architectural checkpoint.

Proceed through WP1–WP7 unless a genuine canonical capability gap or contract conflict prevents implementation.

Do not silently expand engine behavior to resolve such a gap. Report the blocker and its affected functionality.

---

## 3. WP1 — Controlled editing and transaction dispatch

### 3.1 Controlled editing host

Activate controlled `contenteditable` behavior in the development Playground.

Native editing capability is an input mechanism, not document authority.

The editor must:

1. Observe the browser editing intent.
2. Establish current ownership.
3. Resolve the exact canonical selection.
4. Cancel native mutation.
5. Construct an accepted canonical command.
6. Dispatch through one session-level transaction path.
7. Adopt the accepted result.
8. Re-project and restore selection.

Do not use `document.execCommand`.

### 3.2 Canonical transaction dispatcher

Create or extend a browser-session dispatcher consuming the published canonical engine APIs.

Use the seven existing command kinds:

- `insertText`
- `deleteSelection`
- `replaceSelection`
- `splitBlock`
- `mergeBlocks`
- `setMarks`
- `clearMarks`

Use `applyTransaction` exactly once for an accepted editing intent.

No speculative document mutations or intermediate snapshots may become authoritative.

### 3.3 Transaction outcomes

**Applied:**

- Adopt the accepted result snapshot.
- Advance snapshot generation.
- Prepare and publish the corresponding projection.
- Map the selection using accepted mapping APIs.
- Restore the resulting canonical selection.

**No-change:**

- Preserve snapshot identity.
- Preserve valid selection.
- Do not unnecessarily rebuild the projection.

**Refused:**

- Preserve the origin snapshot.
- Preserve the previous selection only while valid, or safely restore it.
- Publish a bounded typed diagnostic.
- Do not fall back to native editing.

**Applied result with unmappable selection:**

- Preserve the applied canonical result.
- Clear unavailable selection state.
- Publish `playground.selectionUnmappable`.
- Never fabricate or silently relocate a caret.

**Applied result with projection failure:**

- Keep canonical and displayed state explicitly distinguished.
- Do not continue editing against a stale projection.
- Publish a typed failure and enter a safe non-editable state until successful projection recovery.
- Do not silently roll back an accepted canonical result.

### 3.4 Text insertion

Support ordinary `beforeinput` text insertion using `event.data`.

For a collapsed selection, dispatch `insertText`.

For a noncollapsed selection, dispatch `replaceSelection`.

Use canonical mapping for post-insertion caret placement.

Preserve insertion-format inheritance according to the existing engine affinity rules.

Do not implement pending typing marks.

Support valid Unicode text through the accepted engine constraints. IME composition remains unsupported.

---

## 4. WP2 — Deletion and selection replacement

### 4.1 Backspace and Delete

For a noncollapsed selection, use `deleteSelection`.

For a collapsed selection:

- Backspace resolves the preceding grapheme boundary.
- Delete resolves the following grapheme boundary.
- Construct the deletion selection using accepted cursor and selection APIs.
- Dispatch the corresponding canonical command.

Deletion must operate on grapheme boundaries, not arbitrary UTF-16 units or individual code points.

Do not introduce a second grapheme segmentation algorithm.

### 4.2 Boundary behavior

When Backspace is pressed at a paragraph start, or Delete at a paragraph end, determine whether the adjacent paragraph can be merged under the accepted engine contract.

If compatible, use `mergeBlocks`.

If incompatible or unsupported, refuse safely.

Do not infer structural compatibility from visual adjacency alone.

### 4.3 Selection replacement

Typing over a selected range must replace that range through `replaceSelection`.

Cover forward and backward selections, formatted runs, Unicode text and engine-authorized cross-container cases.

Do not expand canonical cross-container mutation support.

### 4.4 Required verification

Include:

- Single-character deletion.
- Selected-range deletion.
- Replacement of selected text.
- Emoji and combining-character deletion.
- Deletion adjacent to formatting boundaries.
- Empty paragraph boundaries.
- Unsupported structural and protected-content refusals.

---

## 5. WP3 — Paragraph editing

### 5.1 Enter

Support Enter at a valid collapsed caret in an engine-authorized paragraph.

Use `splitBlock` with a valid session-authored `newId`.

Preserve the original block identity according to the accepted engine contract.

Place the resulting caret at the beginning of the new tail paragraph through canonical mapping.

Use the previously approved deterministic, bounded session-local ID allocation policy.

Do not introduce random IDs or timestamp-derived authored identities.

### 5.2 Paragraph merging

Support:

- Backspace at the beginning of a compatible paragraph.
- Delete at the end of a compatible paragraph.

Use `mergeBlocks`.

Restore the caret at the canonical join position.

### 5.3 Restrictions

- Enter over a noncollapsed selection remains explicitly refused.
- Shift+Enter soft-break insertion remains deferred.
- Tab insertion remains deferred.
- Do not substitute literal tab or newline characters for canonical inline structures.
- Do not add heading conversion, list creation or unsupported block transformations.
- Preserve existing protected-content and structural restrictions.

### 5.4 Empty paragraphs

Preserve the resolved TD-68 behavior.

A newly created empty paragraph must be clickable, navigable and editable.

No authored placeholder text is permitted.

The caret affordance must remain presentation-only and must not appear in exported DJSON or clipboard text.

---

## 6. WP4 — Basic inline formatting

### 6.1 Required formatting controls

Implement the following existing canonical mark capabilities end to end:

| User feature | Canonical mark |
|---|---|
| Bold | `bold` |
| Italic | `italic` |
| Underline | `underline` |
| Strikethrough | `strike` |
| Superscript | `superscript` |
| Subscript | `subscript` |
| Text color | `color` |
| Highlight | `highlight` |
| Hyperlink | `link` |

Use `setMarks` and `clearMarks`.

The existing canonical mark payload definitions remain authoritative.

Do not invent new mark properties, color representations or style semantics.

### 6.2 Formatting behavior

For a valid noncollapsed selection:

- Apply the selected formatting.
- Remove the selected formatting.
- Preserve unrelated marks.
- Preserve anchor, focus and selection direction.
- Preserve authored text.
- Re-project and restore the selected range.

For toggle controls:

- If all applicable selected text has the requested mark, remove that mark.
- Otherwise apply the requested mark to the applicable selected text.
- Determine the current state through accepted snapshot queries.
- Do not inspect rendered CSS as canonical formatting authority.

For color, highlight and hyperlinks, use explicit validated mark payloads.

Respect existing URI safety policies. Editing hyperlinks must not cause navigation.

### 6.3 Text color and highlighting

These are explicit product requirements.

Verify that supported canonical color and highlight values produce visible formatting in the Playground.

Provide a small supported color palette and a removal option.

Custom color entry is optional and permitted only where the existing canonical representation supports it safely.

If existing rendering coverage cannot display a supported canonical value, correct the browser renderer within the existing representation and safety contract.

Do not claim support for a color value that is merely stored but not visibly rendered.

### 6.4 Clear formatting

Provide a clear-formatting command that removes the authorized, exposed formatting marks.

Do not remove:

- Deferred mark kinds.
- Revision-family metadata.
- Protected content.
- Unsupported extension metadata.
- Unrelated block or document properties.

Document the exact mark kinds cleared by the control.

### 6.5 Collapsed selection restriction

Formatting controls requiring a selected range must be disabled when the selection is collapsed or unavailable.

The command dispatcher must retain a typed refusal backstop.

Do not implement pending typing marks, browser-only formatting state or hidden mark inheritance overrides.

### 6.6 Deferred formatting

Font family, font size, paragraph alignment, heading conversion, list authoring and advanced styles remain outside P.3.

The other already authorized canonical mark kinds may remain readable and preserved without requiring new toolbar controls in this milestone.

---

## 7. WP5 — Practical formatting toolbar

### 7.1 User interface

Add a practical editing toolbar to the development Playground.

Provide controls for the required WP4 formatting capabilities, including clear formatting and color/highlight removal.

Keep the diagnostic controls available, but visually separate them from normal document editing.

The user should be able to test formatting without manually constructing canonical commands or entering JSON.

### 7.2 Selection preservation

Toolbar interaction must not accidentally discard the intended document selection.

For simple pointer-operated formatting controls, preserve the native selection where practical.

For controls requiring focus, such as hyperlink entry or a color selector:

- Capture an explicitly owned, bounded command-target selection.
- Qualify it by snapshot and projection generation.
- Revalidate it before dispatch.
- Reject stale or invalid targets.
- Release it after completion, cancellation, unrelated document replacement or disposal.

This is a transient command target, not a second active editor selection.

Do not weaken the P.2c-R1 rule that outside native selections clear active canonical selection ownership.

Do not allow unrelated keyboard events to use a retained toolbar command target.

### 7.3 Toolbar state

Expose at least:

- Enabled or disabled.
- Applied.
- Not applied.
- Mixed formatting where applicable.

Derive these states from canonical selection content.

Bound the work required to inspect selected content using existing applicable resource limits.

When inspection cannot complete within those limits, report an unavailable state rather than an inaccurate formatting state.

### 7.4 Real user interaction

Verify actual mouse clicks on formatting controls.

Do not use only programmatic button clicks to avoid native selection behavior.

Verify keyboard-accessible toolbar operation and focus return where practical.

### 7.5 Existing WebEditor v1

Inspect the existing v1 toolbar for useful interaction patterns and reusable UI components.

Reuse suitable components only when they can operate through the canonical v2 command path.

Do not import the v1 DOM-mutation editing architecture.

Do not modify or replace the working v1 production editor during P.3.

---

## 8. WP6 — Basic clipboard operations

### 8.1 Copy

Support plain-text copying of an authorized canonical selection.

Construct clipboard text from canonical document content, not `innerHTML` or uncontrolled DOM selection text.

Preserve supported textual content and structural separators according to the approved clipboard contract.

If selected content cannot be represented faithfully under the supported plain-text policy, refuse explicitly rather than silently omit it.

### 8.2 Cut

Use the same canonical plain-text extraction policy as copy.

Write the clipboard representation successfully before dispatching `deleteSelection`.

If clipboard writing fails, do not delete the document content.

If canonical deletion is refused after a successful clipboard write, preserve the document and report the refusal. Do not claim clipboard and document state are externally atomic.

### 8.3 Paste

Support single-line plain-text paste.

For a collapsed selection, use `insertText`.

For a noncollapsed selection, use `replaceSelection`.

Clipboard events are authoritative for paste and cut. Prevent secondary browser events from dispatching the same intent again.

### 8.4 Clipboard format policy

- Plain text: supported within the accepted single-line restrictions.
- HTML plus plain text: use the plain-text representation.
- HTML without plain text: refuse.
- Multiline text: refuse.
- Images and files: refuse.
- Empty text: no-change, including when a noncollapsed selection exists.
- Unsupported or oversized content: typed refusal.

Do not parse or inject clipboard HTML in P.3.

Do not silently truncate pasted text.

### 8.5 Future rich-text clipboard architecture

Keep clipboard format detection, content conversion and canonical transaction dispatch logically separated.

Future rich-text clipboard support will convert supported external representations into canonical DJSON content.

Record this as a high-priority product requirement, following the necessary formatting and structured insertion capabilities.

Do not implement a speculative HTML-to-DJSON converter in P.3.

---

## 9. Unsupported input and recovery

### 9.1 IME composition

IME composition remains deferred.

Detect composition events and composition-related input.

Prevent unauthorized native document mutations where cancelable.

Recover from the accepted canonical snapshot if the browser mutates the projection.

Do not import composition DOM text into the canonical document.

Document that ordinary Unicode editing support does not imply full Korean, Japanese or Chinese IME support.

### 9.2 Native formatting and history

Refuse native browser formatting mutations.

Refuse native undo/redo, including relevant keyboard and `beforeinput` paths.

Use the existing typed diagnostic vocabulary where applicable.

Undo/redo remains WE-M1.5 scope.

### 9.3 Unexpected DOM mutation

Preserve generation-wide integrity verification and continuous observation.

Do not suspend active projection protection merely because editing is enabled.

Controlled rendering must remain distinguishable from unauthorized native mutation.

For non-cancelable input or unexpected DOM changes:

- Never adopt DOM content.
- Recover from the accepted canonical snapshot.
- Revalidate selection before restoration.
- Clear selection if restoration is unavailable.
- Publish a bounded diagnostic.

### 9.4 Reentrancy and event deduplication

Use explicit intent authority, bounded ownership state and generation-qualified event handling.

Do not rely solely on a boolean guard to suppress delayed events.

Delayed, duplicated or coalesced browser events must not cause duplicate canonical mutations.

---

## 10. WP7 — Integrated verification

### 10.1 Preserve inherited baseline

- 2,605 TypeScript unit tests across 109 files.
- 130 .NET tests.
- 53 pinned upstream fixtures.
- 4 engine Playwright tests.
- 9 live Blazor integration tests.
- 70 Playground browser tests.

Preserve all inherited coverage.

If an inherited assertion encodes behavior explicitly superseded by this directive, document the exact assertion change and its justification.

Do not weaken tests merely to make the implementation pass.

### 10.2 Required real-browser workflows

Add integrated tests covering:

1. Click and type into an existing paragraph.
2. Type into an empty paragraph.
3. Replace a forward selection by typing.
4. Replace a backward selection by typing.
5. Backspace and Delete within text.
6. Grapheme-safe deletion of supplementary and combining characters.
7. Enter to split a paragraph.
8. Enter to create an empty tail paragraph, followed by typing.
9. Backspace to merge compatible paragraphs.
10. Delete to merge compatible paragraphs.
11. Apply bold using a real toolbar click.
12. Remove bold from selected text.
13. Apply italic, underline and strikethrough.
14. Apply superscript and subscript.
15. Apply and remove visible text color.
16. Apply and remove visible highlighting.
17. Apply and remove a safe hyperlink.
18. Clear authorized formatting while preserving unrelated metadata.
19. Mixed formatting toolbar state.
20. Formatting refusal for collapsed or stale selections.
21. Plain-text copy.
22. Plain-text cut.
23. Single-line paste.
24. Paste replacing selected text.
25. Mixed HTML/plain-text clipboard fallback.
26. Unsupported clipboard refusal.
27. Unsupported composition and native history refusal.
28. Unexpected DOM mutation recovery.
29. Outside-editor event ownership.
30. Duplicate-event protection.
31. Repeated editing in a long paragraph.
32. DJSON export and re-import of an edited document.
33. Session disposal and resource release.

These are required verification scenarios, not a mandatory one-test-per-scenario count.

Use independently authored expected canonical content and selection coordinates.

Real browser interaction is required wherever practical. Synthetic events may supplement coverage for browser states that cannot reliably be produced through ordinary user interaction.

### 10.3 Canonical verification

For successful editing operations, verify:

- Expected canonical document content.
- Expected formatting marks.
- Expected structural identities.
- Correct snapshot generation changes.
- Correct post-transaction selection.
- Preservation of unrelated content.
- Exported DJSON validity.
- Successful re-import.

For refused operations, verify that canonical content remains unchanged.

### 10.4 Performance observations

Measure representative editing workflows, including:

- Typing into a short paragraph.
- Typing into a 5,000-unit paragraph.
- Editing a 20,000-unit paragraph.
- Repeated text insertion and deletion.
- Formatting a selected range.
- Paragraph splitting and merging.

Report separately where measurable:

- Intent and coordinate resolution.
- Canonical transaction execution.
- Selection mapping.
- Projection preparation and rendering.
- Selection restoration.
- Total synchronous processing.

Report representative elapsed observations and resource counters.

Do not introduce machine-dependent timing assertions.

Do not claim that synchronous processing time includes browser paint or guarantees interactive frame rates.

If full re-projection creates a practical usability limitation, document it for P.4 rather than introducing an unauthorized incremental rendering architecture.

### 10.5 Resource accounting

Preserve all accepted projection, import, conversion, diagnostic and interop allowances.

Use existing canonical transaction budgets.

Reserve bounded work before allocation or enumeration where required.

Do not retain complete transaction results, mappings, obsolete snapshots, DOM references or selection histories after their authorized use.

Keep inspector and diagnostic output bounded.

### 10.6 Artifact and CI verification

The canonical engine artifact must remain exactly:

- Bytes: `389556`
- SHA-256: `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Verify:

- Shared browser-module runtime identity.
- Development tooling isolation.
- Default-production publication isolation.
- Complete local verification suite.
- Successful Linux CI on the pushed implementation tree.

---

## 11. Functional roadmap and v1 parity

Create and maintain:

`WebEditor/Docs/v2/WE-FUNCTIONAL-PARITY.md`

Record the following user-confirmed v1 capabilities:

| Feature | v1 status |
|---|---|
| Bold | Working, user-confirmed |
| Undo/redo | Working, user-confirmed |
| Paragraph alignment | Working, user-confirmed |
| Image insertion | Working, user-confirmed |
| Table editing | Working, user-confirmed |

These capabilities are confirmed usable, not necessarily defect-free.

Track separately:

- v1 availability.
- v2 canonical engine capability.
- v2 browser implementation.
- v2 UI availability.
- Automated verification.
- Product-owner manual verification.
- Target milestone.
- Known limitations.

Do not classify untested v1 toolbar controls as user-confirmed functionality.

Record the agreed future product direction:

1. Reliable basic editing.
2. Basic inline formatting.
3. Undo/redo.
4. Reusable editor integration.
5. Extended formatting and block operations.
6. Rich-text clipboard interoperability.
7. Image and table authoring.
8. Functional parity with v1.
9. Advanced document authoring.

The exact future M2 sub-milestone assignments remain subject to architectural planning and product-owner priorities.

Do not remove the working v1 editor as part of this milestone.

---

## 12. Documentation and completion

Create:

`WebEditor/Docs/v2/WE-M1.4-P.3-Completion.md`

Include:

- Implementation and baseline commit identities.
- Disposition of WP0–WP7.
- F-P3-01 and F-P3-02 corrections.
- Event authority and cancellation matrix.
- Supported and refused editing intents.
- Formatting coverage.
- Clipboard coverage.
- Selection preservation behavior.
- Canonical transaction and projection lifecycle.
- Changed inherited assertions.
- Verification results.
- Resource and retained-state accounting.
- Representative performance observations.
- Artifact identities.
- Linux CI evidence.
- Known limitations.
- Architectural decisions and unresolved questions.
- Manual usability testing instructions.

Reconcile the implementation plan, interaction contract, rendering coverage, verification plan, ADR-012, roadmap, migration log, technical-debt register and functional parity matrix.

---

## 13. Exit gate

P.3 is complete when:

- Actual browser typing modifies canonical document content.
- Deletion and replacement work through canonical transactions.
- Supported paragraph splitting and merging work.
- Required basic formatting is visibly functional.
- Real toolbar interaction preserves the intended command target.
- Plain-text clipboard workflows work.
- Unsupported inputs fail safely.
- Edited DJSON can be exported and re-imported.
- P.2 selection and navigation functionality remains intact.
- Canonical engine identity is unchanged.
- Required local and Linux CI verification passes.
- Development tooling remains isolated.
- Implementation and documentation are committed and pushed.

Submit the integrated P.3 delivery for architectural review and product-owner usability verification.

---

## 14. Scope restrictions

Do not implement:

- Canonical engine changes.
- DJSON specification changes.
- Rich-text clipboard import or export.
- Pending typing marks.
- Full IME composition.
- Undo/redo or transaction history.
- Font family or font size authoring.
- Paragraph alignment authoring.
- Heading conversion.
- List, image or table authoring.
- Visual-line or advanced navigation.
- Pagination.
- Incremental rendering redesign.
- Production editor integration.
- Replacement of the v1 editor.

P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized.

Complete P.3 and submit it for review. Do not automatically proceed to subsequent milestones.
