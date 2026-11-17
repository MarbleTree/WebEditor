import { promptDialog } from "./dialogs.js";

export const quoteBlockMethods = {
    initializeQuoteContextMenu() {

        if (!this.rootElement) {
            return;
        }

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "quote-context-trigger";
        trigger.title = "Quote options";
        trigger.setAttribute("aria-label", "Quote options");
        trigger.textContent = "⋯";
        trigger.hidden = true;

        const menu = document.createElement("div");
        menu.className = "quote-context-menu cell-context-menu";
        menu.hidden = true;

        const styleButton = document.createElement("button");
        styleButton.type = "button";
        styleButton.className = "cell-context-item has-submenu";
        styleButton.dataset.action = "show-quote-style";
        styleButton.innerHTML = "<span>Style</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(styleButton);

        const stylePanel = document.createElement("div");
        stylePanel.className = "cell-context-submenu align-options";
        stylePanel.dataset.group = "quote-style";
        stylePanel.hidden = true;

        [
            { action: "quote-style-classic", label: "Classic" },
            { action: "quote-style-soft", label: "Soft" },
            { action: "quote-style-accent", label: "Accent" }
        ].forEach(item => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "cell-context-align";
            option.dataset.action = item.action;
            option.textContent = item.label;
            stylePanel.appendChild(option);
        });

        menu.appendChild(stylePanel);

        const alignButton = document.createElement("button");
        alignButton.type = "button";
        alignButton.className = "cell-context-item has-submenu";
        alignButton.dataset.action = "show-quote-align";
        alignButton.innerHTML = "<span>Block align</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(alignButton);

        const alignPanel = document.createElement("div");
        alignPanel.className = "cell-context-submenu align-options";
        alignPanel.dataset.group = "quote-align";
        alignPanel.hidden = true;

        [
            { action: "quote-align-left", label: "Left" },
            { action: "quote-align-center", label: "Center" },
            { action: "quote-align-right", label: "Right" }
        ].forEach(item => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "cell-context-align";
            option.dataset.action = item.action;
            option.textContent = item.label;
            alignPanel.appendChild(option);
        });

        menu.appendChild(alignPanel);

        const resetSizeButton = document.createElement("button");
        resetSizeButton.type = "button";
        resetSizeButton.className = "cell-context-item";
        resetSizeButton.dataset.action = "quote-reset-size";
        resetSizeButton.textContent = "Reset width";
        menu.appendChild(resetSizeButton);

        const setCitationButton = document.createElement("button");
        setCitationButton.type = "button";
        setCitationButton.className = "cell-context-item";
        setCitationButton.dataset.action = "quote-set-citation";
        setCitationButton.textContent = "Add citation";
        menu.appendChild(setCitationButton);

        const clearCitationButton = document.createElement("button");
        clearCitationButton.type = "button";
        clearCitationButton.className = "cell-context-item";
        clearCitationButton.dataset.action = "quote-clear-citation";
        clearCitationButton.textContent = "Clear citation";
        menu.appendChild(clearCitationButton);

        this.rootElement.appendChild(trigger);
        this.rootElement.appendChild(menu);

        this.quoteMenuTrigger = trigger;
        this.quoteMenuPanel = menu;

        this.listen(trigger, "mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        this.listen(trigger, "click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleQuoteContextMenu();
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

            if (action === "show-quote-style" || action === "show-quote-align") {
                const group = action === "show-quote-style" ? "quote-style" : "quote-align";
                const panel = menu.querySelector(`.cell-context-submenu[data-group='${group}']`);

                if (!panel) {
                    return;
                }

                const shouldShow = panel.hidden;
                this.hideSubmenus(menu);

                if (shouldShow) {
                    this.positionCellSubmenu(panel, button);
                    this.syncQuoteMenuState();
                }

                return;
            }

            this.executeQuoteMenuAction(action);
        });
    },


    insertQuoteBlockAfterCurrentBlock() {

        if (!this.editorElement) {
            return;
        }

        const quoteBlock = document.createElement("blockquote");
        quoteBlock.appendChild(document.createElement("br"));
        this.setQuoteStyle(quoteBlock, "classic");

        const trailingParagraph = this.createTrailingParagraphBlock();

        this.insertBlockByType("blockquote", {
            primaryNode: quoteBlock,
            trailingNode: trailingParagraph,
            activate: () => {
                this.setActiveImageElement(null);
                this.setActiveCodeBlock(null);
                this.setActiveTableCell(null);
                this.setActiveTextBlock(quoteBlock);
                this.clearSelectedTableCells();
                this.selectionAnchorCell = null;
            },
            focusNode: quoteBlock
        });

        this.updateOutputs();
    },


    setQuoteStyle(block, style) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return;
        }

        const normalized = style === "soft" || style === "accent" ? style : "classic";

        block.style.backgroundColor = "";
        block.style.borderLeftColor = "";
        block.style.color = "";

        if (normalized === "soft") {
            block.style.backgroundColor = "#f8fafc";
            block.style.borderLeftColor = "#cbd5e1";
        } else if (normalized === "accent") {
            block.style.backgroundColor = "#eff6ff";
            block.style.borderLeftColor = "#60a5fa";
            block.style.color = "#1e3a8a";
        }

        block.dataset.quoteStyle = normalized;
    },


    getQuoteStyle(block) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return "classic";
        }

        const dataStyle = (block.dataset.quoteStyle || "").trim().toLowerCase();

        if (dataStyle === "classic" || dataStyle === "soft" || dataStyle === "accent") {
            return dataStyle;
        }

        return "classic";
    },


    setQuoteCitation(block, citation) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return;
        }

        const normalized = (citation || "").trim();

        if (!normalized) {
            delete block.dataset.quoteCitation;
            return;
        }

        block.dataset.quoteCitation = normalized;
    },


    getQuoteCitation(block) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return "";
        }

        return (block.dataset.quoteCitation || "").trim();
    },


    async promptAndSetQuoteCitation(quoteBlock) {

        const input = await promptDialog({
            title: "Quote citation",
            label: "Source or author",
            value: this.getQuoteCitation(quoteBlock)
        });

        if (input === null || this.disposed || !this.editorElement?.contains(quoteBlock)) {
            return;
        }

        this.setQuoteCitation(quoteBlock, input.trim());
        this.syncQuoteMenuState();
        this.positionQuoteMenuTrigger();
        this.updateOutputs();
    },


    executeQuoteMenuAction(action) {

        const quoteBlock = this.activeTextBlockElement;

        if (!quoteBlock || quoteBlock.tagName.toUpperCase() !== "BLOCKQUOTE") {
            this.hideQuoteContextMenu();
            return;
        }

        switch (action) {
            case "quote-style-classic":
                this.setQuoteStyle(quoteBlock, "classic");
                break;
            case "quote-style-soft":
                this.setQuoteStyle(quoteBlock, "soft");
                break;
            case "quote-style-accent":
                this.setQuoteStyle(quoteBlock, "accent");
                break;
            case "quote-align-left":
                this.setTextBlockAlignment(quoteBlock, "left");
                break;
            case "quote-align-center":
                this.setTextBlockAlignment(quoteBlock, "center");
                break;
            case "quote-align-right":
                this.setTextBlockAlignment(quoteBlock, "right");
                break;
            case "quote-reset-size":
                quoteBlock.style.width = "";
                break;
            case "quote-set-citation":
                // Asynchronous: the dialog finishes the update itself once the user answers.
                void this.promptAndSetQuoteCitation(quoteBlock);
                return;
            case "quote-clear-citation":
                this.setQuoteCitation(quoteBlock, "");
                break;
            default:
                return;
        }

        this.syncQuoteMenuState();
        this.positionQuoteMenuTrigger();
        this.updateOutputs();
    },


    showQuoteContextMenu() {

        const block = this.activeTextBlockElement;

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return;
        }

        this.hideCellContextMenu();
        this.hideImageContextMenu();
        this.hideCodeContextMenu();
        this.hideSubmenus(this.quoteMenuPanel);
        this.syncQuoteMenuState();
        this.positionQuoteContextMenu();
        this.quoteMenuPanel.hidden = false;

        this.listen(document, "mousedown", this.handleQuoteMenuDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleQuoteMenuDocumentKeyDown, true);
    },


    toggleQuoteContextMenu() {

        const block = this.activeTextBlockElement;

        if (!this.quoteMenuPanel || !this.quoteMenuTrigger || !block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return;
        }

        if (!this.quoteMenuPanel.hidden) {
            this.hideQuoteContextMenu();
            return;
        }

        this.showQuoteContextMenu();
    },


    hideQuoteContextMenu() {

        if (!this.quoteMenuPanel || this.quoteMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.quoteMenuPanel);
        this.quoteMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleQuoteMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleQuoteMenuDocumentKeyDown, true);
    },


    hideQuoteMenuTrigger() {

        if (!this.quoteMenuTrigger) {
            return;
        }

        this.quoteMenuTrigger.hidden = true;
        this.hideQuoteContextMenu();
    },


    positionQuoteMenuTrigger() {

        const block = this.activeTextBlockElement;

        if (!this.quoteMenuTrigger || !block || !this.editorElement || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            this.hideQuoteMenuTrigger();
            return;
        }

        if (!this.editorElement.contains(block) || !this.isResizableTextBlock(block)) {
            this.hideQuoteMenuTrigger();
            return;
        }

        const quoteRect = block.getBoundingClientRect();
        const triggerWidth = 18;

        const left = Math.round(quoteRect.right - triggerWidth - 2);
        const top = Math.round(quoteRect.top + 2);

        this.quoteMenuTrigger.style.left = `${left}px`;
        this.quoteMenuTrigger.style.top = `${top}px`;
        this.quoteMenuTrigger.hidden = false;
    },


    positionQuoteContextMenu() {

        this.positionContextMenuFromTrigger(this.quoteMenuPanel, this.quoteMenuTrigger, 220);
    },


    syncQuoteMenuState() {

        const block = this.activeTextBlockElement;

        if (!this.quoteMenuPanel || !block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return;
        }

        const quoteStyle = this.getQuoteStyle(block);
        const quoteAlignment = this.getTextBlockAlignment(block);
        const quoteCitation = this.getQuoteCitation(block);

        ["classic", "soft", "accent"].forEach(style => {
            const button = this.quoteMenuPanel.querySelector(`button[data-action='quote-style-${style}']`);

            if (!button) {
                return;
            }

            button.classList.toggle("is-selected", style === quoteStyle);
        });

        ["left", "center", "right"].forEach(alignment => {
            const button = this.quoteMenuPanel.querySelector(`button[data-action='quote-align-${alignment}']`);

            if (!button) {
                return;
            }

            button.classList.toggle("is-selected", alignment === quoteAlignment);
        });

        const setCitationButton = this.quoteMenuPanel.querySelector("button[data-action='quote-set-citation']");
        const clearCitationButton = this.quoteMenuPanel.querySelector("button[data-action='quote-clear-citation']");
        const hasCitation = quoteCitation.length > 0;

        if (setCitationButton) {
            setCitationButton.textContent = hasCitation ? "Edit citation" : "Add citation";
        }

        if (clearCitationButton) {
            clearCitationButton.disabled = !hasCitation;
            clearCitationButton.setAttribute("aria-disabled", hasCitation ? "false" : "true");
        }
    },
};
