export const blockMethods = {
    insertBlockByType(blockType, options) {

        const primaryNode = options?.primaryNode || null;

        if (!primaryNode) {
            return;
        }

        const nodes = [primaryNode];

        if (options?.trailingNode) {
            nodes.push(options.trailingNode);
        }

        this.insertBlockNodesAfterCurrentBlock(nodes);

        if (typeof options?.activate === "function") {
            options.activate();
        }

        if (options?.focusNode) {
            this.focusNode(options.focusNode);
        }

        this.rootElement.dataset.lastInsertedBlockType = blockType || "unknown";
    },


    insertBlockNodesAfterCurrentBlock(nodes) {

        if (!this.editorElement || !nodes || nodes.length === 0) {
            return;
        }

        this.restoreSelection();

        const selection = window.getSelection();
        const anchorNode = selection && selection.rangeCount > 0 && this.isInsideEditor(selection.anchorNode)
            ? selection.anchorNode
            : (this.savedRange && this.isInsideEditor(this.savedRange.startContainer)
                ? this.savedRange.startContainer
                : null);

        const anchorBlock = this.getEditorRootBlock(anchorNode);
        const fragment = document.createDocumentFragment();

        nodes.forEach(node => {
            if (node) {
                fragment.appendChild(node);
            }
        });

        if (anchorBlock && anchorBlock.parentNode === this.editorElement) {
            this.editorElement.insertBefore(fragment, anchorBlock.nextSibling);
            return;
        }

        this.editorElement.appendChild(fragment);
    },


    getEditorRootBlock(node) {

        if (!node || !this.editorElement) {
            return null;
        }

        let current = node.nodeType === Node.ELEMENT_NODE
            ? node
            : node.parentElement;

        while (current && current !== this.editorElement) {
            if (current.parentNode === this.editorElement) {
                return current;
            }

            current = current.parentNode;
        }

        return null;
    },
};
