'use strict';

const { randomInt } = require('node:crypto');
const { listAnimals, findAnimal } = require('./canonical-animals');
const { animalWord } = require('./names');

// Free profile avatars, not random card packs or paid rewards. Pig/boar
// relatives are excluded from automatic assignments, not manual selection.
const STARTER_ANIMALS = Object.freeze(listAnimals().filter((animal) =>
    !/\b(pig|pigs|hog|hogs|boar|boars|warthog|warthogs|peccary|peccaries)\b/i.test(animal.name)
    && !/\b(Sus|Suidae|Phacochoerus|Potamochoerus|Pecari|Tayassu)\b/i.test(animal.scientific_name || '')
));

// An account that starts with a name like Capybara27 also starts with that animal as its picture.
const NAMED_ANIMALS = Object.freeze(STARTER_ANIMALS.filter((animal) => animalWord(animal.name)));

function pick(list) {
    if (!list.length) throw new Error('No eligible profile animals');
    return list[randomInt(list.length)].name;
}
const randomProfileAnimal = () => pick(STARTER_ANIMALS);
const randomNamedAnimal = () => pick(NAMED_ANIMALS);

function canonicalProfileAnimal(value) {
    return typeof value === 'string' ? findAnimal(value)?.name || null : null;
}

module.exports = { NAMED_ANIMALS, STARTER_ANIMALS, randomNamedAnimal, randomProfileAnimal, canonicalProfileAnimal };
