export const eventMethods = {
    initializeEvents() {

        this.listen(this.editorElement, "mousemove", event => this.handleEditorMouseMove(event));
        this.listen(this.editorElement, "mouseleave", () => this.setEditorResizeCursor(null));
        this.listen(this.editorElement, "mousedown", event => this.handleEditorMouseDown(event));
        this.listen(this.editorElement, "click", event => this.handleEditorClick(event));
        this.listen(this.editorElement, "keydown", event => this.handleEditorKeyDown(event));
        this.listen(this.editorElement, "paste", event => this.handleEditorPaste(event));
        this.listen(this.editorElement, "dragstart", () => { this.internalDragActive = true; });
        this.listen(this.editorElement, "dragend", () => { this.internalDragActive = false; });
        this.listen(this.editorElement, "drop", event => this.handleEditorDrop(event));

        this.listen(this.editorElement, 
            "input",
            () => {
                this.rememberSelection();
                this.normalizeCodeBlocks();
                this.updateOutputs();
            }
        );

        this.listen(this.editorElement, "mouseup", () => this.rememberSelection());
        this.listen(this.editorElement, "keyup", () => this.rememberSelection());
        this.listen(this.editorElement, "focusin", () => this.rememberSelection());

        this.listen(window, "resize", this.handleCellMenuViewportChange);
        this.listen(window, "scroll", this.handleCellMenuViewportChange, true);
    },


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
    },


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
    },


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
    },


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
    },
};
