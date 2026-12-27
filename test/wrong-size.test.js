'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { countedAs } = require('../astro/src/lib/counted.mjs');
const { DEALT, FIRST, comparison, friend, points, result, roundOf, sizeClass, spoken } = require('../astro/src/lib/wrong-size.mjs');
const { fit } = require('../astro/src/lib/wrong-size-fit.mjs');
const { besideFor } = require('../astro/src/lib/line-up.mjs');
const { newCode, dealer, CODE } = require('../astro/src/lib/again.mjs');
const slugs = require('../data/wrong-size.json');
const photos = require('../data/photo-scale.json').animals;
const animals = require('../lib/animal-metrics').rankAnimals(require('../animal_stats.json'));
const list = slugs.map((s) => {
    const photo = photos[s], animal = animals.find((a) => a.slug === s);
    const cm = photo.tall ? animal.height_cm : photo.cm || animal.length_cm;
    const kind = photo.tall ? 'tall' : ['wide', 'wingspan', 'shell', 'leg span'].includes(photo.as) ? photo.as : 'long';
    return { s, ...photo, kind, cm, noun: 'a ' + animal.name.toLowerCase() };
});
const pairs = (code, deck = list) => roundOf(code, deck).map(({ one, factor }) => [one.s, factor]);

test('Wrong Size scores by ratio in either direction', () => {
    for (const [r, score] of [[1, 100], [1.05, 100], [1.25, 84], [1.5, 68], [2, 42], [3, 10], [3.3, 0], [40, 0]]) {
        assert.equal(points(r), score);
        assert.equal(points(1 / r), score);
    }
    for (let i = 100; i < 4000; i++) {
        assert.ok(Number.isInteger(points(i / 100)));
        assert.ok(points(i / 100) >= points((i + 1) / 100));
    }
    for (const event of ['size_start', 'size_finish', 'share']) assert.equal(countedAs(event), event);
});

test('the frozen list has every eligible whole photo once, and no pigs', () => {
    const out = new Set('warthog wild-boar giant-forest-hog python anaconda megalodon mosquito ladybug africanized-honey-bee army-ant bullet-ant black-widow sydney-funnel-web-spider camel-spider bombardier-beetle box-jellyfish fighting-bull'.split(' '));
    // Cutouts with a missing leg, ear or wing: fine as a small picture, not as big as a phone.
    for (const s of 'house-cat moose guinea-pig indian-rhinoceros colossal-squid giant-squid humboldt-squid red-deer elk bighorn-sheep ibex dingo bonobo harpy-eagle martial-eagle african-grey-parrot eclectus-parrot golden-eagle vulture blue-ringed-octopus flying-squirrel flying-fox gibbon stonefish vampire-squid dumbo-octopus sloth chimpanzee sea-otter'.split(' ')) out.add(s);
    assert.deepEqual([...slugs].sort(), Object.keys(photos).filter((s) => !out.has(s) && !photos[s].line).sort());
    assert.equal(DEALT, 200);
    assert.ok(list.length > DEALT);
    for (const one of list) assert.ok(one.cm > 0 && one.w > 0 && one.h > 0, one.s);
    assert.deepEqual([39.9, 40, 99.9, 100, 350, 350.1].map((h) => sizeClass({ w: 1, h })), [0, 1, 1, 2, 2, 3]);
});

