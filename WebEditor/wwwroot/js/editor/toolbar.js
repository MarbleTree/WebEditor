import { execCommand } from "./commands.js";
import { promptDialog } from "./dialogs.js";

export const toolbarMethods = {
    initializeToolbar() {

        const toolbar = this.rootElement?.querySelector(".toolbar");

        if (!toolbar) {
            return;
        }

        this.initializeTableSizePicker(toolbar);

        this.listen(toolbar, "mousedown", event => {
            const button = event.target?.closest("button");

            if (!button || !toolbar.contains(button)) {
                return;
            }

            event.preventDefault();
        });

        this.listen(toolbar, "click", event => {
            const button = event.target?.closest("button");

            if (!button || !toolbar.contains(button)) {
                return;
            }

            event.preventDefault();

            const action = button.dataset.action;

            if (action !== "insert-table") {
                this.hideTableSizePicker();
            }

            const command = button.dataset.command;

            if (command) {
                this.executeCommand(command);
                return;
            }

            const block = button.dataset.block;

            if (block) {
                if ((block || "").trim().toUpperCase() === "PRE") {
                    this.insertCodeBlockAfterCurrentBlock();
                    return;
                }

                this.formatBlock(block);
                return;
            }

            switch (action) {
                case "block-align-left":
                    this.setSelectedTextBlockAlignment("left");
                    break;
                case "block-align-center":
                    this.setSelectedTextBlockAlignment("center");
                    break;
                case "block-align-right":
                    this.setSelectedTextBlockAlignment("right");
                    break;
                case "block-width-reset":
                    this.resetSelectedTextBlockWidth();
                    break;
                case "create-link":
                    this.createLink();
                    break;
                case "edit-link":
                    this.editLink();
                    break;
                case "remove-link":
                    this.removeLink();
                    break;
                case "insert-image":
                    this.insertImage();
                    break;
                case "insert-quote":
                    this.insertQuoteBlockAfterCurrentBlock();
                    break;
                case "image-display":
                    this.showImageContextMenu();
                    break;
                case "remove-image":
                    this.removeImage();
                    break;
                case "insert-table":
                    this.toggleTableSizePicker();
                    break;
                case "insert-row":
                    this.insertRow();
                    break;
                case "remove-row":
                    this.removeRow();
                    break;
                case "insert-column":
                    this.insertColumn();
                    break;
                case "remove-column":
                    this.removeColumn();
                    break;
                case "clear-formatting":
                    this.clearFormatting();
                    break;
                default:
                    break;
            }
        });
    },


    executeCommand(command) {

        if (!command) {
            return;
        }

        execCommand(command);

        if (command === "insertUnorderedList" || command === "insertOrderedList") {
            this.normalizeListMarkup();
        }

        this.editorElement?.focus();

        this.updateOutputs();
    },


    normalizeListMarkup() {

        if (!this.editorElement) {
            return;
        }

        this.editorElement
            .querySelectorAll("li > h1, li > h2, li > h3, li > h4, li > h5, li > h6")
            .forEach(heading => {
                const parent = heading.parentNode;

                while (heading.firstChild) {
                    parent.insertBefore(heading.firstChild, heading);
                }

                heading.remove();
            });

        this.editorElement
            .querySelectorAll("[style]")
            .forEach(element => {
                if (!element.style.fontSize) {
                    return;
                }

                element.style.fontSize = "";

                const style = element.getAttribute("style")?.trim();

                if (!style) {
                    element.removeAttribute("style");
                }
            });
    },


    formatBlock(block) {

        if (!block) {
            return;
        }

        execCommand("formatBlock", block);

        const normalizedBlock = (block || "").trim().toUpperCase();

        if (normalizedBlock === "PRE" || normalizedBlock === "CODE") {
            this.normalizeCodeBlocks();
        }

        this.editorElement?.focus();

        this.updateOutputs();
    },


    async promptForLinkUrl(currentUrl) {

        const input = await promptDialog({
            title: currentUrl ? "Edit link" : "Insert link",
            label: "URL",
            value: currentUrl,
            placeholder: "https://example.com",
            confirmText: currentUrl ? "Save" : "Insert"
        });

        // The dialog moved focus out of the editor; put the caret or selection back before editing.
        if (!this.disposed) {
            this.restoreSelection();
        }

        return this.normalizeUrl(input);
    },


    async createLink() {

        const url = await this.promptForLinkUrl("");

        if (!url || this.disposed) {
            return;
        }

        execCommand("createLink", url);

        this.editorElement?.focus();

        this.updateOutputs();
    },


    async editLink() {

        const link = this.getActiveLinkElement();
        const currentUrl = link?.getAttribute("href") || "";
        const url = await this.promptForLinkUrl(currentUrl);

        if (url === null || this.disposed) {
            return;
        }

        if (!url) {
            this.removeLink();
            return;
        }

        if (link && this.editorElement?.contains(link)) {
            link.setAttribute("href", url);
        } else {
            execCommand("createLink", url);
        }

        this.editorElement?.focus();

        this.updateOutputs();
    },


    removeLink() {

        const link = this.getActiveLinkElement();

        if (link) {
            this.unwrapElement(link);
        } else {
            execCommand("unlink");
        }

        this.editorElement?.focus();

        this.updateOutputs();
    },


    normalizeUrl(urlInput) {

        if (urlInput === null) {
            return null;
        }

        const url = urlInput.trim();

        if (!url) {
            return "";
        }

        if (/^(https?:|mailto:|tel:)/i.test(url)) {
            return url;
        }

        return `https://${url}`;
    },


    getActiveLinkElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestLink(range.startContainer)
            || this.findClosestLink(range.endContainer)
            || this.findClosestLink(selection.anchorNode);
    },


    findClosestLink(node) {

        let current = node;

        while (current) {
            if (current.nodeType === Node.ELEMENT_NODE
                && current.tagName.toUpperCase() === "A") {
                return this.editorElement?.contains(current) ? current : null;
            }

            current = current.parentNode;
        }

        return null;
    },


    unwrapElement(element) {

        const parent = element?.parentNode;

        if (!parent) {
            return;
        }

        while (element.firstChild) {
            parent.insertBefore(element.firstChild, element);
        }

        element.remove();
    },


    clearFormatting() {

        execCommand("removeFormat");

        this.editorElement?.focus();

        this.updateOutputs();
    },
};
