// "Is the Polar Bear endangered?" answered in the first word, from the IUCN's own category (data/iucn-status.json). "species" is what the
// IUCN rates when the animal is one form of it: it lists the brown bear, not the grizzly.
const list = (name, status, species) => `The IUCN Red List has ${species ? `its species, the ${species},` : `the ${name}`} as ${status}`;

const ANSWERS = {
    Extinct: () => 'It is extinct.',
    'Critically Endangered': (...animal) => `Yes. ${list(...animal)}, the last step before extinct in the wild.`,
    Endangered: (...animal) => `Yes. ${list(...animal)}.`,
    Vulnerable: (...animal) => `Not yet, but it is at risk. ${list(...animal)}, one step below Endangered.`,
    'Near Threatened': (...animal) => `No, but it is getting close. ${list(...animal)}, two steps below Endangered.`,
    'Least Concern': (...animal) => `No. ${list(...animal)}.`,
    'Data Deficient': (...animal) => `Nobody can say for sure. ${list(...animal)}.`,
    'Not Evaluated': (name) => `Nobody has rated it yet: the ${name} isn't on the IUCN Red List.`,
    Domesticated: (name) => `No. The ${name} is a domestic animal, so the IUCN Red List doesn't rate it.`
};

export const STATUSES = Object.keys(ANSWERS);

// "The species is Vulnerable on the IUCN Red List (2016)." says nothing new after the answer: without the words of such a line nothing is left.
const RATED = new RegExp(`\\b(?:${[...STATUSES, 'Not applicable'].join('|')})\\b`, 'gi');
const FILLER = /\b(?:the|a|an|it|its|is|are|as|by|on|in|of|and|to|IUCN|Red List|BirdLife|International|species|animal|breed|wild|global(?:ly)?|current(?:ly)?|wide(?:ly|spread)|generally|major|sources?|status|assessment|assessed|assigned|listed|lists|list|treated|classified|rated|identifies)\b|\b(?:19|20)\d\d\b/gi;
function repeats(sentence, name, status) {
    const named = sentence.match(RATED);
    // Another category is news: "Mountain gorillas are Endangered."
    if (!named || sentence.length > 90 || named.some((one) => ![status.toLowerCase(), 'not applicable'].includes(one.toLowerCase()))) return false;
    if (sentence.search(RATED) === 0) return true;
    const own = new RegExp(`\\b(?:${name.split(/[^\p{L}]+/u).filter(Boolean).join('|')})s?\\b`, 'giu');
    return sentence.replace(RATED, '').replace(own, '').replace(FILLER, '').replace(/[^\p{L}]/gu, '').length < 10;
}

// The answer, then as many whole sentences of what the report says as fit.
export function isEndangered(name, { conservationStatus: status, conservationSpecies: species } = {}, text = '', max = 420) {
    if (!ANSWERS[status]) return '';
    let answer = ANSWERS[status](name, status, species);
    // "the U.S. Endangered Species Act", "E. voltai" and "(Fukushima et al. 2019)" are no ends of a sentence.
    for (const sentence of String(text).split(/(?<=[.!?])(?<!\b(?:[A-Z]|al)\.)\s+(?=[A-Z0-9])/)) {
        if (repeats(sentence, name, status)) continue;
        if (!sentence || answer.length + sentence.length + 1 > max) break;
        answer += ` ${sentence}`;
    }
    return answer;
}
