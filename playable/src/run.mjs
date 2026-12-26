// The rules of an endless run: name an animal that wins the fight, and stop inside the gold zone. The zone gets smaller as
// the run goes on, a miss costs a life, and a very close win gives one back. Who wins and by how much is the daily game's own
// rule (astro/src/lib/extreme-diff.mjs). Nothing here draws anything: src/game.js does, and test/run.test.mjs plays it.
import { NOBODY, canFight, fight, shuffled } from '../../astro/src/lib/extreme-diff.mjs';

export { NOBODY, canFight, fight };
export const LIVES = 3;
export const SECONDS = 30;
export const REST = 8; // an animal that fought sits out this many fights
export const HAND = 6;
const FAR = 30; // an opponent stays away for this many fights
const ROW = 10; // what every landing in a row adds
const MOST_ROW = 100;
// From this fight on, the most health the animal may have left.
const ZONES = [[60, 6], [46, 10], [34, 15], [22, 25], [14, 35], [8, 50], [4, 70], [1, 90]];
export const zoneFrom = (fight) => ZONES.find(([from]) => fight >= from)[1];
// Everybody knows these, so the first two opponents of a run are two of them.
const FIRST = ['gray-wolf', 'african-lion', 'gorilla', 'grizzly-bear', 'moose', 'kangaroo', 'cheetah', 'hyena', 'jaguar', 'leopard', 'cougar', 'coyote', 'zebra', 'wild-horse', 'red-fox', 'elk', 'raccoon', 'chimpanzee', 'alligator'];

export const newRun = (seed) => ({ seed, fights: 0, lives: LIVES, score: 0, row: 0, used: [], faced: [], close: null });

// Every animal that could go in now, with how its fight would end. `field`: { engine, models: { land, water }, pools }.
export function answers(run, slug, arena, { engine, models }) {
    const them = models[arena].get(slug);
    const out = [];
    for (const [mine, model] of models[arena]) {
        if (mine !== slug && !run.used.includes(mine)) out.push({ slug: mine, ...fight(engine, model, them, arena) });
    }
    return out;
}

// The next fight. The same run always gets the same one, so closing the game never deals a better opponent.
export function deal(run, field) {
    const at = run.fights + 1;
    const roll = `${run.seed}:${at}`;
    const wet = at % 7 === 3 || at % 7 === 6;
    const ready = (slug, arena, all, hp) => {
        const zone = Math.max(zoneFrom(at), hp);
        return { slug, arena, zone, hand: handOf(all, zone, at, roll) };
    };
    let spare = null;
    // Nobody gets an opponent that hardly anyone beats, or one that nobody loses to. When the water has no good one left, the
    // fight is on land.
    for (const arena of wet ? ['water', 'land'] : ['land', 'water']) {
        const pool = field.pools[arena].filter((slug) => field.models[arena].has(slug));
        const easy = at <= 2 ? pool.filter((slug) => FIRST.includes(slug)) : [];
        const order = shuffled(easy.length > 2 ? easy : pool, roll);
        for (const slug of [...order.filter((one) => !run.faced.includes(one)), ...order.filter((one) => run.faced.at(-1) !== one)]) {
            const all = answers(run, slug, arena, field);
            const wins = all.filter(({ end }) => end === 'win').sort((a, b) => a.hp - b.hp);
            if (wins.length >= 4 && wins[1].hp <= 40 && all.length - wins.length >= 2) return ready(slug, arena, all, wins[1].hp);
            if (wins.length && (!spare || wins[0].hp < spare[3])) spare = [slug, arena, all, wins[0].hp];
        }
    }
    return ready(...spare);
}

