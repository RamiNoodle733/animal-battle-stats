// The Human at build time: the same average adult man as the Versus screen
// (scripts/human.js), shaped like a catalog animal so the matchup components can
// render him, plus the "Human vs ..." pages people search for ("can a human
// beat a gorilla", "how many men to beat a gorilla"). Humans are never listed
// or ranked with the animals.
import { HUMAN } from '../scripts/human.js';
import { getAnimal, MODEL, traitsFor } from './catalog.js';
import { fewest } from './tale.mjs';

export const HUMAN_FIGHTER = Object.freeze({
    name: 'Human',
    slug: 'human',
    human: true,
    scientific_name: 'Homo sapiens',
    type: 'Human',
    class: 'Human',
    biome: 'arena',
    tier: 'H',
    rank: null,
    powerIndex: HUMAN.p,
    attack: HUMAN.atk,
    defense: HUMAN.def,
    agility: HUMAN.agi,
    stamina: HUMAN.sta,
    intelligence: HUMAN.int,
    special: HUMAN.spl,
    weight_kg: HUMAN.w,
    traits: traitsFor('Human'),
    height_cm: HUMAN.ht,
    length_cm: null,
    speed_mps: HUMAN.v,
    bite_force_n: HUMAN.bf,
    lifespan_years: HUMAN.ls,
    special_abilities: HUMAN.ab,
    profile: {},
    img: Object.freeze({ src: HUMAN.m, master: HUMAN.m, thumb: HUMAN.m, width: 200, height: 480, variants: [], ar: HUMAN.ar, k: HUMAN.k })
});

// Opponents with a "Human vs" page: the matchups people ask about most.
const OPPONENTS = [
    'gorilla', 'chimpanzee', 'orangutan', 'baboon', 'mandrill', 'grizzly-bear', 'polar-bear', 'black-bear', 'african-lion',
    'siberian-tiger', 'jaguar', 'leopard', 'cougar', 'cheetah', 'gray-wolf', 'hyena', 'german-shepherd', 'american-pit-bull-terrier',
    'rottweiler', 'kangaroo', 'ostrich', 'cassowary', 'emu', 'saltwater-crocodile', 'alligator', 'great-white-shark', 'orca',
    'hippopotamus', 'african-elephant', 'rhinoceros', 'cape-buffalo', 'moose', 'bison', 'wild-boar', 'red-deer', 'camel', 'walrus',
    'king-cobra', 'black-mamba', 'komodo-dragon', 'green-anaconda'
];
export const HUMAN_OPPONENTS = OPPONENTS.map(getAnimal).filter(Boolean);
export const humanPairSlug = (animal) => `human-vs-${animal.slug}`;

// Chance that `count` average men beat one of this animal (group-fight model).
export function humansWin(animal, count) {
    return MODEL.compareGroups(HUMAN_FIGHTER, animal, count, 1).probability;
}

export const humanPercent = (animal, count = 1) => MODEL.percent(MODEL.compareGroups(HUMAN_FIGHTER, animal, count, 1).margin);

// The fewest men who win, and the fewest of the animal when one man does: the number on the button after the fight. 0: not even a million.
export const menToWin = (animal) => (menWin(animal, 1) ? 1 : fewest((count) => menWin(animal, count)));
export const animalsToWin = (animal) => fewest((count) => MODEL.outcome(MODEL.compareGroups(HUMAN_FIGHTER, animal, 1, count).probability) === 'right');
const menWin = (animal, count) => MODEL.outcome(humansWin(animal, count)) === 'left';

const ladder = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
export function menChoices(animal, enough = menToWin(animal)) {
    if (enough <= 1) return [];
    const losses = ladder.filter(n => n < enough && MODEL.outcome(humansWin(animal, n)) === 'right');
    const wins = ladder.filter(n => n >= enough);
    const take = Math.max(2, 4 - wins.length);
    return [...losses.slice(-take), ...wins].slice(0, 4);
}

// The fewest men near-certain to win (0.9 for 9 times out of 10); null past a million.
export function humansNeeded(animal, target) {
    if (humansWin(animal, 1) >= target) return 1;
    let low = 1;
    let high = 1000000;
    if (humansWin(animal, high) < target) return null;
    while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        if (humansWin(animal, mid) >= target) high = mid;
        else low = mid;
    }
    return high;
}
