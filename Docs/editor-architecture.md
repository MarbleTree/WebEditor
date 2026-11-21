# Editor architecture

The browser side of the editor lives in `WebEditor/wwwroot/js/editor/` as native ES modules. There is no bundler and no Node build step: the files are served as written, fingerprinted by `MapStaticAssets` / `@Assets[...]`, resolved through `<ImportMap />` and precompressed (gzip, plus brotli on publish).

## Loading

`Components/WebEditor.razor` imports `js/editor/index.js` per component instance with `IJSRuntime` (`import`) and keeps the `IJSObjectReference`. The entry point exports three functions:

| Export | Purpose |
| --- | --- |
| `init(root, dotNetRef, html)` | Creates the editor for the component's root element. |
| `getDocument(root)` | Returns `{ json, error }` for saving. |
| `dispose(root)` | Releases the instance. |

The component only calls `dispose` when `init` completed, so a prerendered instance that is discarded without ever rendering interactively never touches JS interop.

## Modules

`wysiwyg-editor.js` defines the single `WysiwygEditor` class (constructor, `listen`, `dispose`) and mixes in the feature modules with `Object.assign(WysiwygEditor.prototype, ...)`. Each feature module exports one object of methods that use `this`, so the methods behave exactly as they did when they lived in one class.

| Module | Responsibility |
| --- | --- |
| `toolbar.js` | Toolbar wiring, inline commands, block formatting, links |
| `document-width.js` | Document width menu and ruler |
| `table-picker.js`, `table-selection.js`, `table-operations.js`, `table-cell-menu.js` | Tables: size picker, cell selection, row/column/merge operations, cell menu |
| `image-blocks.js` | Image insertion, upload, display options, image menu |
| `code-blocks.js`, `quote-blocks.js`, `text-blocks.js` | Code, quote and generic text block behavior and menus |
| `context-menus.js` | Shared context-menu positioning helpers |
| `events.js`, `selection.js`, `blocks.js`, `resize.js` | Editor events, saved selection, block insertion, drag resizing |
| `clipboard.js`, `html-sanitizer.js` | Paste and drop handling; allow-list sanitizer for external HTML |
| `serialization.js` | HTML to document JSON model and output sync |
| `dotnet-sync.js` | Size limits and error reporting for the .NET round trip |
| `commands.js` | The only place that calls `document.execCommand` |
| `dialogs.js` | In-app prompt and alert dialogs built on `<dialog>` |

## Listener lifecycle

Every listener is registered through `editor.listen(target, type, handler, options)`, which binds it to the editor's `AbortController` signal. `dispose()` aborts the signal, so window, document and element listeners are all released together, even when a menu was left open. The hidden file `<input>` used for image upload is tracked and removed on dispose, `dotNetRef` is cleared, and late callbacks (uploads, dialogs, sync errors) check `editor.disposed` before touching the DOM or calling back into .NET. New code must use `listen`, not `addEventListener`.

## Dialogs

`window.prompt` and `window.alert` are not used. `dialogs.js` exposes `promptDialog({ title, label, value, validate })` (resolves to the entered text or `null`) and `alertDialog(message)`. Only one dialog is open at a time, Enter submits, Esc cancels and `validate` shows an inline error instead of closing. Callers restore the saved editor selection (`restoreSelection()`) before editing, because the dialog takes focus.

## `execCommand` isolation and migration path

`document.execCommand` is deprecated but still the engine behind bold, lists, `formatBlock`, links and paste. All calls go through `execCommand(name, value)` and `canExecCommand(name)` in `commands.js`. Replacing the engine (Lexical, Tiptap/ProseMirror) therefore has a clear boundary:

1. Reimplement `commands.js` on top of the new engine's transactions, keeping the command names the toolbar already sends (`bold`, `insertUnorderedList`, `formatBlock`, `createLink`, ...).
2. Replace the DOM-reading methods that assume a plain `contenteditable` (`serialization.js`, `selection.js`, the table and block modules) with the new document model.
3. Keep `html-sanitizer.js` in front of any imported HTML and keep `document-json-spec.md` as the stable output contract.

## Optional minification

Nothing in the build requires Node. If bundle size ever matters, add an `esbuild` step that bundles `js/editor/index.js` to a single minified file and point `EditorModulePath` in `WebEditor.razor` at the output; the import map is then unnecessary for the editor.
