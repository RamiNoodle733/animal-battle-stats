'use strict';

// /animal-wheel (astro/src/lib/wheel.mjs, components/AnimalWheel.astro, scripts/animal-wheel.js): it stops where it says, everybody is as likely
// as the next, and it stays a tool that picks: nothing to win on it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { MOST, OWN_MOST, colors, deal, goal, linkOf, readOwn, sizeOn, under } = require('../astro/src/lib/wheel.mjs');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// Always the same row of numbers from 0 to 1 (mulberry32).
function row(seed) {
    let a = seed;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const animals = (count) => Array.from({ length: count }, (none, i) => ({ s: `animal-${i}`, at: ['land', 'water', 'air'][i % 3] }));

test('it stops with the picked animal under the pointer, wherever it stood before', () => {
    const random = row(7);
    for (let round = 0; round < 3000; round += 1) {
        const count = 2 + Math.floor(random() * (OWN_MOST - 1)), pick = Math.floor(random() * count), from = random() * 5000 - 1000;
        const to = goal(from, pick, count, random());
        assert.equal(under(to, count), pick, `${count} on it, ${pick} from ${from}`);
        assert.ok(to - from >= 5 * 360 && to - from < 6 * 360, 'about five turns');
    }
    assert.equal(under(0, 12), 0, 'the first one stands at the top');
    assert.equal(under(-30, 12), 1);
});

test('everybody is as likely as the next, and nobody comes back before all the others had a turn', () => {
    const random = row(21), pool = animals(40), count = new Map(pool.map(({ s }) => [s, 0]));
    for (let round = 0; round < 40000; round += 1) {
        const { animals: on, pick } = deal(pool, [], { random });
        assert.equal(new Set(on.map(({ s }) => s)).size, MOST);
        count.set(on[pick].s, count.get(on[pick].s) + 1);
    }
    for (const [slug, times] of count) assert.ok(Math.abs(times - 1000) < 150, `${slug}: ${times} of 40,000`);
    const had = [];
    for (let round = 0; round < 40; round += 1) {
        const { animals: on, pick, over } = deal(pool, had, { random });
        assert.ok(!over && !had.includes(on[pick].s) && on.length === Math.min(MOST, 40 - round));
        had.push(on[pick].s);
    }
    const again = deal(pool, had, { random });
    assert.deepEqual([again.over, again.animals.length], [true, MOST], 'then they start over');
});

test('somebody’s own wheel keeps its order and travels in a link', () => {
    const slugs = ['african-lion', 'orca', 'steller-s-sea-eagle'];
    assert.equal(linkOf(slugs), '#own=african-lion,orca,steller-s-sea-eagle');
    assert.deepEqual(readOwn(linkOf(slugs)), slugs);
    assert.deepEqual(readOwn('#own=orca,orca,,koala'), ['orca', 'koala']);
    assert.equal(readOwn(`#own=${Array.from({ length: 60 }, (none, i) => `a-${i}`).join(',')}`).length, OWN_MOST);
    for (const bad of ['', '#sea', '#own=', '#own=<b>', '#own=Orca']) assert.equal(readOwn(bad), null, bad);
    const own = deal(animals(5), [], { most: OWN_MOST, keep: true, random: row(3) });
    assert.deepEqual(own.animals.map(({ s }) => s), animals(5).map(({ s }) => s));
});

test('the slices fill the wheel, and the pictures fit them', () => {
    for (const count of [2, 3, 12, 24]) {
        const painted = colors(animals(count));
        assert.equal(painted.match(/deg \d+(\.\d+)?deg/g).length, 2 * count);
        assert.ok(painted.startsWith(`conic-gradient(from ${-180 / count}deg`) && painted.endsWith('360deg)'), painted);
        assert.ok(sizeOn(count) >= 10 && sizeOn(count) <= 30);
    }
});

test('it is a tool that picks: nothing to win, nothing counted', () => {
    const files = ['astro/src/pages/animal-wheel.astro', 'astro/src/components/AnimalWheel.astro', 'astro/src/scripts/animal-wheel.js', 'astro/src/lib/wheel.mjs'].map(read).join('\n');
    assert.doesNotMatch(files.replace('nothing to win', ''), /\b(luck\w*|jackpots?|prizes?|winners?|casino|streaks?|BattlePoints|rewards?|showReward|spin to win)\b/i);
    assert.doesNotMatch(files, /[—–]/);
});

const dist = path.join(root, 'dist');
test('Google and the rest of the site know the page', { skip: !fs.existsSync(path.join(dist, 'animal-wheel.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = html('animal-wheel.html');
    assert.match(page, /<title>Animal Wheel: Spin for a Random Animal with Pictures<\/title>/);
    assert.ok(page.includes('<link rel="canonical" href="https://animalbattlestats.com/animal-wheel"') && !/content="noindex/.test(page));
    const description = /<meta name="description" content="([^"]+)"/.exec(page)[1];
    assert.ok(description.length > 90 && description.length <= 158, `${description.length}: ${description}`);
    const picture = /<meta property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/games\/animal-wheel\/preview\.jpg)/.exec(page);
    assert.ok(picture && fs.existsSync(path.join(root, picture[1])));
    assert.equal(page.match(/<li data-slug="/g).length, MOST, 'the wheel is there before any script');
    assert.ok(html('sitemap.xml').includes('https://animalbattlestats.com/animal-wheel<') && html('llms.txt').includes('/animal-wheel)'));
    // The pages people already come to lead to every tool, by the words people look for.
    for (const name of ['index.html', 'games.html', 'compare.html', 'tier-list.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare/orca-vs-great-white-shark.html', 'compare/human-vs-gorilla.html', 'random-animal-generator.html']) assert.ok(html(name).includes('href="/animal-wheel"'), name);
    for (const [href, words] of [['/animal-of-the-day', 'Animal of the day'], ['/random-animal-generator', 'Random animal generator'], ['/mystery-fighter', 'Guess the animal'], ['/tier-list', 'Animal tier list'], ['/animal-size-comparison', 'Animal size comparison']]) {
        const tile = new RegExp(`href="${href}"[^>]*>\\s*<i class="mm-picture"[^>]*>\\s*<img class="mm-scene"[^>]*>(?:\\s*<img[^>]*>)+\\s*</i>\\s*<b[^>]*>${words}</b>`);
        for (const name of ['stats/snow-leopard.html', 'compare/orca-vs-great-white-shark.html']) assert.match(html(name), tile, `${name}: ${words}`);
    }
});
