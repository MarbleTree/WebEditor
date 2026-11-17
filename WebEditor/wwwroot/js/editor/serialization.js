export const serializationMethods = {
    updateOutputs() {

        if (!this.editorElement) {
            return;
        }

        this.normalizeCodeBlocks();

        if (this.htmlOutputElement) {
            this.htmlOutputElement.value =
                this.editorElement.innerHTML;
        }

        const model = this.buildDocumentModel();
        const json = JSON.stringify(model, null, 2);

        if (this.jsonOutputElement) {
            this.jsonOutputElement.value = json;
        }

        if (this.dotNetRef) {
            const jsonBytes = this.getUtf8Length(json);

            if (jsonBytes > this.dotNetSyncMaxBytes) {
                this.reportDotNetSyncLimitExceeded(jsonBytes, this.dotNetSyncMaxBytes);
                return;
            }

            this.hasShownDotNetSyncLimitWarning = false;
            this.dotNetRef.invokeMethodAsync("HandleDocumentChanged", json)
                .catch(error => {
                    this.handleDotNetSyncError(error, jsonBytes, this.dotNetSyncMaxBytes);
                });
        }
    },


    buildDocumentModel() {

        this.blockIdSequence = 0;

        return {
            schema: "we-content",
            version: 1,
            meta: this.getDocumentMeta(),
            blocks: this.getBlocks()
        };
    },


    getDocumentTitle() {

        const titleNode =
            this.editorElement?.querySelector("h1");

        const title = titleNode?.textContent?.trim();

        return title || "Untitled";
    },


    getBlocks() {

        const blocks = [];

        this.editorElement?.childNodes.forEach(node => {
            blocks.push(...this.toBlocks(node));
        });

        return blocks;
    },


    toBlocks(node) {

        if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node;

            if (element.tagName.toUpperCase() === "P") {
                const imageBlocks = this.getImageBlocksFromParagraph(element);

                if (imageBlocks.length > 0) {
                    return imageBlocks;
                }
            }

            const children = Array.from(element.childNodes);

            const hasBlockChildren = children.some(child => this.isBlockElement(child));

            if (hasBlockChildren) {
                const blocks = [];

                children.forEach(child => {
                    blocks.push(...this.toBlocks(child));
                });

                return blocks;
            }
        }

        const block = this.toBlock(node);

        return block ? [block] : [];
    },


    toBlock(node) {

        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent?.trim();

            if (!text) {
                return null;
            }

            return {
                id: this.nextBlockId(),
                type: "paragraph",
                content: [{ text }]
            };
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return null;
        }

        const element = node;
        const tag = element.tagName.toUpperCase();

        if (tag === "H1" || tag === "H2" || tag === "H3") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "heading",
                level: Number.parseInt(tag.substring(1), 10),
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "P") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "paragraph",
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "BLOCKQUOTE") {
            const blockWidth = this.getPixelStyleValue(element.style.width);
            return {
                id: this.nextBlockId(),
                type: "blockquote",
                align: this.getAlignment(element),
                blockAlign: this.getTextBlockAlignment(element),
                quoteStyle: this.getQuoteStyle(element),
                quoteCitation: this.getQuoteCitation(element) || null,
                blockWidth,
                content: this.getRunsFromElement(element)
            };
        }

        if (tag === "PRE" || tag === "CODE") {
            const codeWidth = this.getPixelStyleValue(element.style.width);
            const codeHeight = this.getPixelStyleValue(element.style.minHeight)
                ?? this.getPixelStyleValue(element.style.height);
            const codeText = this.getCodeBlockTextContent(element);

            return {
                id: this.nextBlockId(),
                type: "code",
                align: this.getAlignment(element),
                blockAlign: this.getCodeBlockAlignment(element),
                showLineNumbers: element.dataset.lineNumbers === "true",
                codeWidth,
                codeHeight,
                content: [{ text: codeText }]
            };
        }

        if (tag === "UL" || tag === "OL") {
            const items =
                Array.from(element.children)
                    .filter(child => child.tagName.toUpperCase() === "LI")
                    .map(li => this.getRunsFromElement(li));

            return {
                id: this.nextBlockId(),
                type: "list",
                ordered: tag === "OL",
                align: this.getAlignment(element),
                items
            };
        }

        if (tag === "TABLE") {
            const rows =
                Array.from(element.rows)
                    .map(row =>
                        Array.from(row.cells)
                            .map(cell => this.getRunsFromElement(cell)));

            const tableWidth = this.getPixelStyleValue(element.style.width);
            const columnWidths = this.getTableColumnWidths(element);
            const rowHeights = this.getTableRowHeights(element);
            const cellStyles = this.getTableCellStyles(element);
            const cellMeta = this.getTableCellMeta(element);
            const cellPadding = this.getTableCellPadding(element);
            const cellBorderWidth = this.getTableCellBorderWidth(element);
            const cellBorderColor = this.getTableCellBorderColor(element);

            return {
                id: this.nextBlockId(),
                type: "table",
                align: this.getAlignment(element),
                rows,
                tableWidth,
                columnWidths,
                rowHeights,
                cellStyles,
                cellMeta,
                cellPadding,
                cellBorderWidth,
                cellBorderColor
            };
        }

        if (tag === "IMG") {
            const widthPercent = this.getPercentStyleValue(element.style.width);
            const imageDisplay = (element.dataset.displayOption || "").trim().toLowerCase() || null;
            const imageAlign = this.getImageAlignment(element);

            return {
                id: this.nextBlockId(),
                type: "attachment",
                align: imageAlign,
                attachmentId: element.getAttribute("data-attachment-id") || null,
                src: element.getAttribute("src") || null,
                alt: element.getAttribute("alt") || "",
                imageWidthPercent: widthPercent,
                imageDisplay
            };
        }

        return {
            id: this.nextBlockId(),
            type: "paragraph",
            align: this.getAlignment(element),
            blockAlign: this.getTextBlockAlignment(element),
            blockWidth: this.getPixelStyleValue(element.style.width),
            content: this.getRunsFromElement(element)
        };
    },


    isBlockElement(node) {

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return false;
        }

        const tag = node.tagName.toUpperCase();

        return tag === "H1"
            || tag === "H2"
            || tag === "H3"
            || tag === "P"
            || tag === "BLOCKQUOTE"
            || tag === "PRE"
            || tag === "UL"
            || tag === "OL"
            || tag === "TABLE"
            || tag === "IMG"
            || tag === "DIV";
    },


    getAlignment(element) {

        if (!element || !element.style) {
            return null;
        }

        const alignment = element.style.textAlign?.trim().toLowerCase();

        if (!alignment) {
            return null;
        }

        return alignment;
    },


    getImageBlocksFromParagraph(paragraph) {

        if (!paragraph || paragraph.tagName.toUpperCase() !== "P") {
            return [];
        }

        const hasTextContent = (paragraph.textContent || "").trim().length > 0;

        if (hasTextContent) {
            return [];
        }

        const images = Array.from(paragraph.querySelectorAll("img"));

        if (images.length === 0) {
            return [];
        }

        const blocks = [];

        images.forEach(image => {
            const block = this.toBlock(image);

            if (block) {
                blocks.push(block);
            }
        });

        return blocks;
    },


    getImageAlignment(image) {

        if (!image) {
            return null;
        }

        const marginLeft = (image.style.marginLeft || "").trim().toLowerCase();
        const marginRight = (image.style.marginRight || "").trim().toLowerCase();

        if ((marginLeft === "0" || marginLeft === "0px") && marginRight === "auto") {
            return "left";
        }

        if (marginLeft === "auto" && (marginRight === "0" || marginRight === "0px")) {
            return "right";
        }

        if (marginLeft === "auto" && marginRight === "auto") {
            return "center";
        }

        const dataAlign = (image.dataset.imageAlign || "").trim().toLowerCase();

        if (dataAlign === "left" || dataAlign === "center" || dataAlign === "right") {
            return dataAlign;
        }

        return this.getAlignment(image);
    },


    getPixelStyleValue(value) {

        if (!value || typeof value !== "string") {
            return null;
        }

        const normalized = value.trim().toLowerCase();

        if (!normalized.endsWith("px")) {
            return null;
        }

        const numeric = Number.parseFloat(normalized.slice(0, -2));

        if (!Number.isFinite(numeric) || numeric <= 0) {
            return null;
        }

        return Math.round(numeric);
    },


    getPercentStyleValue(value) {

        if (!value || typeof value !== "string") {
            return null;
        }

        const normalized = value.trim().toLowerCase();

        if (!normalized.endsWith("%")) {
            return null;
        }

        const numeric = Number.parseFloat(normalized.slice(0, -1));

        if (!Number.isFinite(numeric) || numeric <= 0) {
            return null;
        }

        return Math.round(numeric);
    },


    getTableColumnWidths(table) {

        const firstRow = table?.rows?.[0];

        if (!firstRow || firstRow.cells.length === 0) {
            return null;
        }

        const widths = Array.from(firstRow.cells).map(cell => this.getPixelStyleValue(cell.style.width));

        return widths.some(width => width !== null)
            ? widths.map(width => width ?? 0)
            : null;
    },


    getTableRowHeights(table) {

        const heights = Array.from(table?.rows ?? []).map(row => {
            const firstCell = row.cells?.[0];
            return this.getPixelStyleValue(firstCell?.style.height || "");
        });

        return heights.some(height => height !== null)
            ? heights.map(height => height ?? 0)
            : null;
    },


    getTableCellStyles(table) {

        const styles = Array.from(table?.rows ?? []).map(row =>
            Array.from(row.cells).map(cell => {
                const backgroundColor = (cell.style.backgroundColor || "").trim();
                const verticalAlign = (cell.style.verticalAlign || "").trim().toLowerCase();
                const style = {};

                if (backgroundColor) {
                    style.backgroundColor = backgroundColor;
                }

                if (verticalAlign && (verticalAlign === "middle" || verticalAlign === "bottom")) {
                    style.verticalAlign = verticalAlign;
                }

                return Object.keys(style).length > 0 ? style : null;
            }));

        return styles.some(row => row.some(cell => cell !== null))
            ? styles
            : null;
    },


    getTableCellMeta(table) {

        const meta = Array.from(table?.rows ?? []).map(row =>
            Array.from(row.cells).map(cell => {
                const colSpan = Math.max(1, cell.colSpan || 1);
                const rowSpan = Math.max(1, cell.rowSpan || 1);
                const isHeader = cell.tagName.toUpperCase() === "TH";
                const entry = {};

                if (colSpan > 1) {
                    entry.colSpan = colSpan;
                }

                if (rowSpan > 1) {
                    entry.rowSpan = rowSpan;
                }

                if (isHeader) {
                    entry.isHeader = true;
                }

                return Object.keys(entry).length > 0 ? entry : null;
            }));

        return meta.some(row => row.some(cell => cell !== null))
            ? meta
            : null;
    },


    getTableCellPadding(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];

        if (!firstCell) {
            return null;
        }

        return this.getPixelStyleValue(firstCell.style.padding);
    },


    getTableCellBorderWidth(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];

        if (!firstCell) {
            return null;
        }

        return this.getPixelStyleValue(firstCell.style.borderWidth);
    },


    getTableCellBorderColor(table) {

        const firstCell = table?.rows?.[0]?.cells?.[0];
        const color = firstCell?.style?.borderColor?.trim();

        return color || null;
    },


    getRunsFromElement(element) {

        const runs = [];

        element.childNodes.forEach(node => {
            runs.push(...this.flattenInlineNode(node, []));
        });

        return runs;
    },


    flattenInlineNode(node, activeMarks) {

        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;

            if (!text) {
                return [];
            }

            const run = { text };

            if (activeMarks.length > 0) {
                run.marks = [...activeMarks];
            }

            return [run];
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return [];
        }

        const element = node;
        const tag = element.tagName.toUpperCase();

        if (tag === "BR") {
            return [{ text: "\n" }];
        }

        const nextMarks = [...activeMarks];

        if (tag === "STRONG" || tag === "B") {
            this.addStringMark(nextMarks, "bold");
        }

        if (tag === "EM" || tag === "I") {
            this.addStringMark(nextMarks, "italic");
        }

        if (tag === "U" || tag === "INS") {
            this.addStringMark(nextMarks, "underline");
        }

        const fontWeight = element.style?.fontWeight?.trim().toLowerCase();
        const numericWeight = Number.parseInt(fontWeight || "", 10);

        if (fontWeight === "bold" || Number.isFinite(numericWeight) && numericWeight >= 600) {
            this.addStringMark(nextMarks, "bold");
        }

        const fontStyle = element.style?.fontStyle?.trim().toLowerCase();

        if (fontStyle === "italic" || fontStyle === "oblique") {
            this.addStringMark(nextMarks, "italic");
        }

        const textDecoration = `${element.style?.textDecoration || ""} ${element.style?.textDecorationLine || ""}`
            .trim()
            .toLowerCase();

        if (textDecoration.includes("underline")) {
            this.addStringMark(nextMarks, "underline");
        }

        if (tag === "A") {
            nextMarks.push({
                type: "link",
                href: element.getAttribute("href") || ""
            });
        }

        const runs = [];

        element.childNodes.forEach(child => {
            runs.push(...this.flattenInlineNode(child, nextMarks));
        });

        if (runs.length === 0) {
            return [{ text: "", marks: nextMarks }];
        }

        return runs;
    },


    addStringMark(marks, mark) {

        if (!marks || !mark) {
            return;
        }

        if (marks.some(item => typeof item === "string" && item === mark)) {
            return;
        }

        marks.push(mark);
    },


    nextBlockId() {

        this.blockIdSequence += 1;

        return `b${this.blockIdSequence}`;
    },
};
