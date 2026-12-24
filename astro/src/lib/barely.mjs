// "Who barely beats an African Lion?" on the animal pages, the tier list, the rankings and Versus: three animals to tap,
// and that fight plays at once in the daily game, as a warm-up that doesn't count (/extreme-diff#african-lion/grizzly-bear).
// Pure rules: lib/barely.js asks them while the site is built, scripts/versus-next.js after a fight.
import { NEVER_OURS, closest, fight, random, shuffled } from './extreme-diff.mjs';

// No pigs, and nobody whose only picture is a drawing.
const NEVER = new Set([...NEVER_OURS, 'megalodon']);
// Listed twice, so one is no answer to the other.
const TWINS = [['anaconda', 'green-anaconda'], ['python', 'reticulated-python']];
const same = (one, other) => one === other || TWINS.some((pair) => pair.includes(one) && pair.includes(other));
const ARENAS = ['land', 'water'];

// The arena an animal is asked about in: where it stands in the daily game, or else the first one where somebody barely
// beats it. Nobody barely beats an elephant, so there is no such question about it.
export function arenaOf(engine, models, slug, pools) {
    if (NEVER.has(slug)) return null;
    return ARENAS.find((arena) => pools[arena].includes(slug))
        || ARENAS.find((arena) => models[arena].has(slug) && closest(engine, models[arena], slug, arena, [...NEVER], 1)[0]?.grade === 'extreme')
        || null;
}

// One that wins by a hair, one that wins far too easily and one that loses, in an order that gives nothing away. First
// come animals everybody knows (data/known-animals.json), in the water those that live there, and none so small that
// it answers itself.
export function three(engine, models, slug, arena, known) {
    const them = models[arena].get(slug);
    const dice = random(`three:${slug}`);
    const all = [...models[arena]].filter(([other]) => !same(other, slug) && !NEVER.has(other)).map(([other, model]) => ({
        slug: other, ...fight(engine, model, them, arena), roll: dice(),
        strange: (known.has(other) ? 0 : 20) + (arena === 'water' && model.traits.water < 3 ? 10 : 0) + (model.weight_kg * 12 < them.weight_kg ? 5 : 0)
    }));
    const picks = [];
    const add = (aim, ...wanted) => {
        const cost = (one) => one.strange + Math.floor(Math.abs(one.hp - aim) / 15);
        for (const fits of wanted) {
            const [best] = all.filter((one) => fits(one) && !picks.includes(one)).sort((x, y) => cost(x) - cost(y) || x.roll - y.roll);
            if (best) { picks.push(best); return; }
        }
    };
    const loses = ({ end }) => end === 'loss';
    const easily = ({ end, hp }) => end === 'win' && hp > 35;
    add(1, ({ grade }) => grade === 'extreme');
    add(62, easily, loses);
    add(45, loses, easily);
    return picks.length === 3 && picks[0].grade === 'extreme' ? shuffled(picks.map((pick) => pick.slug), `order:${slug}`) : null;
}

export const withArticle = (name) => `${/^(?!eu)[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
export const askAbout = (name, arena) => `Who barely beats ${withArticle(name)}${arena === 'water' ? ' underwater' : ''}?`;
