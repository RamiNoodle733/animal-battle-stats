// Barely: name an animal that wins the fight, but only just. Seven fights a day, the same for
// everyone, changing at midnight UTC. Pure rules only: scripts/barely.js draws them and
// test/barely.test.js checks every opponent.
export const ROUNDS = 7;
export const SECONDS = 30;
export const MAX_SCORE = 700;
const DAY = 86400000;
const FIRST = Date.UTC(2026, 11, 22);

export const dayNumber = (now) => Math.floor((now - FIRST) / DAY);
export const dayStart = (day) => FIRST + day * DAY;

// "7h 12m" until the next seven fights.
export function untilNext(now) {
    const minutes = Math.max(1, Math.ceil((DAY - (((now % DAY) + DAY) % DAY)) / 60000));
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

// The same words always give the same order (mulberry32), on every phone.
function random(words) {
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

// Deals through the whole pool before any opponent comes back.
function take(pool, count, day, name, chosen = []) {
    const picked = [];
    for (let at = day * count; picked.length < count; at += 1) {
        const lap = Math.floor(at / pool.length);
        const slug = shuffled(pool, `${name}:${lap}`)[at - lap * pool.length];
        if (!picked.includes(slug) && !chosen.includes(slug)) picked.push(slug);
    }
    return picked;
}

// Five fights on land and two in the water. The pools are listed weakest first, so each day
// builds up to its biggest animal. `set` is 'daily', or 'practice' for extra rounds.
export function deal(day, { land, water }, set = 'daily') {
    const order = (pool, slugs) => slugs.sort((x, y) => pool.indexOf(x) - pool.indexOf(y));
    const sea = order(water, take(water, 2, day, `${set}-water`));
    const dry = order(land, take(land, ROUNDS - 2, day, `${set}-land`, sea));
    return [dry[0], dry[1], sea[0], dry[2], dry[3], sea[1], dry[4]]
        .map((slug, index) => ({ slug, arena: index === 2 || index === 5 ? 'water' : 'land' }));
}

// 51% is worth 100, 60% about 73, 74% about 38, a walkover 5. Not winning is worth nothing.
export function pointsFor(percent, won) {
    if (!won) return 0;
    return Math.max(5, Math.min(100, Math.round(100 * ((99 - percent) / 48) ** 1.5)));
}

export function gradeFor(percent, end) {
    if (end !== 'win') return end;
    return percent <= 55 ? 'barely' : percent <= 62 ? 'close' : percent <= 79 ? 'easy' : 'overkill';
}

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

// One animal against the round's opponent, by the site's own battle model.
export function fight(engine, animal, opponent, arena) {
    const { probability } = engine.compareGroups(animal, opponent, 1, 1, { arena });
    const outcome = engine.outcome(probability);
    const end = outcome === 'left' ? 'win' : outcome === 'draw' ? 'draw' : 'loss';
    const percent = Math.round(probability * 100);
    return { percent, probability, end, points: pointsFor(percent, end === 'win'), grade: gradeFor(percent, end) };
}

// The narrowest wins still open, closest first: `used` animals have already fought today.
// `models` maps each slug to its fighter, holding only the animals allowed in this arena.
export function closest(engine, models, opponent, arena, used = [], count = 3) {
    const wins = [];
    for (const [slug, model] of models) {
        if (slug === opponent || used.includes(slug)) continue;
        const result = fight(engine, model, models.get(opponent), arena);
        if (result.end === 'win') wins.push({ slug, ...result });
    }
    return wins.sort((x, y) => x.probability - y.probability).slice(0, count);
}

// Days in a row with a finished game. Today only counts once it is finished, and never breaks the run.
export function streak(today, finishedOn) {
    let day = finishedOn(today) ? today : today - 1;
    let count = 0;
    while (count < 60 && finishedOn(day)) { count += 1; day -= 1; }
    return count;
}

export function titleFor(score) {
    return score >= 600 ? 'Living on the edge' : score >= 500 ? 'Barely human' : score >= 375 ? 'Dangerously good'
        : score >= 250 ? 'Solid fight picker' : score >= 120 ? 'The zoo is suing you' : 'You fed them all to the lions';
}

const SQUARES = { barely: '🟨', close: '🟩', easy: '🟦', overkill: '⬜', draw: '🟥', loss: '💀', none: '⏰' };
export const squares = (results) => results.map((result) => SQUARES[result.grade]).join('');
