'use strict';

// The search boxes in Extreme Diff and You vs. your chat: another name, a plural or a typing mistake still finds the animal.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const lite = path.join(__dirname, '..', 'dist', 'data', 'animals-lite.json');
const built = { skip: !fs.existsSync(lite) && 'dist/ not built' };
const names = import('../astro/src/lib/animal-names.mjs');
// The site's own search, without the browser around it (searchAnimals in scripts/site.js).
const search = (list, query, limit) => list.filter((animal) => animal.n.toLowerCase().includes(query.toLowerCase())).slice(0, limit);

test('every other name leads to an animal we have, and none of them is a name already', built, async () => {
    const { NICKNAMES, ALONE, plain } = await names;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    const slugs = new Set(roster.map((animal) => animal.s));
    const taken = new Set(roster.map((animal) => plain(animal.n)));
    for (const [name, slug] of [...Object.entries(NICKNAMES), ...Object.entries(ALONE)]) {
        assert.ok(slugs.has(slug), `${name}: ${slug}`);
        assert.equal(plain(name), name, name);
        assert.ok(!taken.has(name), `${name} is on the list by that name`);
    }
});

test('the box puts the animal with that name first', built, async () => {
    const { lookUp } = await names;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    const first = (query) => lookUp(roster, query, search).found[0]?.s;
    for (const [query, slug] of Object.entries({ 'killer whale': 'orca', 'Killer Whales': 'orca', pitbull: 'american-pit-bull-terrier', 'mountain lion': 'cougar', geese: 'goose', bunny: 'rabbit', bunn: 'rabbit', gator: 'alligator', boa: 'boa-constrictor', wolves: 'gray-wolf' })) {
        if (query !== 'wolves') assert.equal(first(query), slug, query);
        else assert.ok(lookUp(roster, query, search).found.some((animal) => animal.s === slug));
    }
    for (const query of ['wolves!', 'ｗｏｌｖｅｓ', '"Wolves"']) assert.ok(lookUp(roster, query, search).found.some(({ s }) => s === 'gray-wolf'), query);
    assert.deepEqual(lookUp(roster, 'xyzzy', search), { found: [], word: 'xyzzy', sure: null });
});

test('a typing mistake finds up to three animals, and nonsense finds none', built, async () => {
    const { spelledLike } = await names;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    for (const [query, slug] of Object.entries({ gorila: 'gorilla', chetah: 'cheetah', leopord: 'leopard', orangatang: 'orangutan', girafe: 'giraffe', hipopotamus: 'hippopotamus', crocidile: 'saltwater-crocodile', grizly: 'grizzly-bear', 'german shepard': 'german-shepherd' })) {
        const close = spelledLike(roster, query);
        assert.ok(close.length <= 3 && close.some((animal) => animal.s === slug), `${query}: ${close.map((animal) => animal.s)}`);
    }
    for (const query of ['xyzzy', 'asdf', 'q', '', 'helicopter']) assert.deepEqual(spelledLike(roster, query), [], query);
});

test('a real animal we don’t have is no typing mistake for another one', built, async () => {
    const { meant } = await names;
    const roster = JSON.parse(fs.readFileSync(lite, 'utf8'));
    for (const word of ['mouse', 'salmon', 'oysters', 'Starfish', 'loon', 'crayfish']) assert.deepEqual(meant(roster, word, search), [], word);
    for (const [word, slug] of Object.entries({ mooose: 'moose', lepard: 'leopard', ladybird: 'ladybug', wasp: 'hornet' })) assert.ok(meant(roster, word, search).some(({ s }) => s === slug), word);
});
