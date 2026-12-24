// A window that opens over the page (a <dialog>): the list of animals in Versus and the search on every page.
// A phone opens it as a popover. A modal dialog restyles every element of the page behind it, once when it opens and once
// when it closes, and a slow phone needs 100 ms for that each time. Computers keep the modal, which holds the keyboard.
const popover = matchMedia('(pointer: coarse)').matches && 'popover' in HTMLElement.prototype;

export function overPage(dialog) {
    if (popover) {
        dialog.popover = 'auto';
        dialog.setAttribute('aria-modal', 'true');
    }
    const over = {
        get open() { return dialog.open || (popover && dialog.matches(':popover-open')); },
        show() { if (popover) dialog.showPopover(); else dialog.showModal(); },
        close() { if (popover) dialog.hidePopover(); else dialog.close(); }
    };
    // Beside the window. In a popover that spot belongs to the window too (dialog:popover-open::before in abs.css).
    dialog.addEventListener('click', (event) => { if (event.target === dialog) over.close(); });
    return over;
}
