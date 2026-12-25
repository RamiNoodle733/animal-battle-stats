// Titles, descriptions, FAQ and structured data for the ranking pages
// (/rankings and /rankings/<category>). Each one is the Animal Database,
// opened already sorted by its ranking.
import { animals, fmtScore, POWER_WEIGHTS } from './catalog.js';
import { leaderboard } from './categories.js';
import { SITE, absoluteUrl } from './site.js';
import { fitTitle, fitDescription } from './seo.js';

// "Strongest animals" -> "Strongest Animals"; the small words stay small.
const titleCase = (text) => text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(/(?<= )(With|The|In|Of|And)(?= )/g, (word) => word.toLowerCase());

// Category key -> the Animal Database sort key.
export const DB_SORT = Object.freeze({
    attack: 'attack', defense: 'defense', agility: 'agility', stamina: 'stamina', intelligence: 'intelligence', special: 'special',
    weight_kg: 'weight', speed_mps: 'speed', bite_force_n: 'bite', length_cm: 'length'
});

// "The Orca (94), ahead of the African Elephant (92) and the Sperm Whale (90). The Megalodon would lead with 100, but it is extinct."
const extinct = (animal) => animal.profile?.conservationStatus === 'Extinct';
const inWater = (animal) => animal.group === 'sea' || /whale|dolphin|orca|seal|sea lion|walrus|narwhal|manatee/i.test(animal.name);
function leaders(ranked, show) {
    const alive = ranked.filter((animal) => !extinct(animal));
    const [first, second, third] = alive;
    const level = alive.filter((animal) => show(animal) === show(first));
    const gone = ranked.slice(0, ranked.indexOf(first)).find(extinct);
    const land = inWater(first) && alive.find((animal) => !inWater(animal));
    const next = show(second) === show(third) ? `the ${second.name} and the ${third.name} (${show(second)} each)` : `the ${second.name} (${show(second)}) and the ${third.name} (${show(third)})`;
    return [
        level.length > 1
            ? `${level.slice(0, -1).map((animal, at) => `${at ? 'the' : 'The'} ${animal.name}`).join(', ')} and the ${level.at(-1).name}, with ${show(first)} each.`
            : `The ${first.name} (${show(first)}), ahead of ${next}.`,
        gone && `The ${gone.name} would lead with ${show(gone)}, but it is extinct.`,
        land && land !== second && land !== third && `On land it is the ${land.name} (${show(land)}).`
    ].filter(Boolean).join(' ');
}

export function rankingPage(category = null) {
    const year = new Date().getFullYear();
    const ranked = category ? leaderboard(category) : animals;
    const show = category ? category.show : (animal) => fmtScore(animal.powerIndex);
    const path = category ? `/rankings/${category.slug}` : '/rankings';
    const heading = category ? category.label : 'Power rankings';
    // A title that fits a search result: the long labels drop "in the World", and every one drops the site name before it is cut off.
    const label = category ? titleCase(category.label) : '';
    const worldwide = `${label} in the World (${year}): Top ${ranked.length} Ranked`;
    const title = category
        ? fitTitle(worldwide.length <= 60 ? worldwide : `${label} (${year}): Top ${ranked.length} Ranked`)
        : fitTitle(`Animal Power Rankings (${year}): All ${animals.length} Animals Ranked`);
    // The line under the title asks what people typed and says what there is to do. It used to give the whole answer away: the strongest
    // animals were shown 25,934 times in four weeks and tapped 118 times (December 2026).
    const description = category
        ? fitDescription([category.question, `${ranked.length} real animals ranked ${category.by}.`, 'Tap VS on any two and watch them fight.', 'Free, no sign-up.'])
        : fitDescription(['Which animal is the strongest of all?', `${animals.length} real animals ranked by power.`, 'Sort by speed, bite or size, tap VS on any two and watch them fight.', 'Free, no sign-up.']);
    const pct = (value) => `${Math.round(value * 100)}%`;
    const land = animals.filter((animal) => !inWater(animal));
    const faq = category
        ? [
            { q: category.question, a: leaders(ranked, show) },
            { q: 'How is this ranking made?', a: category.measurement ? `${category.intro} Values describe the healthy adult each profile is rated on, with sources on every profile.` : `${category.intro} The ${category.stat.toLowerCase()} rating is on one 0–100 scale for all ${animals.length} animals, set in each animal's research report.` },
            ...(category.faq || [])
        ]
        : [
            { q: 'What is the strongest animal in the world?', a: leaders(animals, show) },
            { q: 'What is the strongest land animal?', a: `The ${land[0].name} is the highest-ranked land animal (power ${fmtScore(land[0].powerIndex)}), followed by the ${land[1].name} and the ${land[2].name}.` },
            { q: 'How is the power index calculated?', a: `Six battle ratings (0–100) weighted: attack ${pct(POWER_WEIGHTS.attack)}, defense ${pct(POWER_WEIGHTS.defense)}, agility ${pct(POWER_WEIGHTS.agility)}, stamina ${pct(POWER_WEIGHTS.stamina)}, special ${pct(POWER_WEIGHTS.special)}, intelligence ${pct(POWER_WEIGHTS.intelligence)}.` },
            { q: 'Do votes change the ranking?', a: 'No. Community votes show what fans think of each animal (sort by Fan votes to see them); the power ranking only uses the researched stats.' }
        ];
    // The table lists every animal: the ranked ones first, then the rest.
    const rest = animals.filter((animal) => !ranked.includes(animal));
    const list = [...ranked, ...rest];
    const jsonLd = [
        {
            '@type': 'CollectionPage',
            url: absoluteUrl(path),
            name: heading,
            description,
            isPartOf: { '@id': `${SITE.url}/#website` },
            mainEntity: {
                '@type': 'ItemList',
                name: heading,
                numberOfItems: ranked.length,
                itemListOrder: 'https://schema.org/ItemListOrderDescending',
                itemListElement: ranked.slice(0, 100).map((animal, index) => ({ '@type': 'ListItem', position: index + 1, name: `${animal.name} (${show(animal)})`, url: absoluteUrl(`/stats/${animal.slug}`) }))
            }
        },
        { '@type': 'FAQPage', mainEntity: faq.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) }
    ];
    return {
        path, heading, title, description, jsonLd, list,
        sort: category ? DB_SORT[category.key] || 'rank' : 'rank',
        about: { intro: category ? category.intro : null, faq }
    };
}
