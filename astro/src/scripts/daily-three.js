// "2 of 3 done today" under the score of a daily game (components/DailyThree.astro): the games of the day that are still open are the next
// thing to play. A game calls drawThree() when its score comes up.
import { THREE, doneOn } from '../lib/daily-three.mjs';
import { canKeep, dayNumber, untilNext } from '../lib/extreme-diff-day.mjs';
import { visitor } from './site.js';

const box = document.querySelector('[data-three]');
const inside = THREE.includes(box?.dataset.three); // the game it stands under is one of the three
let elsewhere = { day: null, games: [] }; // what the account finished on another device
export function doneToday(day, user) {
    const { extreme, rare, mystery } = user?.economy || {};
    const games = { 'extreme-diff': extreme, 'rare-spawn': rare, 'mystery-fighter': mystery };
    const here = doneOn(day);
    return THREE.filter((game) => here.includes(game) || games[game]?.game?.day === day || (elsewhere.day === day && elsewhere.games.includes(game)));
}
export function drawThree() {
    if (!box) return;
    const now = Date.now();
    const day = dayNumber(now);
    const done = doneToday(day, window.ABS_USER);
    const all = done.length === THREE.length;
    box.hidden = inside && !done.includes(box.dataset.three) && canKeep(); // a browser that keeps nothing still shows the way on
    box.querySelector('[data-three-count]').textContent = all ? 'All 3 done today' : done.length ? `${done.length} of 3 done today` : inside ? 'Two more for today' : 'New every day';
    for (const link of box.querySelectorAll('[data-three-game]')) link.hidden = done.includes(link.dataset.threeGame);
    box.querySelector('[data-three-more]').hidden = !all || !inside;
    box.querySelector('[data-three-until]').textContent = all ? `The next three come in ${untilNext(now)}` : '';
}
if (box) {
    visitor.then((user) => {
        const { extreme, rare, mystery } = user?.economy || {};
        const games = Object.entries({ 'extreme-diff': extreme, 'rare-spawn': rare, 'mystery-fighter': mystery }).filter(([, state]) => state?.game).map(([game]) => game);
        elsewhere = { day: dayNumber(Date.now()), games };
        if (games.length) drawThree();
    }).catch(() => {});
    // Back from one of the others
    addEventListener('pageshow', (event) => { if (event.persisted) drawThree(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) drawThree(); });
}
