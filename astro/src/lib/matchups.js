// "Who would win" pages: which pairs get a static page, and the written verdict.
import { animals, getAnimal, rivals, matchup, STATS, MODEL, fmtWeight, fmtSpeed, fmtScore, oddsInWords } from './catalog.js';
import { searchPlural as plural } from '../../../lib/animal-label.mjs';
import { fewest } from './tale.mjs';
import publishedPages from '../../../data/matchup-pages-frozen.json';

// Classic debates people actually search for. Pairs that are not in the roster
// are skipped automatically.
const CLASSICS = [
    ['african-lion', 'siberian-tiger'], ['gorilla', 'grizzly-bear'], ['orca', 'great-white-shark'],
    ['polar-bear', 'grizzly-bear'], ['saltwater-crocodile', 'great-white-shark'], ['hippopotamus', 'saltwater-crocodile'],
    ['african-elephant', 'rhinoceros'], ['gorilla', 'african-lion'], ['jaguar', 'leopard'], ['gray-wolf', 'cougar'],
    ['honey-badger', 'black-mamba'], ['mongoose', 'king-cobra'], ['komodo-dragon', 'honey-badger'],
    ['megalodon', 'blue-whale'], ['megalodon', 'orca'], ['bull-shark', 'alligator'], ['chimpanzee', 'gorilla'],
    ['moose', 'grizzly-bear'], ['cape-buffalo', 'african-lion'], ['siberian-tiger', 'grizzly-bear'],
    ['polar-bear', 'siberian-tiger'], ['green-anaconda', 'jaguar'], ['golden-eagle', 'harpy-eagle'],
    ['cheetah', 'leopard'], ['hyena', 'african-wild-dog'], ['walrus', 'polar-bear'], ['hippopotamus', 'african-elephant'],
    ['bison', 'grizzly-bear'], ['tiger-shark', 'great-white-shark'], ['wolverine', 'gray-wolf'], ['african-lion', 'hyena'],
    ['black-panther', 'cougar'], ['gorilla', 'siberian-tiger'], ['kangaroo', 'gray-wolf'], ['orca', 'megalodon'],
    ['saltwater-crocodile', 'hippopotamus'], ['polar-bear', 'walrus'], ['african-lion', 'grizzly-bear'],
    ['chimpanzee', 'orangutan'], ['bald-eagle', 'golden-eagle'], ['army-ant', 'bullet-ant'], ['king-cobra', 'black-mamba'],
    ['komodo-dragon', 'saltwater-crocodile'], ['gray-wolf', 'hyena'], ['cougar', 'jaguar'], ['snow-leopard', 'cougar'],
    ['great-white-shark', 'hammerhead-shark'], ['bull-shark', 'tiger-shark'], ['rhinoceros', 'hippopotamus'],
    ['grizzly-bear', 'black-bear'], ['african-lion', 'jaguar'], ['honey-badger', 'wolverine'], ['cassowary', 'kangaroo'],
    ['ostrich', 'cassowary'], ['octopus', 'mantis-shrimp'], ['piranha', 'electric-eel'], ['giant-squid', 'colossal-squid'],
    ['gila-monster', 'salamander'],
    ['dumbo-octopus', 'vampire-squid'],
    // What players of FERAL Animal Survival watch most (/tier-list/feral-animal-survival).
    ['african-elephant', 'polar-bear'], ['cougar', 'cheetah'], ['african-lion', 'python'],
    // What people argued about under videos and in forums in December 2026.
    ['gray-wolf', 'kangal'], ['bengal-tiger', 'african-lion'], ['gray-wolf', 'german-shepherd'],
    ['hyena', 'kangal'], ['leopard', 'kangal'], ['leopard', 'gorilla'], ['gorilla', 'rhinoceros'],
    ['gorilla', 'saltwater-crocodile'], ['saltwater-crocodile', 'orca'], ['kodiak-bear', 'polar-bear'],
    ['gray-wolf', 'siberian-tiger'], ['siberian-tiger', 'komodo-dragon'], ['african-elephant', 'siberian-tiger'],
    ['african-lion', 'sloth-bear'], ['aardwolf', 'monitor-lizard'], ['giant-otter', 'striped-hyena'],
    ['jaguar', 'black-caiman'], ['orca', 'narwhal'], ['bald-eagle', 'wedge-tailed-eagle']
];

