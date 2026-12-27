import { clean, flat } from './rare.mjs';

// Breeds of farm animals have no names of their own in the dictionary: a Holstein is a cow.
const BREEDS = [
    ['Cow', /^(holstein( friesian)?|friesian|(black |red )?angus|hereford|jersey|guernsey|ayrshire|charolais|limousin|simmental|brown swiss|brahman|texas longhorn|longhorn|galloway|shorthorn|dairy|beef|milk)( cows?| cattle| bulls?)?$/],
    ['Goat', /^((boer|nubian|anglo nubian|pygmy|nigerian dwarf|angora|alpine|saanen|toggenburg|lamancha|fainting|dwarf)( goats?)|boer|saanen)$/],
    ['Sheep', /^((merino|suffolk|dorset|cheviot|shetland|dorper|icelandic|romney|jacob|leicester|texel|black|blackface|valais blacknose)( sheep)|merinos?|dorper)$/],
    ['Chicken', /^((leghorn|rhode island red|silkie|bantam|plymouth rock|orpington|buff orpington|brahma|cochin|wyandotte|cornish|australorp|sussex|jersey giant|ayam cemani|polish)( chickens?| hens?| roosters?)?|leghorns|silkies|bantams)$/],
    ['Duck', /^(mallards?( ducks?)?|(khaki campbell|call|cayuga)( ducks?))$/],
    ['Goose', /^(african (goose|geese))$/],
    ['Turkey', /^((bronze|heritage|white|bourbon red)( turkeys?)|gobblers?|tom turkeys?)$/],
    ['Rabbit', /^((holland lop|mini lop|lop|flemish giant|netherland dwarf|lionhead|angora|english angora|rex|dutch|new zealand)( rabbits?| bunny| bunnies)|holland lop|mini lop|flemish giant|netherland dwarf)$/]
];

// The general dictionary sends "buffalo" to bison. Use the local species where that would be misleading.
export function traitWord(id, typed) {
    const word = flat(clean(typed));
    // "Pigeon" on its own is filed under Dove. A farm keeps domestic pigeons.
    if (id === 'farm' && /^pigeons?$/.test(word)) return 'Domestic pigeon';
    if (id === 'farm') for (const [plain, breed] of BREEDS) if (breed.test(word)) return plain;
    if (!/^buffalo(?:es|s)?$/.test(word)) return typed;
    if (id === 'africa') return 'African buffalo';
    if (id === 'asia' || id === 'farm') return 'Water buffalo';
    return typed;
}
