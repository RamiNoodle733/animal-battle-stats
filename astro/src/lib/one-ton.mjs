import engineModule from '../../../js/battle-engine.js';
import counts from '../../../data/one-ton.json' with { type: 'json' };
import { CODE, dealer } from './again.mjs';
import { fight } from './extreme-diff.mjs';
import { allowedName, article, called } from './one-ton-names.mjs';
export { allowedName, called };

const engine = engineModule || globalThis.ABSBattleEngine;
export const tonFor = (unit = 'lb') => unit === 'kg' ? 1000 : 2000;
export const TON = tonFor();
export const LIMIT = 30;
export const cost = (kg, unit = 'lb') => Math.max(1, Math.round(unit === 'kg' ? kg : kg * 2.20462));
export const pounds = (n, unit = 'lb') => n.toLocaleString('en-US') + (unit === 'kg' ? ' kg' : ' lb');
export const isCode = value => typeof value === 'string' && new RegExp('^' + CODE + '$').test(value);
export { tonPay as payFor } from '../../../lib/daily-run.mjs';
export { EXTRA } from '../../../lib/extreme-pay.mjs';

export function addRecord(stats, { n, left, fights }, waste) {
    const uses = { ...stats?.uses };
    let favorite = stats?.favorite;
    let miss = stats?.miss;
    for (const { slug, foe, end, hp } of fights) {
        uses[slug] = (uses[slug] || 0) + 1;
        if (uses[slug] > (favorite?.times || 0)) favorite = { name: slug, times: uses[slug] };
        if (end === 'loss' && hp < (miss?.hp ?? Infinity)) miss = { slug, foe, hp };
    }
    return {
        uses, favorite, miss,
        runs: (stats?.runs || 0) + 1,
        best: Math.max(stats?.best || 0, n),
        pounds: (stats?.pounds || 0) + TON - left,
        waste: (waste?.saved || 0) > (stats?.waste?.saved || 0) ? waste : stats?.waste || null
    };
}

const order = Array.from({ length: LIMIT }, (_, n) => {
    const target = Math.max(4, 230 * 0.9 ** n);
    const distance = slug => Math.max(target / counts[slug], counts[slug] / target);
    return Object.keys(counts).filter(allowedName).sort((a, b) => distance(a) - distance(b));
});

function draw(key, recent) {
    const next = dealer('ton:' + key);
    const chosen = new Set();
    for (const [i, sorted] of order.entries()) {
        const near = [];
        for (const slug of sorted) {
            if (!chosen.has(slug)) near.push(slug);
            if (near.length === 5) break;
        }
        // Four previous lines can rule out at most four of the five.
        const open = near.filter(slug => !recent.some(line => line[i] === slug));
        chosen.add(open[Math.floor(next() * open.length)]);
    }
    return Object.freeze([...chosen]);
}
const days = [];
export function deal(key) {
    if (isCode(key)) return draw(key, []);
    if (!Number.isSafeInteger(key) || key < 0 || key > 100000) throw new RangeError('Invalid day');
    while (days.length <= key) days.push(draw(days.length, days.slice(-4)));
    return days[key];
}

export function challenge(hash, today) {
    const match = /^#beat-(\d{1,2})-([a-z0-9]+)$/.exec(hash);
    if (!match || Number(match[1]) > LIMIT) return null;
    const key = /^\d{1,4}$/.test(match[2]) ? Number(match[2]) : match[2];
    if (!isCode(key) && !(Number.isInteger(key) && key <= today)) return null;
    return { key, goal: Number(match[1]) };
}

export function ending(land, run) {
    if (run.over === 'lives') return 'No lives left. ';
    if (run.over === 'stop') return 'You stopped at the ' + called(land, run.foe) + '. ';
    if (run.over === 'weight') return pounds(run.left) + ' left. Nothing you could still send beats ' + article(called(land, run.foe)) + '. ';
    return '';
}

