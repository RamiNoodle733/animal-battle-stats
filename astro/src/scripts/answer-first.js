// The screen answers a finger first, and the work behind the tap comes one picture later. A slow phone needs up to half a second to
// start a fight or to sort 347 animals, and until then nothing would move under the finger (Google calls the wait INP, and puts
// pages where it stays under 0.2 seconds first).

// Once the next picture is on the screen.
export const afterPicture = (work) => requestAnimationFrame(() => setTimeout(work));

let finger = false;
document.addEventListener('pointerdown', (event) => { finger = event.pointerType === 'touch'; }, { capture: true, passive: true });
document.addEventListener('keydown', () => { finger = false; }, true);

// `heavy`: the buttons in `box` with a lot of work behind them. Under a finger they look pressed first. A mouse or a key sets them
// off right away: computers are quick enough. Not for buttons that share or copy, nor on an iPhone for one
// that leads to a text field: a browser shares and copies, and an iPhone opens its keyboard, only inside the tap itself.
export function answerFirst(box, heavy) {
    box.addEventListener('click', (event) => {
        const it = event.isTrusted && finger && event.target.closest(heavy);
        if (!it) return;
        event.stopPropagation();
        if (it.classList.contains('is-pressed')) return; // tapped twice: its work is on the way already
        it.classList.add('is-pressed');
        afterPicture(() => { it.classList.remove('is-pressed'); it.click(); });
    }, true);
}
