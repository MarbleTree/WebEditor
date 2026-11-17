export const codeBlockMethods = {
    normalizeCodeBlocks() {

        if (!this.editorElement) {
            return;
        }

        this.editorElement.querySelectorAll("pre").forEach(element => {
            element.classList.add("we-code-block");

            if (element.dataset.lineNumbers !== "true" && element.dataset.lineNumbers !== "false") {
                element.dataset.lineNumbers = "false";
            }

            if (!element.style.minHeight) {
                element.style.minHeight = "84px";
            }

            this.setCodeBlockAlignment(element, this.getCodeBlockAlignment(element));

            this.updateCodeBlockLineNumbers(element);
        });
    },


    updateCodeBlockLineNumbers(codeBlock) {

        if (!codeBlock) {
            return;
        }

        if (codeBlock.dataset.lineNumbers !== "true") {
            codeBlock.setAttribute("data-line-number-text", "");
            return;
        }

        const normalizedText = this.getCodeBlockTextContent(codeBlock);
        const lineCount = Math.max(1, normalizedText.split("\n").length);
        const lineNumbers = Array.from({ length: lineCount }, (_, index) => String(index + 1)).join("\n");

        codeBlock.setAttribute("data-line-number-text", lineNumbers);
    },


    getCodeBlockTextContent(codeBlock) {

        if (!codeBlock) {
            return "";
        }

        const source = typeof codeBlock.innerText === "string" && codeBlock.innerText.length > 0
            ? codeBlock.innerText
            : (codeBlock.textContent || "");

        let normalized = source.replace(/\r\n?/g, "\n");

        if (normalized.endsWith("\n")) {
            normalized = normalized.slice(0, -1);
        }

        return normalized;
    },


    getCodeBlockAlignment(codeBlock) {

        if (!codeBlock) {
            return "left";
        }

        const dataAlign = (codeBlock.dataset.blockAlign || "").trim().toLowerCase();

        if (dataAlign === "left" || dataAlign === "center" || dataAlign === "right") {
            return dataAlign;
        }

        const marginLeft = (codeBlock.style.marginLeft || "").trim().toLowerCase();
        const marginRight = (codeBlock.style.marginRight || "").trim().toLowerCase();

        if (marginLeft === "auto" && (marginRight === "0" || marginRight === "0px")) {
            return "right";
        }

        if (marginLeft === "auto" && marginRight === "auto") {
            return "center";
        }

        return "left";
    },


    setCodeBlockAlignment(codeBlock, alignment) {

        if (!codeBlock) {
            return;
        }

        const normalized = alignment === "center" || alignment === "right" ? alignment : "left";

        if (normalized === "center") {
            codeBlock.style.marginLeft = "auto";
            codeBlock.style.marginRight = "auto";
        } else if (normalized === "right") {
            codeBlock.style.marginLeft = "auto";
            codeBlock.style.marginRight = "0";
        } else {
            codeBlock.style.marginLeft = "0";
            codeBlock.style.marginRight = "auto";
        }

        codeBlock.dataset.blockAlign = normalized;
    },


    getActiveCodeBlockElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestCodeBlock(range.startContainer)
            || this.findClosestCodeBlock(range.endContainer)
            || this.findClosestCodeBlock(selection.anchorNode);
    },


    findClosestCodeBlock(node) {

        let current = node;

        while (current) {
            if (current.nodeType === Node.ELEMENT_NODE) {
                const isCodeBlock = current.tagName.toUpperCase() === "PRE";

                if (isCodeBlock) {
                    return this.editorElement?.contains(current) ? current : null;
                }
            }

            current = current.parentNode;
        }

        return null;
    },


    initializeCodeContextMenu() {

        if (!this.rootElement) {
            return;
        }

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "code-context-trigger";
        trigger.title = "Code block options";
        trigger.setAttribute("aria-label", "Code block options");
        trigger.textContent = "⋯";
        trigger.hidden = true;

        const menu = document.createElement("div");
        menu.className = "code-context-menu cell-context-menu";
        menu.hidden = true;

        const lineNumbersButton = document.createElement("button");
        lineNumbersButton.type = "button";
        lineNumbersButton.className = "cell-context-item";
        lineNumbersButton.dataset.action = "toggle-code-line-numbers";
        lineNumbersButton.textContent = "Show line numbers";
        menu.appendChild(lineNumbersButton);

        const alignButton = document.createElement("button");
        alignButton.type = "button";
        alignButton.className = "cell-context-item has-submenu";
        alignButton.dataset.action = "show-code-align";
        alignButton.innerHTML = "<span>Align</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(alignButton);

        const alignPanel = document.createElement("div");
        alignPanel.className = "cell-context-submenu grouped-actions code-align-submenu";
        alignPanel.dataset.group = "code-align";
        alignPanel.hidden = true;

        const blockAlignLabel = document.createElement("div");
        blockAlignLabel.className = "code-align-label";
        blockAlignLabel.textContent = "Block align";
        alignPanel.appendChild(blockAlignLabel);

        const blockAlignRow = document.createElement("div");
        blockAlignRow.className = "code-align-options";

        [
            { action: "code-block-align-left", label: "Left" },
            { action: "code-block-align-center", label: "Center" },
            { action: "code-block-align-right", label: "Right" }
        ].forEach(item => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "cell-context-align";
            option.dataset.action = item.action;
            option.textContent = item.label;
            blockAlignRow.appendChild(option);
        });

        alignPanel.appendChild(blockAlignRow);

        const contentAlignLabel = document.createElement("div");
        contentAlignLabel.className = "code-align-label";
        contentAlignLabel.textContent = "Content align";
        alignPanel.appendChild(contentAlignLabel);

        const contentAlignRow = document.createElement("div");
        contentAlignRow.className = "code-align-options";

        [
            { action: "code-content-align-left", label: "Left" },
            { action: "code-content-align-center", label: "Center" },
            { action: "code-content-align-right", label: "Right" }
        ].forEach(item => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "cell-context-align";
            option.dataset.action = item.action;
            option.textContent = item.label;
            contentAlignRow.appendChild(option);
        });

        alignPanel.appendChild(contentAlignRow);

        menu.appendChild(alignPanel);

        const resetSizeButton = document.createElement("button");
        resetSizeButton.type = "button";
        resetSizeButton.className = "cell-context-item";
        resetSizeButton.dataset.action = "reset-code-size";
        resetSizeButton.textContent = "Reset size";
        menu.appendChild(resetSizeButton);

        this.rootElement.appendChild(trigger);
        this.rootElement.appendChild(menu);

        this.codeMenuTrigger = trigger;
        this.codeMenuPanel = menu;

        this.listen(trigger, "mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        this.listen(trigger, "click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleCodeContextMenu();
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

            if (action === "show-code-align") {
                const panel = menu.querySelector(".cell-context-submenu[data-group='code-align']");

                if (!panel) {
                    return;
                }

                const shouldShow = panel.hidden;
                this.hideSubmenus(menu);
                if (shouldShow) {
                    this.positionCellSubmenu(panel, button);
                    this.syncCodeMenuState();
                }
                return;
            }

            this.executeCodeMenuAction(button.dataset.action || "");
        });
    },


    executeCodeMenuAction(action) {

        const codeBlock = this.activeCodeBlockElement;

        if (!codeBlock) {
            this.hideCodeContextMenu();
            return;
        }

        switch (action) {
            case "toggle-code-line-numbers": {
                const showLineNumbers = codeBlock.dataset.lineNumbers === "true";
                codeBlock.dataset.lineNumbers = showLineNumbers ? "false" : "true";
                this.updateCodeBlockLineNumbers(codeBlock);
                break;
            }
            case "code-block-align-left":
                this.setCodeBlockAlignment(codeBlock, "left");
                break;
            case "code-block-align-center":
                this.setCodeBlockAlignment(codeBlock, "center");
                break;
            case "code-block-align-right":
                this.setCodeBlockAlignment(codeBlock, "right");
                break;
            case "code-content-align-left":
                codeBlock.style.textAlign = "left";
                break;
            case "code-content-align-center":
                codeBlock.style.textAlign = "center";
                break;
            case "code-content-align-right":
                codeBlock.style.textAlign = "right";
                break;
            case "reset-code-size":
                codeBlock.style.width = "";
                codeBlock.style.minHeight = "";
                break;
            default:
                return;
        }

        this.syncCodeMenuState();
        this.positionCodeMenuTrigger();
        this.updateOutputs();
    },


    showCodeContextMenu() {

        const codeBlock = this.getActiveCodeBlockElement() || this.activeCodeBlockElement;

        if (!codeBlock) {
            return;
        }

        this.setActiveCodeBlock(codeBlock);
        this.hideCellContextMenu();
        this.hideImageContextMenu();
        this.hideSubmenus(this.codeMenuPanel);
        this.syncCodeMenuState();
        this.positionCodeContextMenu();
        this.codeMenuPanel.hidden = false;

        this.listen(document, "mousedown", this.handleCodeMenuDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleCodeMenuDocumentKeyDown, true);
    },


    toggleCodeContextMenu() {

        if (!this.codeMenuPanel || !this.codeMenuTrigger || !this.activeCodeBlockElement) {
            return;
        }

        if (!this.codeMenuPanel.hidden) {
            this.hideCodeContextMenu();
            return;
        }

        this.showCodeContextMenu();
    },


    hideCodeContextMenu() {

        if (!this.codeMenuPanel || this.codeMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.codeMenuPanel);
        this.codeMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleCodeMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleCodeMenuDocumentKeyDown, true);
    },


    hideCodeMenuTrigger() {

        if (!this.codeMenuTrigger) {
            return;
        }

        this.codeMenuTrigger.hidden = true;
        this.hideCodeContextMenu();
    },


    positionCodeMenuTrigger() {

        if (!this.codeMenuTrigger || !this.activeCodeBlockElement || !this.editorElement) {
            this.hideCodeMenuTrigger();
            return;
        }

        if (!this.editorElement.contains(this.activeCodeBlockElement)) {
            this.hideCodeMenuTrigger();
            return;
        }

        const codeRect = this.activeCodeBlockElement.getBoundingClientRect();
        const triggerWidth = 18;

        const left = Math.round(codeRect.right - triggerWidth - 2);
        const top = Math.round(codeRect.top + 2);

        this.codeMenuTrigger.style.left = `${left}px`;
        this.codeMenuTrigger.style.top = `${top}px`;
        this.codeMenuTrigger.hidden = false;
    },


    positionCodeContextMenu() {

        this.positionContextMenuFromTrigger(this.codeMenuPanel, this.codeMenuTrigger, 180);
    },


    syncCodeMenuState() {

        if (!this.codeMenuPanel || !this.activeCodeBlockElement) {
            return;
        }

        const toggleButton = this.codeMenuPanel.querySelector("button[data-action='toggle-code-line-numbers']");

        if (!toggleButton) {
            return;
        }

        const showLineNumbers = this.activeCodeBlockElement.dataset.lineNumbers === "true";
        toggleButton.textContent = showLineNumbers ? "Hide line numbers" : "Show line numbers";

        const blockAlignment = this.getCodeBlockAlignment(this.activeCodeBlockElement);
        const contentAlignment = (this.activeCodeBlockElement.style.textAlign || "left").trim().toLowerCase();
        const normalizedContentAlignment = contentAlignment === "center" || contentAlignment === "right"
            ? contentAlignment
            : "left";

        const blockAlignActions = [
            "code-block-align-left",
            "code-block-align-center",
            "code-block-align-right"
        ];

        const contentAlignActions = [
            "code-content-align-left",
            "code-content-align-center",
            "code-content-align-right"
        ];

        blockAlignActions.forEach(action => {
            const button = this.codeMenuPanel.querySelector(`button[data-action='${action}']`);

            if (!button) {
                return;
            }

            const isSelected = action === `code-block-align-${blockAlignment}`;
            button.classList.toggle("is-selected", isSelected);
        });

        contentAlignActions.forEach(action => {
            const button = this.codeMenuPanel.querySelector(`button[data-action='${action}']`);

            if (!button) {
                return;
            }

            const isSelected = action === `code-content-align-${normalizedContentAlignment}`;
            button.classList.toggle("is-selected", isSelected);
        });
    },


    setActiveCodeBlock(codeBlock) {

        if (this.activeCodeBlockElement === codeBlock) {
            this.positionCodeMenuTrigger();

            if (!this.codeMenuPanel?.hidden) {
                this.syncCodeMenuState();
                this.positionCodeContextMenu();
            }

            return;
        }

        if (this.activeCodeBlockElement) {
            this.activeCodeBlockElement.classList.remove("is-active-code-block");
        }

        if (!codeBlock || !this.editorElement || !this.editorElement.contains(codeBlock)) {
            this.activeCodeBlockElement = null;
            this.hideCodeMenuTrigger();
            return;
        }

        this.activeCodeBlockElement = codeBlock;
        this.activeCodeBlockElement.classList.add("we-code-block");
        this.setActiveTextBlock(null);

        if (this.activeCodeBlockElement.dataset.lineNumbers !== "true"
            && this.activeCodeBlockElement.dataset.lineNumbers !== "false") {
            this.activeCodeBlockElement.dataset.lineNumbers = "false";
        }

        this.setCodeBlockAlignment(
            this.activeCodeBlockElement,
            this.getCodeBlockAlignment(this.activeCodeBlockElement));
        this.updateCodeBlockLineNumbers(this.activeCodeBlockElement);
        this.activeCodeBlockElement.classList.add("is-active-code-block");

        this.positionCodeMenuTrigger();

        if (!this.codeMenuPanel?.hidden) {
            this.syncCodeMenuState();
            this.positionCodeContextMenu();
        }
    },


    insertCodeBlockAfterCurrentBlock() {

        if (!this.editorElement) {
            return;
        }

        const codeBlock = document.createElement("pre");
        codeBlock.className = "we-code-block";
        codeBlock.dataset.lineNumbers = "false";
        codeBlock.dataset.blockAlign = "left";
        codeBlock.style.minHeight = "84px";

        const code = document.createElement("code");
        code.appendChild(document.createElement("br"));
        codeBlock.appendChild(code);

        const trailingParagraph = this.createTrailingParagraphBlock();

        this.insertBlockByType("code", {
            primaryNode: codeBlock,
            trailingNode: trailingParagraph,
            activate: () => this.setActiveCodeBlock(codeBlock),
            focusNode: codeBlock
        });

        this.updateOutputs();
    },
};
