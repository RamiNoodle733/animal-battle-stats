import { makeRow, rowKey } from '../../../lib/extreme-record.mjs';

// The finished rounds on this device. The game's page brings this along itself: a round that is over stays yours
// even when no other file of the page arrives anymore.
const KEY = 'abs-rounds';
let memory;
// What this browser really keeps, so it is still here after the page has loaded again.
export function stored() {
    try {
        const rows = JSON.parse(globalThis.localStorage.getItem(KEY));
        if (Array.isArray(rows)) return rows.filter(row => row && Array.isArray(row.p) && Array.isArray(row.o) && Array.isArray(row.h));
    } catch { /* unavailable */ }
    return [];
}
export const read = () => memory || stored();
export function write(rows) {
    const latest = rows.slice(-600);
    try {
        globalThis.localStorage.setItem(KEY, JSON.stringify(latest));
        memory = null;
        return true;
    } catch { memory = latest; return false; }
}

export function remember(game, today) {
    if (game.sent || game.past || game.warm || game.themed || game.picks.length !== 7) return;
    const row = makeRow(game.practice ? today : game.day, game.practice ? game.day : null, game.picks, game.rounds, game.results, game.z);
    if (!row) return;
    if (game.animal) row.animal = game.animal;
    const rows = read();
    if (!rows.some(old => rowKey(old) === rowKey(row))) write([...rows, row]);
}
