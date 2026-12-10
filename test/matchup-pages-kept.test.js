'use strict';
// Pinned matchup pages keep their address: the 912 published before the December 2026
// accuracy pass, and any published since that a data correction would have dropped
// (data/matchup-pages-frozen.json, astro/src/lib/matchups.js). The page check skips
// without a build.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const published = require('../data/matchup-pages-frozen.json');
const roster = require('../animal_stats.json');
const { slugify } = require('../lib/animal-metrics');

const dist = path.join(__dirname, '..', 'dist', 'compare');
const built = fs.existsSync(dist);

test('the list of published matchup pages is intact', () => {
    assert.ok(published.pairs.length >= 929, 'entries are never removed');
    const slugs = new Set(roster.map((animal) => slugify(animal.name)));
    const seen = new Set();
    for (const [first, second] of published.pairs) {
        assert.ok(slugs.has(first) && slugs.has(second), `${first} / ${second} are roster animals`);
        const id = [first, second].sort().join('|');
        assert.ok(!seen.has(id), `${first} / ${second} is listed once`);
        seen.add(id);
    }
});

test('every published matchup page is still built at its address', { skip: !built && 'dist/ not built' }, () => {
    const missing = published.pairs.map(([first, second]) => `${first}-vs-${second}`).filter((slug) => !fs.existsSync(path.join(dist, `${slug}.html`)));
    assert.deepEqual(missing, []);
});
