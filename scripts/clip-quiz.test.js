'use strict';

// After npm run build: node scripts/clip-quiz.test.js
// CHROME_CHANNEL=chrome uses installed Chrome. ABS_CLIP_PROOF enables optional local evidence.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const pagesOnly = require('./pages-only');
const { LEFT } = require('./page-errors');

const listing = 'https://www.roblox.com/games/113904062957932/Who-Would-Win-Animal-Quiz';
const proof = process.env.ABS_CLIP_PROOF;
const rounds = [
    ['01', 'Which squid stays up?', '.tile.red', /you stayed up/i, /64%/],
    ['03', 'One giraffe equals how many alligators?', '6 gators', /exactly/i, /1,200 kg/],
    ['04', 'Six geese or one tuna?', '.tile.red', /you called it/i, /64%/],
    ['06', 'Which reptile beats a capybara?', 'king-cobra', /rare pick/i, /80 base points/],
    ['08', 'How many octopuses beat a bison?', '9 octopuses', /exactly/i, /nine octopuses/i],
    ['09', 'How long is a Bactrian camel?', '2.9 m', /perfect/i, /measures 3 m/],
    ['10', 'What barely beats a seal?', 'hyena', /photo finish/i, /51%/],
    ['12', 'One python equals how many house cats?', '10 cats', /exactly/i, /50 kg/]
];
const scoreFile = /\/_astro\/score\.[^/]+\.js$/;

async function settle(page) {
    await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(img => img.decode()));
        await Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations === 1).map(a => a.finished));
    });
}

async function measure(page, selector) {
    const box = await page.locator(selector).first().evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { bottom: Math.round(rect.bottom + scrollY), width: document.documentElement.scrollWidth };
    });
    const { height, width } = page.viewportSize();
    assert.ok(box.bottom <= height && box.width <= width, JSON.stringify([page.url(), selector, box, width, height]));
    return box.bottom;
}

async function photo(page, name) {
    if (!proof) return;
    await settle(page);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: path.join(proof, name + '.jpg'), quality: 94 });
}

async function answer(page, tap, choice) {
    if (choice.startsWith('.')) return tap(choice);
    if (/^\d/.test(choice)) {
        if (choice.endsWith('kg')) await tap('#toggle');
        // Use the actual +/- controls for counts and the range input for lengths and weights.
        if (/ (kg|m)$/.test(choice)) {
            const found = await page.locator('#range').evaluate((slider, target) => {
                for (let j = 0; j <= Number(slider.max); j++) {
                    slider.value = j;
                    slider.dispatchEvent(new Event('input'));
                    if (document.querySelector('#value').textContent === target) return true;
                }
                return false;
            }, choice);
            assert.ok(found, choice);
            await tap('#less');
            await tap('#more');
        } else {
            const diff = parseInt(choice) - parseInt(await page.textContent('#value'));
            for (let i = 0; i < Math.abs(diff); i++) await tap(diff > 0 ? '#more' : '#less');
        }
        assert.equal(await page.textContent('#value'), choice);
        return tap('#lock');
    }
    await page.fill('#animal', choice.replace('-', ' '));
    return tap('[data-animal="' + choice + '"]');
}

