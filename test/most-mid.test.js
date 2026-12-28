'use strict';

// The Most Mid Animal (/most-mid): the dated results add up, the winner really is in the middle, and
// the page, the certificate and the lookup all say the same thing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const award = require('../data/most-mid.json');
const lib = import('../astro/src/lib/most-mid.mjs');
const drawing = import('../astro/src/lib/most-mid-certificate.mjs');
const page = path.join(root, 'dist', 'most-mid.html');
const built = fs.existsSync(page);

const points = ([, won, , drawn]) => won + drawn / 2;

test('every animal fought every other one once', () => {
    const { table, animals, fights } = award;
    assert.equal(table.length, animals);
    assert.equal(new Set(table.map(([slug]) => slug)).size, animals);
    assert.equal(fights, animals * (animals - 1) / 2);
    for (const [slug, won, lost, drawn] of table) assert.equal(won + lost + drawn, animals - 1, slug);
    const sum = (index) => table.reduce((total, row) => total + row[index], 0);
    assert.equal(sum(1), sum(2), 'every win is someone’s loss');
    assert.equal(sum(1) + sum(3) / 2, fights);
});

test('an animal that is on the site under two names is counted once', () => {
    const slugs = new Set(award.table.map(([slug]) => slug));
    const { rankAnimals } = require('../lib/animal-metrics.js');
    const listed = rankAnimals(require('../animal_stats.json'));
    const species = (slug) => listed.find((animal) => animal.slug === slug)?.scientific_name;
    assert.deepEqual(award.doubles, [['python', 'reticulated-python'], ['anaconda', 'green-anaconda']]);
    for (const [short, full] of award.doubles) {
        assert.ok(!slugs.has(short) && slugs.has(full), short);
        // (once the site drops the short one, there is nothing left to compare)
        if (species(short)) assert.equal(species(short), species(full), short);
    }
});

test('the winner is exactly in the middle, with nobody level with it', () => {
    const { table, animals, winner } = award;
    // the page and the certificate are written about this animal
    assert.equal(winner.slug, 'alpaca');
    const place = table.findIndex(([slug]) => slug === winner.slug) + 1;
    assert.equal(place, (animals + 1) / 2);
    assert.equal(winner.rank, place);
    assert.deepEqual(table[place - 1].slice(1), [winner.won, winner.lost, winner.drawn]);
    assert.ok(table.every((row, index) => !index || points(table[index - 1]) >= points(row)), 'best record first');
    assert.equal(table.filter((row) => points(row) > points(table[place - 1])).length, winner.above);
    assert.equal(table.filter((row) => points(row) < points(table[place - 1])).length, winner.below);
    assert.equal(winner.above, winner.below);
});

test('100% mid is the middle, 0% is first and last', async () => {
    const { midness, ordinal } = await lib;
    const { animals, winner } = award;
    assert.deepEqual([1, winner.rank, animals].map((place) => midness(place, animals)), [0, 100, 0]);
    assert.equal(award.table.filter((_, index) => midness(index + 1, animals) === 100).length, 1);
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 111, 173, 174].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '111th', '173rd', '174th']);
});

test('what it says about an animal is true', async () => {
    const { remark } = await lib;
    const { table, animals, winner } = award;
    const row = (slug) => table.find(([name]) => name === slug);
    const place = (slug) => table.indexOf(row(slug)) + 1;
    const says = (slug) => remark(slug, place(slug), animals);
    assert.equal(points(row('boa-constrictor')) - points(row(winner.slug)), 0.5);
    assert.match(says('boa-constrictor'), /half a point too good/);
    assert.equal(winner.rank - place('ethiopian-wolf'), 2);
    assert.match(says('ethiopian-wolf'), /two places too good/);
    for (const [slug, wins] of [['sloth', 83], ['quokka', 86], ['axolotl', 28]]) {
        assert.equal(row(slug)[1], wins, slug);
        assert.ok(says(slug).includes(String(wins)), slug);
    }
    assert.ok(says('african-lion').includes(`${place('african-lion')}th`));
    assert.deepEqual([row('megalodon')[2], row('mosquito')[1]], [0, 0]);
    for (const [slug] of table) assert.match(says(slug), /^[^A-Z]+\.$/, slug);
});

