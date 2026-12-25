'use strict';

// /random-animal-generator, its narrower pages and /random-animal-facts (astro/src/lib/random-animals.js): one short, true fact for every
// animal, the right animals on every page, and nothing in it that we don't make.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const facts = require('../data/random-facts.json');
const roster = require('../animal_stats.json');
const profiles = require('../data/animal-profiles.json').animals;
const dist = path.join(root, 'dist');
const list = path.join(dist, 'data', 'random-animals.json');
const skip = !fs.existsSync(list) && 'dist/ isn’t built';
const read = (name) => fs.readFileSync(path.join(dist, name), 'utf8');
const KINDS = ['', 'land', 'sea', 'birds', 'mammals', 'reptiles', 'snakes', 'fish', 'bugs', 'predators'];
const ofKind = (all, kind) => all.filter((animal) => !kind || animal.in.includes(kind));

test('every fact is short, plain and about an animal we have', () => {
    const slugs = new Set(Object.keys(profiles));
    assert.ok(Object.keys(facts).length >= 340, `${Object.keys(facts).length} facts`);
    assert.ok(Object.keys(facts).length <= roster.length);
    for (const [slug, fact] of Object.entries(facts)) {
        assert.ok(slugs.has(slug), `${slug}: no such animal`);
        assert.ok(fact.length >= 14 && fact.length <= 115, `${slug}: ${fact.length} letters`);
        assert.match(fact, /^[A-Z0-9].*[.]$/, slug);
        assert.doesNotMatch(fact, /[—–]/, `${slug}: no dashes in anything public`);
        assert.doesNotMatch(fact, /\b((?<!guinea )pigs?|hogs?|boars?|mat(?:e|es|ing)|courtship|evol\w+|gods?|magic\w*|myth\w*|alcohol\w*|wine|beer|luck\w*|bet|gambl\w*)\b/i, slug);
    }
});

test('a number in a fact stands in the animal’s own research', () => {
    // "3.5 m" and "3,124" are looked up as written; a number we rounded or spelled another way has to be put in here by hand.
    const SPELLED = { 'snapping-turtle': 'a century is 100 years' };
    const wrong = [];
    for (const [slug, fact] of Object.entries(facts)) {
        const known = `${JSON.stringify(profiles[slug].funFacts || []).replace(/,(?=\d{3})/g, '')} ${SPELLED[slug] || ''}`;
        for (const [number] of fact.replace(/,(?=\d{3})/g, '').replace(/\b3D\b/g, '').matchAll(/\d+(?:\.\d+)?/g)) if (!new RegExp(`(?<![\\d.])${number.replace('.', '\\.')}(?!\\d)`).test(known)) wrong.push(`${slug}: ${number}`);
    }
    assert.deepEqual(wrong, []);
});

