'use strict';

// After npm run build: node scripts/clip-preview.test.js
// ABS_CLIP_ORIGIN can target a local Wrangler or packaged Node instance instead.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { loadImage } = require('@napi-rs/canvas');
const { chromium } = require('playwright');
const { handle } = require('../server/standalone');
const { clips, pack } = require('../astro/src/scripts/clip-quiz/questions.json');

const site = 'https://animalbattlestats.com';
const proof = process.env.ABS_CLIP_PROOF;

async function localOrigin(t) {
    if (process.env.ABS_CLIP_ORIGIN) {
        assert.match(process.env.ABS_CLIP_ORIGIN, /^http:\/\/127\.0\.0\.1:\d+$/);
        return process.env.ABS_CLIP_ORIGIN;
    }
    const server = http.createServer(handle);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    return 'http://127.0.0.1:' + server.address().port;
}

test('raw clip responses and JPEGs stay distinct, public and answer-free', async t => {
    const origin = await localOrigin(t);
    const shell = fs.readFileSync('dist/clip-quiz.html', 'utf8');
    const get = async (route, headers, method = 'GET') => {
        const res = await fetch(origin + route, { redirect: 'manual', headers, method });
        assert.equal(res.status, 200, route);
        if (route.startsWith('/clip-quiz?')) {
            assert.match(res.headers.get('cache-control'), /no-store/);
            assert.equal(res.headers.get('etag'), null);
            assert.match(res.headers.get('content-type'), /^text\/html/);
        }
        return res;
    };
    const seen = new Map();
    for (const agent of ['Mozilla/5.0', 'Twitterbot/1.0', 'facebookexternalhit/1.1']) {
        for (const { id, n } of clips) {
            const route = '/clip-quiz?clip=' + n;
            const html = await (await get(route, { 'User-Agent': agent })).text();
            const head = html.split('</head>')[0];
            assert.equal(html.slice(head.length), shell.slice(shell.indexOf('</head>')));
            assert.ok(head.includes('<link rel="canonical" href="' + site + '/clip-quiz">'));
            assert.match(head, /name="robots" content="noindex, follow"/);
            assert.doesNotMatch(head, /Play the clip|preview\.jpg|64%|51%|1,200 kg|9 octopuses|10 cats|king.cobra|hyena|50 kg|3 m\b|6 gators/i);
            const tags = [...head.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)];
            function meta(name) {
                const found = tags.filter(m => m[1] === name);
                assert.equal(found.length, 1, route + ' ' + name);
                return found[0][2];
            }
            const [, first, last, hint] = pack[id];
            const title = first + ' ' + last + ' · Animal Battle Stats';
            assert.ok(head.includes('<title>' + title + '</title>'));
            assert.equal(meta('og:title'), title);
            assert.equal(meta('og:url'), site + route);
            assert.ok(meta('og:description').startsWith(hint));
            assert.equal(meta('description'), meta('og:description'));
            assert.ok(meta('og:image:alt').includes(first + ' ' + last));
            assert.equal(meta('twitter:card'), 'summary_large_image');
            for (const k of ['title', 'description', 'url', 'image', 'image:alt']) assert.equal(meta('og:' + k), meta('twitter:' + k));
            const url = new URL(meta('og:image'));
            assert.equal(url.origin, site);
            assert.match(url.pathname, new RegExp('^/clip-quiz/cards/v[0-9]+/' + n + '\\.jpg$'));
            assert.equal(url.href, site + url.pathname);
            const img = await get(url.pathname, { 'User-Agent': agent });
            assert.equal(img.headers.get('content-type').split(';')[0], 'image/jpeg');
            const bytes = Buffer.from(await img.arrayBuffer());
            assert.ok(bytes.equals(fs.readFileSync('dist' + url.pathname)));
            const decoded = await loadImage(bytes);
            assert.deepEqual([decoded.width, decoded.height], [1200, 630]);
            assert.deepEqual([meta('og:image:width'), meta('og:image:height')], ['1200', '630']);
            if (seen.has(n)) assert.equal(html, seen.get(n));
            else {
                assert.equal(await (await get(route, {}, 'HEAD')).text(), '');
                seen.set(n, html);
            }
        }
    }
    assert.equal(new Set(seen.values()).size, 8);
    for (const query of ['', '?clip=02', '??clip=04', '?clip=04&clip=12', '?clip=%3Cimg%3E', '?clip=../../04', '?clip=0']) {
        assert.equal(await (await get('/clip-quiz' + query)).text(), shell);
    }
    for (const n of ['04', '01', '12', '04']) {
        const res = await get('/clip-quiz?clip=' + n + '&utm_source=private&answer=spoiler', { 'If-None-Match': '*', Range: 'bytes=0-9' });
        assert.equal(await res.text(), seen.get(n));
    }
    t.diagnostic('8 clips × 3 clients, direct JPEGs, HEAD, invalid and interleaved conditional requests');
});

test('the quiz listing keeps Play on Roblox first and opens a working guest round', async t => {
    const origin = await localOrigin(t);
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
    t.after(() => browser.close());
    for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) {
        const touch = width < 500;
        const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
        await context.route('**/*', route => {
            const req = route.request(), url = new URL(req.url());
            if (url.origin !== origin || url.pathname.startsWith('/api/') || req.method() !== 'GET') return route.abort();
            return route.continue();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        await page.goto(origin + '/games/who-would-win-animal-quiz');
        await page.evaluate(() => document.fonts.ready);
        const play = page.locator('.gp-cta .btn-play'), quiz = page.locator('.gp-round');
        assert.equal(await play.getAttribute('href'), 'https://www.roblox.com/games/start?placeId=113904062957932');
        const primary = await play.boundingBox(), link = await quiz.boundingBox();
        assert.ok(primary.y + primary.height <= link.y && primary.y + primary.height <= height);
        assert.ok(link.height >= 44 && link.y + link.height <= height && link.x >= 0 && link.x + link.width <= width + 1, JSON.stringify(link));
        assert.equal(await quiz.evaluate(el => [...el.querySelectorAll('img')].every(i => i.naturalWidth > 0)), true);
        if (proof) await page.screenshot({ path: path.join(proof, 'Game-' + width + '.jpg'), quality: 93 });
        await (touch ? quiz.tap() : quiz.click());
        await page.waitForSelector('.tile.red');
        assert.equal(page.url(), origin + '/clip-quiz?clip=04');
        assert.equal(await page.textContent('h1'), 'Six geese or one tuna?');
        assert.equal(await page.locator('.result').count(), 0);
        await (touch ? page.tap('.tile.red') : page.click('.tile.red'));
        await page.waitForSelector('.result');
        assert.match(await page.textContent('.result'), /64%/);
        await context.close();
    }
});
