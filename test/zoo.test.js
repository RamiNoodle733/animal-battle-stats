'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { hide } = require('../astro/src/lib/again.mjs');
const { fileOf, LOOKS } = require('../astro/src/lib/zoom.mjs');
const { animalOn, called, zooDay, zooSearch, shareText } = require('../astro/src/lib/zoo.mjs');
const { buildZoos } = require('../scripts/build-zoos.mjs');
const zoos = require('../data/zoos.json');
const names = require('../data/zoo-names.json');
const facts = require('../data/zoo-facts.json');
const photos = require('../data/zoom.json');
const root = path.resolve(__dirname, '..');
const file = (name) => path.join(root, name);
const read = (name) => fs.readFileSync(file(name), 'utf8');
const built = fs.existsSync(file('dist/index.html'));
const slugs = 'potter-park sedgwick-county milwaukee-county brevard hogle akron franklin-park blank-park fort-wayne tulsa'.split(' ');
const pages = () => zoos.map(({ slug }) => read('dist/zoo/' + slug + '.html'));
const email = /[\w.+-]+@[\w.-]+\.\w+/;
const all = new Set(zoos.flatMap(({ order }) => order));

// Public CI has no contact list. Exercise the projection there too, including both exclusion paths.
// On the owner's machine, set ZOO_LIST to the local source path to compare all ten with the original.
test('only public fields, in order, excluding unavailable and left-out animals', () => {
    assert.deepEqual(zoos.map(({ slug }) => slug), slugs);
    const original = zoos.map(({ slug, name, town, order }) => ({
        zoo: name, town, order: [...order, 'mouse', 'siberian-tiger'], left_out: { 'siberian-tiger': true },
        ready: Object.fromEntries(order.map((s) => [s, { zoo_says: names[slug][s], link: 'private' }])),
        write_to: 'private', followers: 1234
    }));
    const warnings = [];
    const rows = buildZoos({ zoos: original.reverse() }, (message) => warnings.push(message));
    assert.deepEqual(warnings, slugs.map((slug) => slug + ': no photo for mouse'));
    assert.deepEqual(rows.map(({ aliases, ...zoo }) => zoo), zoos);
    assert.deepEqual(Object.fromEntries(rows.map(({ slug, aliases }) => [slug, aliases])), names);
    for (const zoo of zoos) {
        assert.deepEqual(Object.keys(zoo).sort(), ['name', 'of', 'order', 'slug', 'town']);
        assert.ok(zoo.order.length && zoo.order.length === new Set(zoo.order).size);
        assert.deepEqual(Object.keys(names[zoo.slug]), zoo.order);
    }
    assert.doesNotMatch(JSON.stringify([zoos, names]), email);
});

test('all ten match the local list and no contact is in a public file', { skip: !process.env.ZOO_LIST && 'private input unavailable' }, () => {
    const source = JSON.parse(fs.readFileSync(process.env.ZOO_LIST, 'utf8'));
    const rows = buildZoos(source);
    const output = [JSON.stringify(zoos), JSON.stringify(names), ...(built ? pages() : [])].join('\n').toLowerCase();
    for (const actual of zoos) {
        const zoo = source.zoos.find(({ zoo }) => actual.name === zoo);
        assert.ok(zoo);
        const row = rows.find(({ slug }) => slug === actual.slug);
        assert.equal(JSON.stringify({ ...actual, aliases: names[actual.slug] }) === JSON.stringify(row), true, actual.slug);
        assert.ok(Object.keys(zoo.left_out).every((s) => !actual.order.includes(s)));
        for (const s of zoo.order) {
            if (Object.hasOwn(zoo.left_out, s)) continue;
            assert.ok(facts[s] && (actual.order.includes(s) || !photos.some(({ id }) => id === hide(s))), s);
        }
    }
    // Include contacts from any extra rows, without logging the contact or its address.
    for (const zoo of source.zoos) {
        for (const [, person] of zoo.write_to.matchAll(/(?:^|[\n(])\s*([\p{L}.'’-]+(?: +[\p{L}.'’-]+){1,3})(?=,|\))/gmu)) {
            assert.ok(!output.includes(person.toLowerCase()), 'private contact found');
        }
    }
});

