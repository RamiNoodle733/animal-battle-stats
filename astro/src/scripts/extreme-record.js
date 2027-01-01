import { addUp, makeRow, rowKey } from '../../../lib/extreme-record.mjs';
import { panicField } from '../../../lib/extreme-pay.mjs';
import { dayNumber, finished, keptRounds, savedGame } from '../lib/extreme-diff-day.mjs';

const KEY = 'abs-rounds';
const IMPORT = 'abs-rounds-import';
let memory;
// What this browser really keeps, so it is still here after the page has loaded again.
export function stored() {
    try {
        const rows = JSON.parse(globalThis.localStorage.getItem(KEY));
        if (Array.isArray(rows)) return rows.filter(row => row && Array.isArray(row.p) && Array.isArray(row.o) && Array.isArray(row.h));
    } catch { /* unavailable */ }
    return [];
}
const read = () => memory || stored();
function write(rows) {
    const latest = rows.slice(-600);
    try {
        globalThis.localStorage.setItem(KEY, JSON.stringify(latest));
        memory = null;
        return true;
    } catch { memory = latest; return false; }
}

export const deviceRecord = except => addUp(except ? read().filter(row => rowKey(row) !== except) : read());
export const deviceReview = key => {
    const rows = read();
    return key ? rows.find(row => rowKey(row) === key) : rows.at(-1);
};

export function remember(game, today) {
    if (game.sent || game.past || game.warm || game.themed || game.picks.length !== 7) return;
    const row = makeRow(game.practice ? today : game.day, game.practice ? game.day : null, game.picks, game.rounds, game.results, game.z);
    if (!row) return;
    if (game.animal) row.animal = game.animal;
    const rows = read();
    if (!rows.some(old => rowKey(old) === rowKey(row))) write([...rows, row]);
}

function idle() {
    return new Promise(resolve => {
        if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(resolve, { timeout: 2500 });
        else setTimeout(resolve, 100);
    });
}

// Snapshot the old queue before the pay request can clear it. It had no dates for extras.
function legacy(today) {
    try {
        const stored = globalThis.localStorage.getItem(IMPORT);
        if (stored === 'done') return null;
        if (stored) return JSON.parse(stored);
        const games = [];
        const game = savedGame(today);
        if (finished(game)) games.push({ d: today, r: null, p: game.picks, ...panicField(game.z) });
        for (const { round, picks, animal, z } of keptRounds().wait) games.push({ d: today, r: round, p: picks, animal, ...panicField(z) });
        globalThis.localStorage.setItem(IMPORT, JSON.stringify(games));
        return games;
    } catch { return null; }
}

export async function importOnce(loadAnimalIndex, today = dayNumber(Date.now())) {
    const games = legacy(today);
    if (!games) return [];
    await idle();
    try {
        const storage = globalThis.localStorage;
        const earlier = [];
        for (let i = 0; i < storage.length; i++) {
            const match = /^abs-extreme-diff-(\d+)$/.exec(storage.key(i));
            if (!match || Number(match[1]) >= today) continue;
            const d = Number(match[1]);
            const game = savedGame(d);
            if (finished(game)) earlier.push({ d, r: null, p: game.picks, ...panicField(game.z) });
        }
        games.unshift(...earlier.sort((a, b) => a.d - b.d).slice(-600));
        if (!games.length) { storage.setItem(IMPORT, 'done'); return []; }
    } catch { return []; }
    const [animals, { fightersOf, replayRow }] = await Promise.all([loadAnimalIndex(), import('../../../lib/extreme-replay.mjs')]);
    if (!animals.length) return [];
    const fighters = fightersOf(animals);
    const imported = games.map(game => replayRow(game, fighters)).filter(Boolean);
    const current = read();
    const byKey = new Map([...imported, ...current].map(row => [rowKey(row), row]));
    if (write([...byKey.values()])) {
        try { globalThis.localStorage.setItem(IMPORT, 'done'); } catch { /* retry on the next visit */ }
    }
    return imported;
}

let migration;
export function prepareRecord(loadAnimalIndex) {
    migration ||= importOnce(loadAnimalIndex).catch(() => []);
    return migration;
}

let sending = Promise.resolve();
export const recordSaved = () => sending;
export const pendingKeys = () => new Set(read().map(rowKey));
// The score link and the collection can ask for the same account at once.
let reading;
export function accountRecord(authApi, id) {
    if (reading && reading.id === id) return reading.request;
    const request = authApi('record').finally(() => { if (reading?.request === request) reading = null; });
    reading = { id, request };
    return request;
}
export function syncRecord(authApi, ready = pendingKeys()) {
    sending = sending.then(async () => {
        for (const row of await migration || []) ready.add(rowKey(row));
        const pending = read().filter(row => ready.has(rowKey(row)));
        while (pending.length) {
            const batch = pending.splice(0, 60);
            const rounds = batch.map(({ d, r, p, animal, z }) => ({ d, r, p, ...panicField(z), ...(animal && { animal }) }));
            const result = await authApi('record', { method: 'POST', body: { rounds } });
            const data = result.body?.data;
            if (!result.ok || !Array.isArray(data?.kept) || !Array.isArray(data.refused)) return;
            const answered = new Set([...data.kept, ...data.refused]);
            const remove = new Set(batch.map(rowKey).filter(key => answered.has(key)));
            if (remove.size) {
                write(read().filter(row => !remove.has(rowKey(row))));
                reading = null;
                globalThis.document?.dispatchEvent(new CustomEvent('abs:record', { detail: data.kept }));
            }
        }
    }).catch(() => { /* keep the rows for another visit */ });
    return sending;
}
