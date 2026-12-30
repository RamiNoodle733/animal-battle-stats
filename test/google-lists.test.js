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

test('Google leaves out these pages and nothing else', { skip: !built && 'dist/ not built' }, async () => {
    const { LISTS_ON_GOOGLE } = await import('../astro/src/lib/google.mjs');
    const all = lists();
    let out = 0;
    for (const [, url] of fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/gu)) {
        const { pathname } = new URL(url);
        const file = [pathname === '/' ? 'index.html' : pathname.slice(1) + '.html', pathname.slice(1) + '/index.html'].map(name => path.join(dist, name)).find(name => fs.existsSync(name));
        const left = fs.readFileSync(file, 'utf8').includes(TAG);
        assert.equal(left, !LISTS_ON_GOOGLE && all.has(pathname), pathname);
        if (left) out++;
    }
    assert.equal(out, LISTS_ON_GOOGLE ? 0 : all.size);
});
