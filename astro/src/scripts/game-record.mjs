import { readTon } from './one-ton-save.js';
import { readCalls } from '../lib/call-streak.mjs';
import plan from '../../../data/mystery-fighters.json' with { type: 'json' };
import { dayNumber } from '../lib/extreme-diff-day.mjs';
import { addGames, games, identity, makeRow, mergeRows, oldBests, valid } from '../../../lib/game-record.mjs';

const prefix = 'abs-record-';
const memory = new Map();
const today = () => dayNumber(Date.now());
function stored(key) {
    if (memory.has(key)) return memory.get(key);
    try { return JSON.parse(globalThis.localStorage.getItem(key)); } catch { return null; }
}
function read(key) {
    const value = stored(key);
    return key.startsWith(prefix) && value?.rows ? value.rows : value;
}
function write(game, rows, best = stored(prefix + game)?.best, owner = stored(prefix + game)?.owner) {
    const key = prefix + game;
    const latest = best ? { rows: rows.slice(-400), best, owner } : rows.slice(-400);
    try {
        globalThis.localStorage.setItem(key, JSON.stringify(latest));
        memory.delete(key);
    } catch { memory.set(key, latest); }
}
export function pending(game, owner) {
    const rows = read(prefix + game);
    return Array.isArray(rows) ? rows.filter(r => r?.game === game && (!r.owner || r.owner === owner) && r.answer && valid(r)) : [];
}
function keys() {
    try {
        const store = globalThis.localStorage;
        return Array.from({ length: store.length }, (_, i) => store.key(i)).filter(Boolean);
    } catch { return []; }
}

export function remember(answer, v, owner) {
    const row = { ...makeRow(answer, v), answer, owner };
    if (!valid(row)) return;
    const rows = read(prefix + row.game);
    write(row.game, mergeRows(Array.isArray(rows) ? rows : [], [row]));
    return row;
}

async function oldLists(list, loadAnimals) {
    if (!list.length) return true;
    const [animals, { listResult, bracketResult }, { encode }, { toModel }] = await Promise.all([
        loadAnimals(), import('../../../lib/game-replay.mjs'), import('../lib/bracket.mjs'), import('./fighter.js')
    ]);
    if (!animals.length) return false;
    const models = new Map(animals.map(a => [a.s, toModel(a)]));
    for (const { game, id, picks } of list) {
        const answer = { game, id, d: today(), picks: game === 'beat' ? picks : encode([...picks].map(Number)) };
        const value = game === 'beat' ? listResult(answer, models) : bracketResult(answer, models);
        if (value) remember(answer, value);
    }
    return true;
}

let migrated;
export function prepareGames(loadAnimals) {
    return migrated ||= migrate(loadAnimals);
}

async function migrate(loadAnimals) {
    const list = [];
    const missing = new Set(games.filter(game => read(prefix + game) === null));
    const d = today();
    const rare = keys().filter(k => /^abs-rare-(?:[a-z]{2}-)?best$/.test(k)).map(key => Number(read(key)) || 0);
    const best = oldBests({ rare: Math.max(0, ...rare), size: read('abs-wrong-size-best'), zoom: read('abs-zoom')?.best,
        common: read('abs-common-best'), mystery: read('abs-mystery-best')?.found });
    for (const key of keys().sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
        const match = /^abs-(mystery|rare|bracket)-(?:([a-z]{2})-)?(\d+)$/.exec(key);
        if (!match || !missing.has(match[1])) continue;
        const [, game, tongue, number] = match;
        const old = read(key);
        if (!old || old.saved) continue;
        const day = Number(number);
        if (game === 'bracket') {
            if (old.shown === 15 && !old.watch && typeof old.picks === 'string' && /^[01]{15}$/.test(old.picks)) list.push({ game, id: day, picks: old.picks });
        } else if (day <= d && game === 'mystery' && day >= plan.first && Array.isArray(old.tries)) {
            const { tries } = old;
            const hidden = plan.order[(day - plan.first) % plan.order.length];
            if (!tries.slice(0, -1).includes(hidden)) remember({ game, d: day, tries }, { tries, found: tries.at(-1) === hidden });
        } else if (day <= d && game === 'rare' && Array.isArray(old.typed) && old.typed.length === 7 &&
            Array.isArray(old.picks) && old.picks.length === 7 && old.picks.every((p, i) => Boolean(p) === Boolean(old.typed[i]))) {
            remember({ game, d: day, typed: old.typed, tongue }, { picks: rarePicks(old.picks) });
        }
    }
    if (missing.has('beat')) {
        const old = read('abs:beat');
        for (const [n, picks] of Object.entries(old?.picks || {})) {
            if (/^[0-4]{20}$/.test(picks) && !(Array.isArray(old.saved) && old.saved.includes(Number(n)))) {
                list.push({ game: 'beat', id: Number(n), picks });
            }
        }
    }
    if (missing.has('zoom')) {
        const old = read('abs-zoom');
        if (old?.code && old.got?.length === 5) remember({ game: 'zoom', d, code: old.code, got: old.got }, { got: old.got });
    }
    if (!await oldLists(list, loadAnimals).catch(() => false)) {
        missing.delete('beat');
        missing.delete('bracket');
    }
    // An empty array also means the old saves were already checked, even after a successful upload.
    for (const game of missing) write(game, read(prefix + game) || [], best[game]);
}
export const rarePicks = picks => picks.filter(Boolean).map(({ name, points, photo }) => [name, points, photo]);