// Six animals to tap for whoever doesn't want to type. At least one of them lands in the zone, and two lose.
function handOf(all, zone, at, roll) {
    const mix = (list, name) => shuffled(list, `${roll}:${name}`);
    const good = mix(all.filter(({ end, hp }) => end === 'win' && hp <= zone), 'good');
    const easy = all.filter(({ end, hp }) => end === 'win' && hp > zone);
    const lost = all.filter(({ end }) => end !== 'win');
    // The tempting ones first: a win that is only a little too easy, and an animal that nearly makes it.
    const tempting = (list, near, name) => [...mix(list.filter(near), name), ...mix(list.filter((one) => !near(one)), name)];
    const [over, under] = [tempting(easy, ({ hp }) => hp <= zone + 45, 'easy'), tempting(lost, ({ percent }) => percent >= 12, 'lost')];
    const hand = [...good.slice(0, at <= 3 ? 3 : at <= 13 ? 2 : 1), ...under.slice(0, 2)];
    for (const one of [...over, ...under.slice(2), ...good.slice(3)]) if (hand.length < HAND && !hand.includes(one)) hand.push(one);
    return mix(hand.map(({ slug }) => slug), 'hand');
}

// What a fight does to the run. `slug` is null when the time ran out.
export function settle(run, round, slug, result) {
    const landed = result.end === 'win' && result.hp <= round.zone;
    const row = landed ? run.row + 1 : 0;
    const extra = landed ? Math.min(MOST_ROW, (row - 1) * ROW) : 0;
    // Deep inside the zone, so a run always comes to an end.
    const healed = landed && result.grade === 'extreme' && result.hp <= round.zone / 2 && run.lives < LIVES;
    const closer = landed && (!run.close || result.hp < run.close.hp);
    return {
        landed, row, extra, healed, points: landed ? result.points + extra : 0,
        run: {
            ...run, row, fights: run.fights + 1,
            lives: run.lives + (landed ? 0 : -1) + (healed ? 1 : 0),
            score: run.score + (landed ? result.points + extra : 0),
            used: (slug ? [...run.used, slug] : run.used).slice(-REST),
            faced: [...run.faced, round.slug].slice(-FAR),
            close: closer ? { slug, foe: round.slug, hp: result.hp } : run.close
        }
    };
}

// The three closest answers besides the one given, for the cards under a finished fight.
export function nearest(run, round, field, given = null) {
    return answers(run, round.slug, round.arena, field).filter(({ slug, end }) => end === 'win' && slug !== given).sort((a, b) => a.hp - b.hp || b.probability - a.probability).slice(0, 3);
}

// The title at the end, by how many fights the run got through. The words are the daily game's.
const TITLES = [[34, 'menace', '1 HP menace'], [20, 'scaler', 'Certified powerscaler'], [12, 'cooking', 'Actually cooking'], [7, 'mid', 'Mid diff merchant'], [4, 'prep', 'Needs prep time'], [0, 'gone', 'Left the chat']];
export function titleOf(fights) {
    const [, key, title] = TITLES.find(([from]) => fights >= from);
    return { key, title };
}

/* ---------------------------------------------------------------- what is kept */

export const nothing = () => ({ v: 1, best: 0, runs: 0, won: [], run: null });
// Whatever comes back is checked: an older version's save, half a one, or an animal that isn't here any more.
export function opened(text, known) {
    const clean = nothing();
    try {
        const kept = JSON.parse(text);
        const whole = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
        const list = (value) => (Array.isArray(value) ? value.filter((slug) => known.has(slug)) : []);
        Object.assign(clean, { best: whole(kept.best), runs: whole(kept.runs), won: [...new Set(list(kept.won))] });
        const run = kept.run;
        if (run && whole(run.fights) && run.lives >= 1 && run.lives <= LIVES) {
            const close = run.close && known.has(run.close.slug) && known.has(run.close.foe) ? { slug: run.close.slug, foe: run.close.foe, hp: whole(run.close.hp) } : null;
            clean.run = { seed: String(run.seed), fights: whole(run.fights), lives: whole(run.lives), score: whole(run.score), row: whole(run.row), used: list(run.used).slice(-REST), faced: list(run.faced).slice(-FAR), close };
            clean.best = Math.max(clean.best, clean.run.score);
        }
    } catch { /* nothing kept yet */ }
    return clean;
}
