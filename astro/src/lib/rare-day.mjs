// Rare Spawn's day: the seven questions everybody gets, the game kept on this device, and what a finished day pays. The page
// (scripts/rare-spawn.js) and the server (lib/rare.js) both go by it. The day flips together with the daily fights (extreme-diff-day.mjs).
import { nextStreak } from '../../../lib/extreme-pay.mjs';
import { DAILY, dailyPay } from '../../../lib/daily-run.mjs';
export { FINISH } from '../../../lib/daily-run.mjs';
export { FEWEST } from '../../../lib/extreme-pay.mjs';
import { dealer, newCode } from './again.mjs';
import { SIZE, kindOf } from './rare.mjs';
import { isDrive, newRules, stepOf } from './rare-scale.mjs';

/* ------------------------------------------------------------------ which questions */

// Keep the published prefix for old dates. Only the new calendar loops.
export function questionsOn(day, { first, days, repeatFrom = first }) {
    if (day < first) return null;
    const skip = repeatFrom - first;
    const index = day < repeatFrom ? day - first : skip + (day - repeatFrom) % (days.length - skip);
    return days[index].split(' ');
}
export const numberOf = (day, { first }) => day - first + 1;

// A round between the days (/rare-spawn/unlimited): for each place the question any day has there. The code of a round deals the same seven
// to a friend, so only the days that were there from the start take part.
const DEALT = 420;
export function roundOf(code, { days, first, repeatFrom, dealt = days, drives }) {
    if (isDrive(code)) dealt = drives || days.slice(repeatFrom - first);
    const next = dealer(code);
    const picked = [];
    for (let at = 0; at < SIZE; at += 1) {
        let id;
        do id = dealt[Math.floor(next() * Math.min(DEALT, dealt.length))].split(' ')[at]; while (picked.includes(id));
        picked.push(id);
    }
    return picked;
}
// A new one, without any of today's questions
export function newRound(day, plan, drive = false) {
    const own = questionsOn(day, plan) || [];
    let code;
    do code = (drive ? 'm' : '') + newCode(); while (roundOf(code, plan).some((id) => own.includes(id)));
    return code;
}

/* ------------------------------------------------------------------ what it pays */

// Something for finishing, the points as BattlePoints with a tenth of them as XP, and the same extra for days in a row as in the other
// daily games (docs/ECONOMY.md). The browser shows it, the server pays it.
export const payFor = (points, streak) => dailyPay(Math.min(SIZE * 100, points), streak, 'points');
export const newSave = () => ({ last: null, streak: 0, best: 0, shield: null, played: 0, total: 0, top: 0, rarest: null, days: [] });
// Adds finished games to a save, oldest first, and says what each one pays. The save is changed.
// games: [{ day, points, kinds: 'curelc-' (a letter for each answer), best: [name, points] }]
export function addDays(save, games) {
    const added = [];
    for (const { day, points, kinds, best } of [...games].sort((a, b) => a.day - b.day)) {
        if (save.last !== null && day <= save.last) continue;
        const { streak, shield, shielded } = nextStreak(save, day);
        Object.assign(save, { last: day, streak, shield, best: Math.max(save.best, streak), played: save.played + 1, total: save.total + points, top: Math.max(save.top, points) });
        if (best && best[1] > (save.rarest?.[1] || 0)) save.rarest = best;
        save.days = [...save.days, [day, points, kinds]];
        added.push({ day, points, streak, shielded, ...payFor(points, streak) });
    }
    return added;
}

/* ------------------------------------------------------------------ this device */

// One day's game: { typed: ["lion", null, …], picks: [{ name, looks, photo, points }], saved }, in the order of the questions. `typed` is what
// the server judges again, null where the time ran out. `saved`: an account already has it.
// Each language has questions and names of its own, so its games are kept beside the English ones: abs-rare-de-6.
let own = '';
export const playIn = (code) => { own = code === 'en' ? '' : `${code}-`; };
const saveKey = (day) => `abs-rare-${own}${day}`;
const here = new Map(); // storage can be blocked, so the last one also stays here until the page closes
const whole = (game) => Array.isArray(game?.typed) && Array.isArray(game.picks) && game.typed.length === game.picks.length && game.typed.length <= SIZE;
export function savedGame(day) {
    try {
        const game = JSON.parse(globalThis.localStorage.getItem(saveKey(day)));
        if (whole(game)) return { typed: game.typed, picks: game.picks, saved: Boolean(game.saved) };
    } catch { /* storage is blocked, or somebody else wrote there */ }
    return here.get(day) || { typed: [], picks: [], saved: false };
}
export function keepGame(day, { typed, picks, saved = false }) {
    here.set(day, { typed, picks, saved });
    try { globalThis.localStorage.setItem(saveKey(day), JSON.stringify({ typed, picks, saved })); } catch { /* storage is blocked */ }
}
// The most points a round without a limit ever got on this device. Says whether this one is a new best.
const bestKey = () => `abs-rare-${own}best`;
let best = 0;
export function keepBest(points) {
    try { best = Math.max(best, Number(globalThis.localStorage.getItem(bestKey())) || 0); } catch { /* storage is blocked */ }
    const before = best;
    best = Math.max(best, points);
    try { globalThis.localStorage.setItem(bestKey(), String(best)); } catch { /* storage is blocked */ }
    return { best, before };
}
export const finished = (game) => game.typed.length === SIZE;
export const counts = DAILY.rare.finished;
// A finished day on this device, with what addDays() needs of it, or null.
export function finishedOn(day) {
    const game = savedGame(day);
    if (!counts(game)) return null;
    const grade = newRules(day, null, own.slice(0, -1) || 'en') ? stepOf : kindOf;
    const good = game.picks.filter(Boolean);
    const best = good.reduce((top, pick) => (pick.points > top.points ? pick : top), { name: '', points: 0 });
    return { day, ...game, points: good.reduce((sum, pick) => sum + pick.points, 0), kinds: game.picks.map((pick) => (pick ? grade(pick.points).id[0] : '-')).join(''), best: [best.name, best.points] };
}
