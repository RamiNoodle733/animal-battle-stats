// A device holds one result per day per game. Rare Spawn has a slot per language, but pays only once.
import plan from '../../../data/mystery-fighters.json' with { type: 'json' };
import { DAILY, dailyPay, emptyRun, games, pointsFor, settleDays, runState } from '../../../lib/daily-run.mjs';
import { KEPT_DAYS, payFor } from '../../../lib/extreme-pay.mjs';
import { ABROAD } from './counted.mjs';

function read(key) {
    try { return JSON.parse(globalThis.localStorage.getItem(key)); } catch { return null; }
}

export function deviceGames(today) {
    const results = [];
    let keys;
    try {
        const storage = globalThis.localStorage;
        if (!storage) return results;
        if (typeof storage.key === 'function') keys = new Set(Array.from({ length: storage.length }, (_, i) => storage.key(i)));
    } catch { return results; }
    for (let day = Math.max(0, today - KEPT_DAYS + 1); day <= today; day++) {
        for (const name of games) {
            const rule = DAILY[name];
            for (const tongue of name === 'rare' ? ['', ...ABROAD] : ['']) {
                const key = `abs-${rule.key}-${tongue ? tongue + '-' : ''}${day}`;
                if (keys && !keys.has(key)) continue;
                const game = read(key);
                if (!game || typeof game !== 'object') continue;
                if (name === 'mystery' && Array.isArray(game.tries)) {
                    game.found = game.tries.at(-1) === plan.order[(day - plan.first) % plan.order.length];
                }
                if (!rule.finished(game) || (name === 'rare' && (!Array.isArray(game.picks) || game.picks.length !== 7))) continue;
                results.push({ name, day, key, game, tongue, saved: Boolean(game.saved) });
                break;
            }
        }
    }
    return results;
}

// Keep already claimed games in the device record, but never offer their points to a second account.
export function deviceRun(today, results = deviceGames(today)) {
    const pending = results.filter(row => !row.saved);
    const days = pending.map(({ day, name, game }) => {
        let pay;
        if (name === 'extreme') pay = payFor(Number(game.score) || 0, 1);
        else {
            const points = name === 'mystery' ? pointsFor(game.tries.length, game.found)
                : game.picks.reduce((sum, pick) => sum + (Number(pick?.points) || 0), 0);
            pay = dailyPay(points, 1, name === 'mystery' ? 'found' : 'points');
        }
        return { name, day, streak: 1, ...pay };
    });
    const own = settleDays(emptyRun(), days, today);
    const run = pending.length === results.length ? own
        : settleDays(emptyRun(), results.map(({ day, name }) => ({ name, day, streak: 1, lines: [] })), today);
    return { ...runState(run, today), days };
}

// Use the page's actual results for its lines (including a game held only in memory).
export function preview(name, days, today) {
    const shown = new Set(days.map(row => row.day));
    const others = deviceGames(today).filter(row => !row.saved && !(row.name === name && shown.has(row.day)));
    const batch = days.map(entry => Object.assign(entry, { name }));
    for (const row of others) batch.push({ name: row.name, day: row.day, streak: 1, lines: [] });
    return runState(settleDays(emptyRun(), batch, today), today);
}

export async function importGames(user, today, ask) {
    const waiting = deviceGames(today).filter(({ name, day, saved }) => {
        const account = user.economy?.[name];
        return account && !saved && (account.last == null || (day > account.last && day >= today - 1));
    });
    // The existing panels also handle single-game saves, including a browser with storage blocked.
    if (!waiting.some(row => row.name !== 'extreme')) return;
    const body = {};
    for (const { name, day, game, tongue } of waiting) {
        (body[name] ||= []).push(DAILY[name].send({ ...game, day, tongue }));
    }
    const response = await ask('daily-games', { method: 'POST', body });
    const reward = response.ok && response.body.data;
    if (!reward?.economy) return;
    for (const { name, day, key, game } of waiting) {
        if (!reward.days?.some(row => row.name === name && row.day === day)) continue;
        try {
            const current = read(key);
            if (current && JSON.stringify(DAILY[name].send(current)) === JSON.stringify(DAILY[name].send(game))) {
                globalThis.localStorage.setItem(key, JSON.stringify({ ...current, saved: true }));
            }
        } catch { /* the account still has it */ }
    }
    return reward;
}
