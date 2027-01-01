'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRouter } = require('../server/routes');

const root = path.join(__dirname, '..');

test('an address typed off a video opens the page that was meant, a few letters off or not', async () => {
    const { nearest } = await import('../astro/src/lib/near-address.mjs');
    const meant = {
        // What people really typed in December 2026.
        '/mystery -fighter': '/mystery-fighter', '/teir-list/savvanha life': '/tier-list/savannah-life', '/tier-list/savannah-lifr': '/tier-list/savannah-life',
        // The short addresses on our videos, the way a thumb gets them.
        '/100 men': '/100men', '/100-men': '/100men', '/100mens': '/100men', '/100man': '/100men', '/100 men vs 1 gorilla': '/100men', '/100menvsgorilla': '/100men',
        '/fearl': '/feral', '/ferel': '/feral', '/feral.': '/feral', '/feral animal survival': '/feral', '/Savannah Life': '/savannahlife', '/savannah-life': '/savannahlife',
        '/savanna life': '/savannahlife', '/savanahlife': '/savannahlife', '/pixel savannah': '/pixelsavannah', '/pixelsavana': '/pixelsavannah',
        '/Extreme-Diff': '/extreme-diff', '/extreme dif': '/extreme-diff', '/extremediff': '/extreme-diff', '/lionn': '/lion', '/geuss': '/guess',
        '/one ton': '/one-ton', '/mysteryfigther': '/mystery-fighter', '/animals i could beat in a fight': '/animals-i-could-beat-in-a-fight', '/tierlist': '/tier-list'
    };
    for (const [typed, place] of Object.entries(meant)) assert.equal(nearest(typed), place, typed);
    for (const typed of ['/', '/cat', '/world', '/bmV2ZXItaG', '/wp-login.php', '/images/og/vs/elephant-seal-vs-moose.jpg', '/test', '/xmlrpc.php', '/favicon.png', '/sitemap-news.xml']) assert.equal(nearest(typed), null, typed);
    const animals = ['rhinoceros', 'reindeer', 'house-cat', 'hippopotamus'];
    assert.equal(nearest('rhinocerous', animals), 'rhinoceros');
    assert.equal(nearest('hipopotamus', animals), 'hippopotamus');
    assert.equal(nearest('unicorn', animals), null);
});

test('every place a typed address can open is there, so the error page never leads back to itself', async () => {
    const { PLACES, nearest } = await import('../astro/src/lib/near-address.mjs');
    const router = createRouter(JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')));
    const groups = fs.readFileSync(path.join(root, 'astro/src/pages/tier-list/[group].astro'), 'utf8') && require('../data/roblox-animal-games.json').games.map((game) => `/tier-list/${game.slug || game.key}`);
    for (const place of PLACES) {
        assert.ok(place === '/live' || router.redirectFor(place) || groups.includes(place) || fs.existsSync(path.join(root, 'astro/src/pages', place + '.astro')), place);
        assert.equal(nearest(place), place);
    }
    assert.equal(new Set(PLACES).size, PLACES.length);
});
