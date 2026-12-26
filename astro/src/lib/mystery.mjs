// Mystery Fighter: an animal hides in the arena, and you send others at it until you know who it is. One a day, the same for
// everyone, changing together with the daily fights (extreme-diff-day.mjs). Pure rules only: scripts/mystery-fighter.js draws
// them, lib/mystery.js on the server pays by them and test/mystery-fighter.test.js checks every animal that can hide.
import { STREAK, nextStreak } from '../../../lib/extreme-pay.mjs';
import { canFight } from './extreme-diff.mjs';

export const TRIES = 8;
// After this many misses its black shape shows.
export const SHAPE_AFTER = 5;

/* ------------------------------------------------------------------ who hides */

// plan: data/mystery-fighters.json, { first, order }. A day that has been never changes, so new animals go to the end.
export const hiddenOn = (day, { first, order }) => (day < first ? null : order[(day - first) % order.length]);
export const numberOf = (day, { first }) => day - first + 1;
// Everyone who can stand on land hides there. An underwater day is for the ones who can't.
export const homeOf = (animal) => (canFight(animal, 'land') ? 'land' : 'water');

/* ------------------------------------------------------------------ what a fight tells */

// Every "Invertebrate" of ours is a squid, a crab or one of their relatives.
const KIND = { Marsupial: 'mammal', Insect: 'bug', Arachnid: 'bug', Arthropod: 'bug', Cephalopod: 'sea', Crustacean: 'sea', Cnidarian: 'sea', Invertebrate: 'sea' };
export const KINDS = Object.freeze({ mammal: 'Mammal', bird: 'Bird', reptile: 'Reptile', amphibian: 'Amphibian', fish: 'Fish', bug: 'Bug', sea: 'Sea creature' });
export const kindOf = ({ t }) => KIND[t] || t.toLowerCase();

// Two weights this close count as the same.
const CLOSE = 1.1;
export function weightOf(yours, hidden) {
    const times = hidden.w / yours.w;
    return times > CLOSE ? 'heavier' : times < 1 / CLOSE ? 'lighter' : 'same';
}

// The hidden animal next to yours. weight: is the hidden one 'heavier', 'lighter' or the 'same'. The rest is 'yes', 'no', or 'part':
// one home of several in common, or one of the two eats both animals and plants.
// about: data/animal-clues.json, { slug: { in: [places], eats: 'animals' | 'plants' | 'both' } }.
export function clues(yours, hidden, about) {
    const [a, b] = [about[yours.s], about[hidden.s]];
    const shared = a.in.filter((place) => b.in.includes(place)).length;
    return {
        weight: weightOf(yours, hidden),
        kind: kindOf(yours) === kindOf(hidden) ? 'yes' : 'no',
        in: !shared ? 'no' : shared === a.in.length && shared === b.in.length ? 'yes' : 'part',
        eats: a.eats === b.eats ? 'yes' : a.eats === 'both' || b.eats === 'both' ? 'part' : 'no'
    };
}

const FOOD = ['animals', 'plants', 'both'];
// Everything the fights so far have told, put together. tries: [{ animal, clues }].
// weight: { over, under, about } in kg. kind: { is, not }. in: { is, sure, some, not }: `is` is the whole answer, `sure` the places that
// are certain while there may be more, `some` places of which at least one is right. eats: { is, not }.
export function known(tries, about) {
    const weight = { over: null, under: null, about: null };
    const kind = { is: null, not: [] };
    const home = { is: null, sure: [], some: [], not: [] };
    const eats = { is: null, not: [] };
    const add = (list, item) => { if (!list.includes(item)) list.push(item); };
    for (const { animal, clues: told } of tries) {
        if (told.weight === 'same') weight.about = animal.w;
        else if (told.weight === 'heavier') weight.over = Math.max(weight.over ?? 0, animal.w);
        else weight.under = Math.min(weight.under ?? Infinity, animal.w);
        if (told.kind === 'yes') kind.is = kindOf(animal); else add(kind.not, kindOf(animal));
        const mine = about[animal.s];
        if (told.in === 'yes') home.is = [...mine.in];
        else if (told.in === 'no') for (const place of mine.in) add(home.not, place);
        else if (mine.in.length === 1) add(home.sure, mine.in[0]);
        if (told.eats === 'yes') eats.is = mine.eats;
        else {
            add(eats.not, mine.eats);
            if (told.eats === 'part' && mine.eats !== 'both') eats.is = 'both';
            else if (told.eats === 'no') eats.is = mine.eats === 'animals' ? 'plants' : 'animals';
        }
    }
    // Part of the home matched, and all but one of those places are ruled out by now.
    for (const { animal, clues: told } of tries) {
        if (told.in !== 'part') continue;
        const left = about[animal.s].in.filter((place) => !home.not.includes(place));
        if (left.length === 1) add(home.sure, left[0]);
        else if (!home.some.length || left.length < home.some.length) home.some = left;
    }
    if (!eats.is && eats.not.length === 2) eats.is = FOOD.find((food) => !eats.not.includes(food));
    return { weight, kind, in: home, eats };
}

