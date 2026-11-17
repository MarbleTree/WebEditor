export const tableCellMenuMethods = {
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

        this.listen(trigger, "mousedown", event => {
            event.preventDefault();
            event.stopPropagation();
        });

        this.listen(trigger, "click", event => {
            event.preventDefault();
            event.stopPropagation();

            this.toggleCellContextMenu();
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

            this.executeCellMenuAction(button);
        });
    },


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
    },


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
    },


    hideAllCellSubmenus() {

        this.hideSubmenus(this.cellMenuPanel);
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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
    },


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

        this.listen(document, "mousedown", this.handleCellMenuDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleCellMenuDocumentKeyDown, true);
    },


    hideCellContextMenu() {

        if (!this.cellMenuPanel || this.cellMenuPanel.hidden) {
            return;
        }

        this.hideAllCellSubmenus();

        this.cellMenuPanel.hidden = true;

        document.removeEventListener("mousedown", this.handleCellMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleCellMenuDocumentKeyDown, true);
    },


    hideCellMenuTrigger() {

        if (!this.cellMenuTrigger) {
            return;
        }

        this.cellMenuTrigger.hidden = true;
        this.hideCellContextMenu();
    },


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
    },


    positionCellContextMenu() {

        this.positionContextMenuFromTrigger(this.cellMenuPanel, this.cellMenuTrigger, 180);
    },
};
