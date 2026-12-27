import { clean, flat } from './rare.mjs';

// General farm terms and familiar names without a measured breed entry.
const FARM = [
    ['Cow', /^(dairy|beef|milk)( cows?| cattle| bulls?)?$/],
    ['Goat', /^dwarf goats?$/],
    ['Sheep', /^black sheep$/],
    ['Chicken', /^(hens?|roosters?)$/],
    ['Duck', /^(mallards?( ducks?)?|khaki campbell ducks?)$/],
    // The exact dictionary entries for these two are wild animals.
    ['Domestic Crested duck', /^crested ducks?$/],
    ['Tunisian Barbarin sheep', /^barbary sheep$/],
    ['Turkey', /^((heritage|white) turkeys?|gobblers?|tom turkeys?)$/],
    ['Rabbit', /^lop (rabbits?|bunny|bunnies)$/]
];

// The general dictionary sends "buffalo" to bison. Use the local species where that would be misleading.
export function traitWord(id, typed) {
    const word = flat(clean(typed));
    // "Pigeon" on its own is filed under Dove. A farm keeps domestic pigeons.
    if (id === 'farm' && /^pigeons?$/.test(word)) return 'Domestic pigeon';
    if (id === 'farm') for (const [plain, breed] of FARM) if (breed.test(word)) return plain;
    if (!/^buffalo(?:es|s)?$/.test(word)) return typed;
    if (id === 'africa') return 'African buffalo';
    if (id === 'asia' || id === 'farm') return 'Water buffalo';
    return typed;
}
