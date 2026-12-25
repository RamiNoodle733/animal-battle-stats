// The other half of the small script in the head of layouts/Base.astro, which keeps a tap from before the page's scripts are
// there. A button with data-early needs more than the scripts, like the list of animals: its page says when that has come.

// The tap that waits on a button in this part of the page, if there is one. It doesn't show any more.
export function takeEarly(box) {
    const button = box.querySelector('.is-waiting');
    button?.classList.remove('is-waiting');
    return button;
}

// The page can answer now, so the tap counts. Not if its button is gone or stands for another animal by now.
export function answerEarly(box) {
    const button = takeEarly(box);
    for (const each of box.querySelectorAll('[data-early]')) delete each.dataset.early;
    if (button?.getClientRects().length && button.tappedAs === (button.querySelector('b') || button.firstElementChild || button).textContent) button.click();
}
