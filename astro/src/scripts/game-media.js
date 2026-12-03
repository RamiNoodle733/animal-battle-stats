// A game page's stage (GameMedia.astro): the row under it puts the trailer or a picture on the stage. A trailer
// that is playing stops when a picture takes its place.
import { stopTrailers } from './trailer.js';

for (const media of document.querySelectorAll('[data-game-media]')) {
    const slot = media.querySelector('[data-trailer-slot]');
    const shot = media.querySelector('[data-gm-shot]');
    media.addEventListener('click', (event) => {
        const thumb = event.target.closest('.gm-thumb');
        if (!thumb || thumb.getAttribute('aria-pressed') === 'true') return;
        media.querySelectorAll('.gm-thumb').forEach((node) => node.setAttribute('aria-pressed', String(node === thumb)));
        if (thumb.dataset.kind === 'trailer') {
            shot.hidden = true;
            slot.hidden = false;
            return;
        }
        stopTrailers(media);
        if (thumb.dataset.srcset) {
            shot.srcset = thumb.dataset.srcset;
            shot.sizes = media.dataset.sizes || '100vw';
        } else shot.removeAttribute('srcset');
        shot.src = thumb.dataset.src;
        shot.alt = thumb.dataset.alt || '';
        slot.hidden = true;
        shot.hidden = false;
    });
}
