import starters from '../../../data/first-fights.json' with { type: 'json' };
import { FEWEST } from '../../../lib/extreme-pay.mjs';
import { EXTRAS, NEVER_OURS, dealExtra, fight, secretOn, unseenFirst } from './extreme-diff.mjs';
import { SETS, WIN_KEEP, complete, has, nextSet, rimOf } from './win-keep.mjs';
import { byHand, collecting, earned } from './kept-fights.mjs';

// Compare against the rounds *before* this one. The last answer is already
// in the device record when its animation and then the score run.
export function roundKeeps(game, before, day) {
    if (!collecting(game)) return null;
    const after = { ...before };
    const fresh = [];
    const rims = [];
    let better, miss;
    const counted = game.picks.filter(Boolean).length >= FEWEST;
    game.results.forEach(({ end, hp }, i) => {
        const slug = game.picks[i];
        if (!slug || NEVER_OURS.includes(slug) || !byHand(game, i) || end !== 'win') return;
        if (earned(game, i) && counted) {
            rims[i] = rimOf(hp);
            if (!has(after, slug)) fresh.push(slug);
            else if (hp >= after[slug][0]) return;
            else if (!better || hp < better.hp) better = { slug, hp };
            after[slug] = [hp, day];
        } else if (hp >= 16 && hp <= 25 && !has(after, slug) && (!miss || hp < miss.hp)) miss = { slug, hp };
    });
    const gold = !complete(SETS[0], before) && complete(SETS[0], after);
    return { after, fresh, rims, better, miss, gold };
}

function lastMissing(kept) {
    const set = WIN_KEEP && nextSet(kept);
    const missing = set && set.animals.filter(s => !has(kept, s));
    return missing?.length === 1 ? missing[0] : null;
}

// Some animals have no close win against any opener. Look ahead on the
// results screen, without drawing a starter or promising a first fight.
export function lastChance(engine, models, day, pools, kept, seed, fresh, previous) {
    const pick = lastMissing(kept);
    if (!pick || !Number.isInteger(seed) || seed < 0 || seed >= EXTRAS || !fresh(seed)) return null;
    if (previous?.seed === seed && previous.pick === pick && previous.day === day) return previous;
    const secret = secretOn(day, pools);
    if (secret.has(pick) || NEVER_OURS.includes(pick)) return null;
    const seen = new Map();
    function fits({ slug, arena }) {
        const roster = models[arena];
        if (slug === pick || !roster.has(pick) || !roster.has(slug)) return false;
        const key = arena + ':' + slug;
        if (!seen.has(key)) seen.set(key, fight(engine, roster.get(pick), roster.get(slug), arena).grade === 'extreme');
        return seen.get(key);
    }
    if (starters.some(slug => fits({ slug, arena: 'land' }))) return null;
    const safe = cards => cards.every(({ slug }) => !secret.has(slug) && !NEVER_OURS.includes(slug));
    // The only close opponent may itself be protected. Skip the seed search then.
    const possible = arena => pools[arena].some(slug => !secret.has(slug) && fits({ slug, arena }));
    if (!possible('land') && !possible('water')) return { day, seed, pick, round: null };
    // A non-starter after slot one survives every possible opener substitution.
    const limit = Math.min(EXTRAS, 2 * Math.max(pools.land.length, pools.water.length));
    for (let i = 0; i < limit; i++) {
        const round = (seed + i) % EXTRAS;
        const cards = dealExtra(round, pools);
        if (!safe(cards) || !cards.some((c, j) => j && !starters.includes(c.slug) && fits(c)) || !fresh(round)) continue;
        return { day, seed, pick, round, accepts(first, current) {
            if (lastMissing(current) !== pick || !starters.includes(first)) return false;
            const actual = dealExtra(round, pools, first);
            return safe(actual) && actual.some((c, j) => j && fits(c));
        } };
    }
    return { day, seed, pick, round: null };
}

// The only detail passed to the deal is the opponent. Compute each matchup
// at most once for this roster, even when the allowance redraws the button.
const matches = new WeakMap();
export function firstGoal(engine, land, day, pools, kept, left = unseenFirst() || starters) {
    const set = WIN_KEEP && nextSet(kept);
    if (!set) return null;
    const secret = secretOn(day, pools);
    const missing = set.animals.filter(slug => !has(kept, slug) && land.has(slug));
    if (!matches.has(land)) matches.set(land, new Map());
    const cache = matches.get(land);
    for (const animal of left) {
        if (!starters.includes(animal) || secret.has(animal) || !land.has(animal)) continue;
        let wins = 0;
        for (const slug of missing) {
            if (slug === animal) continue;
            const key = slug + '/' + animal;
            if (!cache.has(key)) cache.set(key, fight(engine, land.get(slug), land.get(animal), 'land').grade === 'extreme');
            if (cache.get(key) && ++wins > 1) break;
        }
        if (wins === 1) return { set, animal };
    }
    return null;
}
