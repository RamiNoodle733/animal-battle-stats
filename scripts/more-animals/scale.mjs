// Only the additions pass through these constraints. The 347 are read-only
// calibration data, including their original body plans and battle traits.
import {old} from './source.mjs';
import {features, head, keys, points} from './traits.mjs';

export const round = n => Math.round(n * 10) / 10;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const median = values => {
    const a = values.toSorted((a, b) => a - b);
    return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
};
export const genus = a => a.scientific_name.split(' ')[0];
const byGenus = Object.groupBy(old, genus);
const byClass = Object.groupBy(old, a => a.type);
const stat = (a, key) => a[key] ?? a.substats[key];
const maxima = rows => Object.fromEntries(keys.map(k => [k, Math.max(...rows.map(a => stat(a, k)))]));
const highest = maxima(old);
const sparse = Object.fromEntries(head.map(k => [k, highest[k] - 5]));
const limits = Object.fromEntries(Object.entries(byClass).map(([type, rows]) =>
    [type, rows.length < 5 ? sparse : maxima(rows)]));
export const ceiling = a => limits[a.type] ?? sparse;
const goose = old.find(a => a.name === 'Goose');
const squid = maxima(old.filter(a => /squid$/i.test(a.name)));
const byPlan = Object.groupBy(old, a => features(a).plan);
const bestByPlan = Object.fromEntries(Object.entries(byPlan).map(([plan, rows]) => [plan, maxima(rows)]));
const landShell = a => a.plan === 'turtle' && a.traits.water < 2;
export const slowBody = a => a.plan === 'bivalve' ||
    (a.type === 'Invertebrate' && ['bug', 'venombug'].includes(a.plan)) ||
    (!['Reptile', 'Insect'].includes(a.type) && /(?:worm|slug|snail|starfish|sea star|urchin|sand dollar|clam|mussel|coral)$/i.test(a.name));

// Preserve the original measurement and citation. A number alone, an
// observation of normal travel or a speed in another gait is not a peak.
export function peakKmh(a) {
    if (!(a.speed_mps > 0)) return null;
    const source = a.sources?.speed_mps;
    if (source) {
        const text = [source.basis, source.note].join(' ');
        if (source.source === 'memory' || /cruis|leap|glid|\bmean\b|forag|migration|travel|average|routine|normal|usual|sustained|no sprint/i.test(text)) return null;
        if (!/\b(?:run(?:ning)?|sprint|burst|pursuit|escape|evasive|max(?:imum)? speed|top speed)\b/i.test(text)) return null;
    }
    return a.speed_mps * 3.6;
}

export function medium(a, f = features(a)) {
    if (slowBody(a) || f.movement === 'crawl' || (f.plan === 'turtle' && f.water < 2)) return 'crawl';
    if (f.movement === 'flight' || f.movement === 'perch') return 'fly';
    if (a.type === 'Bird' && f.plan !== 'ratite' && !/penguin$/i.test(a.name) &&
        (f.movement === 'cruise' || f.movement === 'sprint' || f.land < 3 || f.water > 1 || !a.plan && peakKmh(a))) return 'fly';
    if (f.plan === 'crustacean' && f.movement === 'burrow') return 'crawl';
    if (f.water > f.land || f.water === 3 && /\b(beaver|otter)$/i.test(a.name)) return 'swim';
    if (['Reptile', 'Insect', 'Arachnid', 'Arthropod'].includes(a.type)) return 'crawl';
    return 'run';
}

// The shared predatory-fish plan includes long, flexible eels, armored
// bottom feeders and open-water chasers. Keep those shapes distinct.
function speedBuild(a, f) {
    if (f.plan === 'predfish' && /\beel$/i.test(a.name)) return 'eel';
    if (f.plan === 'predfish' && f.protection === 'plates') return 'plated fish';
    return f.plan;
}
const anchors = old.filter(a => a.substats.speed > 0).map(a => {
    const f = features(a);
    return {plan: speedBuild(a, f), medium: medium(a, f), movement: f.movement, logKg: f.logKg,
        kmh: peakKmh(a), score: a.substats.speed};
});
const builds = Object.groupBy(anchors, x => x.medium);
export const clocks = Object.fromEntries(Object.entries(builds).map(([m, rows]) =>
    [m, rows.filter(r => r.kmh !== null)]));

