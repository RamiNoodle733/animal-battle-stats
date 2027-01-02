// Membership is editorial. Measurements, ratings, ties and linked fights come
// from the same catalogue as the animal profiles.
import places from '../../../data/places.json';
import answers from '../../../data/ranking-answers.json';
import { getAnimal, matchup, oddsInWords } from './catalog.js';
import { fmtLength, fmtRankingWeight, fmtSpeed } from './measurements.mjs';
import { NEVER_OURS } from './extreme-diff.mjs';
import { PAIRS, findPair, orderPair, pairSlug } from './matchups.js';
import { absoluteUrl } from './site.js';

const locations = {
    ocean: 'in the Ocean', jungle: 'in the Jungle', savanna: 'in the Savanna', land: 'on Land',
    africa: 'in Africa', australia: 'in Australia', 'north-america': 'in North America',
    'amazon-rainforest': 'in the Amazon Rainforest', rainforest: 'in the Rainforest', 'south-america': 'in South America'
};
const measures = {
    fastest: ['speed_mps', 'Top Speed', 'faster', (v) => fmtSpeed(v, 1)],
    strongest: ['attack', 'Attack', 'stronger'],
    smartest: ['intelligence', 'Intelligence', 'smarter'],
    biggest: ['weight_kg', 'Weight', 'heavier', fmtRankingWeight],
    tallest: ['height_cm', 'Height', 'taller', fmtLength]
};

// Each question searches the whole place, including animals below the visible cutoff.
const bird = (a) => a.type === 'Bird';
const bigCat = (a) => ['african-lion', 'bengal-tiger', 'siberian-tiger', 'jaguar', 'leopard', 'snow-leopard'].includes(a.slug);
const cat = (a) => bigCat(a) || ['cougar', 'ocelot', 'clouded-leopard', 'jaguarundi'].includes(a.slug);
const predator = (a) => cat(a) || [
    'polar-bear', 'cheetah', 'hyena', 'gray-wolf', 'african-wild-dog', 'coyote', 'dhole', 'lynx',
    'bobcat', 'serval', 'caracal', 'komodo-dragon', 'wolverine', 'ethiopian-wolf', 'dingo'
].includes(a.slug);
const elephant = (a) => a.slug.endsWith('-elephant');
const bear = (a) => a.slug.endsWith('-bear');
const snake = (a) => /python|cobra|viper|anaconda|mamba|snake|taipan|adder|boomslang|bushmaster|boa-constrictor/.test(a.slug);
const constrictor = (a) => ['green-anaconda', 'boa-constrictor', 'reticulated-python', 'ball-python'].includes(a.slug);
const invertebrate = (a) => ['Invertebrate', 'Cephalopod', 'Crustacean', 'Cnidarian'].includes(a.type);
const rodent = (a) => ['capybara', 'chinchilla'].includes(a.slug);

