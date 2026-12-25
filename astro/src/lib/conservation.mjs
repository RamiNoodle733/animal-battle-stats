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

// The answer, then as many whole sentences of what the report says as fit; not the one that only repeats the category.
export function isEndangered(name, { conservationStatus: status, conservationSpecies: species } = {}, text = '', max = 420) {
    if (!ANSWERS[status]) return '';
    let answer = ANSWERS[status](name, status, species);
    for (const sentence of String(text).split(/(?<=[.!?])\s+(?=[A-Z0-9])/)) {
        if (sentence.length < 90 && /IUCN|Red List|^Domesticated|^Not Evaluated|^Not applicable/.test(sentence)) continue;
        if (!sentence || answer.length + sentence.length + 1 > max) break;
        answer += ` ${sentence}`;
    }
    return answer;
}
