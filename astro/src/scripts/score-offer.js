import { offerJoin } from './join.js';

// One invitation per game day, even across reloads. Replay never waits for a signup.
const shown = new Map();
export function offer(panel, game, day) {
    if (window.ABS_USER || window.ABS_UNSURE || shown.get(game) === day) return;
    const key = 'abs:offer:' + game;
    try { if (localStorage.getItem(key) === String(day)) return; } catch { /* page only */ }
    shown.set(game, day);
    try { localStorage.setItem(key, String(day)); } catch { /* page only */ }
    panel.hidden = false;
    offerJoin(panel, encodeURIComponent(location.pathname + location.search + location.hash));
}