test('the opening is fixed and every shared code repeats the animals and starting sizes', () => {
    assert.match(FIRST, new RegExp('^' + CODE + '$'));
    assert.deepEqual(pairs(FIRST), [['raccoon', 6], ['giraffe', .25], ['hedgehog', 4], ['capybara', 3.5], ['blue-whale', 1 / 6]]);
    assert.deepEqual(pairs('k7m2x'), [
        ['condor', .20517965915213318], ['anteater', 5.356650961562991], ['mako-shark', .25577859107167283],
        ['barn-owl', 3.788107610307634], ['hammerhead-shark', .2952580369950009]
    ]);
    assert.deepEqual(friend('#beat-347-k7m2x'), { code: 'k7m2x', points: 347 });
    for (const hash of ['#beat-501-k7m2x', '#beat-2-aaaaa', '#beat-3-k7m2x7', '#beat-3-k7m2x!']) assert.equal(friend(hash), null);
    const next = dealer('mix'), orders = new Set();
    for (let i = 0; i < 5000; i++) {
        const code = newCode(next);
        if (code === FIRST) continue;
        const round = roundOf(code, list), sizes = round.map(({ one }) => sizeClass(one));
        orders.add(sizes.join());
        assert.deepEqual(sizes.sort(), [0, 1, 2, 2, 3]);
        assert.equal(new Set(round.map(({ one }) => one.s)).size, 5);
        assert.deepEqual(pairs(code), pairs(code, list.slice(0, DEALT)));
        for (const { factor } of round) assert.ok((factor >= 3 && factor <= 6) || (factor >= 1 / 7 && factor <= 1 / 3));
    }
    assert.equal(orders.size, 60);
});

test('compare only like measurements, within eight percent, never the animal itself', () => {
    const deck = list.slice(0, DEALT);
    const raccoon = deck.find(({ s }) => s === 'raccoon');
    assert.equal(comparison(raccoon, 6.5, deck).s, 'person');
    assert.equal(comparison(raccoon, 1, deck), null);
    assert.equal(comparison(raccoon, 1.25, deck), null);
    assert.equal(comparison(raccoon, .75, deck), null);
    assert.equal(result(raccoon, 40, deck).caption, 'made a raccoon this big.');
    assert.equal(result(raccoon, 5, deck).line, 'You made it as tall as a zebra.');
    assert.deepEqual(['African Elephant', 'Polar Bear', 'Maine Coon', 'Escape'].map(spoken), ['African elephant', 'polar bear', 'Maine coon', 'escape']);
    let n = 0;
    for (const one of deck) for (let i = -40; i <= 40; i++) {
        const factor = 2 ** (i / 8), other = comparison(one, factor, deck);
        if (!other) continue;
        n++;
        assert.ok(Math.abs(factor - 1) > .25);
        assert.notEqual(one.s, other.s);
        assert.equal(one.kind, other.kind);
        assert.ok(Math.abs(one.cm * factor - other.cm) <= .08 * other.cm);
        if (other.s === 'person') assert.ok(one.cm * factor >= 160 && one.cm * factor <= 185);
    }
    assert.ok(n > 1000);
});

test('one camera fits the reference, the guess and the answer at both limits', () => {
    for (const one of list) for (const [width, height] of [[304, 168], [370, 470], [960, 500], [1000, 720]]) {
        const ref = besideFor([one]);
        for (const [factor, guess] of [[1 / 40, 0], [40, 0], [1, 40], [1, 1 / 40]]) {
            const { scale, x, right } = fit(width, height, ref, one, factor, guess);
            const largest = Math.max(factor, guess);
            assert.ok(scale > 0 && x >= ref.w * scale / 2 && right + one.w * largest * scale / 2 <= width);
            assert.ok(x + ref.w * scale / 2 < right - one.w * largest * scale / 2);
            assert.ok(scale * Math.max(one.h * largest, ref.h) <= height);
        }
    }
});

const dist = path.resolve(__dirname, '../dist');
test('Wrong Size is indexed, linked and has five answers', { skip: !fs.existsSync(path.join(dist, 'games.html')) && 'needs dist' }, () => {
    const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = read('wrong-size.html');
    assert.ok(page.match(/<title>([^<]+)<\/title>/)[1].length <= 65);
    assert.ok(page.match(/<meta name="description" content="([^"]+)"/)[1].length <= 158);
    assert.match(page, /FAQPage/);
    assert.equal((page.match(/"@type":\s*"Question"/g) || []).length, 5);
    assert.ok(read('sitemap.xml').includes('/wrong-size<'));
    assert.ok(read('llms.txt').includes('/wrong-size)'));
    for (const name of ['games', 'animal-size-comparison', 'animal-size-comparison/bears', 'stats/house-cat', 'guess-the-animal']) {
        const main = read(name + '.html').split('<main')[1].split('</main>')[0];
        assert.ok(main.includes('href="/wrong-size"'), name);
        assert.ok(!main.includes('data-deck'), name);
    }
});
