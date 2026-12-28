import { NEVER_OURS } from './extreme-diff.mjs';

export const allowedName = slug => !NEVER_OURS.includes(slug);
export const article = word => (/^(?!eur)[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
// Keep places, demonyms and names intact in the middle of a sentence.
const proper = new Set([
    'African', 'Africanized', 'Amazon', 'American', 'Arctic', 'Asian', 'Bactrian', 'Belgian', 'Bengal',
    'Brazilian', 'Cape', 'Caucasian', 'Ethiopian', 'Eurasian', 'Gaboon', 'Galapagos', 'German', 'Gila',
    'Goliath', 'Guinea', 'Hercules', 'Indian', 'Japanese', 'Kangal', 'Kodiak', 'Komodo', 'Maine', 'Coon',
    'Malinois', 'Mexican', 'Nile', "Pallas's", 'Philippine', 'Rottweiler', "Russell's", 'Russian',
    'Siberian', 'South', "Steller's", 'Sydney', 'Syrian', 'Tasmanian', 'Tibetan'
]);
export function called(land, slug) {
    if (!allowedName(slug)) return 'animal';
    const animal = land.get(slug);
    return (animal.name ?? animal.n).split(' ').map(word => proper.has(word) ? word : word.toLowerCase()).join(' ');
}
