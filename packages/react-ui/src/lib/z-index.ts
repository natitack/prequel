/** The overlay z-index ladder, bottom to top: popover, dialog, toast, tooltip, listbox. */
// Order is the contract: a toast clears a dialog but yields to tooltips and listboxes.
// Z_LISTBOX clears consumer chrome, which may reach as high as Z_TOOLTIP.

export const Z_DIALOG = 50;
export const Z_POPOVER = 40;
export const Z_TOAST = 55;
export const Z_TOOLTIP = 60;
export const Z_LISTBOX = 70;