// Comparison pair, scope, search question and its filter. `true` at the end: an animal we don't have comes second in the
// world, so the answer names only the first.
const comparisons = {
    fastest: {
        ocean: ['sea-lion', 'walrus', 'We rank swimming speeds, including estimates, and leave out hooked fish, dives and leaps.'],
        land: ['ostrich', 'zebra', 'These are running speeds, including short sprints on solid ground.', 'What is the fastest bird on land?', bird, true],
        'north-america': ['coyote', 'gray-wolf', 'We compare North American runners at their top speed on foot.', 'What is the fastest predator in North America on land?', predator]
    },
    strongest: {
        jungle: ['bengal-tiger', 'jaguar', 'The jungle includes tropical forests worldwide, including flooded forest.', 'What is the strongest big cat in the jungle?', bigCat],
        ocean: ['great-white-shark', 'tiger-shark', 'This list covers marine animals, including sharks that also swim up rivers.', 'What is the strongest shark in the ocean?', (a) => a.slug.endsWith('-shark')],
        savanna: ['african-lion', 'cape-buffalo', 'Hippos graze on the African savanna at night.', 'What is the strongest predator in the savanna?', predator],
        land: ['giraffe', 'bison', 'We include wild animals that walk, climb or crawl on land, even strong swimmers. We leave out animals that rely mainly on venom.', 'What is the strongest predator on land?', predator],
        'amazon-rainforest': ['black-caiman', 'jaguar', 'The Amazon ranking includes hunters in the rivers and in the trees.', 'What is the strongest snake in the Amazon rainforest?', constrictor]
    },
    smartest: {
        ocean: ['octopus', 'cuttlefish', 'Our ocean ratings include problem solving, memory and hunting tactics.', 'What is the smartest ocean animal without a backbone?', invertebrate],
        jungle: ['african-grey-parrot', 'bonobo', 'This comparison includes tropical forest animals from several continents.', 'What is the smartest bird in the jungle?', bird],
        africa: ['gorilla', 'african-elephant', 'Our African list compares how animals learn, solve problems and work together.', 'What is the smartest big cat in Africa?', bigCat]
    },
    biggest: {
        ocean: ['sperm-whale', 'whale-shark', 'Each weight describes the adult in our profile, so a record catch does not set the ranking.', 'What is the biggest fish in the ocean?', (a) => a.type === 'Fish'],
        land: ['bison', 'cape-buffalo', 'Only wild animals count here. Domestic camels and cattle sit this one out.', 'What is the biggest predator on land?', predator],
        africa: ['hippopotamus', 'giraffe', 'African river animals count here alongside forest and savanna species.', 'What is the biggest bird in Africa?', bird, true],
        australia: ['cassowary', 'emu', 'We count native animals on land and in rivers, leaving out introduced camels and buffalo.', 'What is the biggest bird in Australia by weight?', bird],
        'north-america': ['polar-bear', 'kodiak-bear', 'We include Alaska and the Arctic coast but leave out whales and seals.', 'What is the biggest bear in North America?', bear],
        'amazon-rainforest': ['arapaima', 'green-anaconda', 'The Amazon list includes the rivers and flooded forests of the basin.', 'What is the biggest cat in the Amazon rainforest?', cat],
        rainforest: ['gorilla', 'orangutan', 'We compare tropical rainforests in Asia, Africa, the Americas and Oceania.', 'What is the biggest cat in the rainforest?', cat],
        'south-america': ['guanaco', 'spectacled-bear', 'We include South American land and freshwater animals and leave out sea mammals.', 'What is the biggest rodent in South America?', rodent, true]
    },
    tallest: {
        africa: ['ostrich', 'rhinoceros', 'We measure the giraffe and ostrich to the top of the head and the elephant to the shoulder.', 'What is the tallest bird in Africa?', bird, true],
        'north-america': ['elk', 'polar-bear', 'We measure mammals at the shoulder, without antlers or bears standing upright.', 'What is the tallest predator in North America at the shoulder?', predator],
        land: ['gaur', 'bison', 'Only wild animals count, so domestic camels and cattle sit this one out. We use standing height for birds and giraffes and shoulder height for four-legged mammals.', 'Which elephant is taller, the African or the Asian elephant?', elephant]
    }
};

export const RANK_PLACES = Object.entries(comparisons).flatMap(([word, group]) =>
    Object.keys(group).map((place) => {
        const where = locations[place];
        const slug = word + '-' + where.toLowerCase().replaceAll(' ', '-');
        return { word, place, where, slug, path: '/rankings/' + slug };
    }));

const skipSpeed = new Set([
    'nautilus', // 0.25 m/s in the profile, rounded to 0.3 in the table
    'great-white-shark', // conflicting 50 km/h and 35 mph in the source
    'sperm-whale', 'sea-otter', 'basking-shark', // diving or breaching
    'otter', 'beaver', 'gibbon', 'galapagos-tortoise' // swimming, swinging or walking
]);
const heightType = (animal) => bird(animal) || animal.slug === 'giraffe' ? 'Standing' : 'Shoulder';
const venom = (a) => a.type === 'Arachnid' || a.type === 'Cnidarian' ||
    ['stonefish', 'blue-ringed-octopus', 'lionfish', 'stingray'].includes(a.slug);

