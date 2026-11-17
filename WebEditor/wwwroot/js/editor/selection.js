export const selectionMethods = {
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
    },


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
    },


    restoreSelection() {

        const selection = window.getSelection();

        if (!selection) {
            return;
        }

        if (this.savedRange) {
            selection.removeAllRanges();
            selection.addRange(this.savedRange.cloneRange());
        }
    },


    isInsideEditor(node) {

        return !!(this.editorElement && node && this.editorElement.contains(node));
    },


    createEditorEndRange() {

        const range = document.createRange();
        range.selectNodeContents(this.editorElement);
        range.collapse(false);

        return range;
    },
};
