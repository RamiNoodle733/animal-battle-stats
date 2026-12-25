'use strict';

// data/art-facing.json says which photos look left, and lib/challenge.mjs turns the two in a fight to look at each other.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { left } = require('../data/art-facing.json');
const { mirrorArt } = require('../lib/challenge.mjs');
const { slugify } = require('../lib/animal-metrics');

test('two animals in a fight look at each other', () => {
    // [slug, looks left]
    for (const [slug, looksLeft] of [['siberian-tiger', true], ['ladybug', true], ['gray-wolf', false], ['meerkat', false], ['human', false]]) {
        assert.equal(mirrorArt(slug, 'a'), looksLeft, `${slug} on the left looks right`);
        assert.equal(mirrorArt(slug, 'b'), !looksLeft, `${slug} on the right looks left`);
    }
});

test('the list of photos that look left names real animals once, in order', () => {
    const slugs = new Set(require('../animal_stats.json').map(({ name }) => slugify(name)));
    assert.deepEqual(left.filter((slug) => !slugs.has(slug)), []);
    assert.deepEqual(left, [...new Set(left)].sort());
});
