export const resizeMethods = {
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
    },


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
    },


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
    },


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

        this.listen(document, "mousemove", this.handleResizeDocumentMouseMove, true);
        this.listen(document, "mouseup", this.handleResizeDocumentMouseUp, true);
    },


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
    },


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
    },


    setColumnWidth(table, columnIndex, width) {

        const roundedWidth = Math.max(1, Math.round(width));

        Array.from(table.rows).forEach(row => {
            if (columnIndex < row.cells.length) {
                const cell = row.cells[columnIndex];
                cell.style.width = `${roundedWidth}px`;
            }
        });
    },


    setRowHeight(table, rowIndex, height) {

        const row = table.rows[rowIndex];

        if (!row) {
            return;
        }

        const roundedHeight = Math.max(1, Math.round(height));

        Array.from(row.cells).forEach(cell => {
            cell.style.height = `${roundedHeight}px`;
        });
    },
};
