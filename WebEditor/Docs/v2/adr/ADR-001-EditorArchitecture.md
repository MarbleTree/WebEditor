# ADR-001: EditorArchitecture

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

## Context
WebEditor v2 must share DJSON with DocumentPlatform and retain v1 compatibility. **Superseded (ADR-007):** the
v1-compatibility clause is withdrawn; the ADR's model-first decision stands without it.

## Proposed decision
Model-first browser session; incremental migration. See ARCHITECTURE.md for detailed constraints.

## Alternative
DOM-first or rewrite. Not preferred because it conflicts with the proposed separation or increases migration risk.

## Consequences and verification
Avoid dual source of truth; migration complexity. M0 must inspect existing code and record concrete evidence, alternatives, compatibility impact and owner decision before adoption. Status remains proposed until approved.

## M0 evidence (WE-M0, 2026-11-28)
- Concrete v1 evidence: the session is DOM-first. Editing happens inside `contenteditable`; every mutation path funnels through one `document.execCommand` boundary (`WebEditor/wwwroot/js/editor/commands.js:7`, `toolbar.js:124`). The document model exists only as a DOM→JSON projection built at save time (`serialization.js:39-49 buildDocumentModel`, `updateOutputs` at `2-36`). Block IDs are minted during that projection (`serialization.js:637-642 nextBlockId` → `b${seq}`), so identity is not stable across saves. Selection is `window.getSelection()` DOM ranges (`selection.js`), and undo is literally `execCommand("undo")` — a full-text search for `undo` across the 22 editor modules returns only the toolbar plumbing, no editor-owned history.
- Alternatives actually available: (a) keep the DOM as a transient projection and add a model-first session on top (the ADR's proposal); (b) keep DOM-first and bolt a model layer onto the existing modules; (c) replace the engine with Lexical / Tiptap / ProseMirror, which are already named as candidates in `commands.js:3-5`.
- Compatibility impact: (a) preserves the v1 wire shape and the existing `WebEditor.razor` interop surface but requires rewriting or replacing all 22 JS modules (5,185 tracked lines) before undo/redo, selection and serialization can be model-owned; (b) keeps v1 behaviour working but leaves two sources of truth, which the ADR explicitly rules out; (c) is the largest migration risk and would also change the browser-support floor.
- Owner decision required: approve (a), and state whether the existing `wwwroot/js/editor` modules are rewritten in place or replaced by a new module set. WE-M1 cannot proceed on an assumption here.

## Owner decision (WE-M1.0, 2026-11-29)

Approved (a) with **replacement, not in-place rewrite**: the v2 engine is a new module set at
`WebEditor/EditorEngine/` (TypeScript ES modules, Vite-built, strict). The existing `wwwroot/js/editor` modules
are reference code kept temporarily for the prototype UI and carry **no** compatibility obligation (ADR-007).
ADR-001 §3 "Compatibility and migration strategy" is superseded by ADR-007. WE-M1.0 implemented only the
module-loading smoke surface; no DJSON model or editing engine was implemented.
