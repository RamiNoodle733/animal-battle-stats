// No site analytics or account scripts here. A mark must stick before we can count a device.
export function zooCounter(slug, day) {
    const ours = 'abs-zoo-us';
    let excluded = false;
    function mark() {
        if (location.hash !== '#us') return;
        excluded = true;
        try { localStorage.setItem(ours, '1'); } catch { /* still excluded for this visit */ }
        history.replaceState(null, '', location.pathname + location.search);
    }
    mark();
    window.addEventListener('hashchange', mark);
    if (navigator.webdriver || !/(^|\.)animalbattlestats\.com$/.test(location.hostname)) return () => {};

    function count(step, date = day()) {
        mark();
        if (excluded) return;
        const name = `zoo_${step}_${slug.replaceAll('-', '_')}`;
        const key = 'abs-' + name;
        const value = step === 'open' || step === 'guess' ? 'ever' : String(date);
        try {
            if (localStorage.getItem(ours) || localStorage.getItem(key) === value) return;
            localStorage.setItem(key, value);
            navigator.sendBeacon('/api/tally', name);
        } catch { /* private browsing, quota or no counter */ }
    }

    let timer;
    const events = ['pointerdown', 'touchstart', 'keydown', 'scroll'];
    function open() {
        if (document.visibilityState !== 'visible') return;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', visible);
        for (const event of events) window.removeEventListener(event, open);
        count('open');
    }
    function visible() {
        clearTimeout(timer);
        if (document.visibilityState === 'visible') timer = setTimeout(open, 5000);
    }
    for (const event of events) window.addEventListener(event, open, { passive: true });
    document.addEventListener('visibilitychange', visible);
    visible();
    return count;
}