// Extra questions for matchups people search in a particular way. Keyed by the
// two slugs in alphabetical order; `title` replaces the page title's matchup part.
const NOTES = {
    'gila-monster|salamander': {
        title: 'Gila Monster vs Salamander (and Siberian Salamander)',
        faq: [
            {
                q: 'Who would win, a gila monster or a Siberian salamander?',
                a: 'The gila monster, easily. The Siberian salamander (Salamandrella keyserlingii) is a small salamander of Siberia and northern Asia, about 10 to 13 cm long, famous for surviving being frozen in winter, not for fighting: it has no venom, claws or strong bite. A gila monster is about half a metre long, weighs over a kilogram and has a venomous bite it holds on with. The Salamander profile on this site is the larger tiger salamander, and the gila monster beats that too.'
            },
            {
                q: 'Can a salamander hurt a gila monster?',
                a: 'Hardly. Salamanders defend themselves with skin toxins and by running or hiding, while a gila monster has thick bead-like armoured skin (osteoderms) and a venomous bite. In a fight the gila monster wins almost every time.'
            }
        ]
    }
};

export function notesFor(a, b) {
    return NOTES[key(a.slug, b.slug)] || null;
}

function key(a, b) {
    return [a, b].sort().join('|');
}

// Pages published before the December 2026 accuracy pass. That pass changed the
// rankings, and with them each animal's nearest rivals and which of two animals
// ranks higher. These pages stay, at the address they had, so no link moves.
// A later data correction that would drop a page published since adds it to the list.
const PUBLISHED = new Map(publishedPages.pairs.map(([first, second]) => [key(first, second), first]));

// Canonical page order: the higher-ranked animal first ("Orca vs Great White Shark"),
// except that a page already published keeps the order of its address.
export function orderPair(a, b) {
    const first = PUBLISHED.get(key(a.slug, b.slug));
    if (first) return first === a.slug ? [a, b] : [b, a];
    return a.rank <= b.rank ? [a, b] : [b, a];
}

export function pairSlug(a, b) {
    const [first, second] = orderPair(a, b);
    return `${first.slug}-vs-${second.slug}`;
}

function buildPairs() {
    const pairs = new Map();
    const add = (a, b, classic = false) => {
        if (!a || !b || a.slug === b.slug) return;
        const id = key(a.slug, b.slug);
        const existing = pairs.get(id);
        if (existing) { existing.classic ||= classic; return; }
        const [first, second] = orderPair(a, b);
        pairs.set(id, { a: first, b: second, slug: `${first.slug}-vs-${second.slug}`, classic });
    };
    for (const [left, right] of CLASSICS) add(getAnimal(left), getAnimal(right), true);
    for (const [first, second] of publishedPages.pairs) add(getAnimal(first), getAnimal(second));
    for (const animal of animals) {
        for (const rival of rivals(animal, 4)) add(animal, rival);
    }
    return [...pairs.values()];
}

export const PAIRS = buildPairs();
const pairBySlug = new Map(PAIRS.map((pair) => [pair.slug, pair]));
export const findPair = (slug) => pairBySlug.get(slug);

// Page link for a matchup: static page if curated, otherwise the live tool.
export function matchupHref(a, b) {
    const slug = pairSlug(a, b);
    return pairBySlug.has(slug) ? `/compare/${slug}` : `/compare?a=${a.slug}&b=${b.slug}`;
}

export function pairsFor(animal) {
    return PAIRS.filter((pair) => pair.a.slug === animal.slug || pair.b.slug === animal.slug);
}

