export const tableSelectionMethods = {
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
    },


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
    },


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
    },


    clearSelectedTableCells() {

        this.selectedTableCells.forEach(cell => {
            cell.classList.remove("we-cell-selected");
        });

        this.selectedTableCells = [];
    },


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
    },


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
    },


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
    },


    getCellAtLogicalPosition(table, rowIndex, columnIndex) {

        const grid = this.buildTableGrid(table);

        return grid[rowIndex]?.[columnIndex] || null;
    },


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
    },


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
    },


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
    },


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
    },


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
    },
};
