const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'astro/src/scripts/site.js'), 'utf8');
const { searchAnimals: search } = require('../astro/src/lib/animal-search.mjs');
const take = (name) => source.match(new RegExp(`(?:export )?function ${name}\\([\\s\\S]*?\\n\\}`))[0].replace('export ', '');
// `names` is lib/animal-names.mjs, which the page fetches when somebody opens the search.
const searchWith = (names) => runInNewContext(`${source.match(/^const VS_PATTERN.*$/m)[0]}
${source.match(/^const HUMAN_WORDS.*$/m)[0]}
${['fighterFrom', 'matchupFor'].map(take).join('\n')}
({ searchAnimals, matchupFor })`, { URLSearchParams, names, searchAnimals: search });
const { searchAnimals, matchupFor } = searchWith(null);
const animals = JSON.parse(fs.readFileSync(path.join(root, 'animal_stats.json'), 'utf8'));
const list = animals.map((animal, index) => ({ s: animal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), n: animal.name, sci: animal.scientific_name, r: index + 1, t: '', c: '', i: '' }));

test('"lion vs tiger", the search box\'s own example, is a lion and a tiger', () => {
    for (const query of ['lion vs tiger', 'lions vs tigers']) assert.match(matchupFor(list, query).title, /^African Lion vs (Siberian|Bengal) Tiger$/);
});

test('other names and a wrong letter still make a matchup', async () => {
    const { matchupFor: matchup } = searchWith(await import('../astro/src/lib/animal-names.mjs'));
    for (const [query, title] of [['killer whale vs great white', 'Orca vs Great White Shark'], ['100 gorilas vs hipo', '100 × Gorilla vs Hippopotamus'], ['brown bear vs mountain lion', 'Grizzly Bear vs Cougar'], ['lions vs wolves', /^African Lion vs .*Wolf$/]]) {
        const found = matchup(list, query)?.title;
        if (typeof title === 'string') assert.equal(found, title); else assert.match(found, title);
    }
    assert.match(matchup(list, 'lion vs tiger').title, /^African Lion vs (Siberian|Bengal) Tiger$/);
    assert.equal(matchup(list, 'xqzw vs lion'), null);
});

test('one word finds the animal before a longer name that starts with it', () => {
    for (const [query, name] of [['lion', /Lion$/], ['tiger', /Tiger$/], ['bear', /Bear$/], ['ant', / Ant$/], ['wolf', /Wolf$/]]) assert.match(searchAnimals(list, query)[0].n, name);
    assert.equal(searchAnimals(list, 'great white')[0].n, 'Great White Shark');
    assert.equal(searchAnimals(list, 'gorilla')[0].n, 'Gorilla');
});
