// The only place in the editor that talks to the deprecated document.execCommand API.
//
// Every formatting command goes through these two functions, so replacing the engine
// (Lexical, Tiptap or ProseMirror) means re-implementing this module and the editing-model
// methods that read the DOM back (see Docs/editor-architecture.md), not hunting for call sites.

export function execCommand(name, value = null) {

    return document.execCommand(name, false, value);
}

export function canExecCommand(name) {

    return typeof document.queryCommandSupported === "function" && document.queryCommandSupported(name);
}
