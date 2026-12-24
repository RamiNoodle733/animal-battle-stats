// The animal bracket (/animal-bracket): 16 animals, 15 fights, one champion. You say who wins every fight, then the fights happen. Pure
// rules only: scripts/animal-bracket.js draws them, lib/bracket.js pays for them on the server, test/animal-bracket.test.js checks every
// bracket of data/animal-brackets.json.
import { fight } from './extreme-diff.mjs';

// The fights are numbered from the top: 0 to 7 are the first round, 8 to 11 the quarterfinals, 12 and 13 the semifinals, 14 is the final.
export const FIGHTS = 15;
export const ROUNDS = Object.freeze([
    { name: 'Round 1', from: 0, to: 8, points: 1 },
    { name: 'Quarterfinals', from: 8, to: 12, points: 2 },
    { name: 'Semifinals', from: 12, to: 14, points: 4 },
    { name: 'Final', from: 14, to: 15, points: 8 }
]);
export const roundOf = (index) => ROUNDS.findIndex(({ to }) => index < to);
export const MOST = ROUNDS.reduce((sum, { from, to, points }) => sum + (to - from) * points, 0);
// Which two fights send their winners here. The first round takes its animals straight from the bracket.
export const before = (index) => [(index - 8) * 2, (index - 8) * 2 + 1];
// The fight a winner goes on to.
export const after = (index) => (index < FIGHTS - 1 ? 8 + (index >> 1) : null);

// Who stands in a fight, given who has won so far. Someone who isn't known yet is undefined.
export const pairOf = (animals, winners, index) => (index < 8 ? [animals[index * 2], animals[index * 2 + 1]] : before(index).map((from) => winners[from]));

// picks: 15 times 0 (the upper one wins), 1 (the lower one) or null (not said yet).
export function winnersOf(animals, picks) {
    const winners = [];
    for (let index = 0; index < FIGHTS; index += 1) winners[index] = picks[index] === null || picks[index] === undefined ? undefined : pairOf(animals, winners, index)[picks[index]];
    return winners;
}
// A new answer. Whoever it throws out also leaves the rounds after it.
export function pick(animals, picks, index, side) {
    const next = [...picks];
    const old = winnersOf(animals, picks)[index];
    next[index] = side;
    if (old && winnersOf(animals, next)[index] !== old) {
        for (let up = after(index); up !== null; up = after(up)) {
            if (winnersOf(animals, picks)[up] !== old) break;
            next[up] = null;
        }
    }
    return next;
}

// How it really goes: [{ pair, winner, hp, end }] for all 15. models: slug to fighter. The brackets are chosen so that no two of their animals
// end in a draw. Should a number ever change into one, the upper animal goes on.
export function play(engine, models, animals, arena) {
    const fights = [];
    for (let index = 0; index < FIGHTS; index += 1) {
        const pair = pairOf(animals, fights.map(({ winner }) => winner), index);
        const { end, hp } = fight(engine, models.get(pair[0]), models.get(pair[1]), arena);
        fights.push({ pair, winner: pair[end === 'loss' ? 1 : 0], hp, end });
    }
    return fights;
}

// Which of the 15 winners were right, how many, and the points the way a class counts them on paper.
export function score(mine, fights) {
    const right = fights.map(({ winner }, index) => mine[index] === winner);
    return { right, count: right.filter(Boolean).length, points: right.reduce((sum, yes, index) => sum + (yes ? ROUNDS[roundOf(index)].points : 0), 0) };
}

/* ------------------------------------------------------------------ links */

// All 15 answers in four letters and digits, for a friend: #7-2f0a.
export const encode = (picks) => picks.reduce((sum, side, index) => sum + (side ? 2 ** index : 0), 0).toString(16).padStart(4, '0');
export function decode(code) {
    if (!/^[0-7][0-9a-f]{3}$/.test(code || '')) return null;
    const bits = parseInt(code, 16);
    return Array.from({ length: FIGHTS }, (_, index) => (bits >> index) & 1);
}
// "#7" or "#7-2f0a": { id, friend }. id is null when there is no such bracket.
export function readLink(hash, count) {
    const [, number, code] = /^#(\d{1,3})(?:-([0-9a-f]{4}))?$/i.exec(hash || '') || [];
    const id = Number(number);
    return id >= 1 && id <= count ? { id, friend: decode(code?.toLowerCase()) } : { id: null, friend: null };
}

/* ------------------------------------------------------------------ what it pays */

// The first bracket of a day pays, and every bracket only once (docs/ECONOMY.md): something for finishing, and 20 BattlePoints for each of
// the 32 points, with a tenth of them as XP. The browser shows it, the server works out the points and pays.
export const FINISH = Object.freeze({ coins: 100, xp: 60 });
export function payFor(points) {
    const lines = [{ key: 'finish', ...FINISH }];
    if (points) lines.push({ key: 'right', coins: points * 20, xp: points * 2 });
    const sum = (key) => lines.reduce((total, line) => total + line[key], 0);
    return { coins: sum('coins'), xp: sum('xp'), lines };
}
export const newSave = () => ({ last: null, played: 0, best: 0, done: [] });
