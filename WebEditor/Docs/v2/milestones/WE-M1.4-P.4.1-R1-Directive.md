# WE-M1.4-P.4.1-R1 — Document Management and UI Refinement

**Directive revision:** 1.0  
**Status:** Authorized for implementation  
**Baseline repository head:** `116dc81a9cc544874dab681f027deef4a9b7c47f`  
**Baseline Linux CI:** Run 126 (`49528700417`), successful.

## 1. Objective

Complete the remaining Playground presentation and document-management refinements identified during architectural review and product-owner usability verification.

Preserve the accepted P.3 architecture and P.4.1 implementation.

This is a narrowly scoped refinement, not a new editing capability milestone.

## 2. Product-owner feedback

The product owner identified five issues:

1. Korean keyboard input is unsupported.
2. Edit on/off controls should not appear in the production editor.
3. Up/down arrow keys do not move the caret.
4. Highlight cannot be applied to text that already has character color.
5. Open and Open File do not provide a usable document-opening workflow.

The product owner approved the revised development sequence described in Section 8.

Only items 2 and 5 are authorized for implementation in this refinement.

## 3. WP1 — Document opening workflow

Resolve F-P41-01.

Replace the existing Open and Open File toolbar buttons with a single Open command.

### Required behavior

- Clicking Open directly launches the native browser file picker.
- Selecting a supported DJSON file opens the document automatically.
- Canceling the file picker preserves the current document and session state.
- Invalid or oversized files produce a clear refusal without replacing the current document.
- Selecting the same file again must work.
- Successful opening uses the existing canonical document loading and validation path.
- The user does not need to open developer tools.

Invoke the file picker within an appropriate browser-local user activation. Do not rely on a delayed server-side Blazor round trip that may lose browser activation.

Preserve the existing file-size limits, asynchronous lifecycle checks, candidate preparation, validation and atomic document replacement behavior.

Document contents must not travel through C# interop.

### Raw JSON import

Retain the canonical JSON textarea inside developer tools.

Provide an explicitly labeled action, such as **Open pasted DJSON**, adjacent to the textarea.

Preserve existing diagnostic and automated verification access.

Do not introduce new document formats, migration behavior or persistence services.

## 4. WP2 — Editing mode presentation

Enable editing by default in the Playground after successful initialization.

Move the existing Enable editing and Disable editing controls into developer tools.

Preserve:

- Explicit editing authorization.
- Read-only behavior.
- Editing suspension and recovery.
- Selection ownership.
- Transaction dispatch authorization.
- Existing refusal behavior when editing is disabled.

Do not bypass authorization checks merely to make editing enabled by default.

Document replacement must respect the explicitly selected editing mode.

Record the following production integration requirement for M1.6:

The hosting application controls whether the editor is editable or read-only. The reusable production editor must not require an end-user Edit on/off toggle.

Do not implement production integration in this milestone.

## 5. WP3 — Toolbar refinement

Resolve F-P41-02.

Replace the grouped sample buttons with a compact sample selector or dropdown.

Preserve every existing sample document.

The primary document toolbar should contain:

- New.
- Open.
- Export.
- Sample selector.

Keep the existing formatting toolbar and document workspace.

Retain accessible control names, tooltips and keyboard operability.

Do not introduce a new UI framework or icon dependency.

## 6. WP4 — Documentation reconciliation

Resolve F-P41-03.

Correct the P.4.1 completion report:

- Remove duplicate baseline commit entries.
- Correct inaccurate report dates.
- Reconcile pending CI statements with completed verification.
- Reconcile documented layout dimensions with implemented CSS.
- Correct the manual launch command to use `--launch-profile http`.

Record all five product-owner observations and their dispositions.

Preserve the distinction between architectural acceptance and product-owner usability acceptance.

## 7. WP5 — Verification

Preserve the accepted regression baseline:

- 2,653 TypeScript unit tests across 111 files.
- 130 .NET tests.
- 53 pinned upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 133 Playground browser tests.

Existing tests may be mechanically adjusted for the changed controls and default editing mode.

Tests requiring a read-only initial state must explicitly establish that state. Do not remove or weaken their behavioral assertions.

### Required new regression scenarios

1. Playground initializes with editing enabled.
2. Ordinary typing works without clicking Enable editing.
3. Developer controls can disable and re-enable editing.
4. Disabled editing continues to refuse unauthorized mutation.
5. Open initiates the native file chooser.
6. Selecting a valid DJSON file opens it automatically.
7. Canceling file selection preserves the current document.
8. Invalid and oversized files preserve the current document.
9. Repeated selection of the same file works.
10. Raw JSON import remains available inside developer tools.
11. All sample documents remain accessible through the new selector.
12. Developer controls remain outside the document projection.
13. Document opening preserves existing lifecycle and selection invalidation guarantees.

Use real-browser verification for the document-opening workflow where practical.

### Artifact requirements

The canonical engine must remain byte-identical:

- Size: `389556`
- SHA-256: `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

The shared browser editing layer should remain unchanged unless a narrowly scoped correction is necessary.

Playground-specific runtime changes are authorized where needed for document management.

Report all changed artifact identities and their justification.

Reverify shared runtime identity, served artifact identity and default-production isolation.

Complete full local verification and successful Linux CI.

## 8. Approved roadmap revisions

Record the following product-owner-approved development direction:

### P.4.2a — Keyboard navigation

- Up/down caret movement.
- Visual-line navigation.
- Preferred horizontal caret position.
- Home/End.
- Word navigation.
- Selection extension using Shift.

Visual navigation remains a browser-layer responsibility.

### P.4.2b — IME composition

Promote IME support from deferred functionality to an essential P.4 requirement.

Support safe composition lifecycle handling, with particular attention to Korean input and compatibility with Japanese and Chinese input.

Canonical transaction integrity must remain preserved.

### DJSON formatting interoperability

Establish a separate coordinated DocumentPlatform and WebEditor workstream.

Investigate and resolve the restriction preventing simultaneous foreground color and highlight marks on the same text run.

The normative specification, validators, transaction semantics, serialization, conversion behavior and shared fixtures must remain consistent.

Do not independently relax the WebEditor validator.

### P.4.3 — Performance and usability

Retain the planned performance and practical editing verification milestone.

The detailed implementation directives for these future milestones will be issued separately.

## 9. Explicit exclusions

Do not implement:

- Vertical or extended keyboard navigation.
- IME composition.
- Color/highlight compatibility changes.
- Canonical engine changes.
- DJSON specification changes.
- Undo/redo.
- Pending marks.
- Rich clipboard.
- Extended formatting.
- Production article editor integration.
- New persistence services.

Do not modify the existing production v1 editor.

## 10. Deliverables

Preserve this directive verbatim in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.4.1-R1-Directive.md`

Provide:

- Completed UI refinements.
- Updated Playground screenshot.
- Regression verification results.
- Artifact identities.
- Linux CI evidence.
- Disposition of F-P41-01 through F-P41-03.
- Updated product-owner feedback register.
- `WE-M1.4-P.4.1-R1-Completion.md`.

Reconcile the roadmap, migration log, verification plan and technical-debt register as appropriate.

## 11. Governance

Only P.4.1-R1 is authorized for implementation.

P.4.2a, P.4.2b, DJSON formatting interoperability, P.4.3, M1.5, M1.6 and M2 require separate implementation directives.