test('each page draws from its own animals, and none of the ones we leave out', { skip }, () => {
    const all = JSON.parse(fs.readFileSync(list, 'utf8'));
    const has = (kind, slug) => ofKind(all, kind).some((animal) => animal.s === slug);
    assert.ok(all.length >= 335, String(all.length));
    for (const slug of ['warthog', 'wild-boar', 'giant-forest-hog', 'anaconda', 'python']) assert.ok(!has('', slug), slug);
    for (const [kind, least] of Object.entries({ land: 170, sea: 50, birds: 45, mammals: 160, reptiles: 40, snakes: 18, fish: 30, bugs: 20, predators: 130 })) assert.ok(ofKind(all, kind).length >= least, `${kind}: ${ofKind(all, kind).length}`);
    for (const [kind, slug] of [['sea', 'orca'], ['sea', 'colossal-squid'], ['sea', 'leatherback-sea-turtle'], ['land', 'african-elephant'], ['birds', 'ostrich'], ['reptiles', 'komodo-dragon'], ['bugs', 'emperor-scorpion'], ['predators', 'great-white-shark'], ['mammals', 'orca'], ['mammals', 'kangaroo'], ['snakes', 'black-mamba'], ['fish', 'goldfish'], ['fish', 'manta-ray']]) assert.ok(has(kind, slug), `${slug} belongs on the ${kind} page`);
    for (const [kind, slug] of [['sea', 'goldfish'], ['land', 'orca'], ['land', 'bald-eagle'], ['bugs', 'lobster'], ['predators', 'african-elephant'], ['predators', 'rabbit'], ['mammals', 'ostrich'], ['snakes', 'gecko'], ['fish', 'orca'], ['fish', 'octopus']]) assert.ok(!has(kind, slug), `${slug} doesn’t belong on the ${kind} page`);
    for (const animal of all) {
        assert.ok(animal.n && animal.f && animal.kg > 0 && ['land', 'water', 'air'].includes(animal.at), animal.s);
        assert.ok([0, 3].includes(animal.t.length) && !animal.t.some((part) => !part || /NaN|undefined|null/.test(part)), `${animal.s}: ${animal.t}`);
        for (const width of animal.w) assert.ok(fs.existsSync(path.join(dist, 'images', 'animals', 'v', `${animal.s}-${animal.h}-${width}.webp`)), `${animal.s} ${width}`);
    }
});

test('every page says its own thing, opens with an animal and lists the rest', { skip }, () => {
    const all = JSON.parse(fs.readFileSync(list, 'utf8'));
    const titles = new Set(), covers = new Set(), sitemap = read('sitemap.xml');
    const pages = [...KINDS.map((kind) => [kind, `/random-animal-generator${kind ? `/${kind}` : ''}`]), ['', '/random-animal-facts']];
    for (const [kind, address] of pages) {
        const html = read(`${address.slice(1)}.html`);
        const title = html.match(/<title>([^<]+)</)[1], about = html.match(/<meta name="description" content="([^"]+)"/)[1];
        titles.add(title);
        assert.ok(title.length <= 70, `${address}: the title has ${title.length} letters`);
        assert.ok(about.length <= 165, `${address}: the description has ${about.length} letters`);
        assert.doesNotMatch(html.slice(html.indexOf('<main'), html.indexOf('</main>')), /\{count\}|undefined|NaN|[—–]/, kind);
        assert.ok(html.includes(`<link rel="canonical" href="https://animalbattlestats.com${address}"`), kind);
        // Its own picture for a link in a chat.
        const cover = html.match(/<meta property="og:image" content="https:\/\/animalbattlestats\.com(\/images\/games\/random\/[a-z]+\.jpg)/)[1];
        assert.ok(fs.existsSync(path.join(dist, cover)), cover);
        covers.add(cover);
        assert.ok(sitemap.includes(`https://animalbattlestats.com${address}<`), `${address} is in the sitemap`);
        const names = [...html.match(/<ul class="ra-names"[\s\S]*?<\/ul>/)[0].matchAll(/<li[^>]*><a href="\/stats\/([^"]+)"/g)].map((link) => link[1]);
        assert.deepEqual(names.sort(), ofKind(all, kind).map((animal) => animal.s).sort(), `${kind}: every name leads to its animal`);
        const first = html.match(/<li class="ra-animal"[^>]*data-slug="([^"]+)"/)[1];
        assert.ok(ofKind(all, kind).some((animal) => animal.s === first), `${kind} opens with ${first}`);
        for (const [, other] of pages) assert.ok(html.includes(`href="${other}"`), `${address} leads to ${other}`);
    }
    assert.equal(titles.size, pages.length);
    assert.equal(covers.size, pages.length);
    assert.ok(read('llms.txt').includes('/random-animal-generator/predators'));
    assert.match(read('games.html'), /href="\/random-animal-generator"/);
    for (const name of ['tier-list.html', 'rankings/strongest.html', 'stats/snow-leopard.html', 'compare.html']) assert.ok(read(name).includes('href="/random-animal-generator"'), name);
});
