import starters from '../../../data/first-fights.json' with { type: 'json' };
import { FEWEST } from '../../../lib/extreme-pay.mjs';
import { NEVER_OURS, fight, secretOn, unseenFirst } from './extreme-diff.mjs';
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
