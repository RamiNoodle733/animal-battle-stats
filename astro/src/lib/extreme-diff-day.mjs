// Which day's Extreme Diff it is, and the game saved on this device. Kept apart from the rules
// (extreme-diff.mjs) so every page can show whether today's is played without loading them.
export const ROUNDS = 7;
const DAY = 86400000;
const FIRST = Date.UTC(2026, 11, 22);

export const dayNumber = (now) => Math.floor((now - FIRST) / DAY);
export const dayStart = (day) => FIRST + day * DAY;

// "7h 12m" until the next seven fights.
export function untilNext(now) {
    const minutes = Math.max(1, Math.ceil((DAY - (((now % DAY) + DAY) % DAY)) / 60000));
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

// { picks, startedAt, score, saved }, or null when nothing is kept or storage is blocked. `saved`: an
// account already has it.
export const saveKey = (day) => `abs-extreme-diff-${day}`;
export function savedGame(day) {
    try { return JSON.parse(globalThis.localStorage.getItem(saveKey(day))); } catch { return null; }
}
export const finished = (game) => (game?.picks?.length || 0) >= ROUNDS;

// Finished games on this device that an account doesn't have yet, as the server wants them. An account's
// first save takes everything kept here. After that only today's and yesterday's still count.
// last: the last day the account has, or null. Fewer than four animals sent in is not a game (lib/extreme-pay.mjs).
export function unsaved(last, today) {
    const games = [];
    for (let day = Math.max(0, last === null ? today - 59 : Math.max(last + 1, today - 1)); day <= today; day += 1) {
        const game = savedGame(day);
        if (finished(game) && !game.saved && game.picks.filter(Boolean).length >= 4) games.push({ day, picks: game.picks });
    }
    return games;
}
export function markSaved(games) {
    for (const { day } of games) {
        try { globalThis.localStorage.setItem(saveKey(day), JSON.stringify({ ...savedGame(day), saved: true })); } catch { /* storage is blocked */ }
    }
}
