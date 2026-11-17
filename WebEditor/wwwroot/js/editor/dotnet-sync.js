import { alertDialog } from "./dialogs.js";

export const dotNetSyncMethods = {
    getInlineImageMaxBytes() {

        const configured = this.rootElement?.getAttribute("data-inline-image-max-bytes") || "";
        const parsed = Number.parseInt(configured.trim(), 10);

        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }

        return 50 * 1024;
    },


    getDotNetSyncMaxBytes() {

        const configured = this.rootElement?.getAttribute("data-dotnet-sync-max-bytes") || "";
        const parsed = Number.parseInt(configured.trim(), 10);

        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }

        return 256 * 1024;
    },


    getUtf8Length(value) {

        if (!value) {
            return 0;
        }

        if (typeof TextEncoder !== "undefined") {
            return new TextEncoder().encode(value).length;
        }

        return unescape(encodeURIComponent(value)).length;
    },


    reportDotNetSyncLimitExceeded(actualBytes, maxBytes) {

        if (this.hasShownDotNetSyncLimitWarning) {
            return;
        }

        this.hasShownDotNetSyncLimitWarning = true;

        const message = `Document JSON is ${this.formatBytes(actualBytes)}, which exceeds the sync limit (${this.formatBytes(maxBytes)}). Use hosted image URLs or reduce inline image size.`;

        console.error(message);
        void alertDialog(message);
    },


    handleDotNetSyncError(error, actualBytes, maxBytes) {

        // A sync that was in flight when the component was disposed is expected to fail quietly.
        if (this.disposed) {
            return;
        }

        const details = error?.message || "Unknown interop error";
        const message = `Document JSON sync failed (${this.formatBytes(actualBytes)}; limit ${this.formatBytes(maxBytes)}). Use hosted image URLs or reduce inline image size. Details: ${details}`;

        console.error(message, error);

        if (!this.hasShownDotNetSyncLimitWarning) {
            this.hasShownDotNetSyncLimitWarning = true;
            void alertDialog(message);
        }
    },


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
    },
};