// Fit 100 (1 - exp(-k v)) through the origin. Each observation supplies
// one k, so even a very fast outlier gets only one vote in the median.
export const fit = rows => median(rows.map(r => -Math.log1p(-r.score / 100) / r.kmh));
const slopes = Object.fromEntries(Object.entries(clocks).map(([m, rows]) => [m, fit(rows)]));
export function speedCurve(m, kmh) {
    const estimate = -100 * Math.expm1(-slopes[m] * kmh);
    // The fixed ordering constraint is separate from the robust fit. Its
    // bound can only rise as faster opponents drop out. No sprint add-on.
    const bound = clocks[m].reduce((v, r) => r.kmh > kmh ? Math.min(v, r.score) : v, highest.speed);
    return round(Math.min(estimate, bound));
}

export function usualSpeed(a, f = features(a)) {
    const pool = builds[medium(a, f)];
    const build = speedBuild(a, f);
    const same = pool.filter(x => x.plan === build);
    const slow = f.movement === 'slowSwim';
    // Don't match a slow bottom swimmer with a pursuit swimmer just because
    // their masses coincide. Keep aerial mammals separate from ground prey.
    const gait = x => (x.movement === 'slowSwim') === slow;
    const matched = same.filter(gait);
    // When a plan has enough ordinary comparisons, a small grazer should
    // not get half its evidence from specialist sprinters.
    const ordinary = matched.filter(x => x.movement !== 'sprint');
    const sameGait = ordinary.filter(x => x.movement === f.movement);
    const candidates = sameGait.length >= 3 ? sameGait :
        f.movement !== 'sprint' && ordinary.length >= 3 ? ordinary :
            [matched, same, pool.filter(gait), pool].find(xs => xs.length);
    const near = candidates.toSorted((x, y) => Math.abs(x.logKg - f.logKg) - Math.abs(y.logKg - f.logKg)).slice(0, 6);
    return round(median(near.map(x => x.score)));
}

export function locomotion(a, scores, f) {
    const v = peakKmh(a);
    const speed = v === null ? usualSpeed(a, f) : speedCurve(medium(a, f), v);
    scores.speed = landShell(a) ? Math.min(5, speed) : slowBody(a) ? Math.min(speed, points.ceilings.bivalve.speed) : speed;
}

export function turning(a, scores, f) {
    // A launch or sustained stroke is not evidence of turning ability.
    if (a.plan === 'cephalopod' && /squid$/i.test(a.name)) {
        for (const k of ['agility', 'maneuverability']) scores[k] = Math.min(scores[k], squid[k]);
    }
    if (f.mechanism === 'hover' && bestByPlan[f.plan]) {
        for (const k of ['agility', 'maneuverability', 'senses']) scores[k] = Math.min(scores[k], bestByPlan[f.plan][k]);
    }
    if (slowBody(a)) {
        for (const k of ['agility', 'maneuverability']) scores[k] = Math.min(8, scores[k]);
        if (f.weapon === 'none') {
            for (const k of ['attack', 'weaponry', 'ferocity']) scores[k] = Math.min(points.ceilings.bivalve[k], scores[k]);
        }
    }
}

export function passive(a, scores, f) {
    if (!slowBody(a) || f.weapon !== 'none') return;
    for (const k of ['special', 'abilities']) scores[k] = Math.min(35, scores[k]);
    for (const k of ['intelligence', 'tactics', 'senses']) scores[k] = Math.min(points.ceilings.bivalve[k], scores[k]);
}

// Only the overlapping special / abilities column is discounted. Armor
// still protects and a weapon still strikes at its full table value.
export const discounted = values => values.toSorted((a, b) => b - a)
    .reduce((total, v, i) => total + v / (2 ** i), 0);
export function equipment(scores, f) {
    const bonuses = ['weapon', 'protection', 'mechanism'].map(k => points[k][f[k]][5]);
    const sum = bonuses.reduce((s, n) => s + n, 0);
    if (f.protection === 'shell') bonuses[1] = 0;
    const remove = sum - discounted(bonuses);
    for (const k of ['special', 'abilities']) scores[k] = Math.max(0, round(scores[k] - remove));
}

const parrotsAndCrows = new Set(['Ara', 'Cacatua', 'Coloeus', 'Corvus', 'Eolophus', 'Myiopsitta',
    'Psittacula', 'Strigops', 'Trichoglossus']);
