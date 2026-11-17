class WysiwygEditor {

    constructor(rootElement, dotNetRef, initialHtml) {

        this.rootElement = rootElement;
        this.dotNetRef = dotNetRef;
        this.blockIdSequence = 0;
        this.savedRange = null;
        this.tableSizePicker = null;
        this.tableSizeLabel = null;
        this.tableInsertButton = null;
        this.activeResize = null;
        this.activeTableCell = null;
        this.selectionAnchorCell = null;
        this.selectedTableCells = [];
        this.cellMenuTrigger = null;
        this.cellMenuPanel = null;
        this.activeImageElement = null;
        this.imageMenuTrigger = null;
        this.imageMenuPanel = null;
        this.activeCodeBlockElement = null;
        this.codeMenuTrigger = null;
        this.codeMenuPanel = null;
        this.quoteMenuTrigger = null;
        this.quoteMenuPanel = null;
        this.activeTextBlockElement = null;
        this.textBlockResizeTrigger = null;
        this.documentWidthTrigger = null;
        this.documentWidthMenu = null;
        this.documentPixelWidth = null;
        this.documentRulerElement = null;
        this.documentRulerScaleElement = null;
        this.documentRulerDpi = 75;
        this.hasShownDotNetSyncLimitWarning = false;
        this.pendingImageUploads = 0;
        this.inlineImageMaxBytes = this.getInlineImageMaxBytes();
        this.dotNetSyncMaxBytes = this.getDotNetSyncMaxBytes();

        this.handleTablePickerDocumentMouseDown = event => {
            if (!this.tableSizePicker || this.tableSizePicker.hidden) {
                return;
            }

            const target = event.target;

            if (this.tableSizePicker.contains(target)
                || (this.tableInsertButton && this.tableInsertButton.contains(target))) {
                return;
            }

            this.hideTableSizePicker();
        };

        this.handleTablePickerDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideTableSizePicker();
            this.tableInsertButton?.focus();
        };

        this.handleResizeDocumentMouseMove = event => {
            if (!this.activeResize) {
                return;
            }

            this.applyActiveResize(event);
        };

        this.handleResizeDocumentMouseUp = () => {
            this.finishActiveResize();
        };

        this.handleCellMenuDocumentMouseDown = event => {
            if (!this.cellMenuPanel || this.cellMenuPanel.hidden) {
                return;
            }

            const target = event.target;

            if (this.cellMenuPanel.contains(target)
                || (this.cellMenuTrigger && this.cellMenuTrigger.contains(target))) {
                return;
            }

            this.hideCellContextMenu();
        };

        this.handleCellMenuDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideCellContextMenu();
            this.cellMenuTrigger?.focus();
        };

        this.handleCellMenuViewportChange = () => {
            this.positionAllBlockContextOverlays();
        };

        this.handleImageMenuDocumentMouseDown = event => {
            if (!this.imageMenuPanel || this.imageMenuPanel.hidden) {
                return;
            }

            const target = event.target;

            if (this.imageMenuPanel.contains(target)
                || (this.imageMenuTrigger && this.imageMenuTrigger.contains(target))) {
                return;
            }

            this.hideImageContextMenu();
        };

        this.handleImageMenuDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideImageContextMenu();
            this.imageMenuTrigger?.focus();
        };

        this.handleCodeMenuDocumentMouseDown = event => {
            if (!this.codeMenuPanel || this.codeMenuPanel.hidden) {
                return;
            }

            const target = event.target;

            if (this.codeMenuPanel.contains(target)
                || (this.codeMenuTrigger && this.codeMenuTrigger.contains(target))) {
                return;
            }

            this.hideCodeContextMenu();
        };

        this.handleCodeMenuDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideCodeContextMenu();
            this.codeMenuTrigger?.focus();
        };

        this.handleQuoteMenuDocumentMouseDown = event => {
            if (!this.quoteMenuPanel || this.quoteMenuPanel.hidden) {
                return;
            }

            const target = event.target;

            if (this.quoteMenuPanel.contains(target)
                || (this.quoteMenuTrigger && this.quoteMenuTrigger.contains(target))) {
                return;
            }

            this.hideQuoteContextMenu();
        };

        this.handleQuoteMenuDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideQuoteContextMenu();
            this.quoteMenuTrigger?.focus();
        };

        this.handleDocumentWidthMenuDocumentMouseDown = event => {
            if (!this.documentWidthMenu || this.documentWidthMenu.hidden) {
                return;
            }

            const target = event.target;

            if (this.documentWidthMenu.contains(target)
                || (this.documentWidthTrigger && this.documentWidthTrigger.contains(target))) {
                return;
            }

            this.hideDocumentWidthMenu();
        };

        this.handleDocumentWidthMenuDocumentKeyDown = event => {
            if (event.key !== "Escape") {
                return;
            }

            this.hideDocumentWidthMenu();
            this.documentWidthTrigger?.focus();
        };

        this.handleDocumentRulerResize = () => {
            this.renderDocumentRuler();
        };

        this.handleTextBlockViewportChange = () => {
            this.positionTextBlockResizeTrigger();
        };

        this.editorElement =
            this.rootElement.querySelector("[data-role='editor']");

        this.editorSurfaceElement =
            this.rootElement.querySelector(".editor-surface");

        this.htmlOutputElement =
            this.rootElement.querySelector("[data-role='html-output']");

        this.jsonOutputElement =
            this.rootElement.querySelector("[data-role='json-output']");

        if (this.editorElement && initialHtml) {
            const safeInitialHtml = this.sanitizeExternalHtml(initialHtml);

            if (safeInitialHtml === null) {
                this.editorElement.textContent = initialHtml;
            } else {
                this.editorElement.innerHTML = safeInitialHtml;
            }
        }

        this.initializeDocumentWidthMenu();
        this.initializeToolbar();
        this.initializeEvents();
        this.initializeCellContextMenu();
        this.initializeImageContextMenu();
        this.initializeCodeContextMenu();
        this.initializeQuoteContextMenu();
        this.initializeTextBlockResizeHandle();

        this.updateOutputs();
    }


    dispose() {

        this.hideTableSizePicker();
        this.finishActiveResize();
        this.hideAllBlockContextMenus();
        this.hideCellMenuTrigger();
        this.hideImageMenuTrigger();
        this.hideCodeMenuTrigger();
        this.hideQuoteMenuTrigger();
        this.hideTextBlockResizeTrigger();
        this.hideDocumentWidthMenu();
        window.removeEventListener("resize", this.handleCellMenuViewportChange);
        window.removeEventListener("scroll", this.handleCellMenuViewportChange, true);
        window.removeEventListener("resize", this.handleDocumentRulerResize);
        window.removeEventListener("resize", this.handleTextBlockViewportChange);
        window.removeEventListener("scroll", this.handleTextBlockViewportChange, true);
    }


    hideAllBlockContextMenus() {

        this.hideCellContextMenu();
        this.hideImageContextMenu();
        this.hideCodeContextMenu();
        this.hideQuoteContextMenu();
    }


    positionAllBlockContextOverlays() {

        this.positionCellMenuTrigger();
        this.positionCellContextMenu();
        this.positionVisibleSubmenus(this.cellMenuPanel);
        this.positionImageMenuTrigger();
        this.positionImageContextMenu();
        this.positionVisibleSubmenus(this.imageMenuPanel);
        this.positionCodeMenuTrigger();
        this.positionCodeContextMenu();
        this.positionVisibleSubmenus(this.codeMenuPanel);
        this.positionQuoteMenuTrigger();
        this.positionQuoteContextMenu();
        this.positionVisibleSubmenus(this.quoteMenuPanel);
        this.positionTextBlockResizeTrigger();
    }


    initializeToolbar() {

        const toolbar = this.rootElement?.querySelector(".toolbar");

        if (!toolbar) {
            return;
        }

        this.initializeTableSizePicker(toolbar);

        toolbar.addEventListener("mousedown", event => {
            const button = event.target?.closest("button");

            if (!button || !toolbar.contains(button)) {
                return;
            }

            event.preventDefault();
        });

        toolbar.addEventListener("click", event => {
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
    }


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

        trigger.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        trigger.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleQuoteContextMenu();
        });

        menu.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        menu.addEventListener("click", event => {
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
    }


    initializeDocumentWidthMenu() {

        this.documentWidthTrigger = this.rootElement?.querySelector("[data-action='toggle-document-width-menu']");
        this.documentWidthMenu = this.rootElement?.querySelector("[data-role='document-width-menu']");
        this.documentRulerElement = this.rootElement?.querySelector("[data-role='document-ruler']");
        this.documentRulerScaleElement = this.rootElement?.querySelector("[data-role='document-ruler-scale']");

        if (!this.documentWidthTrigger || !this.documentWidthMenu) {
            return;
        }

        this.documentWidthTrigger.addEventListener("mousedown", event => {
            event.preventDefault();
        });

        this.documentWidthTrigger.addEventListener("click", event => {
            event.preventDefault();
            this.toggleDocumentWidthMenu();
        });

        this.documentWidthMenu.addEventListener("mousedown", event => {
            event.preventDefault();
        });

        this.documentWidthMenu.addEventListener("click", event => {
            const button = event.target?.closest("button[data-action='set-document-width']");

            if (!button || !this.documentWidthMenu.contains(button)) {
                return;
            }

            event.preventDefault();
            const widthMode = button.dataset.value;

            if (widthMode === "px") {
                this.promptAndSetDocumentPixelWidth();
                this.hideDocumentWidthMenu();
                return;
            }

            this.setDocumentWidthMode(widthMode);
            this.hideDocumentWidthMenu();
        });

        this.setDocumentWidthMode("100");
        window.addEventListener("resize", this.handleDocumentRulerResize);
        this.renderDocumentRuler();
    }


    normalizeDocumentWidthMode(mode) {

        if (mode === "60" || mode === "80" || mode === "100" || mode === "px") {
            return mode;
        }

        if (mode === "narrow") {
            return "60";
        }

        if (mode === "wide") {
            return "80";
        }

        if (mode === "max") {
            return "100";
        }

        return "100";
    }


    setDocumentWidthMode(mode, pixelWidth = null) {

        const normalizedMode = this.normalizeDocumentWidthMode(mode);

        if (!this.editorElement) {
            return;
        }

        if (normalizedMode === "px") {
            const hasPixelWidth = Number.isFinite(pixelWidth) && pixelWidth > 0;

            if (!hasPixelWidth) {
                return;
            }

            const roundedWidth = Math.round(pixelWidth);
            this.documentPixelWidth = roundedWidth;
            this.editorSurfaceElement?.style.setProperty("--we-document-content-width", `${roundedWidth}px`);
            this.rootElement.style.setProperty("--we-document-content-width", `${roundedWidth}px`);
            this.editorElement.style.setProperty("--we-document-content-width", `${roundedWidth}px`);
            this.rootElement.dataset.documentWidthMode = "px";
        } else {
            this.documentPixelWidth = null;
            const widthPercent = normalizedMode === "60"
                ? 60
                : (normalizedMode === "80" ? 80 : 100);
            this.editorSurfaceElement?.style.setProperty("--we-document-content-width", `${widthPercent}%`);
            this.rootElement.style.setProperty("--we-document-content-width", `${widthPercent}%`);
            this.editorElement.style.setProperty("--we-document-content-width", `${widthPercent}%`);
            this.rootElement.dataset.documentWidthMode = normalizedMode;
        }

        this.documentWidthMenu?.querySelectorAll("button[data-action='set-document-width']").forEach(button => {
            const isSelected = button.dataset.value === normalizedMode;
            button.classList.toggle("is-selected", isSelected);
            if (button.getAttribute("role") === "menuitemradio") {
                button.setAttribute("aria-checked", isSelected ? "true" : "false");
            }
        });

        this.syncDocumentWidthTriggerLabel();
        this.renderDocumentRuler();
    }


    getDocumentWidthDisplayText() {

        const mode = this.normalizeDocumentWidthMode(this.rootElement?.dataset.documentWidthMode || "100");

        if (mode === "px" && Number.isFinite(this.documentPixelWidth) && this.documentPixelWidth > 0) {
            return `${Math.round(this.documentPixelWidth)}px`;
        }

        return `${mode}%`;
    }


    syncDocumentWidthTriggerLabel() {

        if (!this.documentWidthTrigger) {
            return;
        }

        const displayText = this.getDocumentWidthDisplayText();
        const label = `Document width: ${displayText}`;

        this.documentWidthTrigger.title = label;
        this.documentWidthTrigger.setAttribute("aria-label", label);
    }


    getCurrentDocumentWidthPixels() {

        if (!this.documentRulerScaleElement) {
            return 0;
        }

        return Math.max(0, Math.round(this.documentRulerScaleElement.clientWidth));
    }


    renderDocumentRuler() {

        if (!this.documentRulerScaleElement) {
            return;
        }

        const widthPx = this.getCurrentDocumentWidthPixels();

        if (widthPx <= 0) {
            this.documentRulerScaleElement.replaceChildren();
            return;
        }

        const fragment = document.createDocumentFragment();
        const quarterInchPx = this.documentRulerDpi / 4;
        const quarterCount = Math.floor(widthPx / quarterInchPx);

        for (let index = 0; index <= quarterCount; index += 1) {
            const positionPx = index * quarterInchPx;
            const leftPercent = Math.min(100, (positionPx / widthPx) * 100);

            const tick = document.createElement("span");
            tick.className = "editor-ruler-tick";
            tick.style.left = `${leftPercent}%`;

            const mod = index % 4;

            if (mod === 0) {
                tick.classList.add("major");
            } else if (mod === 2) {
                tick.classList.add("medium");
            } else {
                tick.classList.add("minor");
            }

            fragment.appendChild(tick);

            if (mod === 0) {
                const label = document.createElement("span");
                label.className = "editor-ruler-label";
                label.style.left = `${leftPercent}%`;
                label.textContent = String(Math.round(index / 4));
                fragment.appendChild(label);
            }
        }

        this.documentRulerScaleElement.replaceChildren(fragment);
    }


    getDocumentWidthMeta() {

        const mode = this.normalizeDocumentWidthMode(this.rootElement?.dataset.documentWidthMode || "100");

        if (mode === "px" && Number.isFinite(this.documentPixelWidth) && this.documentPixelWidth > 0) {
            return {
                documentWidthPx: Math.round(this.documentPixelWidth)
            };
        }

        const percent = mode === "60"
            ? 60
            : (mode === "80" ? 80 : 100);

        return {
            documentWidthPercent: percent
        };
    }


    getDocumentMeta() {

        const widthMeta = this.getDocumentWidthMeta();
        const meta = {
            title: this.getDocumentTitle(),
            language: navigator.language || "en-US"
        };

        if (Number.isFinite(widthMeta.documentWidthPx) && widthMeta.documentWidthPx > 0) {
            meta.documentWidthPx = Math.round(widthMeta.documentWidthPx);
        }

        if (Number.isFinite(widthMeta.documentWidthPercent) && widthMeta.documentWidthPercent > 0) {
            meta.documentWidthPercent = Math.round(widthMeta.documentWidthPercent);
        }

        return meta;
    }


    parseDocumentPixelWidth(value) {

        const parsedValue = Number.parseInt((value || "").trim(), 10);

        if (!Number.isFinite(parsedValue)) {
            return null;
        }

        if (parsedValue < 240 || parsedValue > 4000) {
            return null;
        }

        return parsedValue;
    }


    promptAndSetDocumentPixelWidth() {

        const currentWidth = this.documentPixelWidth || 960;
        const input = window.prompt("Document width in pixels (240 - 4000)", String(currentWidth));

        if (input === null) {
            return;
        }

        const parsedWidth = this.parseDocumentPixelWidth(input);

        if (!parsedWidth) {
            window.alert("Please enter a pixel width between 240 and 4000.");
            return;
        }

        this.setDocumentWidthMode("px", parsedWidth);
    }


    toggleDocumentWidthMenu() {

        if (!this.documentWidthMenu || !this.documentWidthTrigger) {
            return;
        }

        if (!this.documentWidthMenu.hidden) {
            this.hideDocumentWidthMenu();
            return;
        }

        this.documentWidthMenu.hidden = false;
        this.documentWidthTrigger.setAttribute("aria-expanded", "true");

        document.addEventListener("mousedown", this.handleDocumentWidthMenuDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleDocumentWidthMenuDocumentKeyDown, true);
    }


    hideDocumentWidthMenu() {

        if (!this.documentWidthMenu || this.documentWidthMenu.hidden) {
            return;
        }

        this.documentWidthMenu.hidden = true;
        this.documentWidthTrigger?.setAttribute("aria-expanded", "false");

        document.removeEventListener("mousedown", this.handleDocumentWidthMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleDocumentWidthMenuDocumentKeyDown, true);
    }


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
    }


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
    }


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
    }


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
    }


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
    }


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
    }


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

        trigger.addEventListener("mousedown", event => {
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
    }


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
    }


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
    }


    setSelectedTextBlockAlignment(alignment) {

        const block = this.getSelectedTextBlockElement();

        if (!block) {
            return;
        }

        this.setTextBlockAlignment(block, alignment);
        this.updateOutputs();
    }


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
    }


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
    }


    getQuoteStyle(block) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return "classic";
        }

        const dataStyle = (block.dataset.quoteStyle || "").trim().toLowerCase();

        if (dataStyle === "classic" || dataStyle === "soft" || dataStyle === "accent") {
            return dataStyle;
        }

        return "classic";
    }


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
    }


    getQuoteCitation(block) {

        if (!block || block.tagName.toUpperCase() !== "BLOCKQUOTE") {
            return "";
        }

        return (block.dataset.quoteCitation || "").trim();
    }


    resetSelectedTextBlockWidth() {

        const block = this.getSelectedTextBlockElement();

        if (!block) {
            return;
        }

        block.style.width = "";
        this.setTextBlockAlignment(block, "left");
        this.updateOutputs();
    }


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
    }


    initializeTableSizePicker(toolbar) {

        const insertButton = toolbar.querySelector("[data-action='insert-table']");

        if (!insertButton) {
            return;
        }

        this.tableInsertButton = insertButton;

        const picker = document.createElement("div");
        picker.className = "table-size-picker";
        picker.hidden = true;

        const grid = document.createElement("div");
        grid.className = "table-size-grid";

        for (let row = 1; row <= 8; row += 1) {
            for (let column = 1; column <= 8; column += 1) {
                const cellButton = document.createElement("button");
                cellButton.type = "button";
                cellButton.className = "table-size-cell";
                cellButton.dataset.rows = String(row);
                cellButton.dataset.columns = String(column);
                cellButton.setAttribute("aria-label", `Insert ${row} by ${column} table`);
                grid.appendChild(cellButton);
            }
        }

        const label = document.createElement("div");
        label.className = "table-size-label";
        label.textContent = "Select size";

        picker.appendChild(grid);
        picker.appendChild(label);
        toolbar.appendChild(picker);

        this.tableSizePicker = picker;
        this.tableSizeLabel = label;

        grid.addEventListener("mouseover", event => {
            const cell = event.target?.closest(".table-size-cell");

            if (!cell || !grid.contains(cell)) {
                return;
            }

            this.previewTableSize(
                Number.parseInt(cell.dataset.rows || "0", 10),
                Number.parseInt(cell.dataset.columns || "0", 10));
        });

        grid.addEventListener("focusin", event => {
            const cell = event.target?.closest(".table-size-cell");

            if (!cell || !grid.contains(cell)) {
                return;
            }

            this.previewTableSize(
                Number.parseInt(cell.dataset.rows || "0", 10),
                Number.parseInt(cell.dataset.columns || "0", 10));
        });

        grid.addEventListener("mouseleave", () => this.previewTableSize(0, 0));

        grid.addEventListener("click", event => {
            const cell = event.target?.closest(".table-size-cell");

            if (!cell || !grid.contains(cell)) {
                return;
            }

            event.preventDefault();

            const rows = Number.parseInt(cell.dataset.rows || "0", 10);
            const columns = Number.parseInt(cell.dataset.columns || "0", 10);

            this.hideTableSizePicker();
            this.insertTable(rows, columns);
        });
    }


    moveFocusByTab(cell, reverse) {

        const table = cell.closest("table");

        if (!table) {
            return;
        }

        const orderedCells = this.getOrderedAnchorCells(table);
        const currentIndex = orderedCells.findIndex(item => item.cell === cell);

        if (currentIndex < 0) {
            return;
        }

        const targetIndex = reverse ? currentIndex - 1 : currentIndex + 1;

        if (targetIndex >= 0 && targetIndex < orderedCells.length) {
            this.focusCell(orderedCells[targetIndex].cell);
            this.selectionAnchorCell = orderedCells[targetIndex].cell;
            this.setSelectedTableCells([orderedCells[targetIndex].cell]);
            return;
        }

        if (reverse) {
            return;
        }

        this.insertRow();
    }


    getFormattingTargetCells() {

        if (!this.activeTableCell) {
            return [];
        }

        const table = this.activeTableCell.closest("table");

        if (!table) {
            return [];
        }

        const selected = this.selectedTableCells
            .filter(cell => table.contains(cell));

        return selected.length > 0 ? selected : [this.activeTableCell];
    }


    setSelectedTableCells(cells) {

        this.clearSelectedTableCells();

        const uniqueCells = [];

        cells.forEach(cell => {
            if (!cell || uniqueCells.includes(cell)) {
                return;
            }

            uniqueCells.push(cell);
            cell.classList.add("we-cell-selected");
        });

        this.selectedTableCells = uniqueCells;
    }


    clearSelectedTableCells() {

        this.selectedTableCells.forEach(cell => {
            cell.classList.remove("we-cell-selected");
        });

        this.selectedTableCells = [];
    }


    selectTableCellRange(startCell, endCell) {

        if (!startCell || !endCell) {
            return;
        }

        const table = startCell.closest("table");

        if (!table || table !== endCell.closest("table")) {
            return;
        }

        const startPosition = this.getCellAnchorPosition(table, startCell);
        const endPosition = this.getCellAnchorPosition(table, endCell);

        if (!startPosition || !endPosition) {
            return;
        }

        const minRow = Math.min(startPosition.row, endPosition.row);
        const maxRow = Math.max(startPosition.row, endPosition.row);
        const minColumn = Math.min(startPosition.column, endPosition.column);
        const maxColumn = Math.max(startPosition.column, endPosition.column);

        const selected = [];
        const seen = new Set();

        for (let row = minRow; row <= maxRow; row += 1) {
            for (let column = minColumn; column <= maxColumn; column += 1) {
                const cell = this.getCellAtLogicalPosition(table, row, column);

                if (!cell || seen.has(cell)) {
                    continue;
                }

                seen.add(cell);
                selected.push(cell);
            }
        }

        this.setSelectedTableCells(selected);
    }


    buildTableGrid(table) {

        const grid = [];

        Array.from(table?.rows ?? []).forEach((row, rowIndex) => {
            if (!grid[rowIndex]) {
                grid[rowIndex] = [];
            }

            let columnIndex = 0;

            Array.from(row.cells).forEach(cell => {
                while (grid[rowIndex][columnIndex]) {
                    columnIndex += 1;
                }

                const rowSpan = Math.max(1, cell.rowSpan || 1);
                const colSpan = Math.max(1, cell.colSpan || 1);

                for (let r = 0; r < rowSpan; r += 1) {
                    if (!grid[rowIndex + r]) {
                        grid[rowIndex + r] = [];
                    }

                    for (let c = 0; c < colSpan; c += 1) {
                        grid[rowIndex + r][columnIndex + c] = cell;
                    }
                }

                columnIndex += colSpan;
            });
        });

        return grid;
    }


    getCellAnchorPosition(table, targetCell) {

        const grid = this.buildTableGrid(table);

        for (let row = 0; row < grid.length; row += 1) {
            const columns = grid[row] || [];

            for (let column = 0; column < columns.length; column += 1) {
                const cell = columns[column];

                if (cell !== targetCell) {
                    continue;
                }

                const isTop = row === 0 || grid[row - 1]?.[column] !== targetCell;
                const isLeft = column === 0 || columns[column - 1] !== targetCell;

                if (isTop && isLeft) {
                    return { row, column };
                }
            }
        }

        return null;
    }


    getActiveCodeBlockElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestCodeBlock(range.startContainer)
            || this.findClosestCodeBlock(range.endContainer)
            || this.findClosestCodeBlock(selection.anchorNode);
    }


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
    }


    getActiveImageElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestImage(range.startContainer)
            || this.findClosestImage(range.endContainer)
            || this.findClosestImage(selection.anchorNode);
    }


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
    }


    getCellAtLogicalPosition(table, rowIndex, columnIndex) {

        const grid = this.buildTableGrid(table);

        return grid[rowIndex]?.[columnIndex] || null;
    }


    getOrderedAnchorCells(table) {

        const grid = this.buildTableGrid(table);
        const ordered = [];
        const seen = new Set();

        for (let row = 0; row < grid.length; row += 1) {
            const columns = grid[row] || [];

            for (let column = 0; column < columns.length; column += 1) {
                const cell = columns[column];

                if (!cell || seen.has(cell)) {
                    continue;
                }

                const position = this.getCellAnchorPosition(table, cell);

                if (!position || position.row !== row || position.column !== column) {
                    continue;
                }

                seen.add(cell);
                ordered.push({ cell, row, column });
            }
        }

        return ordered;
    }


    toggleHeaderRow() {

        const cell = this.getSelectedTableCell();
        const table = cell?.closest("table");

        if (!table || table.rows.length === 0) {
            return;
        }

        const firstRow = table.rows[0];
        const hasHeader = Array.from(firstRow.cells).every(current => current.tagName.toUpperCase() === "TH");

        Array.from(firstRow.cells).forEach(current => {
            const replacement = document.createElement(hasHeader ? "td" : "th");

            Array.from(current.attributes).forEach(attribute => {
                replacement.setAttribute(attribute.name, attribute.value);
            });

            while (current.firstChild) {
                replacement.appendChild(current.firstChild);
            }

            current.replaceWith(replacement);
        });

        const headerCells = Array.from(table.rows[0]?.cells ?? []);
        const firstHeaderCell = headerCells[0] || null;

        this.setActiveTableCell(firstHeaderCell);
        this.selectionAnchorCell = firstHeaderCell;
        this.setSelectedTableCells(headerCells);

        if (firstHeaderCell) {
            this.focusCell(firstHeaderCell);
        }

        this.updateOutputs();
    }


    insertImage() {

        this.setActiveTextBlock(null);

        const imageUrlInput = prompt("Enter image URL. Leave empty to upload an image file:", "");

        if (imageUrlInput === null) {
            return;
        }

        const imageUrl = imageUrlInput.trim();

        if (imageUrl) {
            this.insertImageAtSelection(imageUrl, "image");
            return;
        }

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";

        fileInput.addEventListener("change", async () => {
            const file = fileInput.files?.[0];

            if (!file) {
                fileInput.remove();
                return;
            }

            if (file.size > this.inlineImageMaxBytes) {
                if (this.rootElement.getAttribute("data-storage-uploads") !== "true" || !this.dotNetRef) {
                    const hostedUrl = prompt(`"${file.name}" exceeds the inline limit (${this.formatBytes(this.inlineImageMaxBytes)}). Enter hosted image URL:`, "");
                    if (hostedUrl?.trim()) {
                        this.insertImageAtSelection(hostedUrl.trim(), file.name);
                    }
                    fileInput.remove();
                    return;
                }

                this.pendingImageUploads++;
                try {
                    const result = await this.dotNetRef.invokeMethodAsync("UploadImage", DotNet.createJSStreamReference(file), file.name, file.type);
                    if (result.error || !result.id) {
                        throw new Error(result.error || "StorageService did not return an image ID.");
                    }
                    const url = new URL(`storage/images/${result.id}`, document.baseURI).pathname;
                    this.insertImageAtSelection(url, file.name, result.id);
                } catch (error) {
                    console.error("Image upload failed", error);
                    window.alert(`Image upload failed: ${error.message}`);
                } finally {
                    this.pendingImageUploads--;
                    fileInput.remove();
                }
                return;
            }

            const reader = new FileReader();

            reader.onload = () => {
                const result = typeof reader.result === "string" ? reader.result : "";

                if (result) {
                    this.insertImageAtSelection(result, file.name);
                }

                fileInput.remove();
            };

            reader.onerror = () => {
                window.alert(`Could not read image "${file.name}".`);
                fileInput.remove();
            };

            reader.readAsDataURL(file);
        }, { once: true });

        document.body.appendChild(fileInput);
        fileInput.click();
    }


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
    }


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
    }


    createTrailingParagraphBlock() {

        const trailingParagraph = document.createElement("p");
        trailingParagraph.appendChild(document.createElement("br"));
        return trailingParagraph;
    }


    changeImageDisplay() {

        const image = this.getActiveImageElement();

        if (!image) {
            return;
        }

        const currentOption = (image.dataset.displayOption || "medium").trim();
        const option = prompt("Image display option (inline, small, medium, large, full):", currentOption);

        if (option === null) {
            return;
        }

        this.setImageDisplayOption(image, option.trim().toLowerCase());
        this.positionImageMenuTrigger();
        this.updateOutputs();
    }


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
    }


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
    }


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
    }


    mergeCellRight() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const table = cell.closest("table");

        if (!table) {
            return;
        }

        const position = this.getCellAnchorPosition(table, cell);

        if (!position) {
            return;
        }

        const rightCell = this.getCellAtLogicalPosition(table, position.row, position.column + cell.colSpan);

        if (!rightCell || rightCell === cell || rightCell.rowSpan !== cell.rowSpan) {
            return;
        }

        while (rightCell.firstChild) {
            if (cell.lastChild) {
                cell.appendChild(document.createTextNode(" "));
            }

            cell.appendChild(rightCell.firstChild);
        }

        cell.colSpan = Math.max(1, cell.colSpan + rightCell.colSpan);
        rightCell.remove();

        this.focusCell(cell);
        this.setSelectedTableCells([cell]);
        this.updateOutputs();
    }


    mergeCellDown() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const table = cell.closest("table");

        if (!table) {
            return;
        }

        const position = this.getCellAnchorPosition(table, cell);

        if (!position) {
            return;
        }

        const targetRow = position.row + cell.rowSpan;
        const belowCell = this.getCellAtLogicalPosition(table, targetRow, position.column);

        if (!belowCell || belowCell === cell || belowCell.colSpan !== cell.colSpan) {
            return;
        }

        while (belowCell.firstChild) {
            if (cell.lastChild) {
                cell.appendChild(document.createElement("br"));
            }

            cell.appendChild(belowCell.firstChild);
        }

        cell.rowSpan = Math.max(1, cell.rowSpan + belowCell.rowSpan);
        belowCell.remove();

        this.focusCell(cell);
        this.setSelectedTableCells([cell]);
        this.updateOutputs();
    }


    splitCell() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const table = cell.closest("table");

        if (!table) {
            return;
        }

        const position = this.getCellAnchorPosition(table, cell);

        if (!position) {
            return;
        }

        const originalRowSpan = Math.max(1, cell.rowSpan || 1);
        const originalColSpan = Math.max(1, cell.colSpan || 1);

        if (originalRowSpan === 1 && originalColSpan === 1) {
            return;
        }

        cell.rowSpan = 1;
        cell.colSpan = 1;

        for (let index = 1; index < originalColSpan; index += 1) {
            const newCell = this.createEmptyCell(cell.tagName.toUpperCase() === "TH" ? "th" : "td");
            cell.parentElement.insertBefore(newCell, cell.nextSibling);
        }

        for (let rowOffset = 1; rowOffset < originalRowSpan; rowOffset += 1) {
            const row = table.rows[position.row + rowOffset];

            if (!row) {
                continue;
            }

            const insertionIndex = this.findInsertionCellIndex(row, position.column);

            for (let colOffset = 0; colOffset < originalColSpan; colOffset += 1) {
                const newCell = this.createEmptyCell(cell.tagName.toUpperCase() === "TH" ? "th" : "td");
                row.insertBefore(newCell, row.cells[insertionIndex + colOffset] || null);
            }
        }

        this.applyTableVisualStyle(table);
        this.focusCell(cell);
        this.setSelectedTableCells([cell]);
        this.updateOutputs();
    }


    findInsertionCellIndex(row, logicalColumnIndex) {

        let logicalIndex = 0;

        for (let index = 0; index < row.cells.length; index += 1) {
            const current = row.cells[index];
            const span = Math.max(1, current.colSpan || 1);

            if (logicalIndex >= logicalColumnIndex) {
                return index;
            }

            logicalIndex += span;
        }

        return row.cells.length;
    }


    moveRow(direction) {

        const cell = this.getSelectedTableCell();
        const row = cell?.parentElement;

        if (!row) {
            return;
        }

        const parent = row.parentElement;
        const target = direction < 0 ? row.previousElementSibling : row.nextElementSibling;

        if (!parent || !target) {
            return;
        }

        if (direction < 0) {
            parent.insertBefore(row, target);
        } else {
            parent.insertBefore(target, row);
        }

        this.focusCell(row.cells[Math.min(cell.cellIndex, row.cells.length - 1)] || row.cells[0] || null);
        this.updateOutputs();
    }


    moveColumn(direction) {

        const cell = this.getSelectedTableCell();
        const table = cell?.closest("table");

        if (!cell || !table) {
            return;
        }

        const columnIndex = cell.cellIndex;
        const targetIndex = columnIndex + direction;

        if (targetIndex < 0) {
            return;
        }

        Array.from(table.rows).forEach(row => {
            if (columnIndex >= row.cells.length || targetIndex >= row.cells.length) {
                return;
            }

            const source = row.cells[columnIndex];
            const target = row.cells[targetIndex];

            if (direction < 0) {
                row.insertBefore(source, target);
            } else {
                row.insertBefore(target, source);
            }
        });

        this.focusCell(table.rows[cell.parentElement?.rowIndex ?? 0]?.cells?.[targetIndex] || null);
        this.updateOutputs();
    }


    deleteTable() {

        const cell = this.getSelectedTableCell();
        const table = cell?.closest("table");

        if (!table) {
            return;
        }

        const paragraph = document.createElement("p");
        paragraph.appendChild(document.createElement("br"));

        table.replaceWith(paragraph);

        this.setActiveTableCell(null);
        this.clearSelectedTableCells();
        this.selectionAnchorCell = null;

        this.focusNode(paragraph);
        this.updateOutputs();
    }


    focusNode(node) {

        const selection = window.getSelection();

        if (!selection || !node) {
            return;
        }

        const range = document.createRange();
        range.selectNodeContents(node);
        range.collapse(true);

        selection.removeAllRanges();
        selection.addRange(range);

        this.savedRange = range.cloneRange();
        this.editorElement?.focus();
    }

    toggleTableSizePicker() {

        if (!this.tableSizePicker || !this.tableInsertButton) {
            return;
        }

        if (!this.tableSizePicker.hidden) {
            this.hideTableSizePicker();
            return;
        }

        this.rememberSelection();

        this.positionTableSizePicker();
        this.previewTableSize(0, 0);
        this.tableSizePicker.hidden = false;

        document.addEventListener("mousedown", this.handleTablePickerDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleTablePickerDocumentKeyDown, true);
    }


    hideTableSizePicker() {

        if (!this.tableSizePicker || this.tableSizePicker.hidden) {
            return;
        }

        this.tableSizePicker.hidden = true;

        document.removeEventListener("mousedown", this.handleTablePickerDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleTablePickerDocumentKeyDown, true);
    }


    positionTableSizePicker() {

        if (!this.tableSizePicker || !this.tableInsertButton) {
            return;
        }
        const buttonRect = this.tableInsertButton.getBoundingClientRect();
        const pickerWidth = 201;
        const margin = 8;

        let left = buttonRect.left;
        let top = buttonRect.bottom + margin;

        if (left + pickerWidth > window.innerWidth - margin) {
            left = window.innerWidth - pickerWidth - margin;
        }

        if (left < margin) {
            left = margin;
        }

        if (top > window.innerHeight - 120) {
            top = Math.max(margin, buttonRect.top - 170);
        }

        this.tableSizePicker.style.left = `${Math.round(left)}px`;
        this.tableSizePicker.style.top = `${Math.round(top)}px`;
    }


    previewTableSize(rows, columns) {

        if (!this.tableSizePicker) {
            return;
        }

        const cells = this.tableSizePicker.querySelectorAll(".table-size-cell");

        cells.forEach(cell => {
            const cellRow = Number.parseInt(cell.dataset.rows || "0", 10);
            const cellColumn = Number.parseInt(cell.dataset.columns || "0", 10);
            const selected = rows > 0
                && columns > 0
                && cellRow <= rows
                && cellColumn <= columns;

            cell.classList.toggle("is-selected", selected);
        });

        if (!this.tableSizeLabel) {
            return;
        }

        this.tableSizeLabel.textContent = rows > 0 && columns > 0
            ? `${rows} × ${columns}`
            : "Select size";
    }


    initializeCellContextMenu() {

        if (!this.rootElement) {
            return;
        }

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "cell-context-trigger";
        trigger.title = "Table options";
        trigger.setAttribute("aria-label", "Table options");
        trigger.textContent = "⋯";
        trigger.hidden = true;

        const menu = document.createElement("div");
        menu.className = "cell-context-menu";
        menu.hidden = true;

        const backgroundButton = document.createElement("button");
        backgroundButton.type = "button";
        backgroundButton.className = "cell-context-item has-submenu";
        backgroundButton.dataset.action = "show-background-colors";
        backgroundButton.innerHTML = "<span>Background color</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(backgroundButton);

        const backgroundPanel = document.createElement("div");
        backgroundPanel.className = "cell-context-submenu";
        backgroundPanel.dataset.group = "background";
        backgroundPanel.hidden = true;

        const clearColorButton = document.createElement("button");
        clearColorButton.type = "button";
        clearColorButton.className = "cell-context-color clear-color";
        clearColorButton.dataset.action = "set-background-color";
        clearColorButton.dataset.color = "";
        clearColorButton.textContent = "No color";
        backgroundPanel.appendChild(clearColorButton);

        const colors = [
            "#f8fafc", "#fee2e2", "#ffedd5", "#fef3c7", "#ecfccb", "#dcfce7", "#dbeafe", "#ede9fe", "#fce7f3", "#f3f4f6",
            "#e2e8f0", "#fecaca", "#fed7aa", "#fde68a", "#d9f99d", "#bbf7d0", "#bfdbfe", "#ddd6fe", "#fbcfe8", "#e5e7eb",
            "#cbd5e1", "#fca5a5", "#fdba74", "#fcd34d", "#bef264", "#86efac", "#93c5fd", "#c4b5fd", "#f9a8d4", "#d1d5db"
        ];

        colors.forEach(color => {
            const colorButton = document.createElement("button");
            colorButton.type = "button";
            colorButton.className = "cell-context-color";
            colorButton.dataset.action = "set-background-color";
            colorButton.dataset.color = color;
            colorButton.title = color;
            colorButton.style.backgroundColor = color;
            backgroundPanel.appendChild(colorButton);
        });

        menu.appendChild(backgroundPanel);

        const verticalAlignButton = document.createElement("button");
        verticalAlignButton.type = "button";
        verticalAlignButton.className = "cell-context-item has-submenu";
        verticalAlignButton.dataset.action = "show-vertical-align";
        verticalAlignButton.innerHTML = "<span>Vertical alignment</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(verticalAlignButton);

        const verticalPanel = document.createElement("div");
        verticalPanel.className = "cell-context-submenu align-options";
        verticalPanel.dataset.group = "vertical";
        verticalPanel.hidden = true;

        [
            { value: "top", label: "Top" },
            { value: "middle", label: "Middle" },
            { value: "bottom", label: "Bottom" }
        ].forEach(item => {
            const alignButton = document.createElement("button");
            alignButton.type = "button";
            alignButton.className = "cell-context-align";
            alignButton.dataset.action = "set-vertical-align";
            alignButton.dataset.value = item.value;
            alignButton.textContent = item.label;
            verticalPanel.appendChild(alignButton);
        });

        menu.appendChild(verticalPanel);

        const stylePresetButton = document.createElement("button");
        stylePresetButton.type = "button";
        stylePresetButton.className = "cell-context-item has-submenu";
        stylePresetButton.dataset.action = "show-cell-style";
        stylePresetButton.innerHTML = "<span>Cell style</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(stylePresetButton);

        const stylePresetPanel = document.createElement("div");
        stylePresetPanel.className = "cell-context-submenu align-options";
        stylePresetPanel.dataset.group = "cell-style";
        stylePresetPanel.hidden = true;

        [
            { value: "compact", label: "Compact" },
            { value: "normal", label: "Normal" },
            { value: "comfortable", label: "Comfortable" }
        ].forEach(item => {
            const presetButton = document.createElement("button");
            presetButton.type = "button";
            presetButton.className = "cell-context-align";
            presetButton.dataset.action = "set-cell-style";
            presetButton.dataset.value = item.value;
            presetButton.textContent = item.label;
            stylePresetPanel.appendChild(presetButton);
        });

        menu.appendChild(stylePresetPanel);

        const mergeButton = document.createElement("button");
        mergeButton.type = "button";
        mergeButton.className = "cell-context-item has-submenu";
        mergeButton.dataset.action = "show-merge-split";
        mergeButton.innerHTML = "<span>Merge / Split</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(mergeButton);

        const mergePanel = document.createElement("div");
        mergePanel.className = "cell-context-submenu grouped-actions";
        mergePanel.dataset.group = "merge-split";
        mergePanel.hidden = true;

        [
            { action: "toggle-header-row", label: "Toggle header row" },
            { action: "merge-right", label: "Merge right" },
            { action: "merge-down", label: "Merge down" },
            { action: "split-cell", label: "Split cell" }
        ].forEach(item => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cell-context-item";
            button.dataset.action = item.action;
            button.textContent = item.label;
            mergePanel.appendChild(button);
        });

        menu.appendChild(mergePanel);

        const addMoveButton = document.createElement("button");
        addMoveButton.type = "button";
        addMoveButton.className = "cell-context-item has-submenu";
        addMoveButton.dataset.action = "show-add-move";
        addMoveButton.innerHTML = "<span>Add / Move</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(addMoveButton);

        const addMovePanel = document.createElement("div");
        addMovePanel.className = "cell-context-submenu grouped-actions";
        addMovePanel.dataset.group = "add-move";
        addMovePanel.hidden = true;

        [
            { action: "add-column-right", label: "Add column right" },
            { action: "add-row-below", label: "Add row below" },
            { action: "move-column-left", label: "Move column left" },
            { action: "move-column-right", label: "Move column right" },
            { action: "move-row-up", label: "Move row up" },
            { action: "move-row-down", label: "Move row down" }
        ].forEach(item => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cell-context-item";
            button.dataset.action = item.action;
            button.textContent = item.label;
            addMovePanel.appendChild(button);
        });

        menu.appendChild(addMovePanel);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "cell-context-item has-submenu";
        deleteButton.dataset.action = "show-delete-actions";
        deleteButton.innerHTML = "<span>Delete</span><span class=\"submenu-chevron\">›</span>";
        menu.appendChild(deleteButton);

        const deletePanel = document.createElement("div");
        deletePanel.className = "cell-context-submenu grouped-actions";
        deletePanel.dataset.group = "delete";
        deletePanel.hidden = true;

        [
            { action: "delete-column", label: "Delete column" },
            { action: "delete-row", label: "Delete row" },
            { action: "delete-table", label: "Delete table" }
        ].forEach(item => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cell-context-item";
            button.dataset.action = item.action;
            button.textContent = item.label;
            deletePanel.appendChild(button);
        });

        menu.appendChild(deletePanel);

        this.rootElement.appendChild(trigger);
        this.rootElement.appendChild(menu);

        this.cellMenuTrigger = trigger;
        this.cellMenuPanel = menu;

        trigger.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        trigger.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();

            this.toggleCellContextMenu();
        });

        menu.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        menu.addEventListener("click", event => {
            const button = event.target?.closest("button");

            if (!button || !menu.contains(button)) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();

            this.executeCellMenuAction(button);
        });
    }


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

        trigger.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        trigger.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleImageContextMenu();
        });

        menu.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        menu.addEventListener("click", event => {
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
    }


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

        trigger.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        trigger.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleCodeContextMenu();
        });

        menu.addEventListener("mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        menu.addEventListener("click", event => {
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
    }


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
    }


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
    }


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
            case "quote-set-citation": {
                const currentCitation = this.getQuoteCitation(quoteBlock);
                const input = prompt("Citation (source/author):", currentCitation);

                if (input === null) {
                    return;
                }

                this.setQuoteCitation(quoteBlock, input.trim());
                break;
            }
            case "quote-clear-citation":
                this.setQuoteCitation(quoteBlock, "");
                break;
            default:
                return;
        }

        this.syncQuoteMenuState();
        this.positionQuoteMenuTrigger();
        this.updateOutputs();
    }


    showImageContextMenu() {

        const image = this.getActiveImageElement() || this.activeImageElement;

        if (!image) {
            return;
        }

        this.setActiveImageElement(image);
        this.hideCellContextMenu();
        this.positionImageContextMenu();
        this.imageMenuPanel.hidden = false;

        document.addEventListener("mousedown", this.handleImageMenuDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleImageMenuDocumentKeyDown, true);
    }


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

        document.addEventListener("mousedown", this.handleCodeMenuDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleCodeMenuDocumentKeyDown, true);
    }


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

        document.addEventListener("mousedown", this.handleQuoteMenuDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleQuoteMenuDocumentKeyDown, true);
    }


    toggleImageContextMenu() {

        if (!this.imageMenuPanel || !this.imageMenuTrigger || !this.activeImageElement) {
            return;
        }

        if (!this.imageMenuPanel.hidden) {
            this.hideImageContextMenu();
            return;
        }

        this.showImageContextMenu();
    }


    toggleCodeContextMenu() {

        if (!this.codeMenuPanel || !this.codeMenuTrigger || !this.activeCodeBlockElement) {
            return;
        }

        if (!this.codeMenuPanel.hidden) {
            this.hideCodeContextMenu();
            return;
        }

        this.showCodeContextMenu();
    }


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
    }


    hideImageContextMenu() {

        if (!this.imageMenuPanel || this.imageMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.imageMenuPanel);
        this.imageMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleImageMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleImageMenuDocumentKeyDown, true);
    }


    hideCodeContextMenu() {

        if (!this.codeMenuPanel || this.codeMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.codeMenuPanel);
        this.codeMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleCodeMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleCodeMenuDocumentKeyDown, true);
    }


    hideQuoteContextMenu() {

        if (!this.quoteMenuPanel || this.quoteMenuPanel.hidden) {
            return;
        }

        this.hideSubmenus(this.quoteMenuPanel);
        this.quoteMenuPanel.hidden = true;
        document.removeEventListener("mousedown", this.handleQuoteMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleQuoteMenuDocumentKeyDown, true);
    }


    hideImageMenuTrigger() {

        if (!this.imageMenuTrigger) {
            return;
        }

        this.imageMenuTrigger.hidden = true;
        this.hideImageContextMenu();
    }


    hideCodeMenuTrigger() {

        if (!this.codeMenuTrigger) {
            return;
        }

        this.codeMenuTrigger.hidden = true;
        this.hideCodeContextMenu();
    }


    hideQuoteMenuTrigger() {

        if (!this.quoteMenuTrigger) {
            return;
        }

        this.quoteMenuTrigger.hidden = true;
        this.hideQuoteContextMenu();
    }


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
    }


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
    }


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
    }


    positionImageContextMenu() {

        this.positionContextMenuFromTrigger(this.imageMenuPanel, this.imageMenuTrigger, 220);
    }


    positionCodeContextMenu() {

        this.positionContextMenuFromTrigger(this.codeMenuPanel, this.codeMenuTrigger, 180);
    }


    positionQuoteContextMenu() {

        this.positionContextMenuFromTrigger(this.quoteMenuPanel, this.quoteMenuTrigger, 220);
    }


    positionContextMenuFromTrigger(menuElement, triggerElement, maxViewportBottomOffset = 220) {

        if (!menuElement || !triggerElement) {
            return;
        }

        const triggerRect = triggerElement.getBoundingClientRect();
        const menuWidth = Math.max(180, Math.round(menuElement.offsetWidth || 220));
        const margin = 8;

        let left = triggerRect.right + 6;
        let top = triggerRect.top;

        if (left + menuWidth > window.innerWidth - margin) {
            left = triggerRect.left - menuWidth - 6;
        }

        if (left < margin) {
            left = margin;
        }

        if (top > window.innerHeight - maxViewportBottomOffset) {
            top = Math.max(margin, window.innerHeight - maxViewportBottomOffset);
        }

        menuElement.style.left = `${Math.round(left)}px`;
        menuElement.style.top = `${Math.round(top)}px`;
    }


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
    }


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
    }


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
    }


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
    }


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
        window.addEventListener("resize", this.handleTextBlockViewportChange);
        window.addEventListener("scroll", this.handleTextBlockViewportChange, true);
        this.positionTextBlockResizeTrigger();
        this.positionQuoteMenuTrigger();

        if (!this.quoteMenuPanel?.hidden) {
            this.syncQuoteMenuState();
            this.positionQuoteContextMenu();
        }
    }


    hideTextBlockResizeTrigger() {

        if (!this.textBlockResizeTrigger) {
            return;
        }

        this.textBlockResizeTrigger.hidden = true;
    }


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
    }


    executeCellMenuAction(button) {

        const action = button?.dataset?.action || "";

        if (action === "show-background-colors") {
            this.toggleCellSubmenu("background", button);
            return;
        }

        if (action === "show-vertical-align") {
            this.toggleCellSubmenu("vertical", button);
            return;
        }

        if (action === "show-cell-style") {
            this.toggleCellSubmenu("cell-style", button);
            return;
        }

        if (action === "show-merge-split") {
            this.toggleCellSubmenu("merge-split", button);
            return;
        }

        if (action === "show-add-move") {
            this.toggleCellSubmenu("add-move", button);
            return;
        }

        if (action === "show-delete-actions") {
            this.toggleCellSubmenu("delete", button);
            return;
        }

        if (!this.activeTableCell) {
            this.hideCellContextMenu();
            return;
        }

        this.focusCell(this.activeTableCell);
        this.hideCellContextMenu();

        switch (action) {
            case "set-background-color":
                this.applyCellBackgroundColor(button.dataset.color || "");
                break;
            case "set-vertical-align":
                this.applyCellVerticalAlign(button.dataset.value || "top");
                break;
            case "set-cell-style":
                this.applyCellStylePreset(button.dataset.value || "normal");
                break;
            case "toggle-header-row":
                this.toggleHeaderRow();
                break;
            case "merge-right":
                this.mergeCellRight();
                break;
            case "merge-down":
                this.mergeCellDown();
                break;
            case "split-cell":
                this.splitCell();
                break;
            case "add-column-right":
                this.insertColumn();
                break;
            case "add-row-below":
                this.insertRow();
                break;
            case "move-column-left":
                this.moveColumn(-1);
                break;
            case "move-column-right":
                this.moveColumn(1);
                break;
            case "move-row-up":
                this.moveRow(-1);
                break;
            case "move-row-down":
                this.moveRow(1);
                break;
            case "delete-column":
                this.removeColumn();
                break;
            case "delete-row":
                this.removeRow();
                break;
            case "delete-table":
                this.deleteTable();
                break;
            default:
                break;
        }

        this.positionCellMenuTrigger();
    }


    toggleCellSubmenu(group, anchorButton) {

        if (!this.cellMenuPanel) {
            return;
        }

        const panel = this.cellMenuPanel.querySelector(`.cell-context-submenu[data-group='${group}']`);

        if (!panel) {
            return;
        }

        const shouldShow = panel.hidden;

        this.hideAllCellSubmenus();

        panel.hidden = !shouldShow;

        if (shouldShow) {
            this.positionCellSubmenu(panel, anchorButton);
            this.syncCellSubmenuSelection(group);
        }
    }


    hideAllCellSubmenus() {

        this.hideSubmenus(this.cellMenuPanel);
    }


    hideSubmenus(menu) {

        menu?.querySelectorAll(".cell-context-submenu").forEach(panel => {
            panel.hidden = true;
            panel.removeAttribute("data-anchor-action");
        });
    }


    positionVisibleSubmenus(menu) {

        menu?.querySelectorAll(".cell-context-submenu:not([hidden])").forEach(panel => {
            const anchor = Array.from(menu.querySelectorAll("button.has-submenu"))
                .find(button => button.dataset.action === panel.dataset.anchorAction);
            this.positionCellSubmenu(panel, anchor);
        });
    }


    positionCellSubmenu(panel, anchorButton) {

        if (!panel || !anchorButton) {
            return;
        }

        const anchorRect = anchorButton.getBoundingClientRect();
        const margin = 8;

        panel.hidden = false;

        const panelWidth = Math.max(220, panel.offsetWidth);
        const panelHeight = panel.offsetHeight;

        let left = anchorRect.right + 8;
        let top = anchorRect.top;

        if (left + panelWidth > window.innerWidth - margin) {
            left = anchorRect.left - panelWidth - 8;
        }

        if (left < margin) {
            left = margin;
        }

        if (top + panelHeight > window.innerHeight - margin) {
            top = Math.max(margin, window.innerHeight - panelHeight - margin);
        }

        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
        panel.dataset.anchorAction = anchorButton.dataset.action || "";
    }


    syncCellSubmenuSelection(group) {

        if (!this.cellMenuPanel || !this.activeTableCell) {
            return;
        }

        const panel = this.cellMenuPanel.querySelector(`.cell-context-submenu[data-group='${group}']`);

        if (!panel) {
            return;
        }

        if (group === "vertical") {
            const currentAlign = (this.activeTableCell.style.verticalAlign || "top").trim().toLowerCase();

            panel.querySelectorAll(".cell-context-align").forEach(button => {
                button.classList.toggle("is-selected", button.dataset.value === currentAlign);
            });
        }

        if (group === "background") {
            const currentColor = (this.activeTableCell.style.backgroundColor || "").trim().toLowerCase();

            panel.querySelectorAll(".cell-context-color").forEach(button => {
                const buttonColor = (button.dataset.color || "").trim().toLowerCase();
                const selected = currentColor
                    ? buttonColor && currentColor === buttonColor
                    : buttonColor === "";
                button.classList.toggle("is-selected", selected);
            });
        }

        if (group === "cell-style") {
            const table = this.activeTableCell.closest("table");
            const style = this.detectCellStylePreset(table);

            panel.querySelectorAll(".cell-context-align").forEach(button => {
                button.classList.toggle("is-selected", button.dataset.value === style);
            });
        }
    }


    applyCellBackgroundColor(color) {

        const cells = this.getFormattingTargetCells();

        if (cells.length === 0) {
            return;
        }

        const normalized = (color || "").trim();

        cells.forEach(cell => {
            if (!normalized) {
                cell.style.backgroundColor = "";
            } else {
                cell.style.backgroundColor = normalized;
            }
        });

        this.updateOutputs();
    }


    applyCellVerticalAlign(value) {

        const cells = this.getFormattingTargetCells();

        if (cells.length === 0) {
            return;
        }

        const normalized = (value || "top").trim().toLowerCase();

        cells.forEach(cell => {
            if (normalized === "middle" || normalized === "bottom") {
                cell.style.verticalAlign = normalized;
            } else {
                cell.style.verticalAlign = "";
            }
        });

        this.updateOutputs();
    }


    applyCellStylePreset(value) {

        if (!this.activeTableCell) {
            return;
        }

        const table = this.activeTableCell.closest("table");

        if (!table) {
            return;
        }

        let padding = "6px";
        let border = "1px solid #ccc";

        if (value === "compact") {
            padding = "3px";
            border = "1px solid #d1d5db";
        }

        if (value === "comfortable") {
            padding = "10px";
            border = "1px solid #b9c2cf";
        }

        Array.from(table.rows).forEach(row => {
            Array.from(row.cells).forEach(cell => {
                cell.style.padding = padding;
                cell.style.border = border;
            });
        });

        this.updateOutputs();
    }


    detectCellStylePreset(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];

        if (!firstCell) {
            return "normal";
        }

        const padding = firstCell.style.padding?.trim();

        if (padding === "3px") {
            return "compact";
        }

        if (padding === "10px") {
            return "comfortable";
        }

        return "normal";
    }


    initializeEvents() {

        this.editorElement?.addEventListener("mousemove", event => this.handleEditorMouseMove(event));
        this.editorElement?.addEventListener("mouseleave", () => this.setEditorResizeCursor(null));
        this.editorElement?.addEventListener("mousedown", event => this.handleEditorMouseDown(event));
        this.editorElement?.addEventListener("click", event => this.handleEditorClick(event));
        this.editorElement?.addEventListener("keydown", event => this.handleEditorKeyDown(event));
        this.editorElement?.addEventListener("paste", event => this.handleEditorPaste(event));
        this.editorElement?.addEventListener("dragstart", () => { this.internalDragActive = true; });
        this.editorElement?.addEventListener("dragend", () => { this.internalDragActive = false; });
        this.editorElement?.addEventListener("drop", event => this.handleEditorDrop(event));

        this.editorElement?.addEventListener(
            "input",
            () => {
                this.rememberSelection();
                this.normalizeCodeBlocks();
                this.updateOutputs();
            }
        );

        this.editorElement?.addEventListener("mouseup", () => this.rememberSelection());
        this.editorElement?.addEventListener("keyup", () => this.rememberSelection());
        this.editorElement?.addEventListener("focusin", () => this.rememberSelection());

        window.addEventListener("resize", this.handleCellMenuViewportChange);
        window.addEventListener("scroll", this.handleCellMenuViewportChange, true);
    }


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
    }


    // Returns null when the sanitizer is unavailable so callers fail closed instead of using raw markup.
    sanitizeExternalHtml(html) {

        const sanitizer = window.WebEditorSanitizer;

        return sanitizer ? sanitizer.sanitizeHtml(html) : null;
    }


    insertExternalHtml(html, plainText) {

        const safeHtml = this.sanitizeExternalHtml(html);

        if (safeHtml && document.queryCommandSupported && document.queryCommandSupported("insertHTML")) {
            document.execCommand("insertHTML", false, safeHtml);
        } else {
            document.execCommand("insertText", false, plainText || "");
        }

        this.updateOutputs();
    }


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
    }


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
    }


    handleEditorClick(event) {

        const codeBlock = event.target?.closest("pre");

        if (codeBlock && this.editorElement?.contains(codeBlock)) {
            this.setActiveCodeBlock(codeBlock);
            this.setActiveImageElement(null);
            this.setActiveTableCell(null);
            this.setActiveTextBlock(null);
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        const image = event.target?.closest("img");

        if (image && this.editorElement?.contains(image)) {
            this.setActiveImageElement(image);
            this.setActiveCodeBlock(null);
            this.setActiveTableCell(null);
            this.setActiveTextBlock(null);
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        this.setActiveImageElement(null);
        this.setActiveCodeBlock(null);

        const textBlock = event.target?.closest("p,h1,h2,h3,blockquote");

        if (textBlock && this.editorElement?.contains(textBlock) && this.isResizableTextBlock(textBlock)) {
            this.setActiveTextBlock(textBlock);
        } else {
            this.setActiveTextBlock(null);
        }

        const cell = event.target?.closest("td,th");

        if (!cell || !this.editorElement?.contains(cell)) {
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        this.setActiveTableCell(cell);
        this.setActiveTextBlock(null);

        if (event.shiftKey && this.selectionAnchorCell && this.selectionAnchorCell.closest("table") === cell.closest("table")) {
            this.selectTableCellRange(this.selectionAnchorCell, cell);
            return;
        }

        this.selectionAnchorCell = cell;
        this.setSelectedTableCells([cell]);
    }


    handleEditorKeyDown(event) {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        if (event.key === "Tab") {
            event.preventDefault();
            this.moveFocusByTab(cell, event.shiftKey);
            return;
        }

        if (!event.ctrlKey || !event.altKey) {
            return;
        }

        switch (event.key) {
            case "ArrowRight":
                event.preventDefault();
                this.insertColumn();
                break;
            case "ArrowDown":
                event.preventDefault();
                this.insertRow();
                break;
            case "Backspace":
                event.preventDefault();
                this.removeColumn();
                break;
            case "Delete":
                event.preventDefault();
                this.removeRow();
                break;
            default:
                break;
        }

        this.positionAllBlockContextOverlays();
    }


    handleEditorMouseMove(event) {

        if (!this.editorElement) {
            return;
        }

        if (this.activeResize) {
            this.setEditorResizeCursor(this.activeResize.type);
            return;
        }

        const resizeIntent = this.getResizeIntent(event);
        this.setEditorResizeCursor(resizeIntent?.type || null);
    }


    handleEditorMouseDown(event) {

        this.hideCellContextMenu();
        this.hideImageContextMenu();
        this.hideCodeContextMenu();

        const image = event.target?.closest("img");

        if (image && this.editorElement?.contains(image)) {
            this.setActiveImageElement(image);
            this.setActiveCodeBlock(null);
            this.setActiveTableCell(null);
            this.setActiveTextBlock(null);
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        const resizeIntent = this.getResizeIntent(event);

        if (!resizeIntent) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        this.startResize(resizeIntent, event);
    }


    toggleCellContextMenu() {

        if (!this.cellMenuPanel || !this.cellMenuTrigger || !this.activeTableCell) {
            return;
        }

        if (!this.cellMenuPanel.hidden) {
            this.hideCellContextMenu();
            return;
        }

        this.hideAllCellSubmenus();

        this.positionCellContextMenu();
        this.cellMenuPanel.hidden = false;

        document.addEventListener("mousedown", this.handleCellMenuDocumentMouseDown, true);
        document.addEventListener("keydown", this.handleCellMenuDocumentKeyDown, true);
    }


    hideCellContextMenu() {

        if (!this.cellMenuPanel || this.cellMenuPanel.hidden) {
            return;
        }

        this.hideAllCellSubmenus();

        this.cellMenuPanel.hidden = true;

        document.removeEventListener("mousedown", this.handleCellMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleCellMenuDocumentKeyDown, true);
    }


    hideCellMenuTrigger() {

        if (!this.cellMenuTrigger) {
            return;
        }

        this.cellMenuTrigger.hidden = true;
        this.hideCellContextMenu();
    }


    positionCellMenuTrigger() {

        if (!this.cellMenuTrigger || !this.activeTableCell || !this.editorElement) {
            this.hideCellMenuTrigger();
            return;
        }

        if (!this.editorElement.contains(this.activeTableCell)) {
            this.hideCellMenuTrigger();
            return;
        }

        const cellRect = this.activeTableCell.getBoundingClientRect();
        const triggerWidth = 18;
        const triggerHeight = 18;

        const left = Math.round(cellRect.right - triggerWidth - 2);
        const top = Math.round(cellRect.top + 2);

        this.cellMenuTrigger.style.left = `${left}px`;
        this.cellMenuTrigger.style.top = `${top}px`;
        this.cellMenuTrigger.hidden = false;
    }


    positionCellContextMenu() {

        this.positionContextMenuFromTrigger(this.cellMenuPanel, this.cellMenuTrigger, 180);
    }


    setActiveTableCell(cell) {

        if (!cell || !this.editorElement || !this.editorElement.contains(cell)) {
            this.activeTableCell = null;
            this.selectionAnchorCell = null;
            this.clearSelectedTableCells();
            this.hideCellMenuTrigger();
            return;
        }

        this.activeTableCell = cell;
        if (cell) {
            this.setActiveImageElement(null);
            this.setActiveCodeBlock(null);
        }
        this.positionCellMenuTrigger();

        if (!this.cellMenuPanel?.hidden) {
            this.positionCellContextMenu();
        }
    }


    getResizeIntent(event) {

        if (!this.editorElement) {
            return null;
        }

        const targetElement = event.target?.nodeType === Node.ELEMENT_NODE
            ? event.target
            : event.target?.parentElement;

        if (!targetElement || !this.editorElement.contains(targetElement)) {
            return null;
        }

        const codeBlock = targetElement.closest("pre");

        if (codeBlock && !codeBlock.classList.contains("we-code-block")) {
            codeBlock.classList.add("we-code-block");
        }

        if (codeBlock && this.editorElement.contains(codeBlock)) {
            const threshold = 8;
            const codeRect = codeBlock.getBoundingClientRect();
            const nearCodeRight = Math.abs(event.clientX - codeRect.right) <= threshold;
            const nearCodeBottom = Math.abs(event.clientY - codeRect.bottom) <= threshold;
            const withinCodeY = event.clientY >= codeRect.top - threshold && event.clientY <= codeRect.bottom + threshold;
            const withinCodeX = event.clientX >= codeRect.left - threshold && event.clientX <= codeRect.right + threshold;

            if (nearCodeRight && withinCodeY) {
                return {
                    type: "code-width",
                    codeBlock,
                    startX: event.clientX,
                    startWidth: codeRect.width
                };
            }

            if (nearCodeBottom && withinCodeX) {
                return {
                    type: "code-height",
                    codeBlock,
                    startY: event.clientY,
                    startHeight: codeRect.height
                };
            }
        }

        const textBlock = targetElement.closest("p,h1,h2,h3,blockquote");

        if (textBlock
            && this.editorElement.contains(textBlock)
            && this.isResizableTextBlock(textBlock)
            && !textBlock.closest("table")) {
            const threshold = 8;
            const blockRect = textBlock.getBoundingClientRect();
            const nearBlockRight = Math.abs(event.clientX - blockRect.right) <= threshold;
            const withinBlockY = event.clientY >= blockRect.top - threshold && event.clientY <= blockRect.bottom + threshold;

            if (nearBlockRight && withinBlockY) {
                return {
                    type: "text-block-width",
                    block: textBlock,
                    startX: event.clientX,
                    startWidth: blockRect.width
                };
            }
        }

        const table = targetElement.closest("table");

        if (!table || !this.editorElement.contains(table)) {
            return null;
        }

        const threshold = 8;
        const tableRect = table.getBoundingClientRect();
        const nearTableRight = Math.abs(event.clientX - tableRect.right) <= threshold;
        const withinTableY = event.clientY >= tableRect.top - threshold && event.clientY <= tableRect.bottom + threshold;

        if (nearTableRight && withinTableY) {
            return {
                type: "table-width",
                table,
                startX: event.clientX,
                startWidth: tableRect.width
            };
        }

        const cell = targetElement.closest("td,th");

        if (!cell || !table.contains(cell)) {
            return null;
        }

        const cellRect = cell.getBoundingClientRect();
        const nearCellRight = Math.abs(event.clientX - cellRect.right) <= threshold;
        const nearCellLeft = Math.abs(event.clientX - cellRect.left) <= threshold;
        const nearCellBottom = Math.abs(event.clientY - cellRect.bottom) <= threshold;
        const nearCellTop = Math.abs(event.clientY - cellRect.top) <= threshold;

        if (nearCellLeft && cell.cellIndex > 0) {
            const previousColumnIndex = cell.cellIndex - 1;
            const previousCell = cell.parentElement?.cells?.[previousColumnIndex] || cell;

            return {
                type: "column-width",
                table,
                columnIndex: previousColumnIndex,
                startX: event.clientX,
                startColumnWidth: previousCell.getBoundingClientRect().width,
                startTableWidth: tableRect.width
            };
        }

        if (nearCellRight) {
            return {
                type: "column-width",
                table,
                columnIndex: cell.cellIndex,
                startX: event.clientX,
                startColumnWidth: cellRect.width,
                startTableWidth: tableRect.width
            };
        }

        if (nearCellBottom) {
            return {
                type: "row-height",
                table,
                rowIndex: cell.parentElement?.rowIndex ?? 0,
                startY: event.clientY,
                startRowHeight: cell.parentElement?.getBoundingClientRect().height ?? cellRect.height
            };
        }

        const rowIndex = cell.parentElement?.rowIndex ?? 0;

        if (nearCellTop && rowIndex > 0) {
            const previousRow = table.rows[rowIndex - 1];

            return {
                type: "row-height",
                table,
                rowIndex: rowIndex - 1,
                startY: event.clientY,
                startRowHeight: previousRow?.getBoundingClientRect().height ?? cellRect.height
            };
        }

        return null;
    }


    setEditorResizeCursor(type) {

        if (!this.editorElement) {
            return;
        }

        this.editorElement.classList.remove("we-resize-col", "we-resize-row");

        if (type === "column-width" || type === "table-width" || type === "code-width" || type === "text-block-width") {
            this.editorElement.classList.add("we-resize-col");
            return;
        }

        if (type === "row-height" || type === "code-height") {
            this.editorElement.classList.add("we-resize-row");
        }
    }


    getCursorForResizeType(type) {

        switch (type) {
            case "column-width":
            case "table-width":
            case "code-width":
            case "text-block-width":
                return "ew-resize";
            case "row-height":
            case "code-height":
                return "ns-resize";
            default:
                return "";
        }
    }


    startResize(intent) {

        this.activeResize = intent;

        if (intent.type === "code-width") {
            intent.codeBlock.style.width = `${Math.round(intent.startWidth)}px`;
        }

        if (intent.type === "code-height") {
            intent.codeBlock.style.minHeight = `${Math.round(intent.startHeight)}px`;
        }

        if (intent.type === "column-width" || intent.type === "table-width") {
            intent.table.style.width = `${Math.round(intent.startTableWidth ?? intent.startWidth)}px`;
        }

        if (intent.type === "column-width") {
            this.setColumnWidth(intent.table, intent.columnIndex, intent.startColumnWidth);
        }

        if (intent.type === "row-height") {
            this.setRowHeight(intent.table, intent.rowIndex, intent.startRowHeight);
        }

        if (intent.type === "text-block-width") {
            intent.block.style.width = `${Math.round(intent.startWidth)}px`;
            this.setTextBlockAlignment(intent.block, this.getTextBlockAlignment(intent.block));
        }

        document.addEventListener("mousemove", this.handleResizeDocumentMouseMove, true);
        document.addEventListener("mouseup", this.handleResizeDocumentMouseUp, true);
    }


    applyActiveResize(event) {

        if (!this.activeResize) {
            return;
        }

        const minColumnWidth = 48;
        const minTableWidth = 160;
        const minRowHeight = 28;
        const minCodeWidth = 220;
        const minCodeHeight = 72;
        const minTextBlockWidth = 180;

        switch (this.activeResize.type) {
            case "code-width": {
                const deltaX = event.clientX - this.activeResize.startX;
                const nextWidth = Math.max(minCodeWidth, this.activeResize.startWidth + deltaX);
                this.activeResize.codeBlock.style.width = `${Math.round(nextWidth)}px`;
                this.positionCodeMenuTrigger();
                if (!this.codeMenuPanel?.hidden) {
                    this.positionCodeContextMenu();
                }
                break;
            }
            case "code-height": {
                const deltaY = event.clientY - this.activeResize.startY;
                const nextHeight = Math.max(minCodeHeight, this.activeResize.startHeight + deltaY);
                this.activeResize.codeBlock.style.minHeight = `${Math.round(nextHeight)}px`;
                this.positionCodeMenuTrigger();
                if (!this.codeMenuPanel?.hidden) {
                    this.positionCodeContextMenu();
                }
                break;
            }
            case "text-block-width": {
                const deltaX = event.clientX - this.activeResize.startX;
                const nextWidth = Math.max(minTextBlockWidth, this.activeResize.startWidth + deltaX);
                this.activeResize.block.style.width = `${Math.round(nextWidth)}px`;
                this.setTextBlockAlignment(this.activeResize.block, this.getTextBlockAlignment(this.activeResize.block));
                this.positionTextBlockResizeTrigger();
                break;
            }
            case "table-width": {
                const deltaX = event.clientX - this.activeResize.startX;
                const nextWidth = Math.max(minTableWidth, this.activeResize.startWidth + deltaX);
                this.activeResize.table.style.width = `${Math.round(nextWidth)}px`;
                break;
            }
            case "column-width": {
                const deltaX = event.clientX - this.activeResize.startX;
                const nextColumnWidth = Math.max(minColumnWidth, this.activeResize.startColumnWidth + deltaX);
                const nextTableWidth = Math.max(minTableWidth, this.activeResize.startTableWidth + deltaX);

                this.activeResize.table.style.width = `${Math.round(nextTableWidth)}px`;
                this.setColumnWidth(this.activeResize.table, this.activeResize.columnIndex, nextColumnWidth);
                break;
            }
            case "row-height": {
                const deltaY = event.clientY - this.activeResize.startY;
                const nextRowHeight = Math.max(minRowHeight, this.activeResize.startRowHeight + deltaY);
                this.setRowHeight(this.activeResize.table, this.activeResize.rowIndex, nextRowHeight);
                break;
            }
            default:
                break;
        }
    }


    finishActiveResize() {

        if (!this.activeResize) {
            return;
        }

        this.activeResize = null;

        document.removeEventListener("mousemove", this.handleResizeDocumentMouseMove, true);
        document.removeEventListener("mouseup", this.handleResizeDocumentMouseUp, true);

        if (this.editorElement) {
            this.setEditorResizeCursor(null);
            this.editorElement.focus();
        }

        this.positionTextBlockResizeTrigger();
        this.positionAllBlockContextOverlays();

        this.updateOutputs();
    }


    setColumnWidth(table, columnIndex, width) {

        const roundedWidth = Math.max(1, Math.round(width));

        Array.from(table.rows).forEach(row => {
            if (columnIndex < row.cells.length) {
                const cell = row.cells[columnIndex];
                cell.style.width = `${roundedWidth}px`;
            }
        });
    }


    setRowHeight(table, rowIndex, height) {

        const row = table.rows[rowIndex];

        if (!row) {
            return;
        }

        const roundedHeight = Math.max(1, Math.round(height));

        Array.from(row.cells).forEach(cell => {
            cell.style.height = `${roundedHeight}px`;
        });
    }


    executeCommand(command) {

        if (!command) {
            return;
        }

        document.execCommand(command);

        if (command === "insertUnorderedList" || command === "insertOrderedList") {
            this.normalizeListMarkup();
        }

        this.editorElement?.focus();

        this.updateOutputs();
    }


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
    }


    formatBlock(block) {

        if (!block) {
            return;
        }

        document.execCommand("formatBlock", false, block);

        const normalizedBlock = (block || "").trim().toUpperCase();

        if (normalizedBlock === "PRE" || normalizedBlock === "CODE") {
            this.normalizeCodeBlocks();
        }

        this.editorElement?.focus();

        this.updateOutputs();
    }


    createLink() {

        const url = this.normalizeUrl(prompt("Enter the URL:"));

        if (!url) {
            return;
        }

        document.execCommand("createLink", false, url);

        this.editorElement?.focus();

        this.updateOutputs();
    }


    editLink() {

        const link = this.getActiveLinkElement();
        const currentUrl = link?.getAttribute("href") || "";
        const url = this.normalizeUrl(prompt("Enter the URL:", currentUrl));

        if (url === null) {
            return;
        }

        if (!url) {
            this.removeLink();
            return;
        }

        if (link) {
            link.setAttribute("href", url);
        } else {
            document.execCommand("createLink", false, url);
        }

        this.editorElement?.focus();

        this.updateOutputs();
    }


    removeLink() {

        const link = this.getActiveLinkElement();

        if (link) {
            this.unwrapElement(link);
        } else {
            document.execCommand("unlink");
        }

        this.editorElement?.focus();

        this.updateOutputs();
    }


    insertTable(rows, columns) {

        if (!Number.isInteger(rows) || !Number.isInteger(columns)) {
            return;
        }

        if (rows < 1 || rows > 8 || columns < 1 || columns > 8) {
            return;
        }

        const insertedTable = this.insertTableAtSelection(rows, columns);

        if (insertedTable) {
            this.focusCell(insertedTable.rows?.[0]?.cells?.[0] || null);
        }

        this.updateOutputs();
    }


    insertRow() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const row = cell.parentElement;
        const section = row?.parentElement;

        if (!row || !section) {
            return;
        }

        const newRow = document.createElement("tr");
        const columnCount = Math.max(1, row.cells.length);

        for (let i = 0; i < columnCount; i += 1) {
            const templateCell = row.cells[i] || row.cells[row.cells.length - 1] || row.cells[0] || cell;
            const newCell = this.createEmptyCell(templateCell?.tagName || "td");
            this.cloneCellVisualStyle(templateCell, newCell);
            newRow.appendChild(newCell);
        }

        section.insertBefore(newRow, row.nextSibling);

        const table = row.closest("table");

        if (table) {
            this.applyTableVisualStyle(table);
        }

        this.focusCell(newRow.cells[0]);

        this.updateOutputs();
    }


    removeRow() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const row = cell.parentElement;
        const section = row?.parentElement;

        if (!row || !section) {
            return;
        }

        if (section.rows.length <= 1) {
            Array.from(row.cells).forEach(currentCell => {
                currentCell.innerHTML = "<br>";
            });

            this.focusCell(row.cells[0]);
            this.updateOutputs();

            return;
        }

        const nextRow = row.nextElementSibling || row.previousElementSibling;
        row.remove();

        const focusTarget = nextRow?.cells?.[0] || null;

        if (focusTarget) {
            this.focusCell(focusTarget);
        }

        this.updateOutputs();
    }


    insertColumn() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const table = cell.closest("table");

        if (!table) {
            return;
        }

        const columnIndex = cell.cellIndex;
        const insertIndex = columnIndex + 1;
        const rowIndex = cell.parentElement?.rowIndex ?? 0;

        Array.from(table.rows).forEach(row => {
            const templateCell = row.cells[columnIndex] || row.cells[Math.max(0, columnIndex - 1)] || row.cells[0] || cell;
            const newCell = this.createEmptyCell(templateCell?.tagName || "td");
            this.cloneCellVisualStyle(templateCell, newCell);
            const referenceCell = row.cells[insertIndex] || null;

            row.insertBefore(newCell, referenceCell);
        });

        this.applyTableVisualStyle(table);

        this.focusCell(table.rows[rowIndex]?.cells?.[insertIndex] || null);

        this.updateOutputs();
    }


    removeColumn() {

        const cell = this.getSelectedTableCell();

        if (!cell) {
            return;
        }

        const table = cell.closest("table");

        if (!table || table.rows.length === 0) {
            return;
        }

        const columnIndex = cell.cellIndex;
        const maxColumns = Math.max(...Array.from(table.rows).map(row => row.cells.length));

        if (maxColumns <= 1) {
            Array.from(table.rows).forEach(row => {
                if (row.cells[0]) {
                    row.cells[0].innerHTML = "<br>";
                }
            });

            this.focusCell(table.rows[cell.parentElement?.rowIndex ?? 0]?.cells?.[0] || null);
            this.updateOutputs();

            return;
        }

        Array.from(table.rows).forEach(row => {
            if (columnIndex < row.cells.length) {
                row.deleteCell(columnIndex);
            }
        });

        this.applyTableVisualStyle(table);

        const rowIndex = cell.parentElement?.rowIndex ?? 0;
        const nextIndex = Math.max(0, columnIndex - 1);

        this.focusCell(table.rows[rowIndex]?.cells?.[nextIndex] || null);

        this.updateOutputs();
    }


    insertTableAtSelection(rows, columns) {

        if (!this.editorElement) {
            return null;
        }

        const table = document.createElement("table");
        const body = document.createElement("tbody");

        for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
            const row = document.createElement("tr");

            for (let columnIndex = 0; columnIndex < columns; columnIndex += 1) {
                row.appendChild(this.createEmptyCell());
            }

            body.appendChild(row);
        }

        table.appendChild(body);
        this.applyTableVisualStyle(table);

        const trailingParagraph = this.createTrailingParagraphBlock();

        this.insertBlockByType("table", {
            primaryNode: table,
            trailingNode: trailingParagraph
        });

        return table;
    }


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
    }


    insertBlockByType(blockType, options) {

        const primaryNode = options?.primaryNode || null;

        if (!primaryNode) {
            return;
        }

        const nodes = [primaryNode];

        if (options?.trailingNode) {
            nodes.push(options.trailingNode);
        }

        this.insertBlockNodesAfterCurrentBlock(nodes);

        if (typeof options?.activate === "function") {
            options.activate();
        }

        if (options?.focusNode) {
            this.focusNode(options.focusNode);
        }

        this.rootElement.dataset.lastInsertedBlockType = blockType || "unknown";
    }


    insertBlockNodesAfterCurrentBlock(nodes) {

        if (!this.editorElement || !nodes || nodes.length === 0) {
            return;
        }

        this.restoreSelection();

        const selection = window.getSelection();
        const anchorNode = selection && selection.rangeCount > 0 && this.isInsideEditor(selection.anchorNode)
            ? selection.anchorNode
            : (this.savedRange && this.isInsideEditor(this.savedRange.startContainer)
                ? this.savedRange.startContainer
                : null);

        const anchorBlock = this.getEditorRootBlock(anchorNode);
        const fragment = document.createDocumentFragment();

        nodes.forEach(node => {
            if (node) {
                fragment.appendChild(node);
            }
        });

        if (anchorBlock && anchorBlock.parentNode === this.editorElement) {
            this.editorElement.insertBefore(fragment, anchorBlock.nextSibling);
            return;
        }

        this.editorElement.appendChild(fragment);
    }


    getEditorRootBlock(node) {

        if (!node || !this.editorElement) {
            return null;
        }

        let current = node.nodeType === Node.ELEMENT_NODE
            ? node
            : node.parentElement;

        while (current && current !== this.editorElement) {
            if (current.parentNode === this.editorElement) {
                return current;
            }

            current = current.parentNode;
        }

        return null;
    }


    createEmptyCell(tagName = "td") {

        const cell = document.createElement(tagName.toLowerCase() === "th" ? "th" : "td");
        cell.appendChild(document.createElement("br"));

        return cell;
    }


    cloneCellVisualStyle(sourceCell, targetCell) {

        if (!sourceCell || !targetCell) {
            return;
        }

        targetCell.style.border = sourceCell.style.border;
        targetCell.style.padding = sourceCell.style.padding;
        targetCell.style.verticalAlign = sourceCell.style.verticalAlign;
        targetCell.style.backgroundColor = sourceCell.style.backgroundColor;
    }


    applyTableVisualStyle(table) {

        if (!table) {
            return;
        }

        table.style.borderCollapse = "collapse";
        if (!table.style.width) {
            table.style.width = "100%";
        }
        table.style.margin = "10px 0";
        table.style.cursor = "default";

        Array.from(table.rows).forEach(row => {
            Array.from(row.cells).forEach(cell => {
                if (!cell.style.border) {
                    cell.style.border = "1px solid #ccc";
                }

                if (!cell.style.padding) {
                    cell.style.padding = "6px";
                }

                cell.style.minWidth = "72px";
                cell.style.minHeight = "28px";

                if (!cell.style.verticalAlign) {
                    cell.style.verticalAlign = "top";
                }
            });
        });
    }


    getSelectedTableCell() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return this.activeTableCell;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestTableCell(range.startContainer)
            || this.findClosestTableCell(range.endContainer)
            || this.findClosestTableCell(selection.anchorNode)
            || this.activeTableCell;
    }


    findClosestTableCell(node) {

        let current = node;

        while (current) {
            if (current.nodeType === Node.ELEMENT_NODE) {
                const tag = current.tagName.toUpperCase();

                if (tag === "TD" || tag === "TH") {
                    return this.editorElement?.contains(current) ? current : null;
                }
            }

            current = current.parentNode;
        }

        return null;
    }


    focusCell(cell) {

        if (!cell) {
            this.setActiveTableCell(null);
            return;
        }

        const selection = window.getSelection();

        if (!selection) {
            return;
        }

        const range = document.createRange();
        range.selectNodeContents(cell);
        range.collapse(true);

        selection.removeAllRanges();
        selection.addRange(range);

        this.savedRange = range.cloneRange();
        this.setActiveTableCell(cell);

        this.editorElement?.focus();
    }


    rememberSelection() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            this.setActiveTableCell(null);
            this.setActiveImageElement(null);
            this.setActiveCodeBlock(null);
            this.clearSelectedTableCells();
            return;
        }

        if (!this.isInsideEditor(selection.anchorNode)) {
            this.setActiveTableCell(null);
            this.setActiveImageElement(null);
            this.setActiveCodeBlock(null);
            this.clearSelectedTableCells();
            return;
        }

        this.savedRange = selection.getRangeAt(0).cloneRange();
        const currentCell = this.getSelectedTableCell();
        const currentImage = this.getActiveImageElement();
        const currentCodeBlock = this.getActiveCodeBlockElement();

        if (currentImage) {
            this.setActiveImageElement(currentImage);
            this.setActiveTableCell(null);
            this.setActiveCodeBlock(null);
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        if (currentCodeBlock) {
            this.setActiveCodeBlock(currentCodeBlock);
            this.setActiveImageElement(null);
            this.setActiveTableCell(null);
            this.clearSelectedTableCells();
            this.selectionAnchorCell = null;
            return;
        }

        this.setActiveImageElement(null);
        this.setActiveCodeBlock(null);
        this.setActiveTableCell(currentCell);

        if (currentCell && !selection.isCollapsed) {
            this.selectionAnchorCell = currentCell;
            this.setSelectedTableCells([currentCell]);
        }
    }


    restoreSelection() {

        const selection = window.getSelection();

        if (!selection) {
            return;
        }

        if (this.savedRange) {
            selection.removeAllRanges();
            selection.addRange(this.savedRange.cloneRange());
        }
    }


    isInsideEditor(node) {

        return !!(this.editorElement && node && this.editorElement.contains(node));
    }


    createEditorEndRange() {

        const range = document.createRange();
        range.selectNodeContents(this.editorElement);
        range.collapse(false);

        return range;
    }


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
    }


    getInlineImageMaxBytes() {

        const configured = this.rootElement?.getAttribute("data-inline-image-max-bytes") || "";
        const parsed = Number.parseInt(configured.trim(), 10);

        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }

        return 50 * 1024;
    }


    getDotNetSyncMaxBytes() {

        const configured = this.rootElement?.getAttribute("data-dotnet-sync-max-bytes") || "";
        const parsed = Number.parseInt(configured.trim(), 10);

        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }

        return 256 * 1024;
    }


    getUtf8Length(value) {

        if (!value) {
            return 0;
        }

        if (typeof TextEncoder !== "undefined") {
            return new TextEncoder().encode(value).length;
        }

        return unescape(encodeURIComponent(value)).length;
    }


    reportDotNetSyncLimitExceeded(actualBytes, maxBytes) {

        if (this.hasShownDotNetSyncLimitWarning) {
            return;
        }

        this.hasShownDotNetSyncLimitWarning = true;

        const message = `Document JSON is ${this.formatBytes(actualBytes)}, which exceeds the sync limit (${this.formatBytes(maxBytes)}). Use hosted image URLs or reduce inline image size.`;

        console.error(message);
        window.alert(message);
    }


    handleDotNetSyncError(error, actualBytes, maxBytes) {

        const details = error?.message || "Unknown interop error";
        const message = `Document JSON sync failed (${this.formatBytes(actualBytes)}; limit ${this.formatBytes(maxBytes)}). Use hosted image URLs or reduce inline image size. Details: ${details}`;

        console.error(message, error);

        if (!this.hasShownDotNetSyncLimitWarning) {
            this.hasShownDotNetSyncLimitWarning = true;
            window.alert(message);
        }
    }


    formatBytes(bytes) {

        if (!Number.isFinite(bytes) || bytes <= 0) {
            return "0 B";
        }

        if (bytes < 1024) {
            return `${bytes} B`;
        }

        if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(0)} KB`;
        }

        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }


    getActiveLinkElement() {

        const selection = window.getSelection();

        if (!selection || selection.rangeCount === 0) {
            return null;
        }

        const range = selection.getRangeAt(0);

        return this.findClosestLink(range.startContainer)
            || this.findClosestLink(range.endContainer)
            || this.findClosestLink(selection.anchorNode);
    }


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
    }


    unwrapElement(element) {

        const parent = element?.parentNode;

        if (!parent) {
            return;
        }

        while (element.firstChild) {
            parent.insertBefore(element.firstChild, element);
        }

        element.remove();
    }


    clearFormatting() {

        document.execCommand("removeFormat");

        this.editorElement?.focus();

        this.updateOutputs();
    }


    updateOutputs() {

        if (!this.editorElement) {
            return;
        }

        this.normalizeCodeBlocks();

        if (this.htmlOutputElement) {
            this.htmlOutputElement.value =
                this.editorElement.innerHTML;
        }

        const model = this.buildDocumentModel();
        const json = JSON.stringify(model, null, 2);

        if (this.jsonOutputElement) {
            this.jsonOutputElement.value = json;
        }

        if (this.dotNetRef) {
            const jsonBytes = this.getUtf8Length(json);

            if (jsonBytes > this.dotNetSyncMaxBytes) {
                this.reportDotNetSyncLimitExceeded(jsonBytes, this.dotNetSyncMaxBytes);
                return;
            }

            this.hasShownDotNetSyncLimitWarning = false;
            this.dotNetRef.invokeMethodAsync("HandleDocumentChanged", json)
                .catch(error => {
                    this.handleDotNetSyncError(error, jsonBytes, this.dotNetSyncMaxBytes);
                });
        }
    }


    buildDocumentModel() {

        this.blockIdSequence = 0;

        return {
            schema: "we-content",
            version: 1,
            meta: this.getDocumentMeta(),
            blocks: this.getBlocks()
        };
    }


    getDocumentTitle() {

        const titleNode =
            this.editorElement?.querySelector("h1");

        const title = titleNode?.textContent?.trim();

        return title || "Untitled";
    }


    getBlocks() {

        const blocks = [];

        this.editorElement?.childNodes.forEach(node => {
            blocks.push(...this.toBlocks(node));
        });

        return blocks;
    }


    toBlocks(node) {

        if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node;

            if (element.tagName.toUpperCase() === "P") {
                const imageBlocks = this.getImageBlocksFromParagraph(element);

                if (imageBlocks.length > 0) {
                    return imageBlocks;
                }
            }

            const children = Array.from(element.childNodes);

            const hasBlockChildren = children.some(child => this.isBlockElement(child));

            if (hasBlockChildren) {
                const blocks = [];

                children.forEach(child => {
                    blocks.push(...this.toBlocks(child));
                });

                return blocks;
            }
        }

        const block = this.toBlock(node);

        return block ? [block] : [];
    }


    toBlock(node) {

        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent?.trim();

            if (!text) {
                return null;
            }

            return {
                id: this.nextBlockId(),
                type: "paragraph",
                content: [{ text }]
            };
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return null;
        }

        const element = node;
        const tag = element.tagName.toUpperCase();

        if (tag === "H1" || tag === "H2" || tag === "H3") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "heading",
                level: Number.parseInt(tag.substring(1), 10),
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "P") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "paragraph",
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "BLOCKQUOTE") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "blockquote",
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                quoteStyle: this.getQuoteStyle(element),
                quoteCitation: this.getQuoteCitation(element) || null,
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "PRE" || tag === "CODE") {
            const codeWidth = this.getPixelStyleValue(element.style.width);
            const codeHeight = this.getPixelStyleValue(element.style.minHeight)
                ?? this.getPixelStyleValue(element.style.height);
            const codeText = this.getCodeBlockTextContent(element);

            return {
                id: this.nextBlockId(),
                type: "code",
                align: this.getAlignment(element),
                blockAlign: this.getCodeBlockAlignment(element),
                showLineNumbers: element.dataset.lineNumbers === "true",
                codeWidth,
                codeHeight,
                content: [{ text: codeText }]
            };
        }

        if (tag === "UL" || tag === "OL") {
            const items =
                Array.from(element.children)
                    .filter(child => child.tagName.toUpperCase() === "LI")
                    .map(li => this.getRunsFromElement(li));

            return {
                id: this.nextBlockId(),
                type: "list",
                ordered: tag === "OL",
                align: this.getAlignment(element),
                items
            };
        }

        if (tag === "TABLE") {
            const rows =
                Array.from(element.rows)
                    .map(row =>
                        Array.from(row.cells)
                            .map(cell => this.getRunsFromElement(cell)));

            const tableWidth = this.getPixelStyleValue(element.style.width);
            const columnWidths = this.getTableColumnWidths(element);
            const rowHeights = this.getTableRowHeights(element);
            const cellStyles = this.getTableCellStyles(element);
            const cellMeta = this.getTableCellMeta(element);
            const cellPadding = this.getTableCellPadding(element);
            const cellBorderWidth = this.getTableCellBorderWidth(element);
            const cellBorderColor = this.getTableCellBorderColor(element);

            return {
                id: this.nextBlockId(),
                type: "table",
                align: this.getAlignment(element),
                rows,
                tableWidth,
                columnWidths,
                rowHeights,
                cellStyles,
                cellMeta,
                cellPadding,
                cellBorderWidth,
                cellBorderColor
            };
        }

        if (tag === "IMG") {
            const widthPercent = this.getPercentStyleValue(element.style.width);
            const imageDisplay = (element.dataset.displayOption || "").trim().toLowerCase() || null;
            const imageAlign = this.getImageAlignment(element);

            return {
                id: this.nextBlockId(),
                type: "attachment",
                align: imageAlign,
                attachmentId: element.getAttribute("data-attachment-id") || null,
                src: element.getAttribute("src") || null,
                alt: element.getAttribute("alt") || "",
                imageWidthPercent: widthPercent,
                imageDisplay
            };
        }

        return {
            id: this.nextBlockId(),
            type: "paragraph",
            align: this.getAlignment(element),
            blockAlign: this.getTextBlockAlignment(element),
            blockWidth: this.getPixelStyleValue(element.style.width),
            content: this.getRunsFromElement(element)
        };
    }


    isBlockElement(node) {

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return false;
        }

        const tag = node.tagName.toUpperCase();

        return tag === "H1"
            || tag === "H2"
            || tag === "H3"
            || tag === "P"
            || tag === "BLOCKQUOTE"
            || tag === "PRE"
            || tag === "UL"
            || tag === "OL"
            || tag === "TABLE"
            || tag === "IMG"
            || tag === "DIV";
    }


    getAlignment(element) {

        if (!element || !element.style) {
            return null;
        }

        const alignment = element.style.textAlign?.trim().toLowerCase();

        if (!alignment) {
            return null;
        }

        return alignment;
    }


    getImageBlocksFromParagraph(paragraph) {

        if (!paragraph || paragraph.tagName.toUpperCase() !== "P") {
            return [];
        }

        const hasTextContent = (paragraph.textContent || "").trim().length > 0;

        if (hasTextContent) {
            return [];
        }

        const images = Array.from(paragraph.querySelectorAll("img"));

        if (images.length === 0) {
            return [];
        }

        const blocks = [];

        images.forEach(image => {
            const block = this.toBlock(image);

            if (block) {
                blocks.push(block);
            }
        });

        return blocks;
    }


    getImageAlignment(image) {

        if (!image) {
            return null;
        }

        const marginLeft = (image.style.marginLeft || "").trim().toLowerCase();
        const marginRight = (image.style.marginRight || "").trim().toLowerCase();

        if ((marginLeft === "0" || marginLeft === "0px") && marginRight === "auto") {
            return "left";
        }

        if (marginLeft === "auto" && (marginRight === "0" || marginRight === "0px")) {
            return "right";
        }

        if (marginLeft === "auto" && marginRight === "auto") {
            return "center";
        }

        const dataAlign = (image.dataset.imageAlign || "").trim().toLowerCase();

        if (dataAlign === "left" || dataAlign === "center" || dataAlign === "right") {
            return dataAlign;
        }

        return this.getAlignment(image);
    }


    getPixelStyleValue(value) {

        if (!value || typeof value !== "string") {
            return null;
        }

        const normalized = value.trim().toLowerCase();

        if (!normalized.endsWith("px")) {
            return null;
        }

        const numeric = Number.parseFloat(normalized.slice(0, -2));

        if (!Number.isFinite(numeric) || numeric <= 0) {
            return null;
        }

        return Math.round(numeric);
    }


    getPercentStyleValue(value) {

        if (!value || typeof value !== "string") {
            return null;
        }

        const normalized = value.trim().toLowerCase();

        if (!normalized.endsWith("%")) {
            return null;
        }

        const numeric = Number.parseFloat(normalized.slice(0, -1));

        if (!Number.isFinite(numeric) || numeric <= 0) {
            return null;
        }

        return Math.round(numeric);
    }


    getTableColumnWidths(table) {

        const firstRow = table?.rows?.[0];

        if (!firstRow || firstRow.cells.length === 0) {
            return null;
        }

        const widths = Array.from(firstRow.cells).map(cell => this.getPixelStyleValue(cell.style.width));

        return widths.some(width => width !== null)
            ? widths.map(width => width ?? 0)
            : null;
    }


    getTableRowHeights(table) {

        const heights = Array.from(table?.rows ?? []).map(row => {
            const firstCell = row.cells?.[0];
            return this.getPixelStyleValue(firstCell?.style.height || "");
        });

        return heights.some(height => height !== null)
            ? heights.map(height => height ?? 0)
            : null;
    }


    getTableCellStyles(table) {

        const styles = Array.from(table?.rows ?? []).map(row =>
            Array.from(row.cells).map(cell => {
                const backgroundColor = (cell.style.backgroundColor || "").trim();
                const verticalAlign = (cell.style.verticalAlign || "").trim().toLowerCase();
                const style = {};

                if (backgroundColor) {
                    style.backgroundColor = backgroundColor;
                }

                if (verticalAlign && (verticalAlign === "middle" || verticalAlign === "bottom")) {
                    style.verticalAlign = verticalAlign;
                }

                return Object.keys(style).length > 0 ? style : null;
            }));

        return styles.some(row => row.some(cell => cell !== null))
            ? styles
            : null;
    }


    getTableCellMeta(table) {

        const meta = Array.from(table?.rows ?? []).map(row =>
            Array.from(row.cells).map(cell => {
                const colSpan = Math.max(1, cell.colSpan || 1);
                const rowSpan = Math.max(1, cell.rowSpan || 1);
                const isHeader = cell.tagName.toUpperCase() === "TH";
                const entry = {};

                if (colSpan > 1) {
                    entry.colSpan = colSpan;
                }

                if (rowSpan > 1) {
                    entry.rowSpan = rowSpan;
                }

                if (isHeader) {
                    entry.isHeader = true;
                }

                return Object.keys(entry).length > 0 ? entry : null;
            }));

        return meta.some(row => row.some(cell => cell !== null))
            ? meta
            : null;
    }


    getTableCellPadding(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];

        if (!firstCell) {
            return null;
        }

        return this.getPixelStyleValue(firstCell.style.padding);
    }


    getTableCellBorderWidth(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];

        if (!firstCell) {
            return null;
        }

        return this.getPixelStyleValue(firstCell.style.borderWidth);
    }


    getTableCellBorderColor(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];
        const color = firstCell?.style?.borderColor?.trim();

        return color || null;
    }


    getRunsFromElement(element) {

        const runs = [];

        element.childNodes.forEach(node => {
            runs.push(...this.flattenInlineNode(node, []));
        });

        return runs;
    }


    flattenInlineNode(node, activeMarks) {

        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;

            if (!text) {
                return [];
            }

            const run = { text };

            if (activeMarks.length > 0) {
                run.marks = [...activeMarks];
            }

            return [run];
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return [];
        }

        const element = node;
        const tag = element.tagName.toUpperCase();

        if (tag === "BR") {
            return [{ text: "\n" }];
        }

        const nextMarks = [...activeMarks];

        if (tag === "STRONG" || tag === "B") {
            this.addStringMark(nextMarks, "bold");
        }

        if (tag === "EM" || tag === "I") {
            this.addStringMark(nextMarks, "italic");
        }

        if (tag === "U" || tag === "INS") {
            this.addStringMark(nextMarks, "underline");
        }

        const fontWeight = element.style?.fontWeight?.trim().toLowerCase();
        const numericWeight = Number.parseInt(fontWeight || "", 10);

        if (fontWeight === "bold" || Number.isFinite(numericWeight) && numericWeight >= 600) {
            this.addStringMark(nextMarks, "bold");
        }

        const fontStyle = element.style?.fontStyle?.trim().toLowerCase();

        if (fontStyle === "italic" || fontStyle === "oblique") {
            this.addStringMark(nextMarks, "italic");
        }

        const textDecoration = `${element.style?.textDecoration || ""} ${element.style?.textDecorationLine || ""}`
            .trim()
            .toLowerCase();

        if (textDecoration.includes("underline")) {
            this.addStringMark(nextMarks, "underline");
        }

        if (tag === "A") {
            nextMarks.push({
                type: "link",
                href: element.getAttribute("href") || ""
            });
        }

        const runs = [];

        element.childNodes.forEach(child => {
            runs.push(...this.flattenInlineNode(child, nextMarks));
        });

        if (runs.length === 0) {
            return [{ text: "", marks: nextMarks }];
        }

        return runs;
    }


    addStringMark(marks, mark) {

        if (!marks || !mark) {
            return;
        }

        if (marks.some(item => typeof item === "string" && item === mark)) {
            return;
        }

        marks.push(mark);
    }


    nextBlockId() {

        this.blockIdSequence += 1;

        return `b${this.blockIdSequence}`;
    }
}


const editorInstances = new WeakMap();

window.webEditorInterop = {
    init(rootElement, dotNetRef, initialHtml) {
        if (!rootElement) {
            return;
        }

        const editor = new WysiwygEditor(rootElement, dotNetRef, initialHtml);
        editorInstances.set(rootElement, editor);
    },

    getDocument(rootElement) {
        const editor = editorInstances.get(rootElement);
        if (!editor) return { json: null, error: "Editor is not initialized." };
        if (editor.pendingImageUploads) return { json: null, error: "Wait for image uploads to finish before saving." };
        const json = JSON.stringify(editor.buildDocumentModel(), null, 2);
        if (editor.getUtf8Length(json) > editor.dotNetSyncMaxBytes) {
            return { json: null, error: "Document exceeds the editor sync limit. Reduce inline image size before saving." };
        }
        return { json, error: null };
    },

    dispose(rootElement) {
        if (!rootElement) {
            return;
        }

        const editor = editorInstances.get(rootElement);
        editor?.dispose();

        editorInstances.delete(rootElement);
    }
};