test('clip deep links through the production server, from landing to a clean shared replay', async t => {
    if (proof) fs.mkdirSync(proof, { recursive: true });
    let origin = process.env.ABS_CLIP_ORIGIN;
    if (origin) {
        // The same guest flow can run against a real local Wrangler worker.
        assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    } else {
        const server = http.createServer(pagesOnly);
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        t.after(() => server.close());
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    const root = origin + '/clip-quiz';
    const direct = n => root + '?clip=' + n;
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined, headless: true });
    t.after(() => browser.close());
    const report = { answers: [], redirects: [], invalid: [], listingClicks: [], errors: [], checks: [] };
    let invitation;

    for (const [name, width, height] of [['Phone', 360, 720], ['Small', 320, 568], ['Desktop', 1240, 860], ['Landscape', 736, 320]]) {
        const touch = name !== 'Desktop';
        const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, serviceWorkers: 'block' });
        const requested = [];
        let holdScore;
        await context.route('**/*', async route => {
            const req = route.request();
            const url = new URL(req.url());
            if (url.href === listing && req.isNavigationRequest()) {
                report.listingClicks.push({ name, url: url.href, referrer: req.headers().referer || null });
                return route.fulfill({ status: 200, contentType: 'text/html', body: 'Listing intercepted locally' });
            }
            if (url.origin !== origin || req.method() !== 'GET' || url.pathname.startsWith('/api/')) {
                report.errors.push('Unexpected request to ' + url.pathname);
                return route.abort();
            }
            requested.push(url.pathname);
            if (holdScore && scoreFile.test(url.pathname)) await holdScore;
            return route.continue();
        });
        await context.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => {
                if (window.refuseCopy) throw new Error('Clipboard access denied');
                window.copied = value;
            } } });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(6500);
        page.on('pageerror', e => { if (!LEFT.test(e.message)) report.errors.push(e.message); });
        page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 180)); });
        page.on('response', res => { if (res.status() >= 400) report.errors.push(res.status() + ' ' + res.url()); });
        const tap = selector => touch ? page.tap(selector) : page.click(selector);
        async function ready(n) {
            await page.waitForSelector('.mini[data-id="' + n + '"][aria-current=true]');
            await settle(page);
            assert.equal(page.url(), direct(n));
            assert.equal(await page.textContent('.tag span'), 'Clip ' + n);
            assert.equal(await page.locator('.result,#roblox,#retry,.clipline').count(), 0);
            assert.doesNotMatch(await page.innerText('body'), /64%|51%|1,200|streak bonus|the clip picked/i);
        }
        async function share(button, n) {
            await tap(button);
            assert.equal(await page.inputValue('#clipURL'), direct(n));
            await tap('#copy');
            assert.equal(await page.evaluate(() => window.copied), direct(n));
            await tap('#dismiss');
        }
        if (name === 'Small') {
            // A separate guest opens exactly the copied post-result URL and answers differently.
            assert.equal(invitation, direct('04'));
            await page.goto(invitation);
            await ready('04');
            await tap('.tile[data-choice="0"]');
            await page.waitForSelector('.result');
            assert.match(await page.textContent('h1'), /geese lost/i);
            await tap('#retry');
            await ready('04');
            report.checks.push('Second guest, opposite answer and retry');
        }
        for (const [n, question, choice, title, fact] of rounds) {
            requested.length = 0;
            const res = await page.goto(direct(n));
            assert.equal(res.status(), 200);
            await ready(n);
            assert.equal(await page.textContent('h1'), question);
            assert.equal(requested.some(x => scoreFile.test(x)), false);
            const primary = await measure(page, '.tile,#lock,.option');
            if (n === '04' || name === 'Phone' && ['01', '06', '08'].includes(n)) await photo(page, name + '-' + n);
            if (name === 'Phone') await share('#share', n);
            await answer(page, tap, choice);
            await page.waitForSelector('.result');
            await settle(page);
            assert.ok(requested.some(x => scoreFile.test(x)));
            assert.match(await page.textContent('h1'), title);
            assert.match(await page.textContent('.result'), fact);
            assert.equal(await page.getAttribute('#roblox', 'href'), listing);
            assert.equal(await page.getAttribute('#roblox', 'rel'), 'noopener noreferrer');
            assert.equal(await page.getAttribute('#roblox', 'referrerpolicy'), 'no-referrer');
            assert.match(await page.textContent('.result .note'), /normal rounds/);
            const play = await measure(page, '#roblox');
            report.answers.push({ name, n, question, choice, title: await page.textContent('h1'), primary, play });
            if (name === 'Phone') {
                if (['04', '06'].includes(n)) await photo(page, 'After-' + n);
                await share('#friend', n);
                if (n === '04') invitation = await page.evaluate(() => window.copied);
            }
            if (n === '04' && ['Phone', 'Desktop'].includes(name)) {
                const [popup] = await Promise.all([page.waitForEvent('popup'), tap('#roblox')]);
                await popup.waitForURL(listing);
                assert.equal(await popup.evaluate(() => window.opener === null), true);
                await popup.close();
                if (name === 'Desktop') {
                    const [saved] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), tap('#card')]);
                    assert.equal(saved.suggestedFilename(), 'Result-04.png');
                    assert.equal(await saved.failure(), null);
                    if (proof) await saved.saveAs(path.join(proof, 'Result-04.png'));
                }
            }
            await tap('#retry');
            await ready(n);
            assert.equal(await page.textContent('h1'), question);
        }
        if (name === 'Phone' || name === 'Desktop') {
            for (const suffix of ['', '?clip=', '?clip=02', '?clip=99', '?clip=01&clip=04', '?clip=01#08', '?clip=%3Csvg%3E', '?clip=https%3A%2F%2Fexample.com', '#%E0%A4']) {
                await page.goto(root + suffix);
                await page.waitForSelector('.directory');
                assert.equal(await page.locator('.entry').count(), 8);
                assert.equal(await page.locator('.result,#roblox,.tag span').count(), 0);
                assert.equal((await page.textContent('#welcome')).includes('found'), Boolean(suffix));
                assert.doesNotMatch(await page.innerText('body'), /example\.com|<svg>/);
                if (!suffix && name === 'Phone') await photo(page, 'Directory');
                await tap('.entry[data-id="03"]');
                await ready('03');
                if (suffix) report.invalid.push([name, suffix]);
            }
            for (const [suffix, n] of [['/?clip=04&utm_source=test', '04'], ['/index.html?clip=python', '12'], ['?clip=4', '04'], ['#08', '08'], ['?clip=quiz-capybara', '06']]) {
                await page.goto(root + suffix);
                await ready(n);
                report.redirects.push([name, suffix, n]);
            }
            await tap('.mini[data-id="09"]');
            await ready('09');
            await page.goBack();
            await ready('06');
            await page.goForward();
            await ready('09');
            await page.reload();
            await ready('09');
            await tap('#list');
            await page.waitForSelector('.directory');
            assert.equal(page.url(), root);
            report.checks.push(name + ' history, reload and clean directory');
        }
        if (name === 'Desktop') {
            await page.goto(direct('01'));
            await ready('01');
            await page.evaluate(() => { window.refuseCopy = true; });
            await tap('#share');
            await tap('#copy');
            assert.equal(await page.locator('#clipURL').evaluate(el => el.selectionEnd - el.selectionStart), direct('01').length);
            await page.keyboard.press('b');
            await page.keyboard.press('Escape');
            await ready('01');
            let release;
            holdScore = new Promise(resolve => { release = resolve; });
            const pending = page.waitForResponse(res => scoreFile.test(res.url()));
            try {
                await page.keyboard.press('a');
                await page.waitForSelector('#screen[aria-busy=true]');
                await tap('.mini[data-id="04"]');
                await ready('04');
            } finally {
                release();
            }
            await (await pending).finished();
            await ready('04');
            await page.keyboard.press('b');
            await page.waitForSelector('.result');
            assert.match(await page.textContent('h1'), /called/i);
            await tap('#next');
            await ready('06');
            await page.fill('#animal', 'king cobra');
            await page.keyboard.press('Enter');
            await page.waitForSelector('.result');
            assert.match(await page.textContent('h1'), /rare/i);
            await tap('#next');
            await ready('08');
            await page.focus('#range');
            await page.keyboard.press('ArrowRight');
            assert.equal(await page.textContent('#value'), '6 octopuses');
            await page.focus('#lock');
            await page.keyboard.press('Enter');
            await page.waitForSelector('.result');
            assert.match(await page.textContent('h1'), /too low/i);
            for (const [n, kg] of [['03', '1,200 kg'], ['12', '50 kg']]) {
                await page.goto(direct(n));
                await ready(n);
                await answer(page, tap, kg);
                await page.waitForSelector('.result');
                assert.match(await page.textContent('h1'), /exactly/i);
            }
            report.checks.push('Denied clipboard, Escape, A/B, delayed scoring after navigation, Enter, range keys and both kg modes');
        }
        assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]), [0, 0, '']);
        assert.deepEqual(report.errors, []);
        await context.close();
        t.diagnostic(name + ' passed all eight clips');
    }
    assert.equal(report.listingClicks.length, 2);
    assert.ok(report.listingClicks.every(x => !x.referrer));
    assert.equal(report.answers.length, 32);
    if (proof) fs.writeFileSync(path.join(proof, 'checks.json'), JSON.stringify(report, null, 2) + '\n');
});