function ranked({ word, place }, includeSmallConstrictors = false) {
    const [key] = measures[word];
    return Object.keys(places[place]).map(getAnimal).filter((a) => {
        if (!a || NEVER_OURS.includes(a.slug) || a.profile.extinct || a.profile.conservationStatus === 'Extinct') return false;
        if (!(a[key] > 0) || a.profile.unverifiedFacts?.includes(key)) return false;
        if (key === 'attack') return !venom(a) && (!snake(a) || a.weight_kg >= 20 || (includeSmallConstrictors && constrictor(a)));
        if (key === 'height_cm') return !['gorilla', 'chimpanzee', 'bonobo', 'kangaroo'].includes(a.slug);
        if (key !== 'speed_mps') return true;
        if (bird(a) && !['ostrich', 'emu', 'cassowary', 'kiwi', 'emperor-penguin'].includes(a.slug)) return false;
        return !a.labels?.speed && !skipSpeed.has(a.slug);
    }).sort((a, b) => b[key] - a[key] || a.rank - b.rank).map((a) =>
        place === 'north-america' && a.slug === 'reindeer' ? { ...a, name: 'Reindeer (Caribou)' } : a);
}

// Elephants have no narrow loss. None of these challengers belongs to the daily pools.
export const reverseFoes = ['gaur', 'rhinoceros', 'indian-rhinoceros'];

export function placeChallenge(card) {
    if (!card) return null;
    // Keep a clear win in the domestic llama's slot without changing the shared cheetah card.
    return { ...card, picks: card.picks.map((a) => a.slug === 'llama' ? getAnimal('kangaroo') : a) };
}

// These pairs need static /compare pages and previews, but must not change the
// existing vote pool, classic fights, profile links or rankings.
export const RANK_FIGHTS = [];
for (const entry of RANK_PLACES) {
    const [a, b] = orderPair(...ranked(entry).slice(0, 2));
    const slug = pairSlug(a, b);
    if (!findPair(slug) && !RANK_FIGHTS.some((pair) => pair.slug === slug)) RANK_FIGHTS.push({ a, b, slug, fromRanking: true });
}
export const rankedSlugs = new Set(Object.values(places).flatMap(Object.keys));
export const MATCHUP_PAGES = [...PAIRS, ...RANK_FIGHTS];

function leadFor({ word, place }, all, location, by, show) {
    const [key] = measures[word];
    const [a, b] = all;
    const pair = `the ${a.name} at ${show(a[key])}, ahead of the ${b.name} at ${show(b[key])}.`;
    if (word === 'fastest' && place === 'ocean') {
        return `Nobody has fairly timed the fastest animal in the ocean. On paper it's the wahoo at 48 mph (77 km/h), for less than a second on a fishing line. Of the ${all.length} ocean animals we list with speeds, the ${a.name} is fastest at ${show(a[key])}, ahead of the ${b.name} at ${show(b[key])}.`;
    }
    const region = { 'amazon-rainforest': 'Amazon', rainforest: 'rainforest', 'south-america': 'South American' }[place];
    if (word === 'biggest' && region) return `Of the ${region} animals we list, the biggest is ${pair}`;
    if (a[key] === b[key]) return `The ${a.name} and the ${b.name} tie for ${word} animal ${location}${by} at ${show(a[key])} each.`;
    const native = place === 'australia' ? 'native ' : '';
    const land = place === 'north-america' && word !== 'tallest' ? 'land ' : '';
    return `The ${word} ${native}${land}animal ${location}${by} is ${pair}`;
}

