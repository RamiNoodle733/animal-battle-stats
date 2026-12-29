'use strict';

// American football is off the site since December 28, 2026. The old addresses lead to the animal bracket, and whoever finished the old
// bracket keeps it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../js/battle-engine.js');
const { rankAnimals } = require('../lib/animal-metrics.js');
const { traitsFor } = engine.traitIndex(require('../data/battle-traits.json'));
const { playoffs } = require('../astro/src/lib/nfl.mjs');
const { encode } = require('../astro/src/lib/bracket.mjs');
const { setFrom } = require('../astro/src/lib/extreme-sets.mjs');
const { bracketResult } = require('../lib/game-replay.mjs');
const { finished } = require('../lib/bracket.js');
const models = new Map(rankAnimals(require('../animal_stats.json')).map((one) => [one.slug, { ...one, traits: traitsFor(one.name), img: {} }]));
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const files = (dir, kind) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter((name) => kind.test(name)).map((name) => path.join(dir, name));
const WORDS = /\bNFL\b|nfl-mascots|Super Bowl|[Ff]ootball fan|[Ss]eahawks/;
// A small photo inside a page is thousands of random letters, and three of them can be anything.
const words = (file) => read(file).replace(/data:[\w/+.-]+;base64,[\w+/=]+/g, '');

test('the old addresses lead to the animal bracket for now', () => {
    const { redirects } = JSON.parse(read('vercel.json'));
    for (const source of ['/nfl-mascots', '/nfl-mascots/bracket']) {
        assert.deepEqual(redirects.find((one) => one.source === source), { source, destination: '/animal-bracket', permanent: false });
    }
});

test('no page, menu, news line or theme speaks of it', () => {
    for (const dir of ['pages', 'components', 'layouts', 'scripts']) {
        for (const file of files('astro/src/' + dir, /\.(astro|js|mjs|ts)$/)) assert.doesNotMatch(read(file), WORDS, file);
    }
    for (const file of ['data/news-lines.json', 'data/page-updates.json']) assert.doesNotMatch(read(file), WORDS, file);
    assert.equal(setFrom('#nfl'), null);
});

test('the built site has none of it, also for searches', { skip: !fs.existsSync(path.join(root, 'dist/sitemap.xml')) && 'dist/ not built' }, () => {
    for (const file of [...files('dist', /\.(html|xml|txt)$/), ...files('dist/_astro', /\.js$/)]) assert.ok(!WORDS.test(words(file)), file);
    assert.ok(!fs.existsSync(path.join(root, 'dist/nfl-mascots.html')));
});

test('a bracket finished on those two days still counts', () => {
    const fights = playoffs(engine, models);
    const perfect = { id: 'nfl', picks: encode(fights.map(({ pair, winner }) => pair.indexOf(winner))) };
    assert.deepEqual(finished([perfect, perfect, { id: 1, picks: '0000' }]), ['nfl', 1]);
    assert.deepEqual(bracketResult(perfect, models), { right: 15, champion: true });
    for (const bad of [{ id: 'nfl', picks: '8000' }, { id: 'nfl', picks: 1234 }]) {
        assert.deepEqual(finished([bad]), []);
        assert.equal(bracketResult(bad, models), null);
    }
});
