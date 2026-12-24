'use strict';

// /animal-of-the-day: one animal for every date, short true lines about it, and the date taken from the visitor's own calendar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const plan = require('../data/animal-of-the-day.json');
const words = require('../data/animal-words.json');
const facts = require('../data/random-facts.json');
const profiles = require('../data/animal-profiles.json').animals;
const dist = path.join(root, 'dist');
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const skip = !fs.existsSync(path.join(dist, 'animal-of-the-day.html')) && 'dist/ isn’t built';

test('almost a year without the same animal twice, and a day that has been never changes', () => {
    assert.equal(plan.first, '2026-12-24');
    assert.equal(new Set(plan.order).size, plan.order.length);
    assert.ok(plan.order.length >= 335, String(plan.order.length));
    assert.deepEqual(plan.order.slice(0, 8), ['snow-leopard', 'capybara', 'orca', 'red-panda', 'komodo-dragon', 'hummingbird', 'platypus', 'okapi']);
    for (const slug of plan.order) assert.ok(words[slug] && facts[slug] && profiles[slug], slug);
    for (const slug of ['warthog', 'wild-boar', 'giant-forest-hog', 'iguana', 'great-horned-owl', 'anaconda', 'fighting-bull', 'human']) assert.ok(!plan.order.includes(slug), slug);
});

test('every line is short and plain, and its numbers stand in the animal’s own research', () => {
    const wrong = [];
    for (const [slug, { lives, eats, facts: more }] of Object.entries(words)) {
        const known = JSON.stringify(profiles[slug]).replace(/,(?=\d{3})/g, '');
        if (lives.length < 8 || lives.length > 90 || eats.length > 90 || !/^[A-Z].*[^.\s]$/.test(lives) || (eats && !/^[A-Z].*[^.\s]$/.test(eats))) wrong.push(`${slug}: ${lives} | ${eats}`);
        if (plan.order.includes(slug) && more.length !== 2) wrong.push(`${slug}: ${more.length} facts`);
        if (more.includes(facts[slug]) || more[0] && more[0] === more[1]) wrong.push(`${slug}: the same fact twice`);
        for (const fact of more) if (fact.length < 14 || fact.length > 115 || !/^[A-Z0-9].*[.]$/.test(fact)) wrong.push(`${slug}: ${fact}`);
        for (const line of [lives, eats, ...more]) {
            if (/[—–]/.test(line)) wrong.push(`${slug}: a dash in ${line}`);
            if (/\b((?<!guinea )pigs?|hogs?|boars?|mat(?:e|es|ing)|courtship|evol\w+|gods?|magic\w*|myth\w*|alcohol\w*|wine|beer|luck\w*|bet|gambl\w*|birthdays?|colour|metres?|grey(?! parrot))\b/i.test(line)) wrong.push(`${slug}: a word in ${line}`);
            for (const [number] of line.replace(/,(?=\d{3})/g, '').matchAll(/\d+(?:\.\d+)?/g)) if (!new RegExp(`(?<![\\d.])${number.replace('.', '\\.')}(?!\\d)`).test(known)) wrong.push(`${slug}: ${number} in ${line}`);
        }
    }
    assert.deepEqual(wrong, []);
});

test('a day is the date on the visitor’s own calendar, also when the clocks change', async () => {
    const { dayFrom, dayOf, keyOf, longDate, shortDate, slugOn, untilMidnight } = await import('../astro/src/lib/animal-day.mjs');
    const from = dayFrom('2026-12-24');
    for (let index = 0; index < 800; index += 1) for (const [hour, minute] of [[0, 0], [3, 30], [12, 0], [23, 59]]) assert.equal(dayOf(new Date(2026, 11, 24 + index, hour, minute)), from + index);
    assert.equal(keyOf(dayFrom('2027-02-28') + 1), '2027-03-01');
    assert.equal(longDate(from), 'Thursday, December 24');
    assert.equal(shortDate(from + 8), 'Fri, Jan 1');
    assert.ok(Number.isNaN(dayFrom('versus')) && Number.isNaN(dayFrom('')));
    assert.equal(slugOn(plan, from), 'snow-leopard');
    assert.equal(slugOn(plan, from + plan.order.length), 'snow-leopard');
    assert.equal(untilMidnight(new Date(2026, 11, 24, 9, 46)), '14 hours');
    assert.equal(untilMidnight(new Date(2026, 11, 24, 23, 0)), '60 minutes');
    assert.equal(untilMidnight(new Date(2026, 11, 24, 23, 59, 30)), '1 minute');
});

