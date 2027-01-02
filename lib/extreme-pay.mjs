import { ACCOUNT } from './allowance.mjs';

// What a finished Extreme Diff pays, and the streak it builds. The browser uses this to show a guest what
// is waiting for them; the server (lib/rewards.js) uses it to pay. docs/ECONOMY.md has the reasons.
export const FINISH = Object.freeze({ coins: 200, xp: 100 });
// Your score is your BattlePoints. A tenth of it is XP.
export const XP_SHARE = 0.1;
// Added for each day in a row after the first, for up to `days` of them.
export const STREAK = Object.freeze({ coins: 20, xp: 5, days: 10 });
// An extra round after the day's seven: the same for every one that was really played, whatever it scored. The first
// `most` of a day pay.
export const EXTRA = Object.freeze({ coins: 50, xp: 40, most: ACCOUNT });
// One missed day is saved, at most once every this many days.
export const SHIELD_EVERY = 7;
// A new account is paid for games already played on the device, this many days back.
export const PAID_DAYS = 7;
// A device keeps this many days. An account keeps every day it ever finished.
export const KEPT_DAYS = 60;
// Fewer animals sent in than this and nobody really played.
export const FEWEST = 4;

// One bit per turn, only when PANIC! chose a fighter. Never coerce a string or wrap a bad mask.
export const panicField = z => Number.isInteger(z) && z > 0 && z <= 127 ? { z } : {};

// One letter for each fight, so years of results stay small.
const LETTERS = Object.freeze({ extreme: 'e', high: 'h', mid: 'm', low: 'l', no: 'n', draw: 'd', loss: 'x', none: 'a' });
const GRADES = Object.freeze(Object.fromEntries(Object.entries(LETTERS).map(([grade, letter]) => [letter, grade])));
export const packGrades = (grades) => grades.map((grade) => LETTERS[grade]).join('');
export const unpackGrades = (letters) => [...String(letters || '')].map((letter) => GRADES[letter]).filter(Boolean);
export const reallyPlayed = (grades) => grades.filter((grade) => grade !== 'none').length >= FEWEST;

export function payFor(score, streak) {
    const extra = Math.min(STREAK.days, Math.max(0, streak - 1));
    const lines = [
        { key: 'finish', ...FINISH },
        { key: 'score', coins: score, xp: Math.round(score * XP_SHARE) }
    ];
    if (extra) lines.push({ key: 'streak', coins: extra * STREAK.coins, xp: extra * STREAK.xp });
    const sum = (key) => lines.reduce((total, line) => total + line[key], 0);
    return { coins: sum('coins'), xp: sum('xp'), lines };
}

// The streak after finishing `day`. `shield` is the last day a missed one was saved.
export function nextStreak({ last = null, streak = 0, shield = null } = {}, day) {
    if (last !== null && streak > 0) {
        if (last === day - 1) return { streak: streak + 1, shield, shielded: false };
        if (last === day - 2 && (shield === null || day - shield >= SHIELD_EVERY)) return { streak: streak + 1, shield: day, shielded: true };
    }
    return { streak: 1, shield, shielded: false };
}

// The streak someone has on `today` before playing. `saving`: they missed a day and playing today keeps it.
export function streakNow(save, today) {
    if (!save?.streak || !Number.isInteger(save.last)) return { streak: 0, saving: false };
    if (save.last >= today - 1) return { streak: save.streak, saving: false };
    const next = nextStreak(save, today);
    return next.shielded ? { streak: save.streak, saving: true } : { streak: 0, saving: false };
}

// How long a streak was that has just been lost, for a week. After that nobody needs reminding.
export const endedStreak = (save, today) => (save?.streak > 1 && today - save.last <= 7 && !streakNow(save, today).streak ? save.streak : 0);

export const newSave = () => ({ last: null, streak: 0, best: 0, shield: null, played: 0, total: 0, top: 0, topDay: null, first: null, days: [], wins: {} });

// Extra rounds: the ones paid on `day`, how many there have been in all, and the best one.
export const newRounds = () => ({ day: null, rounds: [], played: 0, top: 0 });
export const roundsLeft = (save, today) => Math.max(0, EXTRA.most - (save?.day >= today ? save.rounds.length : 0));
// Adds extra rounds to a save, as many as still pay today, and says what that makes. The save is changed.
// rounds: [{ round, score, grades }]
export function addRounds(save, rounds, today, starts) {
    if (save.day > today) return { rounds: [], coins: 0, xp: 0 };
    if (save.day !== today) Object.assign(save, { day: today, rounds: [] });
    const paid = [];
    for (const { round, score, grades, picks, start } of rounds) {
        if (!roundsLeft(save, today)) break;
        // A page opened before the daily limit existed sends no start. It already promised the pay for its rounds, so they
        // are paid like before, `most` of a day.
        if (start !== undefined) {
            if (typeof start !== 'string' || !start.startsWith('extra-' + round + '-')) continue;
            if (starts?.day !== today || !starts.starts.slice(0, EXTRA.most).includes(start)) continue;
            if (starts.answers?.[start] && starts.answers[start] !== picks?.find(Boolean)) continue;
        }
        if (save.rounds.includes(round) || !reallyPlayed(grades)) continue;
        save.rounds.push(round);
        save.played += 1;
        save.top = Math.max(save.top, score);
        paid.push(round);
    }
    return { rounds: paid, coins: paid.length * EXTRA.coins, xp: paid.length * EXTRA.xp };
}

// Adds finished games to a save, oldest first, and says what each one pays. The save is changed.
// games: [{ day, score, grades: ['extreme', ...], picks: [slug or null] }]
export function addGames(save, games, today) {
    const added = [];
    for (const game of [...games].sort((a, b) => a.day - b.day)) {
        if (save.last !== null && game.day <= save.last) continue;
        if (!reallyPlayed(game.grades)) continue;
        const { streak, shield, shielded } = nextStreak(save, game.day);
        const pay = game.day > today - PAID_DAYS ? payFor(game.score, streak) : { coins: 0, xp: 0, lines: [] };
        save.last = game.day;
        save.streak = streak;
        save.shield = shield;
        save.best = Math.max(save.best, streak);
        save.first ??= game.day;
        save.played += 1;
        save.total += game.score;
        if (game.score > save.top || save.topDay === null) { save.top = game.score; save.topDay = game.day; }
        save.days = [...save.days, [game.day, game.score, packGrades(game.grades)]];
        for (const [index, slug] of game.picks.entries()) {
            if (slug && !['loss', 'draw', 'none'].includes(game.grades[index])) save.wins[slug] = (save.wins[slug] || 0) + 1;
        }
        added.push({ day: game.day, score: game.score, streak, shielded, ...pay });
    }
    return added;
}
