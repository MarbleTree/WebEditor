export const textBlockMethods = {
    isResizableTextBlock(element) {

        if (!element || element.nodeType !== Node.ELEMENT_NODE) {
            return false;
        }

        const tag = element.tagName.toUpperCase();

        if ((tag !== "P" && tag !== "H1" && tag !== "H2" && tag !== "H3" && tag !== "BLOCKQUOTE")
            || element.closest("table")) {
            return false;
        }

        if (tag === "P") {
            if (element.querySelector("img,table,pre,code")) {
                return false;
            }

            const text = (element.textContent || "").replace(/\u00a0/g, " ").trim();
            return text.length > 0;
        }

        return true;
    },


    initializeTextBlockResizeHandle() {

        if (!this.rootElement) {
            return;
        }

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "text-block-resize-trigger";
        trigger.title = "Resize block width";
        trigger.setAttribute("aria-label", "Resize block width");
        trigger.textContent = "↔";
        trigger.hidden = true;

        this.rootElement.appendChild(trigger);
        this.textBlockResizeTrigger = trigger;

        this.listen(trigger, "mousedown", event => {
            if (!this.activeTextBlockElement) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();

            const blockRect = this.activeTextBlockElement.getBoundingClientRect();

            this.startResize({
                type: "text-block-width",
                block: this.activeTextBlockElement,
                startX: event.clientX,
                startWidth: blockRect.width
            });
        });
    },


    getSelectedTextBlockElement() {

        if (!this.editorElement) {
            return null;
        }

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const anchorNode = selection.anchorNode;
        const anchorElement = anchorNode?.nodeType === Node.ELEMENT_NODE
            ? anchorNode
            : anchorNode?.parentElement;

        const block = anchorElement?.closest("p,h1,h2,h3,blockquote");

        return block && this.editorElement.contains(block)
            ? block
            : null;
    },


    setTextBlockAlignment(block, alignment) {

        if (!block || !this.isResizableTextBlock(block)) {
            return;
        }

        const normalized = alignment === "center" || alignment === "right" ? alignment : "left";

        if (normalized === "center") {
            block.style.marginLeft = "auto";
            block.style.marginRight = "auto";
        } else if (normalized === "right") {
            block.style.marginLeft = "auto";
            block.style.marginRight = "0";
        } else {
            block.style.marginLeft = "0";
            block.style.marginRight = "auto";
        }

        block.dataset.blockAlign = normalized;
    },


    setSelectedTextBlockAlignment(alignment) {

        const block = this.getSelectedTextBlockElement();

        if (!block) {
            return;
        }

        this.setTextBlockAlignment(block, alignment);
        this.updateOutputs();
    },


    resetSelectedTextBlockWidth() {

        const block = this.getSelectedTextBlockElement();

        if (!block) {
            return;
        }

        block.style.width = "";
        this.setTextBlockAlignment(block, "left");
        this.updateOutputs();
    },


    getTextBlockAlignment(block) {

        if (!block || !this.isResizableTextBlock(block)) {
            return "left";
        }

        const dataAlign = (block.dataset.blockAlign || "").trim().toLowerCase();

        if (dataAlign === "left" || dataAlign === "center" || dataAlign === "right") {
            return dataAlign;
        }

        const marginLeft = (block.style.marginLeft || "").trim().toLowerCase();
        const marginRight = (block.style.marginRight || "").trim().toLowerCase();

        if (marginLeft === "auto" && (marginRight === "0" || marginRight === "0px")) {
            return "right";
        }

        if (marginLeft === "auto" && marginRight === "auto") {
            return "center";
        }

        return "left";
    },


    setActiveTextBlock(block) {

        if (this.activeTextBlockElement === block) {
            this.positionTextBlockResizeTrigger();
            this.positionQuoteMenuTrigger();

            if (!this.quoteMenuPanel?.hidden) {
                this.syncQuoteMenuState();
                this.positionQuoteContextMenu();
            }

            return;
        }

        if (!block || !this.editorElement || !this.editorElement.contains(block) || !this.isResizableTextBlock(block)) {
            this.activeTextBlockElement = null;
            window.removeEventListener("resize", this.handleTextBlockViewportChange);
            window.removeEventListener("scroll", this.handleTextBlockViewportChange, true);
            this.hideQuoteMenuTrigger();
            this.hideTextBlockResizeTrigger();
            return;
        }

        this.activeTextBlockElement = block;
        this.listen(window, "resize", this.handleTextBlockViewportChange);
        this.listen(window, "scroll", this.handleTextBlockViewportChange, true);
        this.positionTextBlockResizeTrigger();
        this.positionQuoteMenuTrigger();

        if (!this.quoteMenuPanel?.hidden) {
            this.syncQuoteMenuState();
            this.positionQuoteContextMenu();
        }
    },


    hideTextBlockResizeTrigger() {

        if (!this.textBlockResizeTrigger) {
            return;
        }

        this.textBlockResizeTrigger.hidden = true;
    },


    positionTextBlockResizeTrigger() {

        if (!this.textBlockResizeTrigger || !this.activeTextBlockElement || !this.editorElement) {
            this.hideTextBlockResizeTrigger();
            return;
        }

        if (!this.editorElement.contains(this.activeTextBlockElement) || !this.isResizableTextBlock(this.activeTextBlockElement)) {
            this.hideTextBlockResizeTrigger();
            return;
        }

        const blockRect = this.activeTextBlockElement.getBoundingClientRect();
        const triggerWidth = 16;
        const triggerHeight = 16;

        const left = Math.round(blockRect.right - Math.floor(triggerWidth / 2));
        const top = Math.round(blockRect.top + Math.max(0, (blockRect.height - triggerHeight) / 2));

        this.textBlockResizeTrigger.style.left = `${left}px`;
        this.textBlockResizeTrigger.style.top = `${top}px`;
        this.textBlockResizeTrigger.hidden = false;
    },
};
