# WE-M1.4-P.4.1 — Playground Organization and Editing UI

**Directive revision:** 1.0
**Status:** Authorized for implementation
**Prerequisite:** WE-M1.4-P.3 architectural acceptance
**Baseline repository head:** `b2da4b7f4ed5aecb3c473fd2a8f0ec2ff9edd12a`
**Baseline Linux CI:** Run 122 (`49459843098`), successful.

## 1. Objective

Transform the existing development Playground from a technical verification harness into an organized, practical environment for evaluating WebEditor v2.

This milestone focuses on presentation, control organization and existing editing usability. It does not introduce new canonical editing capabilities.

The product owner reported:

- Document content appears in an unexpected location.
- The editing surface is not visually distinguishable.
- Buttons and input controls are poorly organized.
- Developer controls interfere with practical document editing.

Address these observations before proceeding with advanced navigation or additional functionality.

## 2. Architectural constraints

- Preserve the accepted P.3 architecture and interaction contracts.
- Preserve the canonical document as the sole source of truth.
- All document mutations must continue through the existing canonical transaction dispatcher.
- Do not introduce direct DOM-based document editing.
- Do not weaken selection ownership, command-target authorization or projection integrity.
- Do not modify the canonical engine or DJSON specification.
- Do not modify the existing production v1 article editor.
- Preserve development-only packaging and default-production isolation.

## 3. WP0 — Existing UI and placement investigation

Inspect:

- The current Playground Razor components.
- Playground CSS and JavaScript presentation logic.
- Browser projection host attachment and containment.
- Existing WebEditor v1 toolbar and document container styling.
- Existing reusable icons and presentation components.

Determine whether the reported unexpected document placement is caused by layout, incorrect projection attachment, focus behavior or another interaction defect.

Reuse appropriate v1 presentation assets where practical, but do not reuse legacy editing or serialization logic.

Document the root cause and proposed correction.

## 4. WP1 — Playground layout

Organize the Playground into the following regions, in order:

1. Compact page header.
2. Document management toolbar.
3. Formatting toolbar.
4. Document editing surface.
5. Compact status bar.
6. Collapsible developer tools.

### 4.1 Page header

Display:

- WebEditor v2 Playground.
- A small development-only indicator.

Move lengthy technical explanations into developer tools or an optional information section.

### 4.2 Document editing surface

Provide a clearly identifiable editing region with:

- Neutral surrounding workspace.
- Visually distinct document background.
- Comfortable content padding.
- Reasonable minimum editing height.
- Responsive width.
- Predictable scrolling.
- Visible caret and selection.
- Clickable empty paragraph affordances.

The actual projected document must appear inside this region.

The canonical JSON input textarea must not be mistaken for the document editing surface.

Retain flow layout. Do not simulate pagination or introduce fixed paper dimensions as canonical document properties.

Avoid unnecessary nested scrolling containers.

## 5. WP2 — Document management toolbar

Organize existing functionality into a compact toolbar:

- New document.
- Open document.
- Export canonical DJSON.
- Sample document selector.
- Editing enabled/disabled control.

Replace the separate sample-loading buttons with a suitable grouped selector or menu.

Preserve all existing sample documents and import/export capabilities.

Keep raw JSON import available through developer tools or an explicit import interface.

Do not introduce persistence services, automatic saving or new file-format conversion.

## 6. WP3 — Formatting toolbar

Present the existing P.3 formatting capabilities in logical groups:

### Basic formatting

- Bold.
- Italic.
- Underline.
- Strikethrough.
- Superscript.
- Subscript.

### Color formatting

- Text color.
- Highlight color.
- Existing removal options.

### Links and clearing

- Apply, update and remove hyperlink.
- Clear supported formatting.

Prefer recognizable icons with tooltips and accessible names.

Use existing project assets and styling where suitable. Avoid introducing a large external UI dependency solely for the Playground.

Reflect existing canonical toolbar states:

- Applied.
- Not applied.
- Mixed.
- Disabled or unavailable.

Do not derive formatting state from DOM appearance.

Preserve the accepted toolbar command-target lifecycle when interacting with buttons, selectors and focus-taking controls.

