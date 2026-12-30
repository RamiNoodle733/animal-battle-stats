// A review uses the same arena, roster and scoring as the fight. Saved results stay untouched.
import pools from '../../../data/extreme-diff-fighters.json' with { type: 'json' };
import { packGrades, reallyPlayed } from '../../../lib/extreme-pay.mjs';
import { EXTRAS, NEVER_OURS, NOBODY, ROUNDS, deal, dealExtra, fight, totalOf } from './extreme-diff.mjs';

const seven = list => Array.isArray(list) && list.length === ROUNDS;
const extreme = result => result.grade === 'extreme';

// The invitation and the opened review must feature the same play.
export function reviewFocus(fights, swap, say) {
    if (fights.every(f => f.perfect)) return { line: say('You won all seven fights with 1 HP left.') };
    const threshold = 20;
    if (!swap || swap.gain < threshold) {
        let miss;
        let gap = 0;
        for (const fight of fights) {
            const available = fight.bestPoints - fight.points; // Skips already score zero.
            if (available > gap) {
                miss = fight;
                gap = available;
            }
        }
        if (gap >= threshold) return {
            miss, line: say('Fight {n} had {points} more points in it.', { n: fights.indexOf(miss) + 1, points: gap })
        };
    }
    if (swap) return {
        swap, line: swap.gain === 1 ? say('Two of your picks could trade places for 1 more point.')
            : say('Two of your picks could trade places for {n} more points.', { n: swap.gain })
    };
    if (fights.some(f => !f.pick)) return { line: say('See how many points were available in the fights you skipped.') };
    if (fights.some(f => NEVER_OURS.includes(f.pick))) return { line: say('See how close each pick came to the best score.') };
    return { line: say('No swap of two picks beats your score.') };
}

export function reviewReason(fights, swap, say) {
    return reviewFocus(fights, swap, say).line;
}

export function createReview(engine, models) {
    // Each matchup is fought at most once per roster. Earlier picks only subtract from these
    // totals and rule out the first few winners. All legal answers count, even ones we never name.
    const tables = { land: new Map(), water: new Map() };
    function table(foe, arena) {
        if (tables[arena].has(foe)) return tables[arena].get(foe);
        const opponent = models[arena].get(foe);
        const results = new Map();
        const winners = [];
        let extremes = 0;
        for (const [slug, model] of models[arena]) {
            if (slug === foe) continue;
            const { grade, hp, points } = fight(engine, model, opponent, arena);
            results.set(slug, { grade, hp, points });
            if (grade === 'extreme') extremes++;
            if (points > 0) winners.push(slug);
        }
        winners.sort((a, b) => results.get(b).points - results.get(a).points);
        const value = { results, winners, extremes };
        tables[arena].set(foe, value);
        return value;
    }

    function inspectFight(pick, foe, arena, used = []) {
        if ((arena !== 'land' && arena !== 'water') || !models[arena]?.has(foe) || !Array.isArray(used)) return null;
        const earlier = new Set();
        for (const slug of used) {
            if (slug === null) continue;
            if (earlier.has(slug) || (!models.land.has(slug) && !models.water.has(slug))) return null;
            earlier.add(slug);
        }
        if (pick !== null && (pick === foe || earlier.has(pick) || !models[arena].has(pick))) return null;
        const { results, winners, extremes } = table(foe, arena);
        let choices = results.size;
        let extremeCount = extremes;
        for (const slug of earlier) {
            const prior = results.get(slug);
            if (!prior) continue; // The opponent, or an animal that cannot fight in this arena.
            choices--;
            if (extreme(prior)) extremeCount--;
        }
        const first = winners.find(slug => !earlier.has(slug));
        const bestPoints = results.get(first)?.points ?? 0;
        const { grade, hp, points } = pick === null ? NOBODY : results.get(pick);
        return {
            pick, foe, arena, grade, hp, points, choices, extremeCount, bestPoints,
            perfect: points > 0 && hp === 1, best: points > 0 && points === bestPoints,
            only: grade === 'extreme' && extremeCount === 1
        };
    }

    function inspect(row) {
        const { d, r, p, o, g, h, s, x, animal } = row || {};
        if (!Number.isSafeInteger(d) || d < 0 || !Number.isSafeInteger(d * ROUNDS)) return null;
        if (r !== null && (!Number.isSafeInteger(r) || r < 0 || r >= EXTRAS)) return null;
        if (!seven(p) || !seven(o) || !seven(h) || typeof g !== 'string' || g.length !== ROUNDS) return null;
        if (animal != null && (r === null || animal !== o[0])) return null;
        // Moving an existing opponent to the front of an extra can shift or remove a water fight.
        // The first saved opponent also identifies this deal on rows without the optional animal.
        const rounds = r === null ? deal(d, pools) : dealExtra(r, pools, o[0]);
        const items = [];
        for (const [i, { slug, arena }] of rounds.entries()) {
            if (o[i] !== slug) return null;
            const item = inspectFight(p[i], slug, arena, p.slice(0, i));
            if (!item || item.hp !== h[i]) return null;
            items.push(item);
        }
        const grades = items.map(item => item.grade);
        if (!reallyPlayed(grades) || packGrades(grades) !== g || totalOf(items) !== s) return null;
        if (x !== undefined && items.filter(extreme).length !== x) return null;
        return items;
    }

    function exchange(row) {
        const before = inspect(row);
        if (!before) return null;
        const count = before.filter(extreme).length;
        let best = null;
        for (let i = 0; i < ROUNDS; i++) {
            const a = before[i];
            if (!a.pick || NEVER_OURS.includes(a.pick)) continue;
            for (let j = i + 1; j < ROUNDS; j++) {
                const b = before[j];
                if (!b.pick || NEVER_OURS.includes(b.pick)) continue;
                const left = table(a.foe, a.arena).results.get(b.pick);
                const right = table(b.foe, b.arena).results.get(a.pick);
                if (!left || !right) continue; // Self-match or wrong arena.
                const gain = left.points + right.points - a.points - b.points;
                if (gain <= 0) continue;
                const extremes = count - extreme(a) - extreme(b) + extreme(left) + extreme(right);
                if (!best || gain > best.gain || (gain === best.gain && extremes > best.extremes)) {
                    best = { i, j, gain, score: row.s + gain, extremes };
                }
            }
        }
        if (!best) return null;
        const { i, j } = best;
        const picks = [...row.p];
        [picks[i], picks[j]] = [picks[j], picks[i]];
        // Choices for intervening fights change too, even when their own picks stay put.
        const after = before.map(({ foe, arena }, k) => inspectFight(picks[k], foe, arena, picks.slice(0, k)));
        return { ...best, after };
    }

    return { inspectFight, inspect, exchange };
}
