import { promptDialog } from "./dialogs.js";

export const documentWidthMethods = {
    initializeDocumentWidthMenu() {

        this.documentWidthTrigger = this.rootElement?.querySelector("[data-action='toggle-document-width-menu']");
        this.documentWidthMenu = this.rootElement?.querySelector("[data-role='document-width-menu']");
        this.documentRulerElement = this.rootElement?.querySelector("[data-role='document-ruler']");
        this.documentRulerScaleElement = this.rootElement?.querySelector("[data-role='document-ruler-scale']");

        if (!this.documentWidthTrigger || !this.documentWidthMenu) {
            return;
        }

        this.listen(this.documentWidthTrigger, "mousedown", event => {
            event.preventDefault();
        });

        this.listen(this.documentWidthTrigger, "click", event => {
            event.preventDefault();
            this.toggleDocumentWidthMenu();
        });

        this.listen(this.documentWidthMenu, "mousedown", event => {
            event.preventDefault();
        });

        this.listen(this.documentWidthMenu, "click", event => {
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
        this.listen(window, "resize", this.handleDocumentRulerResize);
        this.renderDocumentRuler();
    },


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
    },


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
    },


    getDocumentWidthDisplayText() {

        const mode = this.normalizeDocumentWidthMode(this.rootElement?.dataset.documentWidthMode || "100");

        if (mode === "px" && Number.isFinite(this.documentPixelWidth) && this.documentPixelWidth > 0) {
            return `${Math.round(this.documentPixelWidth)}px`;
        }

        return `${mode}%`;
    },


    syncDocumentWidthTriggerLabel() {

        if (!this.documentWidthTrigger) {
            return;
        }

        const displayText = this.getDocumentWidthDisplayText();
        const label = `Document width: ${displayText}`;

        this.documentWidthTrigger.title = label;
        this.documentWidthTrigger.setAttribute("aria-label", label);
    },


    getCurrentDocumentWidthPixels() {

        if (!this.documentRulerScaleElement) {
            return 0;
        }

        return Math.max(0, Math.round(this.documentRulerScaleElement.clientWidth));
    },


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
    },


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
    },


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
    },


    parseDocumentPixelWidth(value) {

        const parsedValue = Number.parseInt((value || "").trim(), 10);

        if (!Number.isFinite(parsedValue)) {
            return null;
        }

        if (parsedValue < 240 || parsedValue > 4000) {
            return null;
        }

        return parsedValue;
    },


    async promptAndSetDocumentPixelWidth() {

        const currentWidth = this.documentPixelWidth || 960;
        const input = await promptDialog({
            title: "Document width",
            label: "Width in pixels (240 - 4000)",
            value: String(currentWidth),
            validate: value => this.parseDocumentPixelWidth(value) ? null : "Please enter a pixel width between 240 and 4000."
        });

        if (input === null || this.disposed) {
            return;
        }

        this.setDocumentWidthMode("px", this.parseDocumentPixelWidth(input));
    },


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

        this.listen(document, "mousedown", this.handleDocumentWidthMenuDocumentMouseDown, true);
        this.listen(document, "keydown", this.handleDocumentWidthMenuDocumentKeyDown, true);
    },


    hideDocumentWidthMenu() {

        if (!this.documentWidthMenu || this.documentWidthMenu.hidden) {
            return;
        }

        this.documentWidthMenu.hidden = true;
        this.documentWidthTrigger?.setAttribute("aria-expanded", "false");

        document.removeEventListener("mousedown", this.handleDocumentWidthMenuDocumentMouseDown, true);
        document.removeEventListener("keydown", this.handleDocumentWidthMenuDocumentKeyDown, true);
    },
};
