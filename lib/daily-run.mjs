// The server calls these on replayed games. A device can only preview the result.
import { FEWEST, PAID_DAYS, STREAK, endedStreak, nextStreak, panicField, reallyPlayed, streakNow } from './extreme-pay.mjs';
import codes from '../data/game-day-codes.json' with { type: 'json' };

export const cardGames = Object.keys(codes);

export const TRIES = 8;
export const pointsFor = (tries, found) => (found ? (TRIES + 1 - tries) * 100 : 0);
export const FINISH = Object.freeze({ coins: 100, xp: 60 });

export function dailyPay(points, streak, key) {
    const extra = Math.min(STREAK.days, Math.max(0, streak - 1));
    const lines = [{ key: 'finish', ...FINISH }];
    if (points) lines.push({ key, coins: points, xp: Math.round(points / 10) });
    if (extra) lines.push({ key: 'streak', coins: extra * STREAK.coins, xp: extra * STREAK.xp });
    const sum = field => lines.reduce((total, line) => total + line[field], 0);
    return { coins: sum('coins'), xp: sum('xp'), lines };
}

export function tonPay({ n, picks }) {
    return picks.length < 3 ? { coins: 0, xp: 0 } : { coins: 100 + 20 * n, xp: 60 + 2 * n };
}

export const DAILY = Object.freeze({
    ...Object.fromEntries(cardGames.map(key => [key, {
        action: key + '_day', key,
        finished: ({ picks }) => Array.isArray(picks) && picks.length === 7 && picks.filter(Boolean).length >= FEWEST,
        send: ({ day, picks }) => ({ day, picks })
    }])),
    extreme: {
        action: 'extreme_diff', key: 'extreme-diff',
        finished: ({ picks, grades }) => Array.isArray(picks) && picks.length === 7 &&
            (grades ? Array.isArray(grades) && reallyPlayed(grades) : picks.filter(Boolean).length >= FEWEST),
        send: ({ day, picks, z }) => ({ day, picks, ...panicField(z) })
    },
    ton: {
        action: 'ton', key: 'one-ton',
        finished: ({ finished, picks }) => finished === true && Array.isArray(picks) && picks.length >= 3,
        send: ({ day, picks, stopped }) => ({ day, picks, stopped: Boolean(stopped) })
    },
    mystery: {
        action: 'mystery_fighter', key: 'mystery',
        // Finding it ends the game immediately, even on the first try.
        finished: ({ tries, found }) => Array.isArray(tries) && tries.length > 0 && tries.length <= TRIES &&
            (found === true || tries.length === TRIES),
        send: ({ day, tries }) => ({ day, tries })
    },
    rare: {
        action: 'rare_spawn', key: 'rare',
        // The server has already replaced rejected answers with null.
        finished: ({ typed }) => Array.isArray(typed) && typed.length === 7 && typed.filter(Boolean).length >= FEWEST,
        send: ({ day, typed, tongue }) => ({ day, typed, ...(tongue && { tongue }) })
    }
});
export const games = Object.keys(DAILY);
export const emptyRun = () => ({ last: null, days: 0, best: 0, shield: null });
const count = n => Number.isSafeInteger(Number(n)) && n > 0 ? Number(n) : 0;
const asSave = run => ({ ...run, streak: run.days });
export function runState(run, today) {
    const save = asSave(run);
    return { ...streakNow(save, today), best: run.best, ended: endedStreak(save, today), counted: run.last === today };
}

export function history(eco, today) {
    const days = new Set();
    for (const name of games) {
        const rows = eco[name]?.days;
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
            if (Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] >= 0 && row[0] <= today) days.add(row[0]);
        }
    }
    return [...days].sort((a, b) => a - b);
}

function advance(run, day) {
    if (run.last !== null && day <= run.last) return;
    const { streak, shield } = nextStreak(asSave(run), day);
    Object.assign(run, { last: day, days: streak, best: Math.max(run.best, streak), shield });
}

