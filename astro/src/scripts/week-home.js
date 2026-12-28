import { PRIZE } from '../lib/prize.mjs';
import { count } from '../lib/tongue.mjs';
import { began, weekOf } from '../lib/week.mjs';
import { behind, heading, passLine } from '../lib/week-standing.mjs';
import { playerName, weekPlace } from './player-link.js';

const cache = 'abs:week-home';

// A new score, a different account and a new week all invalidate the tab's last answer.
export async function homePlace(user, xp) {
    const now = Date.now();
    if (!began(now)) return null;
    const week = weekOf(now);
    const key = JSON.stringify([week, user?.id, user?.lifetimeXp, xp]);
    try {
        const saved = JSON.parse(sessionStorage.getItem(cache));
        if (saved?.key === key && now >= saved.at && now - saved.at < 60000) return saved.place;
    } catch { /* Storage is optional. */ }
    const request = new AbortController();
    const timer = setTimeout(() => request.abort(), 6000);
    try {
        const place = await weekPlace(xp, request.signal, true);
        if (place?.week.n !== week || weekOf(Date.now()) !== week) return null;
        try { sessionStorage.setItem(cache, JSON.stringify({ key, at: now, place })); } catch { /* optional */ }
        return place;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function weekLink(place, signedIn) {
    const link = document.createElement('a');
    link.href = '/community#players';
    if (place.place) {
        const line = document.createElement('span');
        line.append(heading(place.place, signedIn));
        const second = behind(place);
        if (place.next) line.append('. ', passLine(place.missing, ''), playerName(place.next.username, place.next));
        else if (second) line.append(`, ${count(place.xp - second.rankedXp)} XP ahead of `, playerName(second.username, second));
        line.append('.');
        link.append(line);
    } else if (place.rows.length) {
        link.className = 'leaders';
        const label = document.createElement('span');
        label.textContent = 'This week';
        const names = document.createElement('span');
        for (const row of place.rows.slice(0, 3)) {
            const pair = document.createElement('span');
            const art = PRIZE['medal-' + row.rank];
            if (art) pair.append(Object.assign(document.createElement('img'), {
                src: art.small, width: 24, height: 24, loading: 'lazy', alt: String(row.rank)
            }));
            const xp = document.createElement('strong');
            xp.textContent = `${count(row.rankedXp)} XP`;
            pair.append(playerName(row.username, row), ' ', xp);
            names.append(pair);
        }
        link.append(label, names);
    } else {
        link.textContent = 'New week, everybody is at 0. Nobody is first yet.';
    }
    return link;
}

export function showWeekLink(slot, place, signedIn, measure) {
    const link = weekLink(place, signedIn);
    slot.replaceChildren(link);
    link.addEventListener('click', () => measure('week_home_tap'));
    if (!place.place) {
        // The daily game can close in another tab. CSS follows the page's live daily-new flag.
        for (const play of [true, false]) {
            const button = document.createElement('a');
            button.className = 'btn btn-gold btn-sm ' + (play ? 'week-play' : 'week-all');
            button.href = play ? '/extreme-diff#play' : '/community#players';
            button.textContent = play ? 'Play today’s 7 fights' : 'See everybody';
            button.addEventListener('click', () => {
                measure('week_home_tap');
                if (play) measure('week_home_play');
            });
            slot.append(button);
        }
    }
    if (!window.IntersectionObserver) return;
    let visible = false;
    const stop = () => {
        observer.disconnect();
        document.removeEventListener('visibilitychange', seen);
    };
    const seen = () => {
        if (!visible || document.hidden) return;
        stop();
        measure('week_home_seen');
    };
    const observer = new IntersectionObserver(([entry]) => {
        visible = entry.intersectionRatio >= 0.5;
        seen();
    }, { threshold: 0.5 });
    document.addEventListener('visibilitychange', seen);
    observer.observe(slot);
    return stop;
}