test('six looks per animal and every zoo name selects the right animal', () => {
    const roster = built ? JSON.parse(read('dist/data/animals-lite.json')) : [...all].map((s, r) => ({ n: s.replaceAll('-', ' '), s, r }));
    for (const { slug, order } of zoos) {
        const search = zooSearch(roster, names[slug]);
        for (const s of order) {
            const id = hide(s);
            const photo = photos.find((one) => one.id === id);
            assert.ok(photo, s);
            for (let look = 1; look <= LOOKS; look++) assert.ok(fs.existsSync(file(fileOf(photo, look).slice(1))), s);
            assert.equal(search(names[slug][s]).found[0]?.s, s, slug + ' ' + s);
            assert.ok(facts[s], s);
        }
    }
    const find = zooSearch(roster, names['potter-park']);
    for (const [word, s] of [['peafowl', 'peacock'], ['giant anteaters', 'anteater'], ['Pallas’ cat', 'pallas-s-cat'], ['red pandas', 'red-panda'], ['girrafe', 'giraffe']]) assert.equal(find(word).found[0].s, s);
});

test('one short, sourced, family-friendly fact each', () => {
    const banned = /\b(?:battl\w*|fight\w*|versus|hp|xp|kill\w*|prey|attack\w*|weapons?|hunt\w*|evol\w*|ancestors?|millions?|magic\w*|myth\w*|gods?|holidays?|birthdays?|romanc\w*|mat(?:e|ing)|drugs?|alcohol|gambl\w*|bets?|odds|wager\w*|pigs?|boars?|hogs?|toilets?|poop\w*|urine)\b/i;
    for (const [s, row] of Object.entries(facts)) {
        const { fact, source } = row;
        assert.ok(fact.length > 0 && fact.length <= 140, s);
        assert.match(fact, /^[^.!?]+(?:\.\d+[^.!?]*)?[.!?]$/u, s);
        assert.doesNotMatch(fact, banned, s);
        assert.equal(new URL(source).protocol, 'https:');
        // From our own research, or read on the page itself on the day it says.
        assert.ok(row.read || read('animal-research-for-update/animals/' + s + '.md').includes(source), s);
    }
});

test('the answer is named the way a zoo would write it', () => {
    for (const [name, words] of [['Japanese Macaque', 'a Japanese macaque'], ["Pallas's Cat", "a Pallas's cat"], ['Emu', 'an emu'],
        ['Eurasian Eagle Owl', 'a Eurasian eagle owl'], ['African Wild Dog', 'an African wild dog'], ['Bactrian Camel', 'a Bactrian camel'],
        ['Black Rhinoceros', 'a black rhinoceros'], ['Okapi', 'an okapi']]) assert.equal(called(name), words);
});

test('local days wrap, including new year and both clock changes', () => {
    for (const { order } of zoos) {
        assert.equal(animalOn(order, zooDay(new Date(2026, 11, 28))), order[0]);
        assert.equal(animalOn(order, -1), order.at(-1));
        assert.equal(animalOn(order, order.length), order[0]);
    }
    for (const [tz, first] of [['Pacific/Honolulu', -1], ['America/Chicago', -1], ['Europe/Berlin', 0]]) {
        const code = [
            "const { zooDay } = require('./astro/src/lib/zoo.mjs')",
            "const dates = ['2026-12-28T00:30:00Z','2026-12-31T23:59','2027-01-01T00:00','2027-03-14T00:01','2027-03-15T00:01','2027-03-28T00:01','2027-03-29T00:01','2027-11-07T00:01','2027-11-08T00:01']",
            'console.log(JSON.stringify(dates.map(d => zooDay(new Date(d)))))'
        ].join('\n');
        const days = JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: root, env: { ...process.env, TZ: tz } }));
        assert.deepEqual(days.slice(0, 3), [first, 3, 4], tz);
        for (const i of [3, 5, 7]) assert.equal(days[i + 1] - days[i], 1, tz);
    }
    assert.equal(shareText(zoos[0].name, true, 3), "Potter Park Zoo's close-up of the day: I got it on look 3. Can you?");
});