// Keep the battle calculation lazy. The first affordable win is enough to open a turn.
// land is the same map of battle profiles as Extreme Diff's fightersOf(...).land.
export function rules(land, unit = 'lb') {
    const ton = tonFor(unit);
    const format = n => pounds(n, unit);
    const weight = slug => cost(land.get(slug).weight_kg, unit);
    const light = [...land.keys()].sort((a, b) => weight(a) - weight(b));
    const results = new Map();
    function outcome(slug, foe) {
        if (!results.has(foe)) results.set(foe, new Map());
        const row = results.get(foe);
        if (!row.has(slug)) row.set(slug, fight(engine, land.get(slug), land.get(foe), 'land'));
        return row.get(slug).end;
    }
    const wins = (slug, foe) => slug !== foe && outcome(slug, foe) === 'win';
    const first = (run, max, nameable = false) => light.find(s => weight(s) <= max && !run.picks.includes(s)
        && (!nameable || allowedName(s)) && wins(s, run.foe));

    function check(run) {
        run.foe = run.line[run.n];
        run.over = !run.foe ? 'clear' : !run.lives ? 'lives' : !first(run, run.left) ? 'weight' : '';
        return run;
    }
    function start(key) {
        return check({ line: deal(key), n: 0, lives: 3, left: ton, picks: [], fights: [] });
    }
    function blocked(run, slug) {
        if (run.over) return 'This run is over.';
        if (!land.has(slug)) return "Can't fight on land";
        const lb = format(weight(slug));
        if (slug === run.foe) return lb + ', already standing here';
        if (run.picks.includes(slug)) return lb + ', already used';
        return weight(slug) > run.left ? lb + ', too heavy now' : '';
    }
    function send(run, slug) {
        const why = blocked(run, slug);
        if (why) throw new Error(why);
        const foe = run.foe;
        const end = outcome(slug, foe);
        const lb = weight(slug);
        return check({ ...run, picks: [...run.picks, slug], fights: [...run.fights, { slug, foe, end, hp: results.get(foe).get(slug).hp, lb }],
            n: run.n + Number(end === 'win'), left: run.left - lb, lives: run.lives - Number(end !== 'win') });
    }
    function replay(key, picks, stopped = false) {
        if (!Array.isArray(picks) || picks.length > LIMIT + 2) throw new Error('Invalid list of animals.');
        let run = start(key);
        for (const slug of picks) run = send(run, slug);
        if (stopped && !run.over && picks.length) run.over = 'stop';
        return run;
    }

    function insight(run) {
        const { foe, left } = run;
        if (!foe) return { kind: 'clear', text: 'You beat every opponent with ' + format(left) + ' left.' };
        // The phone needs the animal, not the English sentence. Prefer an unused winner.
        if (unit === 'kg') {
            const slug = first(run, Infinity, true);
            if (slug) return { kind: weight(slug) <= left ? 'open' : 'weight', slug };
            const spent = run.picks.find(s => wins(s, foe));
            return spent ? { kind: 'spent', slug: spent } : { kind: 'none' };
        }
        const name = slug => called(land, slug);
        const spent = run.fights.filter(f => allowedName(f.slug) && wins(f.slug, foe))
            .sort((a, b) => counts[b.foe] - counts[a.foe])[0];
        if (spent) return { kind: 'spent', ...spent,
            text: 'Your ' + name(spent.slug) + ' would have won. But you used it on ' + article(name(spent.foe)) + '.' };
        const slug = first(run, left, true);
        if (slug) {
            const who = article(name(slug));
            return { kind: 'open', slug, text: who[0].toUpperCase() + who.slice(1) + ' would have done it, for ' + format(weight(slug)) + '.' };
        }
        const cheapest = light.find(s => wins(s, foe));
        return { kind: 'weight', text: (run.over === 'weight' ? '' : 'You had ' + format(left) + ' left. ') +
            (cheapest ? 'The lightest that beats ' + article(name(foe)) + ' weighs ' + format(weight(cheapest)) + '.' : 'No animal beats this opponent.') };
    }
    return { start, send, replay, blocked, weight, outcome, insight };
}

// A waste is the biggest saving that was available at the time, including a failed pick.
export function wasteOf(run, game, land) {
    let waste = null;
    const used = new Set();
    for (const { slug, foe, lb } of run.fights) {
        if (allowedName(slug)) {
            let saved = 0;
            for (const s of land.keys()) {
                const diff = lb - game.weight(s);
                if (diff > saved && s !== foe && !used.has(s) && game.outcome(s, foe) === 'win') saved = diff;
            }
            if (saved > (waste?.saved || 0)) waste = { slug, foe, lb, saved };
        }
        used.add(slug);
    }
    return waste;
}
