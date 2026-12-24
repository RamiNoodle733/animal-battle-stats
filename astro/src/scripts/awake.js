// Keeps the screen on while `wanted()` says so. A phone that falls asleep between two rounds misses the next one, and a
// stream whose screen goes dark shows a game that stands still: a browser slows a page down that nobody can see.
export function keepAwake(wanted) {
    let lock = null;
    const check = async () => {
        if (!wanted()) { lock?.release(); lock = null; return; }
        if (document.hidden || lock || !navigator.wakeLock) return;
        try {
            lock = await navigator.wakeLock.request('screen');
            lock.addEventListener('release', () => { lock = null; });
        } catch { /* the battery is almost empty */ }
    };
    document.addEventListener('visibilitychange', check);
    return check;
}
