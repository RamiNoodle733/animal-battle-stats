'use strict';

// How many of the loser it takes, and the sentence over the tape of a fight (astro/src/lib/tale.mjs).
const assert = require('node:assert/strict');
const test = require('node:test');
const tale = import('../astro/src/lib/tale.mjs');

test('the smallest number that wins', async () => {
    const { fewest } = await tale;
    for (const need of [2, 3, 7, 64, 378, 8874, 646870]) assert.equal(fewest((count) => count >= need), need);
    assert.equal(fewest((count) => count >= 9, 4), 9, 'from the number that is already there');
    assert.equal(fewest(() => false), 0, 'not even a million');
    assert.equal(fewest(() => true, 1000000), 0, 'no more fit in');
    let asked = 0;
    fewest((count) => { asked += 1; return count >= 646870; });
    assert.ok(asked < 25, `asked the model ${asked} times`);
});

test('two animals in one sentence', async () => {
    const { inShort } = await tale;
    const bear = { name: 'Polar Bear', weight: 500, speed: 8.9, attack: 74, defense: 67, agility: 62, stamina: 88, intelligence: 73 };
    const tiger = { name: 'Siberian Tiger', weight: 190, speed: 16.7, attack: 73, defense: 55, agility: 84, stamina: 62, intelligence: 66 };
    const says = (one, other, words) => { assert.equal(inShort(one, other), words); assert.equal(inShort(other, one), words, 'the same from the other side'); };
    says(bear, tiger, 'The Polar Bear is 2.6 times as heavy, the Siberian Tiger is 1.9 times as fast.');
    says(bear, { ...tiger, speed: null }, 'The Polar Bear is 2.6 times as heavy, but the Siberian Tiger is more agile.');
    says(bear, { ...tiger, speed: null, stamina: 97 }, 'The Polar Bear is 2.6 times as heavy, but the Siberian Tiger is more agile.');
    says(bear, { ...tiger, speed: null, agility: 60, stamina: 97 }, 'The Polar Bear is 2.6 times as heavy, but the Siberian Tiger has more stamina.');
    says(bear, { ...tiger, speed: null, agility: 60 }, 'The Polar Bear is 2.6 times as heavy as the Siberian Tiger.');
    says(bear, { ...tiger, speed: 4 }, 'The Polar Bear is 2.6 times as heavy as the Siberian Tiger and 2.2 times as fast.');
    says(bear, { ...tiger, speed: 9 }, 'The Polar Bear is 2.6 times as heavy as the Siberian Tiger, and about as fast.');
    says(bear, { ...tiger, weight: 495 }, 'They weigh about the same, but the Siberian Tiger is 1.9 times as fast.');
    says(bear, { ...tiger, weight: 495, speed: 0 }, 'They weigh about the same.');
    says(bear, { ...tiger, weight: 250, speed: undefined }, 'The Polar Bear is twice as heavy, but the Siberian Tiger is more agile.');
    says({ ...bear, weight: 119283 }, { ...tiger, weight: 1 }, 'The Polar Bear is 120,000 times as heavy, the Siberian Tiger is 1.9 times as fast.');
    says({ name: 'Kraken' }, bear, '');
});
