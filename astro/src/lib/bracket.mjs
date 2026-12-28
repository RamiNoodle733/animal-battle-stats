// The animal bracket (/animal-bracket): 16 animals, 15 fights, one champion. You say who wins every fight, then the fights happen. Pure
// rules only: scripts/animal-bracket.js draws them, lib/bracket.js pays for them on the server, test/animal-bracket.test.js checks every
// bracket of data/animal-brackets.json.
import { fmtSpeed, qualified } from './measurements.mjs';
import { fight, weight } from './extreme-diff.mjs';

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
export function play(engine, models, animals, arena, resolve) {
    const fights = [];
    for (let index = 0; index < FIGHTS; index += 1) {
        const pair = pairOf(animals, fights.map(({ winner }) => winner), index);
        const { end, hp, sentence } = resolve ? resolve(...pair) : fight(engine, models.get(pair[0]), models.get(pair[1]), arena);
        fights.push({ pair, winner: pair[end === 'loss' ? 1 : 0], hp, end, ...(sentence && { sentence }) });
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

/* ------------------------------------------------------------------ what to go by */

// What a question shows of its two animals (data/animals-lite.json): weight and size of both, and how fast they are when that is known of
// both. So there is something to think about before somebody answers.
const tidy = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 1 });
const OUNCE = 0.0283495; // in kg
// Bugs weigh too little for ounces, so small ones that stand next to each other are all in grams.
function heavy(kg, grams) {
    if (grams) return `${kg >= 0.001 ? tidy(kg * 1000) : Number((kg * 1000).toPrecision(1))} g`;
    return kg >= OUNCE ? weight(kg) : `${Number((kg / OUNCE).toPrecision(2))} oz`;
}
function big({ len = 0, ht = 0, labels }) {
    const cm = Math.max(len, ht);
    return `${cm >= 61 ? `${tidy(cm / 30.48)} ft` : `${tidy(cm / 2.54)} in`} ${len > ht ? labels?.length?.toLowerCase() || 'long' : 'tall'}`;
}
// `list`: the two of a question, or all 16 for the paper.
export function factsOf(list) {
    const fast = list.every(({ v }) => v > 0);
    const grams = list.some(({ w }) => w < OUNCE * 10) && list.every(({ w }) => w < 1);
    return list.map((animal) => ({ weight: heavy(animal.w, grams), size: big(animal), speed: fast ? qualified(fmtSpeed(animal.v), animal.labels?.speed).imperial : '' }));
}

// Why the winner of a fight won it, in one short sentence: the one or two things that counted most for it in js/battle-engine.js.
const BETTER = { attack: 'hits harder', defense: 'is tougher', agility: 'is quicker', stamina: 'lasts longer', intelligence: 'is smarter', special: 'has better special moves' };
export function whyOf(engine, models, { pair, winner }, arena) {
    const loser = pair.find((slug) => slug !== winner);
    const [mine, theirs] = [models.get(winner), models.get(loser)];
    const { size, factors, adjustments, arena: ground } = engine.compareGroups(mine, theirs, 1, 1, { arena });
    const special = adjustments.find(({ key, side }) => key === 'specialist' && side === 'left');
    if (special?.why) return special.why.replaceAll("'", '’');
    const times = mine.weight_kg / theirs.weight_kg;
    const reasons = [
        { points: size, words: times < 1.95 ? 'is heavier' : `is ${times < 2.5 ? 'twice' : `${times < 1000 ? Math.round(times) : 'over 1,000'} times`} as heavy` },
        { points: ground, words: arena === 'water' ? 'gets around better in the water' : 'gets around better on land' },
        ...factors.map(({ key, contribution }) => ({ points: contribution, words: BETTER[key] }))
    ].filter(({ points }) => points > 0).sort((a, b) => b.points - a.points);
    const [first, second] = reasons.filter(({ points }) => points >= reasons[0].points * 0.4).map(({ words }) => words);
    // "It’s tougher and heavier", "It’s quicker and hits harder"
    const more = second && ` and ${first.startsWith('is ') ? second.replace(/^is /, '') : second}`;
    return `It ${first}${more || ''}.`.replace('It is ', 'It’s ');
}

// How much room a name needs in a box of the bracket, in letters: its longest word, or more when it takes several lines.
export const roomFor = (name) => Math.max(name.length / 2.4, ...name.split(/[ -]/).map((word) => word.length)).toFixed(1);

/* ------------------------------------------------------------------ what it pays */

// The same for everybody who finishes one, whatever they answered: the first bracket of a day, and every bracket only once
// (docs/ECONOMY.md). A right answer never pays, because a prize for saying who will win is a betting game. This is a quiz.
export const PAY = Object.freeze({ coins: 400, xp: 100 });
export const newSave = () => ({ last: null, done: [] });
