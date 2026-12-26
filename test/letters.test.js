'use strict';

// "Animals that start with N": the lists of all 26 letters (data/letters.json, scripts/build-letters.mjs) and their built pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const letters = require('../data/letters.json');
const credits = require('../data/rare/credits.json');
const rules = import('../astro/src/lib/rare.mjs');
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const photosOf = ({ known, uncommon, rare }) => [...known, ...uncommon, ...rare];
const namesOf = (one) => [...photosOf(one), ...Object.values(one.kinds).flat()];

test('every letter has its animals, and each of them starts with it', async () => {
    const { flat } = await rules;
    assert.deepEqual(Object.keys(letters), LETTERS);
    for (const letter of LETTERS) {
        const names = namesOf(letters[letter]);
        assert.ok(new Set(names.map(([name]) => name)).size >= 40, letter);
        for (const [name, looks] of names) { assert.equal(flat(name)[0], letter, name); assert.ok(looks > 0, name); }
    }
});

test('the game judges every name the way the page shows it', async () => {
    const { ASKS, bookOf, filesFor, judge, pointsOf } = await rules;
    const read = (start) => { const file = path.join(root, 'data', 'rare', 'names', `${start}.json`); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { animals: [], names: [] }; };
    const books = new Map();
    const book = (files) => { const key = files.join(); if (!books.has(key)) books.set(key, bookOf(...files.map(read))); return books.get(key); };
    for (const letter of LETTERS) for (const [name, looks] of namesOf(letters[letter])) {
        const got = judge(ASKS[letter] ? letter : 'hasx', name, book(filesFor(name)));
        assert.equal(got.is, 'yes', name);
        assert.equal(got.points, pointsOf(looks), name);
    }
});

test('every photo is there, with whoever took it, and once per letter', () => {
    for (const letter of LETTERS) {
        const photos = photosOf(letters[letter]).map(([, , photo]) => photo);
        assert.equal(new Set(photos).size, photos.length, letter);
        for (const photo of photos) { assert.ok(fs.existsSync(path.join(root, 'images', 'rare', `${photo}.webp`)), photo); assert.equal(credits[photo]?.length, 3, photo); }
    }
});

test('no pigs, no people before people, nothing rude', async () => {
    const { PIG } = await import('../scripts/families.mjs');
    for (const letter of LETTERS) for (const [name] of namesOf(letters[letter])) {
        assert.doesNotMatch(name, PIG);
        assert.doesNotMatch(name, /pithecus|anthropus|neanderthal|\b(tits?|cock|booby|ass)\b/i, name);
    }
});

const dist = path.join(root, 'dist');
const built = { skip: !fs.existsSync(path.join(dist, 'animals-a-to-z.html')) && 'the site isn’t built' };
const html = (name) => fs.readFileSync(path.join(dist, `${name}.html`), 'utf8');

test('the pages stand on the site: one per letter, all of them linked', built, () => {
    const all = html('animals-a-to-z');
    for (const letter of LETTERS) {
        assert.ok(all.includes(`href="/animals-that-start-with-${letter}"`), letter);
        const page = html(`animals-that-start-with-${letter}`);
        const big = letter.toUpperCase();
        assert.match(page, new RegExp(`<title>Animals That Start With ${big}: \\d+ Names, Common to Rare</title>`));
        assert.match(page, new RegExp(`<h1[^>]*>Animals that start with ${big}</h1>`));
        assert.ok(page.includes(`Mammals that start with ${big}`), letter);
        assert.ok(page.match(/<meta name="description" content="([^"]*)"/)[1].length <= 160, letter);
        for (const [, href] of page.matchAll(/href="(\/stats\/[a-z0-9-]+)"/g)) assert.ok(fs.existsSync(path.join(dist, `${href}.html`)), href);
    }
    assert.ok(html('stats/snow-leopard').includes('href="/animals-that-start-with-s"'));
    assert.ok(html('rare-spawn').includes('href="/animals-a-to-z"'));
    assert.ok(fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').includes('/animals-that-start-with-x<'));
});

test('Alldle finds its line on the four daily games', built, () => {
    for (const name of ['rare-spawn', 'extreme-diff', 'mystery-fighter', 'guess-the-animal']) assert.ok(html(name).includes('<meta name="alldle-verify" content="DDSCWP7bWxQOtcbOCautQr9sue_0orbV"'), name);
});

test('Don’t Wake the Lion is on the home page and in the menu', built, () => {
    assert.match(html('index'), /<a class="mm[^"]*" href="\/dont-wake-the-lion"/);
    assert.match(html('about'), /class="sheet-grid"[\s\S]*?href="\/dont-wake-the-lion"[\s\S]*?<\/nav>/);
});
