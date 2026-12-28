import { guestLevel } from '../lib/guest-level.mjs';
import { began, FIRST, weekEnd, weekOf } from '../lib/week.mjs';

export async function startWeekHome(visitor, waitingSaved, measure) {
    if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    const user = await visitor;
    if (window.ABS_UNSURE) return;
    if (user) {
        try { await waitingSaved; } catch { return; }
    }
    const mine = document.querySelector('[data-week-mine]');
    const strip = document.querySelector('[data-week-strip]');
    // The page comes with a plain link to the table. It stays wherever there is nothing better to say.
    const usual = [...strip.children];
    let current, timer, stop;
    function refresh() {
        const now = Date.now();
        const week = weekOf(now);
        if (current === week) return;
        current = week;
        clearTimeout(timer);
        stop?.();
        mine.replaceChildren();
        strip.replaceChildren(...usual);
        timer = setTimeout(refresh, (began(now) ? weekEnd(week) : FIRST) - now);
        if (!began(now)) return;
        const xp = user ? 0 : guestLevel(now).xp;
        async function show() {
            // Keep the ranking and language modules off the initial page load.
            const view = await import('./week-home.js').catch(() => null);
            if (!view || current !== week) return;
            const place = await view.homePlace(user, xp);
            if (!place || current !== week) return;
            const slot = place.place ? mine : strip;
            slot.hidden = false;
            stop = view.showWeekLink(slot, place, Boolean(user), measure);
        }
        if (user || xp) return show();
        if (!window.IntersectionObserver) return;
        const near = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) return;
            near.disconnect();
            return show();
        }, { rootMargin: '160px 0px' });
        stop = () => near.disconnect();
        near.observe(strip);
    }
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return refresh();
}