test('a name from a link can only be a short, plain line of text', async () => {
    const { plainName, NAME_MAX } = await lib;
    const { certificate } = await drawing;
    assert.equal(plainName('  Princess\n Noodle '), 'Princess Noodle ');
    assert.equal(plainName('<img src=x onerror=alert(1)>'), 'img srcx onerroralert(1)');
    assert.equal(plainName('Señor Ñandú, D’Angelo & Co.'), 'Señor Ñandú, D’Angelo & Co.');
    assert.equal(plainName('x'.repeat(200)).length, NAME_MAX);
    assert.equal(plainName(null), '');
    assert.ok(certificate(award, '<b>"&').includes('data-mm-name>&lt;b&gt;&quot;&amp;</text>'));
});

test('the certificate counts its own border and prints without a picture of an animal', async () => {
    const { certificate, countMids } = await drawing;
    const svg = certificate(award);
    const border = [...svg.matchAll(/class="mm-tiny"[^>]*>([^<]+)</g)].flatMap((match) => match[1].split(' '));
    assert.equal(border.length, 320);
    // the border, the heading, "the most mid animal" and the web address
    assert.equal(countMids(svg), border.length + 3);
    assert.ok(!/<image|<img/.test(svg));
    for (const said of [`All ${award.animals} animals`, `the alpaca had won ${award.winner.won} and lost ${award.winner.lost}.`, `${award.winner.above} animals are above it. ${award.winner.below} animals are below it.`]) assert.ok(svg.includes(said), said);
});

test('the built page has the certificate, every animal and a picture to share', { skip: !built && 'dist/ not built' }, () => {
    const html = fs.readFileSync(page, 'utf8');
    assert.ok(html.includes('Certificate of Being Mid'));
    assert.ok(html.includes('class="mm-print"') === false, 'the printed sheet is added in the browser');
    assert.ok(html.includes('says “mid” 323 times'));
    assert.ok(html.includes(`won ${award.winner.won} of its fights and lost the other ${award.winner.lost}`));
    for (const [slug] of award.table) assert.ok(html.includes(`href="/stats/${slug}"`), slug);
    const preview = html.match(/property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/most-mid\/preview\.jpg)\?v=[0-9a-f]{10}"/);
    assert.ok(preview, 'share picture');
    assert.ok(fs.existsSync(path.join(root, 'dist', preview[1])));
    assert.ok(fs.readFileSync(path.join(root, 'dist', 'sitemap.xml'), 'utf8').includes('https://animalbattlestats.com/most-mid<'));
    // A name typed on the certificate is in its link, and stays out of the address Google Analytics gets.
    const [, removed] = html.match(/\[([^\]]*'returnTo'[^\]]*)\]\.forEach\(function \(key\) \{ pageUrl\.searchParams\.delete\(key\)/);
    for (const key of ['alpaca', 'paid', 'gift', 'back']) assert.ok(removed.includes("'" + key + "'"), key);
});

test('the home page and the menu of every page lead to it', { skip: !built && 'dist/ not built' }, () => {
    const read = (file) => fs.readFileSync(path.join(root, 'dist', file), 'utf8');
    const tile = read('index.html').match(/<a class="tile panel hot mid" href="\/most-mid"[^]*?<\/a>/)?.[0];
    assert.ok(tile, 'the tile on the home page');
    const words = tile.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    assert.ok(words.includes(`The ${award.winner.name} Won ${award.winner.won} fights. Lost ${award.winner.lost} fights.`), words);
    // The winner's own page says so, and so does the list of rankings.
    const said = new RegExp(`<a href="/most-mid"[^>]*>The most mid animal of ${award.year}</a><small[^>]*>${award.winner.won} won, ${award.winner.lost} lost<`);
    assert.match(read(`stats/${award.winner.slug}.html`), said);
    assert.doesNotMatch(read('stats/african-lion.html'), said);
    assert.match(read('rankings/strongest.html'), /<a href="\/most-mid"[^>]*>The most mid animal<\/a>/);
    for (const file of ['index.html', 'about.html', 'extreme-diff.html', 'stats/alpaca.html', 'compare/siberian-tiger-vs-african-lion.html', 'tier-list.html', 'rankings/strongest.html']) assert.match(read(file), /class="sheet-row"[\s\S]*?href="\/most-mid"/, file);
});
