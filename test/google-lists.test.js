'use strict';

// Google leaves out the animal lists, the letter pages, the fight pages nobody opened from there and the pages of
// animals that are new in a Roblox game, exactly as
// astro/src/lib/google.mjs says, and never any other page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = !process.env.GAME_CARDS_ONLY && fs.existsSync(path.join(dist, 'sitemap.xml'));
const newcomers = require('../data/roblox-animal-games.json').games.filter(g => g.pages)
    .flatMap(g => (g.added || []).map(slug => '/tier-list/' + g.key + '/' + slug));

test('every newcomer with a page is kept out of Google', async () => {
    const { NEW_ANIMALS, animalOnGoogle } = await import('../astro/src/lib/google.mjs');
    assert.deepEqual([...NEW_ANIMALS].sort(), [...newcomers].sort());
    for (const path of newcomers) assert.equal(animalOnGoogle(path), false, path);
});
const TAG = '<meta name="googlebot" content="noindex, follow"';

// These modules read JSON the way the site's build does.
const lists = () => new Set(JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--import', './scripts/json-hook.mjs', '--input-type=module', '-e', `
    const { LISTS } = await import('./astro/src/lib/rare-lists.mjs');
    const english = await import('./astro/src/lib/letters.js');
    const abroad = await import('./astro/src/lib/letters-abroad.js');
    console.log(JSON.stringify([
        ...LISTS.map(one => one.path),
        ...english.LETTERS.map(letter => english.pathOf(letter)),
        ...abroad.TONGUES_OF_LETTERS.flatMap(tongue => [abroad.allPath(tongue), ...abroad.lettersOf(tongue).map(letter => abroad.pathOf(tongue, letter))])
    ]));`], { cwd: root, encoding: 'utf8' })));

const fights = () => JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--import', './scripts/json-hook.mjs', '--input-type=module', '-e', `
    const { MATCHUP_PAGES } = await import('./astro/src/lib/rank-places.js');
    const { HUMAN_OPPONENTS, humanPairSlug } = await import('./astro/src/lib/human.js');
    const { ABROAD, FIGHTS, pathOf } = await import('./astro/src/lib/fights-abroad.mjs');
    console.log(JSON.stringify([
        ...[...MATCHUP_PAGES.map(pair => pair.slug), ...HUMAN_OPPONENTS.map(animal => humanPairSlug(animal))].map(slug => '/compare/' + slug),
        ...Object.keys(ABROAD).flatMap(tongue => FIGHTS.map(slugs => pathOf(tongue, slugs)))
    ]));`], { cwd: root, encoding: 'utf8' }));

test('one switch covers the fight pages of every language, and only pages that exist stay', async () => {
    for (const file of ['compare/[matchup].astro', 'compare/human-vs-[animal].astro', '[tongue]/[...fight].astro']) {
        assert.match(fs.readFileSync(path.join(root, 'astro/src/pages', file), 'utf8'), /google=\{(?:!fight \|\| )?fightOnGoogle\((?:path|here)\)\}/, file);
    }
    const { fightOnGoogle } = await import('../astro/src/lib/google.mjs');
    const { kept } = require('../data/fights-on-google.json');
    const all = new Set(fights());
    assert.ok(all.size > 1800);
    assert.deepEqual(kept.filter(one => !all.has(one)), []);
    assert.deepEqual([...new Set(kept)].sort(), kept);
    for (const one of ['/compare/polar-bear-vs-siberian-tiger', '/compare/human-vs-gorilla', '/es/leon-vs-tigre']) assert.ok(all.has(one), one);
    assert.equal(fightOnGoogle('/compare/polar-bear-vs-siberian-tiger'), true);
});

test('one switch covers the lists and the letter pages of every language', () => {
    for (const file of ['pages/[list].astro', 'pages/animals-that-start-with-[letter].astro', 'components/LettersAbroad.astro']) {
        assert.match(fs.readFileSync(path.join(root, 'astro/src', file), 'utf8'), /google=\{LISTS_ON_GOOGLE\}/, file);
    }
    const all = lists();
    assert.ok(all.size > 300 && all.has('/farm-animals') && all.has('/animals-that-start-with-a') && all.has('/de/tiere-von-a-bis-z'));
    for (const kept of ['/', '/animals-a-to-z', '/rare-animals', '/rare-spawn', '/de', '/de/tier-list', '/de/rare-spawn', '/stats/african-lion']) assert.equal(all.has(kept), false, kept);
});

const locs = name => [...fs.readFileSync(path.join(dist, name), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/gu)].map(([, url]) => new URL(url).pathname);
const left = pathname => fs.readFileSync([pathname === '/' ? 'index.html' : pathname.slice(1) + '.html', pathname.slice(1) + '/index.html']
    .map(name => path.join(dist, name)).find(name => fs.existsSync(name)), 'utf8').includes(TAG);

test('Google leaves out these pages and nothing else, and they have a sitemap of their own', { skip: !built && 'dist/ not built' }, async () => {
    const { CODES, pathIn } = await import('../astro/src/lib/daily-abroad.mjs');
    const { LISTS_ON_GOOGLE, fightOnGoogle } = await import('../astro/src/lib/google.mjs');
    const places = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--import', './scripts/json-hook.mjs', '--input-type=module', '-e', `
        const { RANK_PLACES } = await import('./astro/src/lib/rank-places.js');
        console.log(JSON.stringify(RANK_PLACES.map(one => one.path)));`], { cwd: root, encoding: 'utf8' }));
    const all = new Set([...places, ...(LISTS_ON_GOOGLE ? [] : lists()), ...fights().filter(one => !fightOnGoogle(one)), ...newcomers, ...CODES.map(pathIn), '/embed', '/compare/all']);
    const main = locs('sitemap.xml');
    assert.deepEqual(main.filter(left), [], 'the main sitemap only names pages for Google');
    assert.equal(fs.existsSync(path.join(dist, 'sitemap-lists.xml')), all.size > 0);
    assert.equal(fs.readFileSync(path.join(dist, 'robots.txt'), 'utf8').includes('/sitemap-lists.xml'), all.size > 0);
    assert.deepEqual([...lists(), ...fights()].filter(one => !all.has(one) && !main.includes(one)), [], 'what stays is in the main sitemap');
    if (!all.size) return;
    const own = locs('sitemap-lists.xml');
    assert.ok(![...main, ...own].some(path => path.startsWith('/embed/')));
    assert.deepEqual([...own].sort(), [...all].sort());
    assert.deepEqual(own.filter(one => !left(one)), []);
    assert.deepEqual(main.filter(one => all.has(one)), []);
});
