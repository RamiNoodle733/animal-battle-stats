const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { searchAnimals } = require('../astro/src/lib/animal-search.mjs');
const { matchupFor, suggestion } = require('../astro/src/lib/quick-search.mjs');
const animals = JSON.parse(fs.readFileSync(path.join(root, 'animal_stats.json'), 'utf8'));
const list = animals.map((animal, index) => ({ s: animal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), n: animal.name, sci: animal.scientific_name, r: index + 1, t: '', c: '', i: '' }));

test('"lion vs tiger", the search box\'s own example, is a lion and a tiger', () => {
    for (const query of ['lion vs tiger', 'lions vs tigers']) assert.match(matchupFor(list, query).title, /^African Lion vs (Siberian|Bengal) Tiger$/);
});

test('other names and a wrong letter still make a matchup', () => {
    const matchup = matchupFor;
    for (const [query, title] of [['killer whale vs great white', 'Orca vs Great White Shark'], ['100 gorilas vs hipo', '100 × Gorilla vs Hippopotamus'], ['brown bear vs mountain lion', 'Grizzly Bear vs Cougar'], ['lions vs wolves', /^African Lion vs .*Wolf$/]]) {
        const found = matchup(list, query)?.title;
        if (typeof title === 'string') assert.equal(found, title); else assert.match(found, title);
    }
    assert.match(matchup(list, 'lion vs tiger').title, /^African Lion vs (Siberian|Bengal) Tiger$/);
    assert.equal(matchup(list, 'xqzw vs lion'), null);
});

test('game names lead to the right page in each language without replacing animal matches', () => {
    const languages = require('../data/tongues/guides/lines.json');
    assert.equal(Object.keys(languages).length, 9);
    for (const [lang, lines] of Object.entries(languages)) {
        assert.deepEqual(Object.keys(lines).sort(), Object.keys(languages.en).sort());
        for (const [query, slug] of [
            ['feral', 'tier-list/feral-animal-survival'], [' FERAL  animal survival ', 'tier-list/feral-animal-survival'],
            ['savannah life', 'tier-list/savannah-life'], ['pixel savannah', 'tier-list/pixel-savannah'], ['extreme diff', 'extreme-diff'], ['one ton', 'one-ton'],
            ['rare spawn', 'rare-spawn'], ['mystery fighter', 'mystery-fighter'], ['krillion', 'games-like-krillion']
        ]) {
            const { row, matchup } = suggestion(list, query, lang);
            assert.equal(matchup, null);
            assert.ok(row.includes(`href="/${slug}"`) && row.includes(`lang="${lang}"`), query);
            assert.match(row, /class="sr-meta"[^>]*>[^<]+</);
            if (query === 'krillion') assert.match(row, />Games like Krillion</);
        }
    }
    for (const q of ['', 'lion', 'killer whale', 'feral cat', 'xqzw']) assert.equal(suggestion(list, q, 'en').row, '');
});

test('one word finds the animal before a longer name that starts with it', () => {
    for (const [query, name] of [['lion', /Lion$/], ['tiger', /Tiger$/], ['bear', /Bear$/], ['ant', / Ant$/], ['wolf', /Wolf$/]]) assert.match(searchAnimals(list, query)[0].n, name);
    assert.equal(searchAnimals(list, 'great white')[0].n, 'Great White Shark');
    assert.equal(searchAnimals(list, 'gorilla')[0].n, 'Gorilla');
});
