import { WysiwygEditor } from "./wysiwyg-editor.js";

const editorInstances = new WeakMap();

// Entry point called from Blazor through an IJSObjectReference (see WebEditor.razor).

export function init(rootElement, dotNetRef, initialHtml) {

    if (!rootElement) {
        return;
    }

    editorInstances.get(rootElement)?.dispose();
    editorInstances.set(rootElement, new WysiwygEditor(rootElement, dotNetRef, initialHtml));
}

export function getDocument(rootElement) {

    const editor = editorInstances.get(rootElement);

    if (!editor) {
        return { json: null, error: "Editor is not initialized." };
    }

    if (editor.pendingImageUploads) {
        return { json: null, error: "Wait for image uploads to finish before saving." };
    }

    const json = JSON.stringify(editor.buildDocumentModel(), null, 2);

    if (editor.getUtf8Length(json) > editor.dotNetSyncMaxBytes) {
        return { json: null, error: "Document exceeds the editor sync limit. Reduce inline image size before saving." };
    }

    return { json, error: null };
}

export function dispose(rootElement) {

    if (!rootElement) {
        return;
    }

    editorInstances.get(rootElement)?.dispose();
    editorInstances.delete(rootElement);
}
