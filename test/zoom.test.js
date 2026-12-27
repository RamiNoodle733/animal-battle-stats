'use strict';

// Way Too Close (/guess-the-animal): every photo has its files, its credit and an animal we know, and a link that was sent once always
// brings the same photos.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const photos = require('../data/zoom.json');
const credits = require('../data/image-credits.json').animals;
const { CODE, hide, unhide } = require('../astro/src/lib/again.mjs');
const { DEALT, FIRST, FULL, LOOKS, PHOTOS, WORTH, fileOf, keep, kept, newRound, roundFrom, roundOf } = require('../astro/src/lib/zoom.mjs');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const ids = (round) => round.map(({ id }) => id);

test('every photo is of an animal we know, with a free license, and has all its files', () => {
    const known = new Set(require('../animal_stats.json').map((one) => one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')));
    assert.equal(new Set(ids(photos)).size, photos.length);
    assert.ok(photos.length >= DEALT, `${photos.length} photos`);
    for (const photo of photos) {
        const { id, x, y, r } = photo;
        const slug = unhide(id);
        assert.ok(known.has(slug) && hide(slug) === id, `${id}: ${slug}`);
        assert.ok(!/(^|-)(boar|warthog|hog)$/.test(slug), slug);
        assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1 && r > 1.2 && r < 1.8, `${slug}: ${x} ${y} ${r}`);
        assert.match(credits[slug]?.license || '', /^(CC BY|CC0|Public domain)/, slug);
        for (const name of [...Array.from({ length: LOOKS }, (_, look) => path.basename(fileOf(photo, look + 1))), 'share.jpg']) {
            const file = path.join(root, 'images', 'zoom', id, name);
            assert.ok(fs.existsSync(file), `${slug}: ${name}`);
            assert.ok(fs.statSync(file).size < 260_000, `${slug}: ${name} is too big for a phone`);
        }
    }
    // A photo that left the list leaves no files behind.
    assert.deepEqual(fs.readdirSync(path.join(root, 'images', 'zoom')).sort(), ids(photos).sort());
});

test('a link somebody sent always brings the same five', () => {
    assert.deepEqual(ids(roundOf('k7m2x', photos)).map(unhide), ['martial-eagle', 'chimpanzee', 'llama', 'wallaby', 'leatherback-sea-turtle']);
    for (const code of [FIRST, 'k7m2x', 'zzzzz']) {
        const round = roundOf(code, photos);
        assert.equal(new Set(ids(round)).size, PHOTOS);
        assert.deepEqual(ids(round), ids(roundOf(code, [...photos, { id: 'new' }])), 'a new photo changes no old link');
    }
});

test('a photo’s own page starts with it, the same way every time', () => {
    for (const { id } of photos.slice(0, DEALT)) {
        const code = roundFrom(id, photos);
        assert.match(code, new RegExp(`^${CODE}$`));
        assert.equal(roundOf(code, photos)[0].id, id);
        assert.equal(roundFrom(id, photos), code);
    }
    assert.equal(roundFrom('nobody', photos), null);
});

test('a new round has photos this device hasn’t had, as long as there are some', () => {
    const seen = ids(photos).slice(0, DEALT / 2);
    assert.deepEqual(ids(roundOf(newRound(photos, seen), photos)).filter((id) => seen.includes(id)), []);
    assert.equal(roundOf(newRound(photos, ids(photos)), photos).length, PHOTOS);
});

test('the closer the look, the more it pays, and a round is out of 500', () => {
    assert.deepEqual([...WORTH].sort((a, b) => b - a), [...WORTH]);
    assert.ok(WORTH.every((points) => points > 0));
    assert.equal(FULL, 500);
});

test('a game stays, also in a browser that keeps nothing', () => {
    const game = { code: FIRST, look: 2, tries: ['zebra', null], got: [100], seen: ['a'], best: 0 };
    assert.equal(kept(), null);
    keep(game);
    game.tries.push('okapi');
    assert.deepEqual(kept().tries, ['zebra', null]);
});

test('the page is for Google, a photo’s own page is only for the friend who gets it', { skip: !fs.existsSync(path.join(dist, 'guess-the-animal.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = html('guess-the-animal.html');
    assert.match(page, /<title>Guess the Animal Quiz: Zoomed In Pictures \| Way Too Close<\/title>/);
    assert.ok(page.includes('<link rel="canonical" href="https://animalbattlestats.com/guess-the-animal"') && !/content="noindex/.test(page));
    assert.ok(page.includes(`data-first="${FIRST}"`) && page.includes(`/images/zoom/${roundOf(FIRST, photos)[0].id}/1.webp`));
    const { id } = photos[7];
    const own = html(`guess-the-animal/${id}.html`);
    assert.match(own, /content="noindex/);
    assert.match(own, new RegExp(`<meta property="og:image" content="https://animalbattlestats.com/images/zoom/${id}/share\\.jpg(\\?[^"]*)?"`));
    // Neither page gives the animal away.
    const name = unhide(id).split('-').join('[ -]');
    assert.doesNotMatch(own.slice(0, own.indexOf('</section>')), new RegExp(`\\b${name}\\b`, 'i'));
    const sitemap = html('sitemap.xml');
    assert.ok(sitemap.includes('https://animalbattlestats.com/guess-the-animal<') && !sitemap.includes('/guess-the-animal/'));
    assert.ok(html('llms.txt').includes('/guess-the-animal)'));
    for (const name of ['games.html', 'extreme-diff.html', 'animal-wheel.html', 'index.html']) assert.ok(html(name).includes('href="/guess-the-animal"'), name);
    const own2 = JSON.parse(html('data/zoom-credits.json'));
    for (const photo of photos) assert.ok(own2[photo.id][0] && own2[photo.id][1] && /^https:/.test(own2[photo.id][3]), photo.id);
});
