// Which day's Extreme Diff it is, and the game saved on this device. Kept apart from the rules
// (extreme-diff.mjs) so every page can show whether today's is played without loading them.
import { EXTRA, FEWEST, KEPT_DAYS, PAID_DAYS, endedStreak, nextStreak, payFor, streakNow } from '../../../lib/extreme-pay.mjs';

export const ROUNDS = 7;
import { DAY } from '../../../lib/game-day.mjs';
export { dayNumber, dayStart } from '../../../lib/game-day.mjs';

// "7h 12m" until the next seven fights.
export function untilNext(now) {
    const minutes = Math.max(1, Math.ceil((DAY - (((now % DAY) + DAY) % DAY)) / 60000));
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

// { picks, startedAt, score, saved }, or null when nothing good is kept or storage is blocked. `saved`: an
// account already has it.
export const saveKey = (day) => `abs-extreme-diff-${day}`;
export function savedGame(day) {
    try {
        const game = JSON.parse(globalThis.localStorage.getItem(saveKey(day)));
        return Array.isArray(game?.picks) ? game : null;
    } catch { return null; }
}
export const finished = (game) => (game?.picks?.length || 0) >= ROUNDS;
// Has this device seen the game? A warm-up leaves an empty one for its day.
export const knowsIt = (today) => Array.from({ length: Math.min(KEPT_DAYS, today + 1) }, (_, back) => savedGame(today - back)).some(Boolean);
// Fewer animals sent in than this is not a game (lib/extreme-pay.mjs).
const counts = (game) => finished(game) && game.picks.filter(Boolean).length >= FEWEST;

// Finished games on this device that an account doesn't have yet, as the server wants them. An account's
// first save takes everything kept here. After that only today's and yesterday's still count.
// last: the last day the account has, or null.
export function unsaved(last, today) {
    const games = [];
    for (let day = Math.max(0, last === null ? today - 59 : Math.max(last + 1, today - 1)); day <= today; day += 1) {
        const game = savedGame(day);
        if (counts(game) && !game.saved) games.push({ day, picks: game.picks });
    }
    return games;
}
// Extra rounds: the best one on this device, and the finished ones that no account has yet, as the server wants them. An
// account is paid for EXTRA.most of them a day, so no more than that wait here.
const ROUNDS_KEY = 'abs-extreme-rounds';
let inHand = null; // what a browser that keeps nothing has until the page closes
export function canKeep() {
    try { return Boolean(globalThis.localStorage); } catch { return false; }
}
export function keptRounds() {
    let kept = inHand;
    if (!kept) try { kept = JSON.parse(globalThis.localStorage.getItem(ROUNDS_KEY)); } catch { /* storage is blocked */ }
    return { ...(Array.isArray(kept?.starts?.starts) && { starts: kept.starts }), top: Number(kept?.top) || 0, wait: Array.isArray(kept?.wait) ? kept.wait.slice(0, EXTRA.most) : [] };
}
export function keepStarts(starts) {
    writeRounds({ ...keptRounds(), starts });
}
function writeRounds(kept) {
    kept = { ...keptRounds(), ...kept };
    inHand = null;
    try { globalThis.localStorage.setItem(ROUNDS_KEY, JSON.stringify(kept)); } catch { inHand = kept; }
}
// The ones an account is still paid for today (extremeState in lib/economy.js).
export const roundsFor = (account) => keptRounds().wait.slice(0, account.extra?.left || 0);
// `pays`: false once an account has had all of today's.
export function keepRound({ round, picks, score, start }, pays = true) {
    const { top, wait } = keptRounds();
    const counted = pays && picks.filter(Boolean).length >= FEWEST && !wait.some((one) => one.round === round);
    writeRounds({ top: Math.max(top, score), wait: counted ? [...wait, { round, picks, ...(start && { start }) }].slice(0, EXTRA.most) : wait });
}
export function dropRounds(sent) {
    const { top, wait } = keptRounds();
    writeRounds({ top, wait: wait.filter(({ round }) => !sent.some((one) => one.round === round)) });
}
// Today's game is finished here, counts, and is on nobody's account yet.
export const waits = (today) => unsaved(null, today).some(({ day }) => day === today);
// Without an account: the streak in this browser, and the BattlePoints an account would be paid for it.
export function onThisDevice(today) {
    let save = {};
    let own = {}; // without the games an account already has: that's what a new account starts with
    const rounds = keptRounds().wait.length;
    const pay = { coins: rounds * EXTRA.coins, xp: rounds * EXTRA.xp };
    for (let day = Math.max(0, today - KEPT_DAYS + 1); day <= today; day += 1) {
        const game = savedGame(day);
        if (!counts(game)) continue;
        save = { ...nextStreak(save, day), last: day };
        if (game.saved) continue;
        own = { ...nextStreak(own, day), last: day };
        if (day <= today - PAID_DAYS) continue;
        const paid = payFor(Number(game.score) || 0, own.streak);
        pay.coins += paid.coins;
        pay.xp += paid.xp;
    }
    return { ...streakNow(save, today), ended: endedStreak(save, today), ...pay, played: save.last === today };
}
export function markSaved(games) {
    for (const { day } of games) {
        try { globalThis.localStorage.setItem(saveKey(day), JSON.stringify({ ...savedGame(day), saved: true })); } catch { /* storage is blocked */ }
    }
}
