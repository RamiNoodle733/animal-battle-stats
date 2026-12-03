'use strict';

// Matchup links with no page of their own (short names, the two animals the other way
// round) are redirected by the server: lib/matchup-redirect.js, reached through the
// /compare/:matchup rewrite in vercel.json.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { buildIndex, resolveMatchup, handleMatchupRedirect } = require('../lib/matchup-redirect');

const root = path.resolve(__dirname, '..');
const listFile = path.join(root, 'dist', 'data', 'matchup-pages.json');
const built = fs.existsSync(listFile);

const PAGES = [
    'siberian-tiger-vs-african-lion', 'grizzly-bear-vs-gorilla', 'orca-vs-great-white-shark',
    'hippopotamus-vs-rhinoceros', 'bengal-tiger-vs-african-lion', 'sea-lion-vs-leopard-seal',
    'gray-wolf-vs-cougar', 'bald-eagle-vs-golden-eagle', 'human-vs-gorilla'
];
const index = buildIndex(PAGES);
const go = (slug) => resolveMatchup(slug, index);

test('a matchup the other way round goes to its page', () => {
    assert.deepEqual(go('african-lion-vs-siberian-tiger'), { status: 308, location: '/compare/siberian-tiger-vs-african-lion' });
    assert.deepEqual(go('gorilla-vs-human'), { status: 308, location: '/compare/human-vs-gorilla' });
});

test('short and everyday names go to the best-known matchup page for them', () => {
    // "lion" could be the sea lion and "tiger" the Bengal tiger: the page listed first wins
    assert.deepEqual(go('lion-vs-tiger'), { status: 308, location: '/compare/siberian-tiger-vs-african-lion' });
    assert.deepEqual(go('tiger-vs-lion'), { status: 308, location: '/compare/siberian-tiger-vs-african-lion' });
    assert.deepEqual(go('Lions-vs-Tigers'), { status: 308, location: '/compare/siberian-tiger-vs-african-lion' });
    assert.deepEqual(go('killer-whale-vs-great-white'), { status: 308, location: '/compare/orca-vs-great-white-shark' });
    assert.deepEqual(go('hippo-vs-rhino'), { status: 308, location: '/compare/hippopotamus-vs-rhinoceros' });
    assert.deepEqual(go('mountain-lion-vs-wolf'), { status: 308, location: '/compare/gray-wolf-vs-cougar' });
    assert.deepEqual(go('man-vs-gorilla'), { status: 308, location: '/compare/human-vs-gorilla' });
});

test('two known animals without a page go to the Versus tool, for now', () => {
    assert.deepEqual(go('gorilla-vs-orca'), { status: 307, location: '/compare?a=gorilla&b=orca' });
});

test('anything else stays a 404 and nothing redirects to itself', () => {
    for (const slug of ['foo-vs-bar', 'lion-vs-unicorn', 'lion', 'lion-vs-', '-vs-lion', 'gorilla-vs-gorilla', 'lion-vs-lion', '../etc-vs-passwd', 'a'.repeat(130)]) {
        assert.equal(go(slug), null, slug);
    }
    for (const slug of PAGES) assert.equal(go(slug), null, slug);
});

test('the handler answers with the redirect, or the 404 page', async () => {
    const realFetch = global.fetch;
    global.fetch = async (url) => {
        const body = String(url).endsWith('/data/matchup-pages.json') ? JSON.stringify(PAGES) : '<html>not found page</html>';
        return { ok: true, status: 200, text: async () => body };
    };
    const call = async (matchup, method = 'GET') => {
        const res = { headers: {}, statusCode: 200, body: null, setHeader(name, value) { this.headers[name.toLowerCase()] = value; }, end(body) { this.body = body ?? null; } };
        await handleMatchupRedirect({ method, query: { matchup }, headers: { host: 'localhost:4321' } }, res);
        return res;
    };
    try {
        const moved = await call('lion-vs-tiger');
        assert.equal(moved.statusCode, 308);
        assert.equal(moved.headers.location, '/compare/siberian-tiger-vs-african-lion');
        const missing = await call('foo-vs-bar');
        assert.equal(missing.statusCode, 404);
        assert.match(missing.body, /not found page/);
        assert.equal((await call('lion-vs-tiger', 'POST')).statusCode, 405);
    } finally {
        global.fetch = realFetch;
    }
});

test('vercel.json sends unmatched matchup links to the redirect', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    const rule = vercel.rewrites.find((rewrite) => rewrite.source === '/compare/:matchup');
    assert.equal(rule?.destination, '/api/search?matchup=:matchup');
    assert.match(fs.readFileSync(path.join(root, 'api', 'search.js'), 'utf8'), /req\.query\?\.matchup !== undefined\) return handleMatchupRedirect/);
});

test('every built matchup page is reached from its reversed link, and never redirected itself', { skip: !built && 'dist/ not built' }, () => {
    const slugs = JSON.parse(fs.readFileSync(listFile, 'utf8'));
    const real = buildIndex(slugs);
    for (const slug of slugs) {
        assert.equal(resolveMatchup(slug, real), null, slug);
        const [a, b] = slug.split('-vs-');
        assert.deepEqual(resolveMatchup(`${b}-vs-${a}`, real), { status: 308, location: `/compare/${slug}` }, slug);
    }
    assert.deepEqual(resolveMatchup('lion-vs-tiger', real), { status: 308, location: '/compare/siberian-tiger-vs-african-lion' });
});

test('the Human fighter name is plain text, not a link without an address', { skip: !built && 'dist/ not built' }, () => {
    const human = fs.readFileSync(path.join(root, 'dist', 'compare', 'human-vs-gorilla.html'), 'utf8');
    // (assert.ok keeps a failure short: the page is 50 KB of markup)
    assert.ok(!/<a\b(?![^>]*\bhref=)[^>]*data-f-link/.test(human), 'a fighter name link has no href');
    assert.ok(/<span\b[^>]*class="f-name"[^>]*data-f-link/.test(human), 'the Human name is a span');
    assert.ok(/<a\b[^>]*href="\/stats\/gorilla"[^>]*data-f-link|<a\b[^>]*data-f-link[^>]*href="\/stats\/gorilla"/.test(human), 'the animal name still links to its page');
});