/* ------------------------------------------------------------------ how it went */

// Found with the first animal is 800 points, with the eighth 100.
export const pointsFor = (tries, found) => (found ? (TRIES + 1 - tries) * 100 : 0);

// What a finished day pays, the way the daily fights do (lib/extreme-pay.mjs, docs/ECONOMY.md): something for finishing, the points as
// BattlePoints with a tenth of them as XP, and the same extra for days in a row. The browser shows it, the server pays it.
export const FINISH = Object.freeze({ coins: 100, xp: 60 });
export function payFor(points, streak) {
    const extra = Math.min(STREAK.days, Math.max(0, streak - 1));
    const lines = [{ key: 'finish', ...FINISH }];
    if (points) lines.push({ key: 'found', coins: points, xp: Math.round(points / 10) });
    if (extra) lines.push({ key: 'streak', coins: extra * STREAK.coins, xp: extra * STREAK.xp });
    const sum = (key) => lines.reduce((total, line) => total + line[key], 0);
    return { coins: sum('coins'), xp: sum('xp'), lines };
}
export const newSave = () => ({ last: null, streak: 0, best: 0, shield: null, played: 0, found: 0, days: [] });
// Adds finished games to a save, oldest first, and says what each one pays. The save is changed.
// games: [{ day, tries: [slug], found }]
export function addDays(save, games) {
    const added = [];
    for (const { day, tries, found } of [...games].sort((a, b) => a.day - b.day)) {
        if (save.last !== null && day <= save.last) continue;
        const { streak, shield, shielded } = nextStreak(save, day);
        const points = pointsFor(tries.length, found);
        Object.assign(save, { last: day, streak, shield, best: Math.max(save.best, streak), played: save.played + 1, found: save.found + (found ? 1 : 0) });
        // One number a day: the try that found it, or 0.
        save.days = [...save.days, [day, found ? tries.length : 0]];
        added.push({ day, points, streak, shielded, ...payFor(points, streak) });
    }
    return added;
}

const SIGNS = Object.freeze({ yes: '🟩', part: '🟨', no: '⬛', heavier: '🔼', lighter: '🔽', same: '🟩' });
// One line for each animal sent: did it win, then weight, kind, home, food.
export const signs = ({ end, clues: told }) => `${end === 'win' ? '💪' : end === 'draw' ? '🤝' : '💀'}${['weight', 'kind', 'in', 'eats'].map((name) => SIGNS[told[name]]).join('')}`;
export const FOUND = '🎯';

/* ------------------------------------------------------------------ this device */

// One day's game: { tries: [slug], saved }, oldest animal first. `saved`: an account already has it. Nothing is kept when storage is
// blocked, so the last one also stays here until the page closes.
const saveKey = (day) => `abs-mystery-${day}`;
const here = new Map();
export function savedGame(day) {
    try {
        const game = JSON.parse(globalThis.localStorage.getItem(saveKey(day)));
        if (Array.isArray(game?.tries)) return { tries: game.tries.slice(0, TRIES), saved: Boolean(game.saved) };
    } catch { /* storage is blocked, or somebody else wrote there */ }
    return here.get(day) || { tries: [], saved: false };
}
export function keepGame(day, tries, saved = false) {
    here.set(day, { tries, saved });
    try { globalThis.localStorage.setItem(saveKey(day), JSON.stringify({ tries, saved })); } catch { /* storage is blocked */ }
}
// A finished game as the server wants it, or null.
export function finishedOn(day, plan) {
    const { tries, saved } = savedGame(day);
    const found = tries.length > 0 && tries.at(-1) === hiddenOn(day, plan);
    return found || tries.length >= TRIES ? { day, tries, found, saved } : null;
}

/* ------------------------------------------------------------------ one for a friend */

// The animal's name goes into the link mixed up, so nobody reads it off the address. It isn't a secret, only a surprise.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz-';
const turn = (word, way) => [...word].map((letter, index) => {
    const at = LETTERS.indexOf(letter);
    return at < 0 ? '' : LETTERS[(at + way * (7 + index * 5) + LETTERS.length * 20) % LETTERS.length];
}).join('');
export const hide = (slug) => turn([...slug].reverse().join(''), 1);
export const unhide = (code) => [...turn(String(code || '').toLowerCase().replace(/[^a-z-]/g, '').slice(0, 40), -1)].reverse().join('');
