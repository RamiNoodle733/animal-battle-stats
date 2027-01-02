// The Extreme Diff strike, also used by the short One Ton fight.
export function lungeAt(body, way, gap, width) {
    body.animate([
        { transform: 'none', easing: 'ease-out' },
        { transform: `translateX(${-9 * way}%) rotate(${-5 * way}deg)`, offset: 0.3, easing: 'cubic-bezier(.7,0,1,.6)' },
        { transform: `translate(${(gap / 2 + width * 0.24) * way}px, -5%) rotate(${9 * way}deg)`, offset: 0.58, easing: 'ease-out' },
        { transform: 'none' }
    ], { duration: 560 });
}

// The coins and medals are a separate download, asked for when the last fight begins.
// A slow phone has that whole fight to get them. Whatever isn't here when a round ends is left out:
// the finished screen stands at once, and nothing celebrates late.
const LATE = 500;
let loading, prizes;
function load() {
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return loading ||= import('./round-end.js').then(module => prizes = module, () => { loading = null; });
}

export function preparePrizes(full = false) {
    load()?.then(module => module?.warmEnd(full));
}

export function prepareFriendEnd(practice) {
    load()?.then(module => { if (!practice) module?.warmMedals(); });
}

// The final score and medal are already in the page if the download missed the reveal.
export function friendEffect(root, score) {
    root.dataset.prize = 'done';
    return prizes?.friendEffect(root, score);
}

// Away from a game the first actual award starts the download.
export function burst(...args) {
    if (prizes) return void prizes.burst(...args);
    const asked = performance.now();
    load()?.then(module => { if (performance.now() - asked < LATE) module?.burst(...args); });
}

// Results, payment and standings are synchronous even if the last fight was skipped.
export function roundEnd(root, score, instant) {
    if (prizes && !instant) return prizes.roundEnd(root, score, instant);
    root.querySelector('[data-total]').textContent = score;
    root.dataset.prize = 'done';
    return { stop() {}, rows() {}, pay() {} };
}