Collapsed-selection formatting remains unsupported.

Undo and redo may be omitted or displayed as explicitly disabled future controls. Do not implement history.

## 7. WP4 — Developer tools

Move technical verification controls into a collapsible panel, closed by default.

Group them by purpose:

### Document inspection

- Canonical JSON input.
- Canonical JSON inspection.
- File import controls where applicable.

### Coordinate and selection inspection

- Coordinate probes.
- Selection requests.
- Selection inspection.
- Command-target capture.

### Diagnostics and lifecycle

- Diagnostics.
- Toolbar state.
- Editing state.
- Clipboard state.
- Re-projection.
- Playground detach and lifecycle verification.
- Existing resource and performance measurements.

Preserve existing diagnostic capabilities, bounded output and automated verification access.

The panel must not become part of the document editing projection.

## 8. WP5 — Interaction and usability verification

Verify the existing editing functionality in the reorganized layout.

Required scenarios:

1. Open a sample and confirm that its content appears inside the editing surface.
2. Create an empty document and type directly into it.
3. Type, delete and split paragraphs.
4. Select text with the mouse and apply formatting.
5. Apply, replace and remove text color.
6. Apply, replace and remove highlight color.
7. Apply, update and remove hyperlinks.
8. Verify selection preservation during toolbar interaction.
9. Verify that clicking developer controls does not mutate document content.
10. Verify document scrolling and caret visibility during ordinary editing.
11. Export the edited canonical DJSON and reopen it.
12. Verify that opening and closing developer tools does not corrupt selection ownership or document state.
13. Verify the layout at normal desktop and narrower browser widths.

Inspect any reported caret or focus-placement problem rather than masking it with CSS.

If a genuine browser interaction defect is discovered, document its root cause. Correct it within existing architectural contracts where narrowly scoped. Request architectural guidance if the correction requires a contract or engine change.

## 9. WP6 — Regression verification

Preserve the accepted P.3 baseline:

- 2,653 TypeScript unit tests across 111 files.
- 130 .NET tests.
- 53 pinned upstream fixtures.
- 4 engine browser tests.
- 9 live Blazor integration tests.
- 114 Playground browser tests.

Existing tests may require mechanical selector or layout adjustments. Do not remove or weaken behavioral assertions to accommodate the redesigned interface.

Add focused regression tests for:

- Projection containment.
- Toolbar interaction.
- Developer panel isolation.
- Responsive layout.
- Any confirmed placement or focus defect.

Preserve the canonical engine artifact exactly:

- Size: 389,556 bytes.
- SHA-256: `ab2cf4e54ef7d9c49fecc494550430294359e146933402668cec7fd836e57c2d`

Reverify shared runtime identity, served artifact identity and default-production isolation.

Complete full local verification and successful Linux CI.

## 10. Explicit exclusions

The following are not authorized:

- Advanced visual-line or vertical navigation.
- Home/End or word-navigation implementation.
- Undo and redo.
- Pending marks and collapsed-selection formatting.
- IME composition support.
- Extended paragraph or block formatting.
- Rich-text or multiline clipboard.
- Image and table editing.
- Pagination.
- Incremental rendering redesign.
- Production article editor integration.
- DJSON schema changes.

These remain future milestone or backlog items.

## 11. Deliverables

Preserve this directive verbatim in:

`WebEditor/Docs/v2/milestones/WE-M1.4-P.4.1-Directive.md`

Provide:

- Organized Playground implementation.
- Before-and-after desktop screenshots.
- Narrow-width screenshot.
- Placement issue investigation and disposition.
- Description of reused v1 presentation components.
- Regression verification evidence.
- Artifact identities.
- Successful Linux CI evidence.
- Manual usability verification instructions.
- `WE-M1.4-P.4.1-Completion.md`.

Reconcile the roadmap, migration log, verification plan and technical-debt register where applicable.

## 12. Acceptance and governance

P.4.1 is complete when the Playground provides a clearly organized, practical editing environment without regressing accepted P.3 behavior.

Product-owner usability verification will follow delivery.

Do not begin P.4.2, P.4.3, M1.5, M1.6 or M2 without a subsequent implementation directive.
