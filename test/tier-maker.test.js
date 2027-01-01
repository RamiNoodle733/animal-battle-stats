'use strict';

// "Make your own" on /tier-list (astro/src/lib/my-tiers.mjs, components/TierMaker.astro): the four questions, the links people send, what two
// lists have in common.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ASKS, LETTERS, between, code, empty, linkOf, readLink, wordsOf } = require('../astro/src/lib/my-tiers.mjs');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const slugs = require('../animal_stats.json').map((one) => one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
const byCode = new Map(slugs.map((slug) => [code(slug), slug]));
const slugOf = (one) => byCode.get(one);

test('every question starts with twenty animals we have, and none of them is a pig or a drawing', () => {
    assert.deepEqual(ASKS.map(({ key }) => key), ['strongest', 'coolest', 'cutest', 'scariest']);
    for (const { key, animals } of ASKS) {
        assert.equal(new Set(animals).size, 20, key);
        for (const slug of animals) {
            assert.ok(slugs.includes(slug), slug);
            assert.doesNotMatch(slug, /(^|-)(boar|hog|pig|warthog)(-|$)|megalodon|^python$|^anaconda$/);
        }
    }
});

test('every animal has a code of its own, and a code never changes: it stands in links people have sent', () => {
    assert.equal(byCode.size, slugs.length, 'two animals share a code: give the newer one another one');
    assert.deepEqual(['african-lion', 'orca', 'goose', 'giant-panda', 'steller-s-sea-eagle'].map(code), ['8qi', 'fpt', '8kj', 'jef', 'z6m']);
});

test('a list travels in its link, also when a chat cuts the dots off or somebody changes it by hand', () => {
    const tiers = [['orca', 'african-lion'], [], ['goose'], [], [], []];
    const link = linkOf('cutest', tiers);
    assert.match(link, /^#mine-cutest-[0-9a-z]{6}\.\.[0-9a-z]{3}$/);
    assert.deepEqual(readLink(link, slugOf), { ask: 'cutest', tiers });
    for (let round = 0; round < 300; round += 1) {
        const some = empty(), pool = [...slugs].sort(() => Math.random() - .5).slice(0, 1 + Math.floor(Math.random() * 60));
        for (const slug of pool) some[Math.floor(Math.random() * 6)].push(slug);
        const sent = linkOf('strongest', some);
        assert.doesNotMatch(sent, /[.\-]$/);
        assert.deepEqual(readLink(sent, slugOf).tiers, some);
    }
    for (const bad of ['', '#make', '#mine-', '#mine-cutest-', '#mine-worst-abc', '#mine-cutest-ab', '#mine-cutest-zzz', '#mine-cutest-a.b.c', `#mine-cutest-${'.'.repeat(6)}${code('orca')}`, '#mine-cutest-<b>']) assert.equal(readLink(bad, slugOf), null, bad);
    assert.deepEqual(readLink(`#mine-cutest-${code('orca')}${code('orca')}.${code('orca')}`, slugOf).tiers, [['orca'], [], [], [], [], []], 'nobody stands on it twice');
});

test('two lists: how much they agree, and what to argue about', () => {
    const mine = [['orca', 'goose'], ['koala'], ['hyena'], [], [], ['giraffe']], theirs = [['orca'], ['hyena'], [], ['koala'], ['octopus'], ['goose']];
    assert.deepEqual(between(mine, theirs), { both: 4, same: 1, apart: [{ slug: 'goose', mine: 0, theirs: 5, gap: 5 }, { slug: 'koala', mine: 1, theirs: 3, gap: 2 }] });
    assert.deepEqual(between(mine, mine), { both: 5, same: 5, apart: [] });
});

test('the words that go with it are the best and the worst', () => {
    const name = (slug) => slug.replace(/-/g, ' ');
    assert.equal(wordsOf('cutest', [['red-panda', 'koala'], [], [], [], ['goose'], []], name), 'my cutest animals, S to F\nS: red panda, koala\nD: goose\nwhat would you change?');
    assert.match(wordsOf('scariest', [['a', 'b', 'c', 'd', 'e', 'f'], [], [], [], [], []], name), /\nS: a, b, c, d and 2 more\nwhat/);
    assert.equal(LETTERS.join(''), 'SABCDF');
    assert.doesNotMatch(['astro/src/components/TierMaker.astro', 'astro/src/scripts/tier-maker.js', 'astro/src/scripts/tier-picture.js', 'astro/src/lib/my-tiers.mjs'].map(read).join('\n'), /[—–]/);
});

const dist = path.join(root, 'dist');
test('the tier list says that somebody can make their own, and the pages lead there', { skip: !fs.existsSync(path.join(dist, 'tier-list.html')) && 'dist/ isn’t built' }, () => {
    const html = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
    const page = html('tier-list.html');
    assert.match(page, /<title>Animal Tier List \d{4}: \d+ Animals Ranked S to F \+ Tier List Maker<\/title>/);
    const description = /<meta name="description" content="([^"]+)"/.exec(page)[1];
    assert.ok(description.length <= 158 && /Or make your own animal tier list\.$/.test(description), `${description.length}: ${description}`);
    assert.ok(page.includes('href="#make"') && page.includes('Can I make my own animal tier list?'));
    assert.equal(page.match(/data-ask="/g).length, ASKS.length);
    for (const name of ['tier-list/birds.html']) assert.ok(html(name).includes('href="/tier-list#make"') && !html(name).includes('data-maker'), name);
    const tile = /href="\/tier-list#make"[^>]*>\s*<i class="mm-picture"[^>]*>\s*<img class="mm-scene"[^>]*>\s*<img class="mm-cutout[^"]*"[^>]*>\s*<\/i>\s*<b[^>]*>Animal tier list maker<\/b>/;
    for (const name of ['index.html', 'compare.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare/orca-vs-great-white-shark.html', 'animal-wheel.html']) assert.match(html(name), tile, name);
});