function bestFor(owner) {
    const result = {};
    for (const game of games) {
        const value = stored(prefix + game);
        if (value?.best && (!value.owner || value.owner === owner)) result[game] = value.best;
    }
    return oldBests(result);
}
export function deviceGames() {
    const call = readCalls();
    const lifetime = { matchup_call: call?.calls, call_correct: call?.right };
    return addGames(games.flatMap(game => pending(game)), { best: bestFor(), economy: { ton: readTon().stats, call, lifetime } });
}

// On the Japanese pages, where a film brings a crowd, every request counts: an account's rounds go up together, every three minutes and when the
// page is left. What doesn't make it stays on this device and goes up with the next page (uploadRecords in site.js).
const EVERY = 3 * 60 * 1000;
// The last request of a page outlives it. Nobody is there for the answer.
const leaving = (action, { method, body }) => globalThis.fetch('/api/auth?action=' + action, {
    method, credentials: 'same-origin', keepalive: true, body: JSON.stringify(body),
    headers: {
        'Content-Type': 'application/json', 'X-Clock': String(new Date().getTimezoneOffset()), 'X-Zone': Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(globalThis.ABS_TOKEN && { Authorization: 'Bearer ' + globalThis.ABS_TOKEN })
    }
}).then(async (response) => ({ ok: response.ok, body: await response.json() }));
let waiting = 0, left = false;
export function syncLater(user, ask, loadAnimals) {
    const go = (how) => {
        if (!waiting) return;
        globalThis.clearTimeout(waiting);
        waiting = 0;
        send(user, how, loadAnimals);
    };
    waiting ||= globalThis.setTimeout(go, EVERY, ask);
    if (!left) globalThis.addEventListener('pagehide', () => go(leaving));
    left = true;
}
// (the pages of crowdPage in lib/beat-editions.mjs, written out because this runs on every page)
export const syncGames = (...all) => (/^\/(?:(?:ja|ar)\/|..\/could-you-beat-it)/.test(globalThis.location?.pathname) ? syncLater : send)(...all);

let sending = Promise.resolve();
function send(user, ask, loadAnimals) {
    sending = sending.then(async () => {
        await prepareGames(loadAnimals);
        const owner = user.id;
        const queue = games.flatMap(game => pending(game, owner));
        let best = bestFor(owner);
        for (const [game, n] of Object.entries(best)) write(game, read(prefix + game), n, owner);
        for (const game of new Set(queue.map(r => r.game))) {
            const rows = read(prefix + game);
            write(game, rows.map(row => row && !row.owner ? { ...row, owner } : row));
        }
        while (queue.length || Object.keys(best).length) {
            const batch = queue.splice(0, 60);
            const result = await ask('game-record', { method: 'POST', body: { rounds: batch.map(row => row.answer), best } });
            const data = result.body?.data;
            if (!result.ok || !Array.isArray(data?.kept) || !Array.isArray(data.refused)) return;
            for (const game of Object.keys(best)) write(game, read(prefix + game), null);
            best = {};
            const answered = new Set([...data.kept, ...data.refused].map(i => batch[i]).filter(Boolean).map(identity));
            for (const game of new Set(batch.map(r => r.game))) {
                const rows = read(prefix + game);
                if (Array.isArray(rows)) write(game, rows.filter(row => row && (row.owner !== owner || !answered.has(identity(row)))));
            }
        }
        return true;
    }).catch(() => false);
    return sending;
}
