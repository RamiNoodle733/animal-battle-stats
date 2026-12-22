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

// { picks, startedAt, score }, or null when nothing is saved or storage is blocked.
export const saveKey = (day) => `abs-extreme-diff-${day}`;
export function savedGame(day) {
    try { return JSON.parse(globalThis.localStorage.getItem(saveKey(day))); } catch { return null; }
}
export const finished = (game) => (game?.picks?.length || 0) >= ROUNDS;
