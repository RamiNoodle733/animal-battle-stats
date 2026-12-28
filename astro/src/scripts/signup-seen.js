// Count visible time across tab changes. A first interaction qualifies immediately,
// even if the guest check hasn't finished. Recheck the clock when a timer wakes.
export function watchSignup(seen) {
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true, passive: true };
    let remaining = 1500;
    let start = null;
    let timer;
    function finish() {
        clearTimeout(timer);
        listeners.abort();
        seen();
    }
    function update() {
        clearTimeout(timer);
        const now = performance.now();
        if (start !== null) remaining -= now - start;
        start = document.hidden ? null : now;
        if (remaining <= 0) return finish();
        if (start !== null) timer = setTimeout(update, Math.ceil(remaining));
    }
    document.addEventListener('visibilitychange', update, options);
    for (const type of ['pointerdown', 'touchstart', 'scroll', 'keydown', 'input']) {
        document.addEventListener(type, () => { if (!document.hidden) finish(); }, options);
    }
    update();
}
