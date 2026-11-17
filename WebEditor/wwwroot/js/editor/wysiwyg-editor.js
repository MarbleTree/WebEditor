import { closeActiveDialog } from "./dialogs.js";
import { contextMenuMethods } from "./context-menus.js";
import { toolbarMethods } from "./toolbar.js";
import { documentWidthMethods } from "./document-width.js";
import { codeBlockMethods } from "./code-blocks.js";
import { imageBlockMethods } from "./image-blocks.js";
import { quoteBlockMethods } from "./quote-blocks.js";
import { textBlockMethods } from "./text-blocks.js";
import { tablePickerMethods } from "./table-picker.js";
import { tableSelectionMethods } from "./table-selection.js";
import { tableOperationMethods } from "./table-operations.js";
import { tableCellMenuMethods } from "./table-cell-menu.js";
import { selectionMethods } from "./selection.js";
import { blockMethods } from "./blocks.js";
import { eventMethods } from "./events.js";
import { clipboardMethods } from "./clipboard.js";
import { resizeMethods } from "./resize.js";
import { dotNetSyncMethods } from "./dotnet-sync.js";
import { serializationMethods } from "./serialization.js";
import { sanitizeHtml } from "./html-sanitizer.js";

export class WysiwygEditor {

    constructor(rootElement, dotNetRef, initialHtml) {

        this.rootElement = rootElement;
        this.dotNetRef = dotNetRef;
        this.disposed = false;

        // Every listener registered through listen() is bound to this signal and released by dispose().
        this.abortController = new AbortController();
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
            this.editorElement.innerHTML = sanitizeHtml(initialHtml);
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


    // Registers a listener that is removed automatically by dispose(). Accepts the same options as
    // addEventListener (a boolean is treated as `capture`).
    listen(target, type, handler, options = false) {

        if (!target) {
            return;
        }

        const normalized = typeof options === "boolean" ? { capture: options } : options;

        target.addEventListener(type, handler, { ...normalized, signal: this.abortController.signal });
    }


    dispose() {

        if (this.disposed) {
            return;
        }

        this.disposed = true;
        closeActiveDialog();
        this.pendingFileInput?.remove();
        this.pendingFileInput = null;

        this.hideTableSizePicker();
        this.finishActiveResize();
        this.hideAllBlockContextMenus();
        this.hideCellMenuTrigger();
        this.hideImageMenuTrigger();
        this.hideCodeMenuTrigger();
        this.hideQuoteMenuTrigger();
        this.hideTextBlockResizeTrigger();
        this.hideDocumentWidthMenu();

        // Releases every window, document and element listener registered through listen().
        this.abortController.abort();

        // In-flight async work (image uploads, dialogs) must not call back into a disposed component.
        this.dotNetRef = null;
    }
}

Object.assign(
    WysiwygEditor.prototype,
    contextMenuMethods,
    toolbarMethods,
    documentWidthMethods,
    codeBlockMethods,
    imageBlockMethods,
    quoteBlockMethods,
    textBlockMethods,
    tablePickerMethods,
    tableSelectionMethods,
    tableOperationMethods,
    tableCellMenuMethods,
    selectionMethods,
    blockMethods,
    eventMethods,
    clipboardMethods,
    resizeMethods,
    dotNetSyncMethods,
    serializationMethods);