// Other matchup pages for one fighter of a matchup: the classic debates first, then its
// nearest rivals. Links between these pages are how people (and search engines) get from
// one fight to the next.
export function otherPairs(animal, exceptSlug, count = 6) {
    return pairsFor(animal)
        .filter((pair) => pair.slug !== exceptSlug)
        .map((pair) => ({ pair, rival: pair.a.slug === animal.slug ? pair.b : pair.a }))
        .sort((x, y) => Number(y.pair.classic) - Number(x.pair.classic) || Math.abs(x.rival.rank - animal.rank) - Math.abs(y.rival.rank - animal.rank))
        .slice(0, count)
        .map(({ pair }) => ({ href: `/compare/${pair.slug}`, label: `${pair.a.name} vs ${pair.b.name}` }));
}

// The first sentences of a research paragraph, kept under a length that reads as a summary.
export function lead(text, max = 260) {
    const sentences = String(text || '').split('\n')[0].split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
    let out = '';
    for (const sentence of sentences) {
        if (out && `${out} ${sentence}`.length > max) break;
        out = out ? `${out} ${sentence}` : sentence;
    }
    return out.trim();
}

// Lives in water and cannot fight on land (data/battle-traits.json: land 0).
const waterOnly = (animal) => MODEL.groundLevel(animal, 'land') === 0;
// A fighter on land that is poor or helpless in deep water.
const landOnly = (animal) => MODEL.groundLevel(animal, 'land') === 3 && MODEL.groundLevel(animal, 'water') <= 1;

function lower(value) {
    return String(value || '').charAt(0).toLowerCase() + String(value || '').slice(1);
}

// Written verdict. Everything is computed from the two profiles, so every page
// says something specific about its own pair.
// How many of the loser it takes to beat one of the winner, the number on the loser's button after the fight (scripts/versus.js).
// 0 after a draw, or when not even a million do.
const odds = (a, b, na, nb) => MODEL.compareGroups(a, b, na, nb).probability;
export function loserNeeds(a, b) {
    const { draw, loser } = matchup(a, b);
    if (draw) return 0;
    return loser.slug === a.slug
        ? fewest((count) => MODEL.outcome(odds(a, b, count, 1)) === 'left')
        : fewest((count) => MODEL.outcome(odds(a, b, 1, count)) === 'right');
}
// Said out loud: "4. One Siberian Tiger wins 18% of fights against a Polar Bear, 4 together win 57%."
export function howManyFaq(a, b) {
    const count = loserNeeds(a, b);
    if (!count) return null;
    const { winner, loser } = matchup(a, b);
    const chance = (n) => oddsInWords(MODEL.percent(MODEL.compareGroups(loser, winner, n, 1).margin));
    const said = count.toLocaleString('en-US');
    return {
        q: `How many ${plural(loser.name)} does it take to beat one ${winner.name}?`,
        a: `${said}. One ${loser.name} alone wins ${chance(1)}% of fights against one ${winner.name} in the Animal Battle Stats model. ${said} fighting together win ${chance(count)}%, and that is the smallest number that wins.`
    };
}