test('the page has its own words, the animal of its release day and nothing unfinished in it', { skip }, () => {
    const html = read('animal-of-the-day.html');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const title = html.match(/<title>([^<]+)</)[1], about = html.match(/<meta name="description" content="([^"]+)"/)[1];
    assert.ok(title.length <= 70, `the title has ${title.length} letters`);
    assert.ok(about.length <= 165, `the description has ${about.length} letters`);
    assert.ok(html.includes('<link rel="canonical" href="https://animalbattlestats.com/animal-of-the-day"'));
    assert.doesNotMatch(main, /undefined|NaN|[—–]/);
    const shown = main.match(/data-day="(\d+)" data-slug="([^"]+)"/);
    assert.equal(shown[2], plan.order[(Number(shown[1]) - Date.parse(plan.first) / 86_400_000) % plan.order.length]);
    const days = JSON.parse(html.match(/<script type="application\/json" data-plan>([\s\S]*?)<\/script>/)[1]);
    assert.ok(days.list.length >= 15 && days.list.length <= 46, String(days.list.length));
    const every = JSON.parse(read('data/animal-of-the-day.json'));
    assert.deepEqual(every.list.map((animal) => animal.s), plan.order);
    assert.deepEqual(days.list[0], every.list[(days.from - every.first) % every.list.length]);
    for (const animal of every.list) for (const width of animal.w) assert.ok(fs.existsSync(path.join(dist, 'images', 'animals', 'v', `${animal.s}-${animal.h}-${width}.webp`)), `${animal.s} ${width}`);
    const sitemap = read('sitemap.xml');
    assert.equal(sitemap.split('https://animalbattlestats.com/animal-of-the-day<').length, 2);
    // Each day has a page of its own to send to somebody, with that animal in the preview. Search engines only get the main one.
    assert.ok(!sitemap.includes('/animal-of-the-day/'));
    const dated = fs.readdirSync(path.join(dist, 'animal-of-the-day')).filter((name) => name.endsWith('.html')).sort();
    assert.equal(dated[0], '2026-12-24.html');
    assert.ok(dated.length >= 121, String(dated.length));
    for (const name of [dated[0], dated[1], dated.at(-1)]) {
        const one = read(`animal-of-the-day/${name}`), key = name.replace('.html', '');
        const slug = plan.order[((Date.parse(key) - Date.parse(plan.first)) / 86_400_000) % plan.order.length];
        assert.match(one, new RegExp(`<meta property="og:image" content="https://animalbattlestats.com/images/og/${slug}\\.jpg`));
        assert.ok(one.includes(`<meta property="og:url" content="https://animalbattlestats.com/animal-of-the-day/${key}"`) && one.includes('content="noindex, follow"'), key);
        assert.ok(one.includes(`data-slug="${slug}"`), key);
    }
    assert.ok(read('llms.txt').includes('/animal-of-the-day)'));
    for (const name of ['games.html', 'random-animal-facts.html', 'random-animal-generator.html']) assert.ok(read(name).includes('href="/animal-of-the-day"'), name);
    // The pages of the search test stay as they are until January 5, 2027.
    for (const name of ['tier-list.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare.html']) assert.ok(!read(name).includes('/animal-of-the-day'), name);
});

test('the facts page has three facts for every animal it draws', { skip }, () => {
    const more = JSON.parse(read('data/more-facts.json')), all = JSON.parse(read('data/random-animals.json'));
    assert.deepEqual(Object.keys(more).sort(), all.map((animal) => animal.s).sort());
    const count = all.length + Object.values(more).flat().length;
    assert.ok(read('random-animal-facts.html').includes(`<title>Random Animal Facts: ${count.toLocaleString('en-US')} True Ones`), String(count));
});
