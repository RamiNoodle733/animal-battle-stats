// Trailer slots (TrailerSlot.astro). Nothing loads from YouTube until the visitor presses play: the slot shows our
// own picture until then, and the player takes the same 16:9 box, so the page never moves.
const faces = new WeakMap();

function player(slot) {
    const { youtube, src, title } = slot.dataset;
    if (youtube) {
        const frame = document.createElement('iframe');
        // Privacy-enhanced YouTube, asked only now.
        frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtube)}?autoplay=1&rel=0&playsinline=1`;
        frame.title = title || 'Official trailer';
        frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        return frame;
    }
    const video = document.createElement('video');
    video.src = src;
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('aria-label', title || 'Official trailer');
    return video;
}

export function playTrailer(slot) {
    const face = slot?.querySelector('[data-trailer-play]');
    if (!face || (!slot.dataset.youtube && !slot.dataset.src)) return;
    const node = player(slot);
    node.className = 'ts-player';
    faces.set(slot, face);
    face.replaceWith(node);
    slot.classList.add('is-playing');
    if (window.gtag) window.gtag('event', 'trailer_play', { game: slot.dataset.game || '' });
}

// Stops every trailer playing inside `scope` (a tab or a picture switched away from it), back to its picture.
export function stopTrailers(scope = document) {
    scope.querySelectorAll('[data-trailer-slot].is-playing').forEach((slot) => {
        const face = faces.get(slot);
        const node = slot.querySelector('.ts-player');
        if (face && node) node.replaceWith(face);
        slot.classList.remove('is-playing');
    });
}

if (!document.documentElement.dataset.trailers) {
    document.documentElement.dataset.trailers = 'on';
    document.addEventListener('click', (event) => {
        const face = event.target.closest('[data-trailer-play]');
        if (face) playTrailer(face.closest('[data-trailer-slot]'));
    });
}