export function verdict(a, b) {
    const result = matchup(a, b);
    const { winner, loser, odds, strength, draw } = result;
    const wins = STATS.filter((stat) => (winner[stat.key] || 0) > (loser[stat.key] || 0));
    const losses = STATS.filter((stat) => (loser[stat.key] || 0) > (winner[stat.key] || 0));
    // Biggest weighted stat advantage in the winner's favour.
    const lead = MODEL.FACTORS
        .map((factor) => ({ ...factor, edge: ((winner[factor.key] || 0) - (loser[factor.key] || 0)) * factor.weight }))
        .sort((x, y) => y.edge - x.edge)[0];
    const paragraphs = [];
    // Points a specialist edge is worth to the winner, and whether the winner needs them to win.
    const edge = result.raw.adjustments
        .filter((entry) => entry.key === 'specialist')
        .reduce((sum, entry) => sum + ((entry.side === 'left' ? a : b) === winner ? entry.points : -entry.points), 0);
    const edgeDecides = edge > 0 && (winner === a ? result.raw.margin : -result.raw.margin) - edge <= 0;

    if (draw) paragraphs.push(`This one is dead even: the Animal Battle Stats model puts it at 50-50, so the fight ends in a draw. The ${winner.name} leads in ${wins.length} of 6 battle stats and the ${loser.name} in ${losses.length}, and their power indexes are ${fmtScore(winner.powerIndex)} and ${fmtScore(loser.powerIndex)}.`);
    else paragraphs.push(`${winner.name} wins this matchup ${oddsInWords(odds)}% of the time in the Animal Battle Stats model (${lower(strength)}). It leads in ${wins.length} of 6 battle stats${wins.length ? `, with the biggest swing coming from ${lead.label.toLowerCase()} (${fmtScore(winner[lead.key] ?? 0)} vs ${fmtScore(loser[lead.key] ?? 0)})` : ''}. Its power index is ${fmtScore(winner.powerIndex)} against ${fmtScore(loser.powerIndex)} for the ${loser.name}.`);

    const wa = Number(winner.weight_kg) || 0;
    const la = Number(loser.weight_kg) || 0;
    if (wa > 0 && la > 0) {
        const heavier = wa >= la ? winner : loser;
        const lighter = heavier === winner ? loser : winner;
        const ratio = Math.max(wa, la) / Math.min(wa, la);
        const hw = fmtWeight(heavier.weight_kg);
        const lw = fmtWeight(lighter.weight_kg);
        if (ratio >= 1.25) {
            paragraphs.push(`Size matters here: a typical adult ${heavier.name} weighs about ${hw.metric} (${hw.imperial}), roughly ${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× the ${lighter.name}'s ${lw.metric}.${draw ? ` The ${lighter.name}'s fighting stats make up for it.` : heavier === loser ? (edgeDecides ? ` Despite that, the ${winner.name} wins as a specialist against this opponent.` : ` Despite that, the ${winner.name}'s weapons and fighting stats carry the day.`) : ''}`);
        } else {
            paragraphs.push(`The two are close in size (${hw.metric} vs ${lw.metric}), so the fight comes down to weapons, defense and technique rather than mass.`);
        }
    }

    if (losses.length && !draw) {
        const best = losses.sort((x, y) => ((loser[y.key] || 0) - (winner[y.key] || 0)) - ((loser[x.key] || 0) - (winner[x.key] || 0)))[0];
        paragraphs.push(`The ${loser.name}'s best chance is its ${best.label.toLowerCase()} (${fmtScore(loser[best.key])} vs ${fmtScore(winner[best.key])})${loser.special_abilities?.length ? `, plus abilities like ${loser.special_abilities.slice(0, 2).join(' and ')}` : ''}. ${odds < 65 ? 'This one is close enough that terrain or first contact could flip it.' : 'It is a real edge, but not enough to overcome the gap everywhere else.'}`);
    }

    // A specialist edge is the one thing the ratings do not show, so the page says it.
    for (const item of result.raw.adjustments.filter((entry) => entry.key === 'specialist')) {
        const hunter = item.side === 'left' ? a : b;
        paragraphs.push(`The ${hunter.name} is a specialist here, worth ${item.points} points in the model. ${item.why}`);
    }

    const waterAnimal = waterOnly(a) && landOnly(b) ? a : waterOnly(b) && landOnly(a) ? b : null;
    if (waterAnimal) {
        paragraphs.push(`Reality check: these two would never meet. The ${waterAnimal.name} lives in water, so this verdict is the neutral fight, with both at full ability. In deep water the ${waterAnimal.name} would hold every advantage; on dry land it could not fight at all. The Arena switch shows both.`);
    }
    return { ...result, paragraphs, wins, losses };
}

export function speedLine(animal) {
    const speed = fmtSpeed(animal.speed_mps);
    return speed ? `${speed.metric} (${speed.imperial})` : null;
}
