'use strict';

// Matchup links that have no page of their own get a real redirect from the server:
// the two animals the other way round (/compare/african-lion-vs-siberian-tiger) and
// short names (/compare/lion-vs-tiger) go to the matchup page, and a pair without a
// page goes to the Versus tool with both fighters picked.
//
// vercel.json sends /compare/<anything> here only when no built page matched (files
// come before rewrites), so a real matchup page never reaches this code.
//
// The list of matchup pages is the one the build publishes for the Versus screen
// (/data/matchup-pages.json, the best-known debates first), so the redirects always
// match the pages that are live.

const SITE_ORIGIN = 'https://animalbattlestats.com';
const LIST_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4000;

// Everyday names for animals whose page uses another name.
const ALIASES = Object.freeze({
    hippo: 'hippopotamus',
    rhino: 'rhinoceros',
    croc: 'crocodile',
    gator: 'alligator',
    'killer-whale': 'orca',
    puma: 'cougar',
    'mountain-lion': 'cougar',
    man: 'human',
    men: 'human',
    person: 'human'
});

function pairKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

// The page list as lookups: every animal that has a matchup page (in the order the
// pages list them) and each pair's page.
function buildIndex(pageSlugs) {
    const animals = [];
    const seen = new Set();
    const pages = new Map();
    pageSlugs.forEach((slug, order) => {
        const cut = String(slug).indexOf('-vs-');
        if (cut < 1) return;
        const a = slug.slice(0, cut);
        const b = slug.slice(cut + 4);
        for (const animal of [a, b]) {
            if (!seen.has(animal)) { seen.add(animal); animals.push(animal); }
        }
        const key = pairKey(a, b);
        if (!pages.has(key)) pages.set(key, { slug, order });
    });
    return { animals, known: seen, pages };
}

// Which animals a name in a link can mean: the exact page name, then names that end
// with it ("lion" is the African lion or the sea lion), then names with all its words.
function candidates(name, index) {
    const tries = [name];
    if (name.endsWith('s')) tries.push(name.slice(0, -1));
    for (const raw of tries) {
        const want = ALIASES[raw] || raw;
        if (index.known.has(want)) return [want];
        const ending = index.animals.filter((slug) => slug.endsWith(`-${want}`));
        if (ending.length) return ending;
        const words = want.split('-');
        const holding = index.animals.filter((slug) => {
            const parts = slug.split('-');
            return words.every((word) => parts.includes(word));
        });
        if (holding.length) return holding;
    }
    return [];
}

// Where a /compare/<slug> link with no page should go.
//   { status: 308, location } the matchup page for these two animals
//   { status: 307, location } the Versus tool with both picked (no page for this pair)
//   null                      not a matchup we can name: the 404 page
function resolveMatchup(requested, index) {
    const slug = String(requested || '').toLowerCase().replace(/\.html$/, '').replace(/\/+$/, '');
    if (slug.length > 120 || !/^[a-z0-9-]+$/.test(slug)) return null;
    const cut = slug.indexOf('-vs-');
    if (cut < 1 || cut + 4 >= slug.length) return null;
    const first = slug.slice(0, cut);
    const second = slug.slice(cut + 4);
    if (first === second) return null;
    const left = candidates(first, index);
    const right = candidates(second, index);
    if (!left.length || !right.length) return null;

    let best = null;
    for (const a of left) {
        for (const b of right) {
            if (a === b) continue;
            const page = index.pages.get(pairKey(a, b));
            if (page && (!best || page.order < best.order)) best = page;
        }
    }
    if (best) return best.slug === slug ? null : { status: 308, location: `/compare/${best.slug}` };

    const a = left[0];
    const b = right.find((animal) => animal !== a);
    if (!b) return null;
    return { status: 307, location: `/compare?a=${a}&b=${b}` };
}

// The build's own files, read from the site (or the local preview server).
function originOf(req) {
    // A standalone host (server/standalone.js) reads its own files over loopback.
    if (process.env.ABS_SELF_ORIGIN) return process.env.ABS_SELF_ORIGIN;
    const host = String(req.headers?.host || '');
    return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? `http://${host}` : SITE_ORIGIN;
}

async function fetchText(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'User-Agent': 'abs-matchup-redirect' } });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.text();
}

const cache = { index: null, indexAt: 0, notFound: null, notFoundAt: 0 };

async function loadIndex(origin) {
    if (cache.index && Date.now() - cache.indexAt < LIST_TTL_MS) return cache.index;
    try {
        const slugs = JSON.parse(await fetchText(`${origin}/data/matchup-pages.json`));
        if (!Array.isArray(slugs) || !slugs.length) throw new Error('empty matchup page list');
        cache.index = buildIndex(slugs);
        cache.indexAt = Date.now();
    } catch (error) {
        console.error('Matchup redirect: page list not read:', error.message);
    }
    return cache.index;
}

async function loadNotFound(origin) {
    if (cache.notFound && Date.now() - cache.notFoundAt < LIST_TTL_MS) return cache.notFound;
    try {
        cache.notFound = await fetchText(`${origin}/404`);
        cache.notFoundAt = Date.now();
    } catch (error) {
        console.error('Matchup redirect: 404 page not read:', error.message);
    }
    return cache.notFound;
}

async function handleMatchupRedirect(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
        res.statusCode = 405;
        res.setHeader('Allow', 'GET, HEAD');
        return res.end();
    }
    const requested = Array.isArray(req.query?.matchup) ? req.query.matchup[0] : req.query?.matchup;
    const origin = originOf(req);
    const index = await loadIndex(origin);
    const target = index ? resolveMatchup(requested, index) : null;
    if (target) {
        res.statusCode = target.status;
        res.setHeader('Location', target.location);
        // Short in the browser, because a pair's page order follows the rankings and can swap.
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400');
        return res.end();
    }
    const page = await loadNotFound(origin);
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page || '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page not found | Animal Battle Stats</title></head><body><h1>Page not found</h1><p><a href="/compare">Pick a matchup</a></p></body></html>');
}

module.exports = { buildIndex, candidates, resolveMatchup, handleMatchupRedirect, ALIASES };
