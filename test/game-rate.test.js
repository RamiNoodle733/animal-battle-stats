'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rating, nextAnimal, playerList, progress, TIERS } = require('../astro/src/lib/game-rate.mjs');

test('S through F award five through zero points, halfway rounds up', () => {
    for (const [index, tier] of [...TIERS].entries()) {
        const counts = Array(6).fill(0);
        counts[index] = 3;
        assert.deepEqual(rating(counts), { tier, average: 5 - index, votes: 3 });
    }
    assert.deepEqual(rating([1, 0, 0, 0, 0, 1]), { tier: 'B', average: 2.5, votes: 2 });
    assert.equal(rating([0, 0, 0, 0, 1, 2]).tier, 'F');
    assert.equal(rating().tier, null);
});

const slugs = ['lion', 'bear', 'wolf', 'elk', 'otter'];
const animals = {
    lion: [0, 0, 3, 1, 0, 0],
    bear: [0, 1, 2, 0, 0, 0],
    wolf: [0, 0, 0, 0, 0, 3],
    elk: [2, 0, 0, 0, 0, 0]
};

test('fewest votes first, then roster order, excluding both rated and skipped', () => {
    const rated = new Set();
    const skipped = new Set();
    const next = () => nextAnimal(slugs, animals, rated, skipped);
    assert.equal(next(), 'otter');
    skipped.add('otter');
    assert.equal(next(), 'elk');
    rated.add('elk');
    assert.equal(next(), 'bear');
    skipped.add('bear');
    assert.equal(next(), 'wolf');
    rated.add('wolf');
    assert.equal(next(), 'lion');
    rated.add('lion');
    assert.equal(next(), undefined);
});

test('20 players open the board, three votes put an animal on it, averages break tier ties', () => {
    assert.match(progress(0), /^Nobody has rated yet/);
    assert.match(progress(19), /^19 of 20 players have rated so far/);
    assert.equal(playerList(slugs, { people: 19, animals }), null);
    for (const people of [20, 24]) {
        const { ranked, waiting } = playerList(slugs, { people, animals });
        assert.deepEqual(ranked.map(({ slug, tier, votes }) => [slug, tier, votes]), [['bear', 'B', 3], ['lion', 'B', 4], ['wolf', 'F', 3]]);
        assert.deepEqual(waiting, ['elk', 'otter']);
    }
});
