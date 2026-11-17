export const contextMenuMethods = {
    hideAllBlockContextMenus() {

        this.hideCellContextMenu();
        this.hideImageContextMenu();
        this.hideCodeContextMenu();
        this.hideQuoteContextMenu();
    },


    positionAllBlockContextOverlays() {

        this.positionCellMenuTrigger();
        this.positionCellContextMenu();
        this.positionVisibleSubmenus(this.cellMenuPanel);
        this.positionImageMenuTrigger();
        this.positionImageContextMenu();
        this.positionVisibleSubmenus(this.imageMenuPanel);
        this.positionCodeMenuTrigger();
        this.positionCodeContextMenu();
        this.positionVisibleSubmenus(this.codeMenuPanel);
        this.positionQuoteMenuTrigger();
        this.positionQuoteContextMenu();
        this.positionVisibleSubmenus(this.quoteMenuPanel);
        this.positionTextBlockResizeTrigger();
    },


    positionContextMenuFromTrigger(menuElement, triggerElement, maxViewportBottomOffset = 220) {

        if (!menuElement || !triggerElement) {
            return;
        }

        const triggerRect = triggerElement.getBoundingClientRect();
        const menuWidth = Math.max(180, Math.round(menuElement.offsetWidth || 220));
        const margin = 8;

        let left = triggerRect.right + 6;
        let top = triggerRect.top;

        if (left + menuWidth > window.innerWidth - margin) {
            left = triggerRect.left - menuWidth - 6;
        }

        if (left < margin) {
            left = margin;
        }

        if (top > window.innerHeight - maxViewportBottomOffset) {
            top = Math.max(margin, window.innerHeight - maxViewportBottomOffset);
        }

        menuElement.style.left = `${Math.round(left)}px`;
        menuElement.style.top = `${Math.round(top)}px`;
    },


    hideSubmenus(menu) {

        menu?.querySelectorAll(".cell-context-submenu").forEach(panel => {
            panel.hidden = true;
            panel.removeAttribute("data-anchor-action");
        });
    },


    positionVisibleSubmenus(menu) {

        menu?.querySelectorAll(".cell-context-submenu:not([hidden])").forEach(panel => {
            const anchor = Array.from(menu.querySelectorAll("button.has-submenu"))
                .find(button => button.dataset.action === panel.dataset.anchorAction);
            this.positionCellSubmenu(panel, anchor);
        });
    },
};
