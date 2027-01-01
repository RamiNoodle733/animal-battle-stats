// One player's game, with no storage and no Discord in it. Every rule comes from the site: deal() picks the
// fights and the site's replay rules decide the score. Import those directly so the app doesn't package
// the site's account database, which lib/extreme.js only needs for extra rounds.
import engine from '../../js/battle-engine.js';
import pools from '../../data/extreme-diff-fighters.json';
import { fightersOf, resultsOf } from '../../lib/extreme-replay.mjs';
import { NOBODY, ROUNDS, SECONDS, answers, deal, fight, totalOf } from '../../astro/src/lib/extreme-diff.mjs';
import { dayNumber, dayStart, dateAt, startAt } from '../../lib/game-day.mjs';
import animals from '../.build/fighters.json';

export { ROUNDS, dayNumber, dayStart, totalOf };
// A pick may arrive this much after the clock ran out: slow phones, not extra thinking time.
export const LATE = 20;
// A game that started before midnight may still be finished this long after it.
const OVERTIME = 10 * 60000;

const fighters = fightersOf(animals);
const names = new Map(animals.map((animal) => [animal.s, animal.n]));
export const nameOf = (slug) => names.get(slug);

export const roundsOf = (day) => deal(day, pools);
export function replay(day, picks) {
    if (!Number.isSafeInteger(day) || day < 0) return null;
    const played = resultsOf(roundsOf(day), picks, fighters);
    return played && { day, picks: [...picks], score: totalOf(played), grades: played.map(row => row.grade) };
}

export function results(day, picks) {
    const rounds = roundsOf(day);
    return picks.map((slug, index) => {
        const { slug: them, arena } = rounds[index];
        const mine = fighters[arena].get(slug);
        const { end, hp, points, grade } = mine ? fight(engine, mine, fighters[arena].get(them), arena) : NOBODY;
        return { slug, end, hp, points, grade };
    });
}

// Whether this animal may enter the next fight. replay() has the last word, so a pick it would refuse
// at the end is refused right away.
export const allowed = (day, picks, slug) => replay(day, [...picks, slug, ...Array(ROUNDS - picks.length - 1).fill(null)]) !== null;

// The best seven answers of a day. The search takes a moment, so a day is only worked out once.
let best = {};
export function answersOf(day) {
    if (best.day !== day) best = { day, list: answers(engine, fighters, roundsOf(day)).map(({ slug, hp, grade }) => ({ slug, hp, grade })) };
    return best.list;
}

// How long a day can still be played: until local midnight, or a little past it for a game already going.
export const open = (day, now, started, offset = 0) => dateAt(now, offset) === day ||
    Boolean(started && now >= startAt(day + 1, offset) && now < startAt(day + 1, offset) + OVERTIME);

// Milliseconds left on a fight's clock, and whether it is too late even for a slow phone.
export const clock = (opened, now) => Math.max(0, SECONDS * 1000 - (now - opened));
export const expired = (opened, now) => now - opened > (SECONDS + LATE) * 1000;
