'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { bookOf, keyOf } = require('../astro/src/lib/rare.mjs');
const { lookUp, meant } = require('../astro/src/lib/animal-names.mjs');
const { searchAnimals } = require('../astro/src/lib/animal-search.mjs');
const { notHere } = require('../astro/src/scripts/real-animal.js');
const { closeNames } = require('../astro/src/lib/animal-misses.mjs');
const { options, otherNames } = require('../astro/src/scripts/animal-options.js');
const profiles = require('../data/animal-profiles.json').animals;
const folder = path.join(__dirname, '../data/rare/names');
let roster, table, aliases;

test.before(async () => {
    // Exercise the two Astro endpoints even in a checkout without built images.
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name.endsWith('.cache/image-variants/manifest.json')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
            const result = next(name, context);
            return name.endsWith('.json') ? { ...result, importAttributes: { type: 'json' } } : result;
        }
    });
    try {
        roster = await require('../astro/src/pages/data/animals-lite.json.js').GET().json();
        table = await require('../astro/src/pages/data/rare/roster.json.js').GET().json();
        aliases = await otherNames();
    } finally {
        hooks.deregister();
    }
});

test('each species in the book finds the right fighter first', () => {
    const book = bookOf(...fs.readdirSync(folder).map(file => JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'))));
    const missing = new Set(['wild-boar', 'armadillo', 'dragonfly', 'praying-mantis', 'camel-spider', 'dumbo-octopus', 'bombardier-beetle', 'mosquito']);
    const exceptions = {
        'fighting-bull': 'Cattle is broader than a fighting bull',
        'fancy-rat': 'Brown rat includes wild rats',
        'africanized-honey-bee': 'Honey bee does not identify the hybrid',
        'maine-coon': 'Cat belongs to House Cat',
        'black-panther': 'Leopard has its own entry',
        python: 'Reticulated Python has its own entry',
        anaconda: 'Green Anaconda has its own entry',
        'bengal-tiger': 'The first record is Tiger, which already finds Siberian Tiger'
    };
    for (const animal of roster) {
        const sci = profiles[animal.s].scientificName;
        const records = book.get(keyOf(sci)) || book.get(keyOf(sci.split(' ').slice(0, 2).join(' ')));
        if (!records) {
            assert.ok(missing.delete(animal.s), sci);
            continue;
        }
        if (sci === 'Canis familiaris' || exceptions[animal.s]) continue; // Dog cannot pick a breed.
        const name = records[0].animal[0];
        assert.equal(lookUp(roster, name, searchAnimals).found[0]?.s, animal.s, name);
        assert.equal(table[name], animal.s, name);
    }
    assert.equal(missing.size, 0);
    for (const name of ['Cattle', 'Dog', 'Brown rat', 'Honey bee']) assert.equal(table[name], undefined, name);
});

test('complete names, prefixes, plurals, typos and existing favorites', () => {
    const first = query => meant(roster, query, searchAnimals)[0]?.s;
    for (const animal of roster) {
        assert.equal(first(animal.n), animal.s, animal.n);
        assert.ok(!animal.o || animal.o.length <= 5);
        for (const name of animal.o || []) {
            assert.equal(searchAnimals(roster, name)[0].s, animal.s, name);
            assert.equal(lookUp(roster, name, searchAnimals).sure?.s, animal.s, name);
        }
    }
    for (const [query, slug] of Object.entries({
        'spotted hy': 'hyena', 'spotted hyena': 'hyena', 'laughing hyena': 'hyena', 'spotted hyenas': 'hyena',
        'giant pacific octopus': 'octopus', 'american bison': 'bison', 'american black bear': 'black-bear',
        'american alligator': 'alligator', 'african bush elephant': 'african-elephant', 'common raven': 'raven',
        muskox: 'musk-ox', dromedary: 'camel', 'plains zebra': 'zebra', 'red kangaroo': 'kangaroo',
        'great hammerhead': 'hammerhead-shark', 'siamese fighting fish': 'betta-fish', 'california condor': 'condor', 'eastern gorilla': 'gorilla',
        bear: 'polar-bear', lion: 'african-lion', 'killer whale': 'orca', 'mountain lion': 'cougar', wolves: 'gray-wolf',
        gorila: 'gorilla', chetah: 'cheetah', bull: 'fighting-bull', tiger: 'siberian-tiger', penguin: 'emperor-penguin'
    })) assert.equal(first(query), slug, query);
    assert.equal(lookUp(roster, 'spotted hy', () => []).found[0].s, 'hyena');
    const clash = [{ n: 'Other', s: 'other', o: ['real'], r: 1 }, { n: 'Real', s: 'real', r: 2 }];
    assert.equal(lookUp(clash, 'real', searchAnimals).found[0].s, 'real');
    for (const row of [{ s: 'hyena', n: 'Hyena' }, { s: 'hyena', name: 'Hyena' }]) {
        assert.equal(options([row], aliases, 'spotted hy')[0], row);
    }
});

test('translated boxes still prefer local names and also recognize the English names', () => {
    const { makeTongue } = require('../astro/src/lib/tongue-finder.mjs');
    const { speak, named } = require('../astro/src/lib/tongue.mjs');
    try {
        for (const code of ['es', 'ja']) {
            const file = require(`../data/tongues/${code}.json`);
            speak(code, file);
            const box = makeTongue(named(roster), file, code);
            for (const query of [file.names.hyena.name, 'spotted hyena', 'laughing hyena']) assert.equal(box.lookUp(query).sure?.s, 'hyena', query);
            assert.equal(box.lookUp('spotted hy').found[0]?.s, 'hyena');
        }
    } finally { speak(); }
});

test('failed downloads never turn a known animal into a counted miss', async t => {
    const { checkName } = await import('../astro/src/lib/animal-misses.mjs?offline');
    let failed = '/data/rare/names/co.json';
    t.mock.method(globalThis, 'fetch', async url => {
        if (url === failed) return new Response(null, { status: 503 });
        return url === '/data/rare/roster.json' ? Response.json(table) : new Response(fs.readFileSync(path.join(__dirname, '..', url)));
    });
    assert.equal((await checkName('cow', roster, '')).missed, '');
    failed = '/data/rare/roster.json';
    const { checkName: retry } = await import('../astro/src/lib/animal-misses.mjs?roster');
    assert.equal((await retry('cow', roster, '')).missed, '');
    failed = '';
    assert.equal((await retry('cow', roster, '')).missed, 'cattle');
});

test('only misses use the book, then the longest sensible ending', async t => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async url => {
        calls.push(url);
        return url === '/data/rare/roster.json' ? Response.json(table) : new Response(fs.readFileSync(path.join(__dirname, '..', url)));
    });
    for (const typed of ['james', 'asdf', 'prairie dog', 'ant lion']) assert.deepEqual(meant(roster, typed, searchAnimals), [], typed);
    for (const typed of ['james', 'asdf']) assert.deepEqual((await notHere(typed, roster)).found, []);
    assert.ok(!calls.includes('/data/rare/roster.json'));
    for (const [typed, slug] of [['greenland arctic fox', 'arctic-fox'], ['atlantic common seal', 'seal'], ['bearcat', 'binturong']]) {
        assert.deepEqual(meant(roster, typed, searchAnimals), [], typed);
        const result = await notHere(typed, roster);
        assert.equal(result.found[0].s, slug);
        assert.equal(result.hint, '');
    }
    assert.equal(calls.filter(url => url === '/data/rare/roster.json').length, 1);
    for (const [typed, key] of Object.entries({
        cow: 'cattle', rooster: 'chicken', 'timber wolf': 'easternwolf', duck: 'duck',
        Pig: '', james: '', asdf: '', 'duck hawk': '', 'bonito shark': ''
    })) assert.equal((await notHere(typed, roster)).missed, key, typed);
    for (const typed of ['duck', 'duck hawk', 'bonito shark']) assert.deepEqual(meant(roster, typed, searchAnimals), [], typed);
    assert.equal((await notHere('duck', roster)).hint, 'Duck isn’t in this game. Try another.');
    assert.equal((await notHere('duck hawk', roster)).found[0].s, 'peregrine-falcon');
    assert.equal((await notHere('duck-billed platypus', roster)).found[0].s, 'platypus');
    assert.equal((await notHere('duck hawk', [])).missed, '');
    for (const [typed, slug] of [['timber wolf', 'gray-wolf'], ['mountain gorilla', 'gorilla'], ['green sea turtle', 'leatherback-sea-turtle'], ['king penguin', 'emperor-penguin'], ['white tiger', 'siberian-tiger']]) {
        assert.deepEqual(meant(roster, typed, searchAnimals), [], typed);
        const { found, hint } = await notHere(typed, roster);
        assert.equal(found[0].s, slug, typed);
        assert.equal(hint, typed[0].toUpperCase() + typed.slice(1) + ' isn’t in this game. These are close.');
    }
    assert.equal((await notHere('unknown sea turtle', roster)).hint, 'These are close.');
    for (const query of ['prairie dog', 'ant lion', 'sea cow', 'flying lemur', 'cattle', 'cow']) assert.deepEqual((await notHere(query, roster)).found, [], query);
    assert.deepEqual(closeNames('green sea turtle', roster).map(a => a.s), ['leatherback-sea-turtle']);
    for (const query of ['prairie dog', 'ant lion', 'sea cow', 'flying lemur', 'bearcat', 'james', 'asdf', 'fake ox', 'fake lionfishy']) assert.deepEqual(closeNames(query, roster), [], query);
});
