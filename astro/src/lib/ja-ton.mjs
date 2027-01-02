import words from '../../../data/tongues/small/ja-ton.json' with { type: 'json' };
import { allowedName, cost, pounds, rules } from './one-ton.mjs';
import { canFight } from './extreme-diff.mjs';
import { toModel } from '../scripts/fighter.js';

export const say = (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (_, k) => values[k]);
const kg = n => pounds(n, 'kg');

export function tonGame(base, more, book) {
    const roster = base.filter(a => allowedName(a.s)).map(a => ({ ...a, en: a.n, n: book.names[a.s].name }))
        .concat(more.filter(a => allowedName(a.s)));
    const animals = new Map(roster.map(a => [a.s, a]));
    const land = new Map(roster.filter(a => canFight(a, 'land')).map(a => [a.s, toModel({ ...a, n: a.en })]));
    const game = rules(land, 'kg');
    const price = s => kg(cost(animals.get(s).w, 'kg'));
    // Every animal costs at least one kilo. That's no reason to say a mosquito weighs one.
    const heft = s => animals.get(s).w < .5 ? words['Under 1 kg'] : price(s);
    const name = s => animals.get(s).n;
    const describe = s => name(s) + ' (' + heft(s) + ')';

    function reason(run, s) {
        if (!land.has(s)) return words['Not on land'];
        if (run.foe === s) return words['Already here'];
        if (run.picks.includes(s)) return words['Already used'];
        return game.weight(s) > run.left ? words['Too heavy now'] : '';
    }

    function tip(run) {
        const { kind, slug } = game.insight(run);
        if (kind === 'clear') return words['All 30 beaten.'];
        if (!slug) return words['No animal can beat this one.'];
        const why = kind === 'spent' ? words['Already used.'] : kind === 'weight' ? words['Too heavy.'] : '';
        return say('{animal} could win.', { animal: describe(slug) }) + why;
    }

    function result(run) {
        const ratio = f => game.weight(f.foe) / game.weight(f.slug);
        const best = run.fights.filter(f => f.end === 'win').sort((a, b) => ratio(b) - ratio(a))[0];
        // only a smaller animal that beat a bigger one is a bargain
        const buy = best && ratio(best) > 1 ? say('{mine} beat {foe}.', { mine: describe(best.slug), foe: describe(best.foe) }) : '';
        const post = [words['One Ton of Animals'], say('{n} wins with one ton.', run), buy].filter(Boolean).join('\n');
        return { best, buy, post, tip: tip(run) };
    }
    return { ...game, roster, animals, name, price, heft, describe, reason, result };
}

export function remark({ end, slug, foe }, game) {
    if (end !== 'win') return '';
    const ratio = game.weight(foe) / game.weight(slug);
    return ratio >= 20 ? words['That was enough.'] : ratio >= 10 ? say('Just {kg}.', { kg: game.price(slug) })
        : ratio >= 4 ? words['Quite a weight gap.'] : '';
}