test('the counter keeps marks across visits and drops hidden, automated, staff and storage-blocked visits', () => {
    const source = read('astro/src/scripts/zoo-counter.js').replace('export function', 'function');
    const marks = new Map();
    const sent = [];
    let day = 0;
    function enter(slug, { hash = '', webdriver = false, blocked = false } = {}) {
        const window = new EventTarget();
        const document = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
        let timer;
        const location = { hostname: 'animalbattlestats.com', hash, pathname: '/zoo/' + slug, search: '' };
        const setup = require('node:vm').runInNewContext(source + '\nzooCounter', {
            window, document, location,
            history: { replaceState(_state, _title, path) { assert.equal(path, location.pathname); location.hash = ''; } },
            localStorage: blocked ? null : { getItem: (key) => marks.get(key), setItem: (key, value) => marks.set(key, value) },
            navigator: { webdriver, sendBeacon(url, event) { assert.equal(url, '/api/tally'); sent.push(event); } },
            clearTimeout() { timer = null; },
            setTimeout(fn, ms) { assert.equal(ms, 5000); timer = fn; }
        });
        const count = setup(slug, () => day);
        assert.equal(location.hash, '');
        window.dispatchEvent(new Event('scroll'));
        assert.ok(!timer);
        document.visibilityState = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        return { count, wait: () => timer?.(), touch: () => window.dispatchEvent(new Event('pointerdown')) };
    }
    const first = enter('potter-park');
    assert.deepEqual(sent, []);
    first.wait();
    first.touch();
    for (const step of ['guess', 'guess', 'done', 'send', 'on']) first.count(step);
    const back = enter('potter-park');
    back.touch();
    for (const step of ['guess', 'done', 'send', 'on']) back.count(step);
    day++;
    for (const step of ['guess', 'done', 'send', 'on']) back.count(step);
    assert.deepEqual(sent, ['open', 'guess', 'done', 'send', 'on', 'done', 'send', 'on'].map((s) => 'zoo_' + s + '_potter_park'));
    sent.length = 0;
    for (const options of [{ webdriver: true }, { blocked: true }, { hash: '#us' }, {}]) {
        const visit = enter('tulsa', options);
        visit.touch();
        visit.count('guess');
    }
    day++;
    first.count('done');
    assert.deepEqual(sent, []);
});

test('standalone pages have a private address, a neutral preview and no initial photo', { skip: !built && 'dist/ not built' }, async () => {
    assert.ok(!fs.existsSync(file('dist/zoo.html')));
    assert.deepEqual(fs.readdirSync(file('dist/zoo')).sort(), slugs.map((s) => s + '.html').sort());
    // Research citations include other sites with /zoo/ in their paths.
    for (const name of ['robots.txt', 'llms.txt', 'llms-full.txt', 'sitemap.xml', 'sw.js', 'data/animals-lite.json', 'index.html']) {
        assert.ok(!/(?:^|[\s"'(>]|animalbattlestats\.com)\/zoo\//im.test(read('dist/' + name)), name);
    }
    for (const [index, html] of pages().entries()) {
        const { name, slug, order } = zoos[index];
        assert.match(html, /<meta name="robots" content="noindex/);
        assert.ok(html.includes(name.replaceAll("'", '&#39;')) || html.includes(name), slug);
        assert.ok(html.includes('/images/zoo/' + slug + '.jpg'));
        assert.ok(html.includes('as an example for ') && html.includes('Animal Battle Stats'));
        assert.doesNotMatch(html, email);
        assert.doesNotMatch(html.replace('Animal Battle Stats', '').replace(/<script[^>]*src="[^"]+"[^>]*>/g, ''), /\b(battle|fight|versus|hp|xp|points|weapons?|level)\b/i);
        assert.doesNotMatch(html, /<img\b|\/images\/zoom\/|<nav\b|<footer\b|<header\b|gtag|signup|cookie/i);
        assert.ok(!html.includes(order[0]) && html.includes('<noscript>'));
        const { width, height } = await require('sharp')(file('dist/images/zoo/' + slug + '.jpg')).metadata();
        assert.deepEqual([width, height], [1200, 630]);
    }
});