// Merge a legacy counter without spending an unused shield. Some accounts have a counter but no history.
function include(run, save, today) {
    if (!save) return;
    const days = count(save.streak);
    run.best = Math.max(run.best, count(save.best), days);
    if (!days || !Number.isSafeInteger(save.last) || save.last > today) return;
    const shield = Number.isSafeInteger(save.shield) && save.shield <= today ? save.shield : null;
    const old = { days, last: save.last, shield };
    const a = streakNow(asSave(run), today).streak;
    const b = streakNow(asSave(old), today).streak;
    const available = a && b ? [shield, run.shield] : [];
    if (b > a || (b === a && (run.last === null || old.last > run.last))) Object.assign(run, old);
    if (available.length) run.shield = available.includes(null) ? null : Math.min(...available);
}

// Only old accounts inherit a gift run. Once run exists the gift ladder can never add a day.
export function restoreRun(eco, today, gift) {
    const run = emptyRun();
    const prior = eco.run;
    if (prior && Number.isSafeInteger(prior.days) && prior.days >= 0 &&
        (prior.days ? Number.isSafeInteger(prior.last) && prior.last <= today : prior.last === null)) {
        include(run, { ...prior, streak: prior.days }, today);
        if (!prior.days && Number.isSafeInteger(prior.shield)) run.shield = prior.shield;
        return run;
    }
    const dates = history(eco, today);
    for (const day of dates) advance(run, day);
    // An older counter might end yesterday even though another game has already counted today.
    // One Ton keeps best wins separately from its best daily streak.
    const saves = games.map(name => name === 'ton' && eco.ton ? { ...eco.ton, best: eco.ton.bestStreak } : eco[name]);
    for (const save of [...saves, gift]) {
        if (!save) continue;
        const candidate = emptyRun();
        include(candidate, save, today);
        if (candidate.days) for (const day of dates) advance(candidate, day);
        include(run, asSave(candidate), today);
    }
    run.best = Math.max(run.best, count(prior?.best), count(eco.login?.best));
    return run;
}

// Apply the same bonus to every game of a date, while the original game saves advance independently.
// A late upload may fill a gap, so replay the union too. Never turn a historical day into a second payout.
export function settleDays(run, entries, today, previous = []) {
    const byDay = new Map();
    for (const entry of entries) {
        if (!byDay.has(entry.day)) byDay.set(entry.day, []);
        byDay.get(entry.day).push(entry);
    }
    const merged = emptyRun();
    const legacy = new Map();
    const backfill = run.last !== null && entries.some(row => row.day < run.last);
    const dates = [...new Set([...(backfill ? previous : []), ...byDay.keys()])].sort((a, b) => a - b);
    for (const day of dates) {
        advance(merged, day);
        const batch = byDay.get(day) || [];
        for (const entry of batch) {
            const save = legacy.get(entry.name) || emptyRun();
            advance(save, day);
            legacy.set(entry.name, save);
            entry.streak = Math.max(entry.streak, save.days);
        }
        const current = run.last === null || day >= run.last;
        const fresh = run.last !== day;
        if (current) advance(run, day);
        const at = current ? run : merged;
        if (current && backfill) include(at, asSave(merged), day);
        at.days = Math.max(at.days, ...batch.map(entry => entry.streak));
        at.best = Math.max(at.best, at.days, merged.best);
        for (const entry of batch) {
            entry.streak = at.days;
            entry.shielded = fresh && at.shield === day;
            const lines = day > today - PAID_DAYS ? entry.lines.filter(line => line.key !== 'streak') : [];
            const extra = Math.min(STREAK.days, at.days - 1);
            if (extra && lines.length) lines.push({ key: 'streak', coins: extra * STREAK.coins, xp: extra * STREAK.xp });
            const sum = key => lines.reduce((total, line) => total + line[key], 0);
            Object.assign(entry, { lines, coins: sum('coins'), xp: sum('xp') });
        }
    }
    run.best = Math.max(run.best, merged.best);
    return run;
}
