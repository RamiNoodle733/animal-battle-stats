'use strict';

// Google leaves out the animal lists and the letter pages exactly as astro/src/lib/google.mjs says, and never any other page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const built = fs.existsSync(path.join(dist, 'sitemap.xml'));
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
    const { LISTS_ON_GOOGLE } = await import('../astro/src/lib/google.mjs');
    const all = lists();
    const main = locs('sitemap.xml');
    assert.deepEqual(main.filter(left), [], 'the main sitemap only names pages for Google');
    assert.equal(fs.existsSync(path.join(dist, 'sitemap-lists.xml')), !LISTS_ON_GOOGLE);
    assert.equal(fs.readFileSync(path.join(dist, 'robots.txt'), 'utf8').includes('/sitemap-lists.xml'), !LISTS_ON_GOOGLE);
    if (LISTS_ON_GOOGLE) return assert.deepEqual([...all].filter(one => !main.includes(one)), []);
    const own = locs('sitemap-lists.xml');
    assert.deepEqual([...own].sort(), [...all].sort());
    assert.deepEqual(own.filter(one => !left(one)), []);
    assert.deepEqual(main.filter(one => all.has(one)), []);
});
