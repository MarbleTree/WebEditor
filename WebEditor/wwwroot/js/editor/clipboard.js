import { canExecCommand, execCommand } from "./commands.js";
import { sanitizeHtml } from "./html-sanitizer.js";

export const clipboardMethods = {
    handleEditorPaste(event) {

        if (!event.clipboardData) {
            return;
        }

        const html = event.clipboardData.getData("text/html");

        if (!html) {
            return;
        }

        event.preventDefault();
        this.restoreSelection();
        this.insertExternalHtml(html, event.clipboardData.getData("text/plain"));
    },


    insertExternalHtml(html, plainText) {

        const safeHtml = sanitizeHtml(html);

        if (safeHtml && canExecCommand("insertHTML")) {
            execCommand("insertHTML", safeHtml);
        } else {
            execCommand("insertText", plainText || "");
        }

        this.updateOutputs();
    },


    handleEditorDrop(event) {

        const wasInternalDrag = this.internalDragActive;
        this.internalDragActive = false;

        if (wasInternalDrag || !event.dataTransfer) {
            return;
        }

        const html = event.dataTransfer.getData("text/html");

        if (!html) {
            return;
        }

        event.preventDefault();
        this.placeCaretAtPoint(event.clientX, event.clientY);
        this.insertExternalHtml(html, event.dataTransfer.getData("text/plain"));
    },


    placeCaretAtPoint(x, y) {

        let range = null;

        if (document.caretPositionFromPoint) {
            const position = document.caretPositionFromPoint(x, y);

            if (position) {
                range = document.createRange();
                range.setStart(position.offsetNode, position.offset);
                range.collapse(true);
            }
        } else if (document.caretRangeFromPoint) {
            range = document.caretRangeFromPoint(x, y);
        }

        this.editorElement?.focus();

        if (range && this.editorElement?.contains(range.startContainer)) {
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
        }
    },
};
