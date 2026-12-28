import { guestLevel } from '../lib/guest-level.mjs';
import { began, FIRST, weekEnd, weekOf } from '../lib/week.mjs';

// Only somebody with a place of their own gets a line about this week. Everybody else had the first three with a button: one tap in 81 views.
export async function startWeekHome(visitor, waitingSaved, measure) {
    if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    const user = await visitor;
    if (window.ABS_UNSURE) return;
    if (user) {
        try { await waitingSaved; } catch { return; }
    }
    const mine = document.querySelector('[data-week-mine]');
    let current, timer, stop;
    async function refresh() {
        const now = Date.now();
        const week = weekOf(now);
        if (current === week) return;
        current = week;
        clearTimeout(timer);
        stop?.();
        mine.hidden = true;
        mine.replaceChildren();
        timer = setTimeout(refresh, (began(now) ? weekEnd(week) : FIRST) - now);
        const xp = user ? 0 : guestLevel(now).xp;
        if (!began(now) || !(user || xp)) return;
        // Keep the ranking and language modules off the initial page load.
        const view = await import('./week-home.js').catch(() => null);
        if (!view || current !== week) return;
        const place = await view.homePlace(user, xp);
        if (!place?.place || current !== week) return;
        mine.hidden = false;
        stop = view.showWeekLink(mine, place, Boolean(user), measure);
    }
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return refresh();
}
