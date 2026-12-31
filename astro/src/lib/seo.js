// Search result titles and descriptions for the pages people find through Google:
// the animal pages ("leopard seal bite force", "ocelot speed") and the matchup pages
// ("polar bear vs tiger who would win"). The words people type come first, the
// answer sits in the description, and a title that would be cut off in the
// results loses the site name (Google shows the site name on its own line).
import { qualified } from './measurements.mjs';
import { SITE } from './site.js';
import { searchPlural as plural } from '../../../lib/animal-label.mjs';
import { saysSimulator, asksHowMany, asksHowStrong } from './title-try.mjs';
import { fmtWeight, fmtSpeed, fmtBite, fmtLength, fmtScore, oddsInWords, statRank } from './catalog.js';

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 158;

// "<main> | Animal Battle Stats" when that fits a search result, otherwise the main part alone.
export function fitTitle(main, max = TITLE_MAX) {
    const full = `${main} | ${SITE.name}`;
    return full.length <= max ? full : main;
}

// Sentences added in order for as long as the description stays inside what Google shows.
export function fitDescription(sentences, max = DESCRIPTION_MAX) {
    let text = '';
    for (const sentence of sentences.filter(Boolean)) {
        const next = text ? `${text} ${sentence}` : sentence;
        if (next.length > max && text) break;
        text = next;
    }
    return text;
}

const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} & ${parts.at(-1)}` : parts[0] || '');

// The body length people mean by "size": nose to tail for most animals, height for the tall ones.
export function sizeOf(animal) {
    const length = fmtLength(animal.length_cm);
    const height = fmtLength(animal.height_cm);
    if (length && (!height || Number(animal.length_cm) >= Number(animal.height_cm))) return { ...length, word: animal.labels?.length ? 'in ' + animal.labels.length.toLowerCase() : 'long' };
    return height ? { ...height, word: 'tall' } : null;
}

// Animal page: the measurements people search for, by name, then the answers.
export function animalSeo(animal, total) {
    const unverified = new Set(animal.researched ? animal.profile?.unverifiedFacts || [] : []);
    const speed = unverified.has('speed_mps') ? null : fmtSpeed(animal.speed_mps);
    const bite = fmtBite(animal.bite_force_n);
    const weight = unverified.has('weight_kg') ? null : fmtWeight(animal.weight_kg);
    const size = sizeOf(animal);
    const topics = [speed && 'Speed', bite && 'Bite Force', 'Size', weight && 'Weight', 'Strength'].filter(Boolean);
    // Long names drop the least-searched topics first so the title stays inside 60 characters.
    for (const drop of ['Strength', 'Weight', 'Size']) {
        if (`${animal.name} Stats: ${list(topics)}`.length <= TITLE_MAX || topics.length <= 2) break;
        topics.splice(topics.indexOf(drop), 1);
    }
    const title = fitTitle(`${animal.name} Stats: ${list(topics)}`);
    const measured = list([speed && 'speed', weight && 'weight', bite && 'bite force'].filter(Boolean)).replace(' & ', ' and ');
    const description = asksHowStrong(animal.slug) ? fitDescription([
        `How strong is ${/^(?!eu)[aeiou]/i.test(animal.name) ? 'an' : 'a'} ${animal.name}?`,
        `Put it up against any of ${total - 1} animals and watch the fight.`,
        `See ${measured ? `its ${measured}, and ` : ''}what beats it.`
    ]) : fitDescription([
        `${animal.name} stats:${speed ? ` ${animal.labels?.speed?.toLowerCase() || 'top speed'} ${speed.metric} (${speed.imperial}),` : ''}${weight ? ` weight ${weight.metric} (${weight.imperial}),` : ''}${bite ? ` ${animal.labels?.bite?.toLowerCase() || 'bite force'} ${bite.metric},` : ''}${size ? ` ${size.metric} ${size.word},` : ''}`.replace(/,$/, '.'),
        `Strength: attack ${fmtScore(animal.attack)}/100, ranked #${statRank(animal, 'attack').rank} of ${total} animals (${animal.tier} tier).`,
        'Sources included.'
    ]);
    return { title, description, speed, bite, weight, size };
}

const facts = (animal) => [fmtWeight(animal.weight_kg)?.metric, qualified(fmtSpeed(animal.speed_mps), animal.labels?.speed)?.metric].filter(Boolean).join(', ');

// The other half of the matchup pages asks what only the page answers (title-try.mjs).
const asks = (a, b, result) => fitDescription(result.draw
    ? [`${a.name} vs ${b.name} is a draw in our model.`, 'Watch them fight, then add a second one and see who wins.', 'Free, no sign-up.']
    : [`How many ${plural(result.loser.name)} does it take to beat one ${result.winner.name}?`, 'Pick a side, watch them fight, then bring more until they win.', 'Free, no sign-up.']);

// Matchup page: the question as people ask it, then who wins and the two animals' numbers.
export function matchupSeo(a, b, result, slug, heading = null) {
    // A page with its own longer heading keeps the short form of the question.
    const title = fitTitle(heading ? `${heading}: Who Would Win?` : `${a.name} vs ${b.name}: Who Would Win${saysSimulator(slug) ? '? Fight Simulator' : ' in a Fight?'}`);
    const fa = facts(a);
    const fb = facts(b);
    const description = !heading && asksHowMany(slug) ? asks(a, b, result) : fitDescription([
        result.draw
            ? `${a.name} vs ${b.name}: dead even, a 50-50 fight in our model.`
            : `${a.name} vs ${b.name}: the ${result.winner.name} wins ${oddsInWords(result.odds)}% of fights in our model.`,
        fa && fb ? `${a.name}: ${fa}. ${b.name}: ${fb}.` : null,
        // only what the page has: no bite force unless both animals have a measured one
        `Size, ${a.bite_force_n > 0 && b.bite_force_n > 0 ? 'speed, bite force' : 'speed'} and all six battle stats compared.`
    ]);
    return { title, description };
}
