// A review uses the same arena, roster and scoring as the fight. Saved results stay untouched.
import pools from '../../../data/extreme-diff-fighters.json' with { type: 'json' };
import { packGrades, reallyPlayed } from '../../../lib/extreme-pay.mjs';
import { forDay } from '../../../lib/extreme-roster.mjs';
import { EXTRAS, NEVER_OURS, NOBODY, ROUNDS, deal, dealExtra, fight, totalOf } from './extreme-diff.mjs';

const seven = list => Array.isArray(list) && list.length === ROUNDS;
const extreme = result => result.grade === 'extreme';

// The invitation and the opened review must feature the same play.
export function reviewFocus(fights, say) {
    const all = fights.every(extreme);
    const missed = fights.filter(f => !extreme(f) && f.options.length).length;
    const value = f => all ? -f.hp : f.bestPoints - f.points;
    const featured = fights.filter(f => !NEVER_OURS.includes(f.pick))
        .reduce((first, next) => value(next) > value(first) ? next : first);
    const line = all ? say('All 7 were extreme diffs') : missed === 1 ? say('You missed 1 extreme diff')
        : say('You missed {n} extreme diffs', { n: missed });
    return { featured, missed, all, line };
}

export function createReview(engine, models) {
    if (models.more) {
        const reviews = new Map();
        const reviewer = row => {
            const version = forDay(models, row?.d);
            if (!reviews.has(version)) reviews.set(version, createReview(engine, { land: version.land, water: version.water }));
            return reviews.get(version);
        };
        return {
            inspect: row => reviewer(row).inspect(row),
            exchange: row => reviewer(row).exchange(row),
            inspectFight: (pick, foe, arena, used, d) => reviewer({ d }).inspectFight(pick, foe, arena, used)
        };
    }
    // Each matchup is fought at most once per roster. Earlier picks only subtract from these
    // totals and rule out the first few winners. All legal answers count, even ones we never name.
    const tables = { land: new Map(), water: new Map() };
    function table(foe, arena) {
        if (tables[arena].has(foe)) return tables[arena].get(foe);
        const opponent = models[arena].get(foe);
        const results = new Map();
        const winners = [];
        const named = [];
        let extremes = 0;
        for (const [slug, model] of models[arena]) {
            if (slug === foe) continue;
            const { grade, hp, points, probability } = fight(engine, model, opponent, arena);
            results.set(slug, { grade, hp, points });
            if (grade === 'extreme') extremes++;
            if (grade === 'extreme' && !NEVER_OURS.includes(slug)) named.push({ slug, hp, probability });
            if (points > 0) winners.push(slug);
        }
        winners.sort((a, b) => results.get(b).points - results.get(a).points);
        // Match closest() even when two wins round to the same HP.
        named.sort((a, b) => a.probability - b.probability);
        const value = { results, winners, extremes, named };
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
        const { results, winners, extremes, named } = table(foe, arena);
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
            options: named.filter(option => !earlier.has(option.slug)),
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
