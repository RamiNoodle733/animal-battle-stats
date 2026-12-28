// Re-read the device clock on every tick, including the first frame after a lock.
export function watchRound(node, end, paint, ready) {
    let visible = false, stopped = false, timer;
    function tick() {
        clearTimeout(timer);
        if (!visible || document.hidden || stopped) return;
        const now = Date.now();
        const seconds = Math.ceil((end - now) / 1000);
        if (seconds <= 0) {
            stop();
            ready();
            return;
        }
        paint([Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(value => String(value).padStart(2, '0')));
        timer = setTimeout(tick, 1000 - now % 1000);
    }
    const observer = new IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        tick();
    });
    function stop() {
        stopped = true;
        clearTimeout(timer);
        observer.disconnect();
        document.removeEventListener('visibilitychange', tick);
        window.removeEventListener('pageshow', tick);
    }
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    observer.observe(node);
    return stop;
}
