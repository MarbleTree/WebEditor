export const tableOperationMethods = {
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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


    createEmptyCell(tagName = "td") {

        const cell = document.createElement(tagName.toLowerCase() === "th" ? "th" : "td");
        cell.appendChild(document.createElement("br"));

        return cell;
    },


    cloneCellVisualStyle(sourceCell, targetCell) {

        if (!sourceCell || !targetCell) {
            return;
        }

        targetCell.style.border = sourceCell.style.border;
        targetCell.style.padding = sourceCell.style.padding;
        targetCell.style.verticalAlign = sourceCell.style.verticalAlign;
        targetCell.style.backgroundColor = sourceCell.style.backgroundColor;
    },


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
    },
};
