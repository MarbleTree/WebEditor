import { alertDialog, promptDialog } from "./dialogs.js";

export const imageBlockMethods = {
    getActiveImageElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestImage(range.startContainer)
            || this.findClosestImage(range.endContainer)
            || this.findClosestImage(selection.anchorNode);
    },


    findClosestImage(node) {

        let current = node;

        while (current) {
            if (current.nodeType === Node.ELEMENT_NODE
                && current.tagName.toUpperCase() === "IMG") {
                return this.editorElement?.contains(current) ? current : null;
            }

            current = current.parentNode;
        }

        return null;
    },


    async insertImage() {

        this.setActiveTextBlock(null);

        const imageUrlInput = await promptDialog({
            title: "Insert image",
            label: "Image URL (leave empty to upload an image file)",
            placeholder: "https://example.com/image.png",
            confirmText: "Continue"
        });

        if (imageUrlInput === null || this.disposed) {
            return;
        }

        this.restoreSelection();

        const imageUrl = imageUrlInput.trim();

        if (imageUrl) {
            this.insertImageAtSelection(imageUrl, "image");
            return;
        }

        this.pendingFileInput?.remove();

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";
        this.pendingFileInput = fileInput;

        const releaseFileInput = () => {
            fileInput.remove();

            if (this.pendingFileInput === fileInput) {
                this.pendingFileInput = null;
            }
        };

        this.listen(fileInput, "change", async () => {
            const file = fileInput.files?.[0];

            if (!file) {
                releaseFileInput();
                return;
            }

            if (file.size > this.inlineImageMaxBytes) {
                if (this.rootElement.getAttribute("data-storage-uploads") !== "true" || !this.dotNetRef) {
                    releaseFileInput();

                    const hostedUrl = await promptDialog({
                        title: "Hosted image URL",
                        label: `"${file.name}" exceeds the inline limit (${this.formatBytes(this.inlineImageMaxBytes)}). Enter a hosted image URL:`,
                        placeholder: "https://example.com/image.png"
                    });

                    if (!this.disposed && hostedUrl?.trim()) {
                        this.restoreSelection();
                        this.insertImageAtSelection(hostedUrl.trim(), file.name);
                    }
                    return;
                }

                this.pendingImageUploads++;
                try {
                    const result = await this.dotNetRef.invokeMethodAsync("UploadImage", DotNet.createJSStreamReference(file), file.name, file.type);

                    // The component can be disposed while the upload is in flight.
                    if (this.disposed) {
                        return;
                    }

                    if (result.error || !result.id) {
                        throw new Error(result.error || "StorageService did not return an image ID.");
                    }
                    const url = new URL(`storage/images/${result.id}`, document.baseURI).pathname;
                    this.insertImageAtSelection(url, file.name, result.id);
                } catch (error) {
                    if (!this.disposed) {
                        console.error("Image upload failed", error);
                        void alertDialog(`Image upload failed: ${error.message}`);
                    }
                } finally {
                    this.pendingImageUploads--;
                    releaseFileInput();
                }
                return;
            }

            const reader = new FileReader();

            reader.onload = () => {
                const result = typeof reader.result === "string" ? reader.result : "";

                if (result && !this.disposed) {
                    this.insertImageAtSelection(result, file.name);
                }

                releaseFileInput();
            };

            reader.onerror = () => {
                if (!this.disposed) {
                    void alertDialog(`Could not read image "${file.name}".`);
                }

                releaseFileInput();
            };

            reader.readAsDataURL(file);
        }, { once: true });

        document.body.appendChild(fileInput);
        fileInput.click();
    },


    insertImageAtSelection(src, altText, attachmentId = null) {

        if (!src || !this.editorElement) {
            return;
        }

        this.setActiveTextBlock(null);

        const imageParagraph = this.createImageBlock(src, altText, attachmentId);
        const trailingParagraph = this.createTrailingParagraphBlock();

        this.insertBlockByType("image", {
            primaryNode: imageParagraph,
            trailingNode: trailingParagraph,
            focusNode: trailingParagraph
        });

        this.updateOutputs();
    },


    createImageBlock(src, altText, attachmentId = null) {

        const image = document.createElement("img");
        image.src = src;
        image.alt = altText || "image";

        if (attachmentId) {
            image.setAttribute("data-attachment-id", attachmentId);
        }

        this.setImageDisplayOption(image, "medium");

        const paragraph = document.createElement("p");
        paragraph.appendChild(image);
        return paragraph;
    },


    createTrailingParagraphBlock() {

        const trailingParagraph = document.createElement("p");
        trailingParagraph.appendChild(document.createElement("br"));
        return trailingParagraph;
    },


    async changeImageDisplay() {

        const image = this.getActiveImageElement();

        if (!image) {
            return;
        }

        const currentOption = (image.dataset.displayOption || "medium").trim();
        const options = ["inline", "small", "medium", "large", "full"];
        const option = await promptDialog({
            title: "Image display",
            label: `Display option (${options.join(", ")})`,
            value: currentOption,
            validate: value => options.includes(value.trim().toLowerCase()) ? null : `Choose one of: ${options.join(", ")}.`
        });

        if (option === null || this.disposed) {
            return;
        }

        this.setImageDisplayOption(image, option.trim().toLowerCase());
        this.positionImageMenuTrigger();
        this.updateOutputs();
    },


    removeImage() {

        const image = this.getActiveImageElement() || this.activeImageElement;

        if (!image) {
            return;
        }

        const parent = image.parentElement;
        image.remove();

        if (parent && parent.tagName.toUpperCase() === "P" && !parent.textContent?.trim() && parent.querySelectorAll("img").length === 0) {
            parent.appendChild(document.createElement("br"));
        }

        this.setActiveImageElement(null);
        this.editorElement?.focus();
        this.updateOutputs();
    },


    setImageDisplayOption(image, option) {

        if (!image) {
            return;
        }

        const normalized = option || "medium";
        const currentAlignment = this.getImageAlignment(image) || "center";

        image.style.maxWidth = "100%";
        image.style.height = "auto";

        if (normalized === "inline") {
            image.style.display = "inline";
            image.style.width = "";
            image.style.marginLeft = "";
            image.style.marginRight = "";
            image.dataset.displayOption = "inline";
            image.dataset.imageAlign = currentAlignment;
            return;
        }

        let width = "50%";
        let displayOption = "medium";

        if (normalized === "small") {
            width = "25%";
            displayOption = "small";
        } else if (normalized === "large") {
            width = "75%";
            displayOption = "large";
        } else if (normalized === "full") {
            width = "100%";
            displayOption = "full";
        }

        image.style.display = "block";
        image.style.width = width;
        image.dataset.displayOption = displayOption;
        this.setImageAlignment(image, currentAlignment);
    },


    setImageAlignment(image, alignment) {

        if (!image) {
            return;
        }

        const normalized = (alignment || "center").trim().toLowerCase();
        const resolved = normalized === "left" || normalized === "right" || normalized === "center"
            ? normalized
            : "center";

        if (resolved === "left") {
            image.style.marginLeft = "0";
            image.style.marginRight = "auto";
        } else if (resolved === "right") {
            image.style.marginLeft = "auto";
            image.style.marginRight = "0";
        } else {
            image.style.marginLeft = "auto";
            image.style.marginRight = "auto";
        }

        image.dataset.imageAlign = resolved;
    },


    initializeImageContextMenu() {

        if (!this.rootElement) {
            return;
        }

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "image-context-trigger";
        trigger.title = "Image options";
        trigger.setAttribute("aria-label", "Image options");
        trigger.textContent = "⋯";
        trigger.hidden = true;

        const menu = document.createElement("div");
        menu.className = "image-context-menu cell-context-menu";
        menu.hidden = true;

        [
            {
                group: "size", label: "Image size", items: [
                    { action: "image-inline", label: "Inline" },
                    { action: "image-small", label: "Small" },
                    { action: "image-medium", label: "Medium" },
                    { action: "image-large", label: "Large" },
                    { action: "image-full", label: "Full width" }
                ]
            },
            {
                group: "align", label: "Image align", items: [
                    { action: "image-align-left", label: "Align left" },
                    { action: "image-align-center", label: "Align center" },
                    { action: "image-align-right", label: "Align right" }
                ]
            }
        ].forEach(group => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cell-context-item has-submenu";
            button.dataset.action = `show-image-${group.group}`;
            button.innerHTML = `<span>${group.label}</span><span class="submenu-chevron">›</span>`;
            menu.appendChild(button);

            const panel = document.createElement("div");
            panel.className = "cell-context-submenu grouped-actions";
            panel.dataset.group = group.group;
            panel.hidden = true;
            group.items.forEach(item => {
                const option = document.createElement("button");
                option.type = "button";
                option.className = "cell-context-item";
                option.dataset.action = item.action;
                option.textContent = item.label;
                panel.appendChild(option);
            });
            menu.appendChild(panel);
        });

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "cell-context-item";
        removeButton.dataset.action = "image-remove";
        removeButton.textContent = "Delete image";
        menu.appendChild(removeButton);

        this.rootElement.appendChild(trigger);
        this.rootElement.appendChild(menu);

        this.imageMenuTrigger = trigger;
        this.imageMenuPanel = menu;

        this.listen(trigger, "mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        this.listen(trigger, "click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleImageContextMenu();
        });

        this.listen(menu, "mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        this.listen(menu, "click", event => {
            const button = event.target?.closest("button");

            if (!button || !menu.contains(button)) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            const action = button.dataset.action || "";
            if (action === "show-image-size" || action === "show-image-align") {
                const group = action === "show-image-size" ? "size" : "align";
                const panel = menu.querySelector(`.cell-context-submenu[data-group='${group}']`);
                const shouldShow = panel.hidden;
                this.hideSubmenus(menu);
                if (shouldShow) {
                    this.positionCellSubmenu(panel, button);
                }
                return;
            }
            this.executeImageMenuAction(action);
        });
    },


    executeImageMenuAction(action) {

        if (!this.activeImageElement) {
            this.hideImageContextMenu();
            return;
        }

        switch (action) {
            case "image-inline":
                this.setImageDisplayOption(this.activeImageElement, "inline");
                break;
            case "image-small":
                this.setImageDisplayOption(this.activeImageElement, "small");
                break;
            case "image-medium":
                this.setImageDisplayOption(this.activeImageElement, "medium");
                break;
            case "image-large":
                this.setImageDisplayOption(this.activeImageElement, "large");
                break;
            case "image-full":
                this.setImageDisplayOption(this.activeImageElement, "full");
                break;
            case "image-align-left":
                this.setImageAlignment(this.activeImageElement, "left");
                break;
            case "image-align-center":
                this.setImageAlignment(this.activeImageElement, "center");
                break;
            case "image-align-right":
                this.setImageAlignment(this.activeImageElement, "right");
                break;
            case "image-remove":
                this.removeImage();
                return;
            default:
                return;
        }

        this.hideImageContextMenu();
        this.positionImageMenuTrigger();
        this.updateOutputs();
    },


    showImageContextMenu() {

        const image = this.getActiveImageElement() || this.activeImageElement;

        if (!image) {
            return;
        }

        this.setActiveImageElement(image);
        this.hideCellContextMenu();
        this.positionImageContextMenu();
        this.imageMenuPanel.hidden = false;

        this.listen(document, "mousedown", this.handleImageMenuDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleImageMenuDocumentKeyDown, true);
    },


    toggleImageContextMenu() {

        if (!this.imageMenuPanel || !this.imageMenuTrigger || !this.activeImageElement) {
            return;
        }

        if (!this.imageMenuPanel.hidden) {
            this.hideImageContextMenu();
            return;
        }

        this.showImageContextMenu();
    },


    hideImageContextMenu() {

        if (!this.imageMenuPanel || this.imageMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.imageMenuPanel);
        this.imageMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleImageMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleImageMenuDocumentKeyDown, true);
    },


    hideImageMenuTrigger() {

        if (!this.imageMenuTrigger) {
            return;
        }

        this.imageMenuTrigger.hidden = true;
        this.hideImageContextMenu();
    },


    positionImageMenuTrigger() {

        if (!this.imageMenuTrigger || !this.activeImageElement || !this.editorElement) {
            this.hideImageMenuTrigger();
            return;
        }

        if (!this.editorElement.contains(this.activeImageElement)) {
            this.hideImageMenuTrigger();
            return;
        }

        const imageRect = this.activeImageElement.getBoundingClientRect();
        const triggerWidth = 18;

        const left = Math.round(imageRect.right - triggerWidth - 2);
        const top = Math.round(imageRect.top + 2);

        this.imageMenuTrigger.style.left = `${left}px`;
        this.imageMenuTrigger.style.top = `${top}px`;
        this.imageMenuTrigger.hidden = false;
    },


    positionImageContextMenu() {

        this.positionContextMenuFromTrigger(this.imageMenuPanel, this.imageMenuTrigger, 220);
    },


    setActiveImageElement(image) {

        if (this.activeImageElement === image) {
            this.positionImageMenuTrigger();

            if (!this.imageMenuPanel?.hidden) {
                this.positionImageContextMenu();
            }

            return;
        }

        if (this.activeImageElement) {
            this.activeImageElement.classList.remove("is-active-image");
        }

        if (!image || !this.editorElement || !this.editorElement.contains(image)) {
            this.activeImageElement = null;
            this.hideImageMenuTrigger();
            return;
        }

        this.activeImageElement = image;
        this.activeImageElement.classList.add("is-active-image");
        this.setActiveCodeBlock(null);
        this.setActiveTextBlock(null);

        this.positionImageMenuTrigger();

        if (!this.imageMenuPanel?.hidden) {
            this.positionImageContextMenu();
        }
    },
};
