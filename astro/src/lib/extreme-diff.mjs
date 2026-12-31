// Extreme Diff: name an animal that wins the fight, but only just. Seven fights a day, the same for
// everyone, changing at midnight, your time. Pure rules only: scripts/extreme-diff.js draws them and
// test/extreme-diff.test.js checks every opponent.
import { ROUNDS } from './extreme-diff-day.mjs';
import starters from '../../../data/first-fights.json' with { type: 'json' };

export { ROUNDS, dayNumber, dayStart, untilNext } from './extreme-diff-day.mjs';
export const SECONDS = 30;
export const MAX_SCORE = 700;
// Only canonical guest scores can become text in the game or on a shared card.
export const guestScore = value => /^(0|[1-9]\d{0,2})$/.test(value) && Number(value) <= MAX_SCORE ? Number(value) : null;
export const guestDay = (value, today) => /^[1-9]\d{0,4}$/.test(value) && Number(value) <= today + 1 ? Number(value) : null;

// The same words always give the same numbers (mulberry32), on every phone.
export function random(words) {
    let seed = 2166136261;
    for (const char of words) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function shuffled(list, words) {
    const next = random(words);
    const cards = [...list];
    for (let i = cards.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
}

// Goes round the whole pool before anyone comes back. Every lap mixes each quarter of the pool again,
// so an opponent stays away for at least three quarters of a lap and returns in new company. One that
// already fights today gives its place to the opponent half a lap ahead.
function take(pool, count, day, name, chosen = []) {
    const order = shuffled(pool, name);
    const quarter = Math.ceil(pool.length / 4);
    const upNext = (turn) => {
        const lap = Math.floor(turn / pool.length);
        const place = turn % pool.length;
        const from = place - (place % quarter);
        return shuffled(order.slice(from, from + quarter), `${name}:${lap}:${from}`)[place - from];
    };
    const picked = [];
    for (let turn = day * count; picked.length < count; turn += 1) {
        let ahead = turn;
        while (chosen.includes(upNext(ahead)) || picked.includes(upNext(ahead))) ahead += (pool.length >> 1) + 1;
        picked.push(upNext(ahead));
    }
    return picked;
}

// Five fights on land and two in the water. The pools are listed weakest first, so each day
// builds up to its biggest animal. Changing a pool or the shuffle's name changes every day's fights.
const FIRST = 16; // January 7, 2027. Earlier lineups are already in print.
const order = shuffled(starters, 'first-fights');
const laps = new WeakMap();

// The deck was arranged against the other six for 57 full laps. If a future lap
// clashes, take the next available card and give the displaced one a later turn.
function firstLap(start, pools) {
    const blocked = order.map((_, i) => new Set(shuffle(start + i, pools, 'contender')
        .slice(1).flatMap(({ slug }) => bothNames(slug))));
    const deck = [...order];
    for (let i = 0; i < deck.length; i++) {
        if (!blocked[i].has(deck[i])) continue;
        let j = (i + 1) % deck.length;
        while (blocked[i].has(deck[j]) || blocked[j].has(deck[i])) j = (j + 1) % deck.length;
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return { start, deck };
}
export function deal(day, pools) {
    const fights = shuffle(day, pools, 'contender');
    if (day < FIRST) return fights;
    const slot = (day - FIRST) % order.length;
    const start = day - slot;
    if (laps.get(pools)?.start !== start) laps.set(pools, firstLap(start, pools));
    fights[0].slug = laps.get(pools).deck[slot];
    return fights;
}
// Extra rounds after the day's seven, from their own shuffle. Each one has a number below this.
export const EXTRAS = 100000;
export function guestExtra(value, land) {
    const match = /^(0|[1-9]\d{0,4})(?:-([a-z0-9-]+))?$/.exec(value);
    if (!match || Number(match[1]) >= EXTRAS || (match[2] && !land.includes(match[2]))) return null;
    return { seed: Number(match[1]), animal: match[2] };
}
export function dealExtra(round, pools, animal) {
    const fights = shuffle(round, pools, 'practice');
    if (animal) {
        const index = fights.findIndex(foe => foe.slug === animal);
        fights.splice(Math.max(0, index), 1);
        fights.unshift({ slug: animal, arena: 'land' });
    }
    return fights;
}

// Listed twice, with the same numbers, so whoever barely beats one barely beats the other too.
const TWINS = [['anaconda', 'green-anaconda'], ['python', 'reticulated-python']];
export const bothNames = (slug) => TWINS.find((pair) => pair.includes(slug)) || [slug];
// Today's and tomorrow's opponents, so nobody sees an answer to a day they haven't played yet.
export const secretOn = (today, pools) => new Set([today, today + 1].flatMap((day) => deal(day, pools)).flatMap(({ slug }) => bothNames(slug)));

export const validFirst = (day, pools, slug) => starters.includes(slug) && !secretOn(day, pools).has(slug);

const firstKey = 'abs:first-fights';
// A clue can look through the unseen cards without spending one. An empty deck
// means the regular shuffle gets the next turn.
export function unseenFirst() {
    try {
        const saved = JSON.parse(globalThis.localStorage.getItem(firstKey));
        if (Array.isArray(saved) && saved.every(s => starters.includes(s))) return [...new Set(saved)];
    } catch { /* first visit, or storage unavailable */ }
    return null;
}

// Hold any protected cards until they can be shown. If only those are left,
// play from the next shuffle until the date changes.
export function firstExtra(day, pools, preferred) {
    const secret = secretOn(day, pools);
    if (starters.includes(preferred) && !secret.has(preferred)) {
        const left = (unseenFirst() || starters).filter(s => s !== preferred);
        try { globalThis.localStorage.setItem(firstKey, JSON.stringify(left)); } catch { /* play it anyway */ }
        return preferred;
    }
    const fresh = () => shuffled(starters, String(Math.random()));
    try {
        const left = unseenFirst() || [];
        let i = left.findIndex(s => !secret.has(s));
        if (i < 0) {
            left.push(...fresh().filter(s => !left.includes(s)));
            i = left.findIndex(s => !secret.has(s));
        }
        const [slug] = left.splice(i, 1);
        globalThis.localStorage.setItem(firstKey, JSON.stringify(left));
        return slug;
    } catch { return fresh().find(s => !secret.has(s)); }
}

// One fight that doesn't count, against the animal somebody is here for: /extreme-diff#komodo-dragon. It ends with the
// answers, so never one of those opponents. `arena`: for an animal the daily game never deals (arenaOf in barely.mjs).
export function warmUp(slug, today, pools, arena = ['land', 'water'].find((place) => pools[place].includes(slug))) {
    return arena && !secretOn(today, pools).has(slug) ? { slug, arena } : null;
}
function shuffle(day, { land, water }, set) {
    const order = (pool, slugs) => slugs.sort((x, y) => pool.indexOf(x) - pool.indexOf(y));
    const sea = order(water, take(water, 2, day, `${set}-water`));
    const dry = order(land, take(land, ROUNDS - 2, day, `${set}-land`, sea));
    return [dry[0], dry[1], sea[0], dry[2], dry[3], sea[1], dry[4]]
        .map((slug, index) => ({ slug, arena: index === 2 || index === 5 ? 'water' : 'land' }));
}

// The ladder powerscalers use, read off the winner's health bar.
export const LADDER = Object.freeze([
    { grade: 'extreme', label: 'Extreme diff', most: 15 },
    { grade: 'high', label: 'High diff', most: 35 },
    { grade: 'mid', label: 'Mid diff', most: 70 },
    { grade: 'low', label: 'Low diff', most: 90 },
    { grade: 'no', label: 'No diff', most: 100 }
]);
export const LABELS = Object.freeze({
    ...Object.fromEntries(LADDER.map(({ grade, label }) => [grade, label])),
    draw: 'Double KO', loss: 'Cooked', none: 'AFK'
});
export const gradeFor = (hp) => LADDER.find((step) => hp <= step.most).grade;

// The battle model's win chance as a health bar: a 51% favourite walks away on 1 HP, 60% on 27,
// 75% on 65 and 99% on 99.
export const healthLeft = (percent) => Math.max(1, Math.min(99, Math.round(100 - 100 * (Math.max(0, 99 - percent) / 48) ** 1.5)));

// Points are the health your animal lost and lived through. Winning on 1 HP is a perfect 100.
export const pointsFor = (hp) => (hp === 1 ? 100 : 100 - hp);

// `gr` holds two digits: how well the animal fights on land, then in water (3 at home, 2 capable,
// 1 poor, 0 not at all). Only 2 and 3 may enter, so no whale wins on sand. Flyers rate 2 at sea
// because they stay above it, so an underwater fight takes them only when water is their home.
const FLYERS = new Set(['vampire-bat', 'flying-fox']);
export function canFight(animal, arena) {
    const ground = animal.gr ?? 31;
    if (arena === 'land') return ground >= 20;
    const flies = animal.g === 'birds' || animal.g === 'bugs' || FLYERS.has(animal.s);
    return ground % 10 >= (flies ? 3 : 2);
}

// One animal against the round's opponent, by the site's own battle model. `hp` is the health the
// winner has left, whoever that is.
export function fight(engine, animal, opponent, arena) {
    const { probability } = engine.compareGroups(animal, opponent, 1, 1, { arena });
    const outcome = engine.outcome(probability);
    const end = outcome === 'left' ? 'win' : outcome === 'draw' ? 'draw' : 'loss';
    const percent = Math.round(probability * 100);
    const hp = end === 'draw' ? 0 : healthLeft(end === 'win' ? percent : 100 - percent);
    return { percent, probability, end, hp, points: end === 'win' ? pointsFor(hp) : 0, grade: end === 'win' ? gradeFor(hp) : end };
}

export const NOBODY = Object.freeze({ percent: 0, probability: 0, end: 'none', hp: 100, points: 0, grade: 'none' });

// Both health bars after each clash. The closer the fight, the more clashes, and a tight one leaves
// both sides hanging on before the last hit.
export function blows({ end, hp }, words) {
    const roll = random(words);
    const near = (value, spread) => Math.round(value + (roll() - 0.5) * spread);
    const lost = 100 - hp;
    const [winner, loser] = end === 'draw' ? [[near(76, 12), near(42, 12), near(9, 6), 0], [near(76, 12), near(42, 12), near(9, 6), 0]]
        : hp <= 15 ? [[near(74, 12), near(40, 12), hp, hp], [near(80, 12), near(46, 12), near(13, 6), 0]]
            : hp <= 35 ? [[near(100 - lost * 0.4, 8), near(100 - lost * 0.75, 8), hp], [near(62, 12), near(27, 12), 0]]
                : hp <= 70 ? [[near(100 - lost * 0.55, 8), hp], [near(46, 14), 0]]
                    : [[hp], [0]];
    return winner.map((value, index) => (end === 'loss' ? { you: loser[index], them: value } : { you: value, them: loser[index] }));
}

// People may name any animal. These we never name ourselves: no pigs in what we put on a screen.
export const NEVER_OURS = Object.freeze(['wild-boar', 'warthog', 'giant-forest-hog']);
// The narrowest wins still open, closest first: `used` animals have already fought today.
// `models` maps each slug to its fighter, holding only the animals allowed in this arena.
export function closest(engine, models, opponent, arena, used = [], count = 3) {
    const wins = [];
    for (const [slug, model] of models) {
        if (slug === opponent || used.includes(slug) || NEVER_OURS.includes(slug)) continue;
        const result = fight(engine, model, models.get(opponent), arena);
        if (result.end === 'win') wins.push({ slug, ...result });
    }
    return wins.sort((x, y) => x.probability - y.probability).slice(0, count);
}
// Would one of those three win with even less health? Then nobody we name may be called the closest.
export const leftOut = (engine, models, opponent, arena, hp) => NEVER_OURS.some((slug) => {
    if (slug === opponent || !models.has(slug)) return false;
    const result = fight(engine, models.get(slug), models.get(opponent), arena);
    return result.end === 'win' && result.hp < hp;
});

// The best seven answers of a day, for yesterday's answers and the daily post: the winners with the
// least health left between them, no animal twice.
export function answers(engine, models, rounds) {
    const options = rounds.map(({ slug, arena }) => closest(engine, models[arena], slug, arena, [], rounds.length));
    let best = null;
    const search = (picks, health) => {
        if (best && health >= best.health) return;
        if (picks.length === rounds.length) { best = { picks, health }; return; }
        for (const option of options[picks.length]) {
            if (!picks.some((pick) => pick.slug === option.slug)) search([...picks, option], health + option.hp);
        }
    };
    search([], 0);
    return rounds.map(({ slug, arena }, index) => ({ opponent: slug, arena, ...best.picks[index] }));
}

// Days in a row with a finished game. Today only counts once it is finished, and never breaks the run.
export function streak(today, finishedOn) {
    let day = finishedOn(today) ? today : today - 1;
    let count = 0;
    while (count < 60 && finishedOn(day)) { count += 1; day -= 1; }
    return count;
}

export const totalOf = (results) => results.reduce((sum, result) => sum + result.points, 0);

// What a finished game earns you: first how you played, then how much you scored.
export const rankFor = (results) => rankOf(totalOf(results), results.map((result) => result.grade));
export function rankOf(score, grades) {
    const count = (...wanted) => grades.filter((grade) => wanted.includes(grade)).length;
    if (count('none') >= 4) return { key: 'gone', title: 'Left the chat' };
    if (count('loss', 'draw') >= 4) return { key: 'cooked', title: 'Got everyone cooked' };
    if (count('no', 'low') >= 4) return { key: 'bully', title: 'Professional bully' };
    if (score >= 620) return { key: 'menace', title: '1 HP menace' };
    if (score >= 520) return { key: 'scaler', title: 'Certified powerscaler' };
    if (score >= 420) return { key: 'cooking', title: 'Actually cooking' };
    if (score >= 300) return { key: 'mid', title: 'Mid diff merchant' };
    return { key: 'prep', title: 'Needs prep time' };
}

const SQUARES = { extreme: '🟨', high: '🟩', mid: '🟦', low: '🟪', no: '⬜', draw: '🟥', loss: '💀', none: '⏰' };
export const squares = (results) => results.map((result) => SQUARES[result.grade]).join('');

export function weight(kg) {
    const pounds = kg * 2.20462;
    if (pounds >= 10) return `${Math.round(pounds).toLocaleString('en-US')} lb`;
    if (pounds >= 1) return `${pounds.toFixed(1)} lb`;
    const ounces = pounds * 16;
    return ounces >= 1 ? `${Math.round(ounces)} oz` : 'Under an ounce';
}

// Who the question is about: "a Jackal", or "Buck, a Red Deer".
export const whom = ({ say } = {}, { n: name }) => say || `a${/^(?!eu)[aeiou]/i.test(name) ? 'n' : ''} ${name}`;
