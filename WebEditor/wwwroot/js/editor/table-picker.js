export const tablePickerMethods = {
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

        this.listen(grid, "mouseover", event => {
            const cell = event.target?.closest(".table-size-cell");

            if (!cell || !grid.contains(cell)) {
                return;
            }

            this.previewTableSize(
                Number.parseInt(cell.dataset.rows || "0", 10),
                Number.parseInt(cell.dataset.columns || "0", 10));
        });

        this.listen(grid, "focusin", event => {
            const cell = event.target?.closest(".table-size-cell");

            if (!cell || !grid.contains(cell)) {
                return;
            }

            this.previewTableSize(
                Number.parseInt(cell.dataset.rows || "0", 10),
                Number.parseInt(cell.dataset.columns || "0", 10));
        });

        this.listen(grid, "mouseleave", () => this.previewTableSize(0, 0));

        this.listen(grid, "click", event => {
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
    },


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

        this.listen(document, "mousedown", this.handleTablePickerDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleTablePickerDocumentKeyDown, true);
    },


    hideTableSizePicker() {

        if (!this.tableSizePicker || this.tableSizePicker.hidden) {
            return;
        }

        this.tableSizePicker.hidden = true;

        document.removeEventListener("mousedown", this.handleTablePickerDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleTablePickerDocumentKeyDown, true);
    },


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
    },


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
    },
};
