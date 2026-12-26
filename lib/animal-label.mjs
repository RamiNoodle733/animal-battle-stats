// "Gorilla" -> "Gorillas", "Gray Wolf" -> "Gray Wolves"; the last word only.
const SAME = new Set(['fish', 'sheep', 'deer', 'moose', 'bison', 'buffalo', 'squid', 'salmon', 'trout', 'shrimp', 'elk', 'swine', 'cattle', 'catfish', 'swordfish', 'tuna', 'pike', 'carp', 'grouper', 'sunfish', 'goldfish', 'piranha']);
const IRREGULAR = { wolf: 'wolves', mouse: 'mice', goose: 'geese', ox: 'oxen', human: 'humans', louse: 'lice', calf: 'calves', octopus: 'octopuses' };
export function plural(name) {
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