export function minds(a, scores) {
    let cap = 100;
    if (a.type === 'Bird' && !parrotsAndCrows.has(genus(a))) cap = 60;
    if (/\b(crab|lobster)$/i.test(a.name)) cap = 25;
    if (a.plan === 'cephalopod' && /squid$/i.test(a.name)) cap = squid.intelligence;
    if (a.type === 'Insect' || a.type === 'Arachnid') {
        const prior = byClass[a.type].map(x => x.intelligence);
        scores.intelligence = clamp(scores.intelligence, Math.min(...prior), Math.max(...prior));
    }
    for (const k of ['intelligence', 'tactics']) scores[k] = Math.min(cap, scores[k]);
    if (a.type === 'Bird' && /\b(duck|pintail|goose|swan|eider)$/i.test(a.name)) {
        for (const k of ['stamina', 'endurance']) scores[k] = clamp(scores[k], stat(goose, k) - 4, stat(goose, k) + 4);
    }
}

// Bred for milk, meat and wool, and guarded by people. Our own Llama shows the step: at the weight of a Red Deer or a Reindeer it has
// 0.72 of their attack and 0.84 of their defense. Without this a dairy cow would fight like a wild bull and beat a lion.
const farmed = new Set(['Bos taurus', 'Capra hircus', 'Ovis aries']);
const step = {attack:.72, weaponry:.72, ferocity:.72, defense:.84, protection:.84, toughness:.84};
export function farm(a, scores) {
    if (!farmed.has(a.scientific_name)) return;
    for (const [k, part] of Object.entries(step)) scores[k] = round(scores[k] * part);
}

export function capRatings(a, scores) {
    const top = ceiling(a);
    for (const k of keys) scores[k] = Math.min(scores[k], head.includes(k) ? top[k] : highest[k]);
    for (const k of ['endurance', 'maneuverability', 'abilities', 'senses', 'tactics']) {
        scores[k] = Math.min(scores[k], top[k] ?? highest[k]);
    }
}

// A twofold mass difference can explain force or armor. Neither size nor a
// missing tools tag is a reason to split intelligence. Don't assume that
// every change in equipment justifies a large change in fighting ability.
function comparable(a, b, k) {
    return !['attack', 'defense'].includes(k) || Math.max(a.weight_kg, b.weight_kg) < 2 * Math.min(a.weight_kg, b.weight_kg);
}

export function relatives(family, earlier = []) {
    const prior = (byGenus[genus(family[0].animal)] ?? []).concat(earlier);
    if (family.length === 1 && !prior.length) return;
    const linked = {agility:'maneuverability', stamina:'endurance', intelligence:'tactics', special:'abilities'};
    const initial = family.map(({scores}) => ({...scores}));
    for (const k of head) {
        const span = k === 'intelligence' ? 5 : 12;
        for (const {animal: a, scores} of family) {
            const reference = prior.filter(b => comparable(a, b, k)).map(b => b[k]);
            if (!reference.length) continue;
            // Old scores can contradict each other. Anchor to all of them
            // where feasible and their median otherwise. Never edit them.
            const lo = Math.max(...reference) - span, hi = Math.min(...reference) + span;
            const center = median(reference);
            const adjusted = lo <= hi ? clamp(scores[k], lo, hi) : clamp(scores[k], center - span, center + span);
            scores[k] = round(adjusted);
        }
        // Center a disparate group before enforcing its width, so a lone
        // low estimate cannot pull an entire family down to its level.
        const values = family.map(d => d.scores[k]);
        if (linked[k] && Math.max(...values) - Math.min(...values) > span) {
            const center = median(values);
            for (const {scores} of family) scores[k] = round(clamp(scores[k], center - span / 2, center + span / 2));
        }
    }
    for (const {animal, scores, f} of family) {
        passive(animal, scores, f);
        minds(animal, scores);
        capRatings(animal, scores);
    }
    // Propagate pairwise upper bounds until even overlapping weight bands
    // agree. This can only lower a score and is independent of file order.
    for (const k of head) {
        const span = k === 'intelligence' ? 5 : 12;
        let changed;
        do {
            changed = false;
            for (const {animal: a, scores} of family) {
                for (const {animal: b, scores: other} of family) {
                    if (other[k] > round(scores[k] + span) && comparable(a, b, k)) {
                        other[k] = round(scores[k] + span);
                        changed = true;
                    }
                }
            }
        } while (changed);
    }
    for (const [i, {animal, scores, f}] of family.entries()) {
        for (const [k, sub] of Object.entries(linked)) {
            scores[sub] = Math.max(0, round(scores[sub] + scores[k] - initial[i][k]));
        }
        turning(animal, scores, f);
        passive(animal, scores, f);
        minds(animal, scores);
        capRatings(animal, scores);
    }
}
