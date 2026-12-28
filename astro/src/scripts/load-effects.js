// One optional download. A stalled request must never start a late celebration.
let loading, prizes;
function load() {
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return loading ||= new Promise(resolve => {
        const timer = setTimeout(resolve, 500);
        import('./round-end.js').then(resolve, () => resolve()).finally(() => clearTimeout(timer));
    }).then(module => prizes = module);
}

export function preparePrizes(full = false) {
    load()?.then(module => module?.warmEnd(full));
}

// Away from a game the first actual award starts the download.
export function burst(...args) {
    if (prizes) prizes.burst(...args);
    else load()?.then(module => module?.burst(...args));
}

// Results, payment and standings are synchronous even if the last fight was skipped.
export function roundEnd(root, score, instant) {
    if (prizes && !instant) return prizes.roundEnd(root, score, instant);
    root.querySelector('[data-total]').textContent = score;
    root.dataset.prize = 'done';
    return { stop() {}, rows() {}, pay() {} };
}
