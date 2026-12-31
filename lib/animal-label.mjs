// Keep places, demonyms and names intact in the middle of a sentence.
const proper = new Set([
    'African', 'Africanized', 'Amazon', 'American', 'Antarctic', 'Arctic', 'Asian', 'Asiatic', 'Atlantic',
    'Australian', 'Bactrian', 'Belgian', 'Bengal', 'Brazilian', 'California', 'Canadian', 'Cape', 'Caucasian',
    'Chinese', 'Coon', 'Ethiopian', 'Eurasian', 'European', 'Gaboon', 'Galapagos', 'German', 'Gila',
    'Goliath', 'Greenland', 'Guinea', 'Hercules', 'Humboldt', 'Indian', 'Indo', 'Japanese', 'Kangal',
    'Kodiak', 'Komodo', 'Maine', 'Malayan', 'Malinois', 'Mexican', 'Nile', 'Pacific', "Pallas's", 'Persian',
    'Philippine', 'Portuguese', 'Rottweiler', "Russell's", 'Russian', 'Siberian', 'South', "Steller's",
    'Sumatran', 'Sydney', 'Syrian', 'Tasmanian', 'Tibetan'
]);
export const common = name => name.split(' ').map(word => proper.has(word) ? word : word.toLowerCase()).join(' ');

// Keep the English search experiment's descriptions and FAQ questions unchanged.
const SAME = new Set(['fish', 'sheep', 'deer', 'moose', 'bison', 'buffalo', 'squid', 'salmon', 'trout', 'shrimp', 'elk', 'swine', 'cattle', 'catfish', 'swordfish', 'tuna', 'pike', 'carp', 'grouper', 'sunfish', 'goldfish', 'piranha']);
const IRREGULAR = { wolf: 'wolves', mouse: 'mice', goose: 'geese', ox: 'oxen', human: 'humans', louse: 'lice', calf: 'calves', octopus: 'octopuses' };
export function searchPlural(name) {
    const words = String(name).split(' ');
    const last = words.pop();
    const lower = last.toLowerCase();
    let out;
    if (SAME.has(lower)) out = last;
    else if (IRREGULAR[lower]) out = last.charAt(0) + IRREGULAR[lower].slice(1);
    else if (/(s|x|z|ch|sh)$/i.test(last)) out = `${last}es`;
    else if (/[^aeiou]y$/i.test(last)) out = `${last.slice(0, -1)}ies`;
    else out = `${last}s`;
    return [...words, out].join(' ');
}

export function plural(name) {
    if (/fish$|\b(?:reindeer|malinois)$/i.test(name)) return name;
    if (/\baardwolf$/i.test(name)) return name.slice(0, -1) + 'ves';
    return searchPlural(name);
}