function searchAnswer({ word, place }, all, show, by) {
    if (word === 'fastest' && place === 'ocean') {
        return {
            q: 'How fast is a sailfish really?',
            a: "Filmed while hunting, sailfish stayed under 22 mph (36 km/h). The famous 68 mph (110 km/h) goes back to fishermen's records of hooked fish.",
            sources: ['walters', 'marras', 'svendsen'].map((id) => {
                const [title, href] = answers.sources[id];
                return { name: title.split(/[:,]/)[0], href };
            })
        };
    }
    const [key] = measures[word];
    const [, , , q, filter, alone] = comparisons[word][place];
    // The small boa misses the table's 20 kg cutoff, but it also kills by constriction.
    // Compare the two nonvenomous Amazon snakes without ranking a venomous bushmaster.
    const group = (filter === constrictor ? ranked({ word, place }, true) : all).filter(filter);
    const [first, second] = group;
    if (alone) return { q, a: `The ${first.name}, at ${show(first[key])}.` };
    const next = group.filter((a) => a[key] === second[key]);
    const names = next.map((a) => 'the ' + a.name).join(' and ');
    const value = show(second[key]);
    const top = `The ${first.name} leads${by} at ${show(first[key])}`;
    if (word === 'biggest' && place === 'land') {
        const close = all.find((a) => a.slug === 'kodiak-bear');
        return { q, a: `${top}. The ${close.name} comes close at ${show(close[key])}, but it also eats plants.` };
    }
    if (word === 'tallest' && place === 'north-america') {
        const tie = all.find((a) => bear(a) && a !== first && a[key] === first[key]);
        const match = tie ? `The ${first.name} and the ${tie.name} both stand ${show(first[key])} at the shoulder. The ${tie.name} is an omnivore.` : `${top}.`;
        return { q, a: `${match} Among meat eaters, ${names} follows the ${first.name} at ${value}.` };
    }
    return { q, a: `${top}, followed by ${names} at ${value}${next.length > 1 ? ' each' : ''}.` };
}

export function placePage(entry) {
    const { word, place, where, path } = entry;
    const [key, stat, comparative, format] = measures[word];
    const [left, right, note] = comparisons[word][place];
    const all = ranked(entry);
    const show = (n) => {
        if (!format) return `${n}/100`;
        const { imperial, metric } = format(n);
        return `${imperial} (${metric})`;
    };
    const cutoff = all[14][key];
    const rows = all.slice(0, 18).filter((animal) => animal[key] >= cutoff).map((animal) => ({
        animal, value: animal[key], text: show(animal[key]),
        tag: key === 'height_cm' ? heightType(animal) : key === 'speed_mps' && ['sailfish', 'barracuda'].includes(animal.slug) ? 'Estimated' : '',
        position: all.findIndex((one) => one[key] === animal[key]) + 1
    }));
    const [a, b] = all;
    const by = format ? '' : ` by our ${stat.toLowerCase()} rating`;
    const location = where.replace(/Ocean|Jungle|Savanna|Land|Rainforest/g, (w) => w.toLowerCase());
    const lead = leadFor(entry, all, location, by, show);
    const heading = `${word[0].toUpperCase() + word.slice(1)} Animals ${where}`;
    const title = `${heading}, Ranked by ${stat}`;
    const question = `What is the ${word} ${place === 'australia' ? 'native ' : ''}animal ${location}?`;
    const description = word === 'fastest' && place === 'ocean'
        ? `${question} See how fast a sailfish really swims, what the wahoo record means and how the ${a.name} compares with the ${b.name}.`
        : `${question} Compare the ${a.name} and the ${b.name}${by || ' by ' + stat.toLowerCase()} and see the full ranking.`;
    const result = matchup(a, b);
    const fight = `${a.name} vs ${b.name}: ` + (result.draw ? 'a 50–50 draw.' : `the ${result.winner.name} wins ${oddsInWords(result.odds)} of 100 fights.`);
    const x = all.find((one) => one.slug === left), y = all.find((one) => one.slug === right);
    const [higher, lower] = x[key] >= y[key] ? [x, y] : [y, x];
    const faq = [
        searchAnswer(entry, all, show, by),
        {
            q: `Which is ${comparative}${by}, the ${x.name} or the ${y.name}?`,
            a: x[key] === y[key] ? `The ${x.name} and the ${y.name} tie at ${show(x[key])} each.`
                : `The ${higher.name} is ${comparative}${by} at ${show(higher[key])}, compared with ${show(lower[key])} for the ${lower.name}.`
        }
    ];
    const jsonLd = [
        { '@type': 'CollectionPage', name: heading, url: absoluteUrl(path), description, mainEntity: {
            '@type': 'ItemList', numberOfItems: rows.length,
            itemListElement: rows.map(({ animal, text }, i) => ({ '@type': 'ListItem', position: i + 1, name: `${animal.name} (${text})`, url: absoluteUrl('/stats/' + animal.slug) }))
        } },
        { '@type': 'FAQPage', mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
    ];
    return { ...entry, heading, title, description, lead, rows, note, faq, fight, href: '/compare/' + pairSlug(a, b), jsonLd };
}
