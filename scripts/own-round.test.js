'use strict';

// Run after building. The API is local to each browser context. Database writes are in own-round.proof.cjs.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require('playwright');
const { opponents, chosen } = require('../astro/src/lib/own-round.mjs');
const pool = opponents(require('../data/extreme-diff-fighters.json'));
const code = 'bc23456';
const [feral] = require('../data/roblox-animal-games.json').games;
const { LEFT } = require('./page-errors');
const marks = '?utm_source=live&utm_medium=short-address&utm_campaign=live';
let browser, server, origin;

before(async () => {
    origin = process.env.ORIGIN;
    if (!origin) {
        server = http.createServer(require('./pages-only'));
        await new Promise(ready => server.listen(0, '127.0.0.1', ready));
        origin = 'http://127.0.0.1:' + server.address().port;
    }
    browser = process.env.BROWSER === 'webkit' ? await playwright.webkit.launch() :
        await playwright.chromium.launch({ channel: process.env.CHROME_CHANNEL });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t, path, width, account = null, reducedMotion = 'reduce', failHistory = false) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion, serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    const errors = [];
    const state = { calls: [], rounds: [], played: false, size: 12 };
    page.on('pageerror', error => { if (!LEFT.test(error.message)) errors.push(error.message); });
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } }, configurable: true });
    });
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (url.searchParams.get('action') !== 'own-round') return reply({ user: null });
        assert.ok(request.headers()['x-clock']);
        const sent = request.postDataJSON();
        state.calls.push(sent);
        switch (sent.do) {
            case 'mine':
                if (failHistory) {
                    failHistory = false;
                    return route.fulfill({ status: 503, json: {} });
                }
                return reply({ account, rounds: state.rounds });
            case 'make':
                state.rounds.push({ code, slugs: sent.slugs, count: 0 });
                return reply({ code });
            case 'see':
                if (![code, feral.round].includes(sent.code)) return route.fulfill({ status: 404, json: { why: 'gone' } });
                return reply({ maker: 'Gold Team', played: state.played, first: 'goose', lead: { name: 'Blue', score: 600, you: false } });
            case 'play': return reply({ fights: chosen(state.rounds[0]?.slugs || [...pool.keys()].slice(0, 7), pool) });
            case 'finish':
                if (state.saving) await state.saving;
                if (!state.played && !account) return reply({
                    needsName: true, played: true, guestPlace: 1,
                    rows: Array.from({ length: state.size - 1 }, (_, i) => ({
                        name: i ? 'Team ' + (i + 1) : 'Sam', score: 599 - i, animal: 'goose', made: i === 0
                    }))
                });
                break;
            case 'scores':
                return reply({ played: true, count: 5000, place: 4812, rows: Array.from({ length: 101 }, (_, i) => ({
                    name: 'Team ' + i, animal: 'goose', score: 600 - i, you: i === 100
                })) });
            case 'name':
                state.nickname = sent.name;
                break;
            default: return route.abort();
        }
        state.played = true;
        return reply({ played: true, needsName: false, place: 1, rows: Array.from({ length: state.size }, (_, i) => ({
            name: i ? (i === 1 ? 'Sam' : 'Team ' + i) : account || state.nickname || 'Blue',
            score: 600 - i, animal: 'goose', you: i === 0, made: i === 1
        })) });
    });
    await page.goto(origin + path);
    return { page, state };
}

// Whatever still moves may finish first: a medal is bigger than its place while it falls.
async function fits(page) {
    for (let tries = 0; ; tries += 1) {
        try { return await fitsNow(page); } catch (error) { if (tries === 20) throw error; }
        await page.waitForTimeout(150);
    }
}
async function fitsNow(page) {
    const bad = await page.locator('[data-own]').evaluate(root => {
        const problems = [...root.querySelectorAll('button,a,input,summary,[role=option]')].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.width && (rect.width < 43.9 || rect.height < 43.9 || rect.left < -0.5 || rect.right > innerWidth + 0.5);
        });
        return [document.documentElement.scrollWidth > innerWidth, ...problems.map(node => node.outerHTML.slice(0, 55))];
    });
    assert.deepEqual(bad, [false]);
    assert.deepEqual(await page.locator('[data-end] :is(table, th, td, .own-medal, .own-medal img)').evaluateAll(nodes =>
        nodes.filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.left < -0.5 || rect.right > innerWidth + 0.5 || node.scrollWidth > node.clientWidth + 1;
        }).map(node => node.tagName)), []);
}

test('earlier rounds retry independently without losing the current picks or nickname', async t => {
    const { page, state } = await open(t, '/make-a-round', 390, null, 'reduce', true);
    const retry = page.getByRole('button', { name: 'Try again', exact: true });
    await retry.waitFor();
    const input = page.locator('[data-own] [data-input]');
    await input.fill('Goose');
    await input.press('Enter');
    await page.locator('[data-remove]').waitFor();
    await page.locator('[data-surprise]').click();
    const before = await page.locator('[data-slots] b').allTextContents();
    assert.equal(before.length, 7);
    await page.locator('[data-make] input').fill('Blue');
    state.rounds.push({ code, slugs: [...pool.keys()].slice(0, 7), count: 0 });
    await retry.click();
    await page.locator('[data-history] [data-send]').waitFor();
    assert.deepEqual(state.calls.map(call => call.do), ['mine', 'mine']);
    assert.ok(await retry.isHidden());
    assert.equal(await page.locator('[data-make] input').inputValue(), 'Blue');
    assert.deepEqual(await page.locator('[data-slots] b').allTextContents(), before);
});

test('pick, remove, surprise, send, resend and play the same seven with the keyboard', async t => {
    const { page, state } = await open(t, '/make-a-round', 390);
    const input = page.locator('[data-own] [data-input]');
    await input.waitFor();
    assert.equal(await page.locator('[data-mine]').isVisible(), false);
    await input.fill('African Elephant');
    await page.locator('[data-list] [aria-disabled=true]').first().waitFor();
    assert.match(await page.locator('[data-own] [data-list]').innerText(), /Pick another one/);
    await input.fill('Goose');
    await input.press('Enter');
    await page.locator('[data-remove]').waitFor();
    await input.fill('Goose');
    await input.press('Enter');
    assert.equal(await page.locator('[data-remove]').count(), 1);
    await page.locator('[data-remove]').click();
    await input.fill('Goose');
    await input.press('Enter');
    await page.locator('[data-surprise]').click();
    assert.equal(await page.locator('[data-slots] img').count(), 7);
    assert.equal(await page.locator('[data-slots] small').count(), 7);
    await page.locator('[data-make] input').fill('Blue');
    await page.locator('[value=send]').click();
    await page.waitForFunction(() => window.copied?.includes('/round/bc23456'));
    assert.equal(await page.evaluate(() => window.copied), 'I picked 7 animals. Can you beat them, but only barely?\n' + origin + '/round/' + code);
    assert.equal(new Set(state.rounds[0].slugs).size, 7);
    assert.equal(state.rounds[0].slugs[0], 'goose');
    await page.locator('[data-send]').click();
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page);
    }
    await page.locator('[value=play]').click();
    await page.locator('[data-play]').waitFor();
    assert.equal(state.calls.filter(c => c.do === 'make').length, 1);
    assert.equal(state.calls.filter(c => c.do === 'play').length, 0);
    assert.equal(await page.locator('[data-maker]').innerText(), 'Gold Team made this round');
    assert.equal(await page.locator('[data-first] img').getAttribute('alt'), 'Goose');
    assert.equal(await page.locator('[data-lead]').innerText(), 'Blue leads with 600.');
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content').then(v => v.includes('noindex')), true);
    await page.locator('[data-play]').click();
    await page.locator('[data-ask]').waitFor();
    assert.match(await page.locator('[data-ask]').innerText(), /Goose underwater/);
});

async function finish(page, beforeEnd) {
    let score = 0;
    for (let i = 0; i < 7; i++) {
        const input = page.locator('[data-own] [data-input]');
        await input.fill('bear');
        const option = page.locator('[data-own] [data-list] li:not([aria-disabled])').first();
        if (await option.count()) await option.click();
        else {
            await page.waitForTimeout(450);
            await page.locator('[data-own] [data-panic]').click();
        }
        await page.locator('[data-own] [data-pit]').dispatchEvent('click');
        await page.locator('[data-next]').waitFor();
        score += Number((await page.locator('[data-ask]').textContent()).match(/\+(\d+)$/)[1]);
        if (i === 6 && beforeEnd) await beforeEnd();
        await page.locator('[data-next]').click();
    }
    await page.locator('[data-result]').waitFor();
    return score;
}

test('friends count all seven, land a medal after naming, and skip cleanly in practice or reduced motion', async t => {
    for (const [width, size, motion] of [[390, 2, 'no-preference'], [320, 2, 'reduce'], [1280, 1, 'no-preference']]) {
        const { page, state } = await open(t, '/round/' + code, width, null, motion);
        state.size = size;
        const save = Promise.withResolvers();
        state.saving = save.promise;
        const reduced = motion === 'reduce';
        await page.locator('[data-play]').click();
        const score = await finish(page, async () => {
            if (!reduced) await page.waitForFunction(() => performance.getEntriesByType('resource')
                .some(entry => entry.name.endsWith('/prize/medal-1.webp')));
            await page.evaluate(() => {
                const end = document.querySelector('[data-own] [data-end]');
                const total = end.querySelector('[data-total]');
                window.counts = [];
                const record = () => window.counts.push(Number(total.textContent));
                new MutationObserver(record).observe(total, { childList: true });
                document.querySelector('[data-own] [data-next]').addEventListener('click', () => {
                    record();
                    window.shareTop = end.querySelector('[data-share]').offsetTop;
                    window.nameVisible = !end.querySelector('[data-name]').hidden;
                }, { once: true });
            });
        });
        await page.locator('[data-end][data-prize="done"]').waitFor();
        assert.equal(await page.textContent('[data-own] [data-total]'), String(score));
        assert.equal(await page.locator('[data-own] [data-strip] li').count(), 7);
        assert.equal(await page.locator('[data-own] [data-strip] li[style*="background"]').count(), 0);
        const counts = await page.evaluate(() => window.counts);
        if (reduced) assert.deepEqual(counts, [score]);
        else {
            assert.equal(counts[0], 0);
            assert.ok(counts.length >= 8);
        }
        assert.ok(await page.evaluate(() => window.nameVisible));
        assert.equal((await page.locator('[data-name] label').innerText()).trim(), 'Nickname');
        assert.equal(await page.locator('[data-name] button').innerText(), 'Add my score');
        const order = ['[data-result]', '[data-rank]', '[data-finish]', '[data-name]',
            '.own-actions', '[data-practice]', 'table', '[data-standing]'];
        assert.ok(await page.locator('[data-own] [data-end]').evaluate((end, selectors) =>
            selectors.every((selector, index) => end.children[index]?.matches(selector)), order));
        if (width === 390) {
            assert.ok(await page.locator('[data-own] [data-end]').evaluate(end => {
                const parts = ['[data-result]', '[data-rank]', '[data-strip]', '[data-name] input',
                    '[data-name] button', '[data-today]', '[data-share]', '[data-again]'];
                const rects = parts.map(selector => end.querySelector(selector).getBoundingClientRect());
                return rects.every((r, i) => r.height > 0 && r.top >= (i ? rects[i - 1].bottom - 1 : 0) && r.bottom <= innerHeight);
            }));
        }
        await fits(page);
        save.resolve();
        await page.locator('[data-preview]:not(:empty)').waitFor();
        assert.equal(await page.textContent('[data-preview]'), size === 2 ?
            "You're 1st of 2. Put your name on it." : "You're the first one. Put your name on it.");
        assert.equal(await page.locator('[data-own] [data-share]').evaluate(button => button.offsetTop === window.shareTop), true);
        assert.equal(await page.locator('[data-own] tbody tr').count(), size - 1);
        assert.deepEqual(await page.locator('[data-own] .btn-gold:visible').allInnerTexts(), ['Add my score']);
        if (size > 1) {
            assert.equal(await page.locator('[data-own] caption').innerText(), '1 played');
            assert.match(await page.locator('[data-own] tbody').innerText(), /Sam/);
        }
        assert.equal(await page.textContent('[data-standing]'), '');
        assert.equal(await page.locator('.own-medal').count(), 0);
        const nickname = width === 320 ? 'W'.repeat(20) : 'Blue';
        await page.locator('[data-name] input').fill(nickname);
        await page.locator('[data-name] button').click();
        await page.locator('tr.mine').waitFor();
        assert.ok((await page.locator('tr.mine').innerText()).includes(nickname));
        assert.equal(await page.locator('tr.mine td:last-child').innerText(), '600');
        assert.equal(await page.locator('tr.mine .own-medal img[src$="/medal-1.webp"]').count(), size === 2 ? 1 : 0);
        assert.equal(await page.textContent('[data-standing]'), size === 2 ? 'You lead by 1 point.' : "You're the first one. Send it to a friend.");
        assert.equal(await page.locator('[data-name]').isVisible(), false);
        assert.deepEqual(await page.locator('[data-own] .btn-gold:visible').allInnerTexts(), ['Play today’s 7']);
        assert.equal(await page.locator('[data-today]').getAttribute('href'), '/extreme-diff');
        assert.equal(await page.locator('canvas.prize-coins, [data-pay-coins]').count(), 0);
        // The medal is bigger than its place while it falls.
        await page.waitForFunction(() => !document.querySelector('.own-medal img')?.getAnimations().length);
        await fits(page);
        if (width !== 390) continue;
        await page.locator('[data-practice]').click();
        const practice = await finish(page, () => page.evaluate(() => {
            document.querySelector('[data-own] [data-next]').addEventListener('click', () => {
                const end = document.querySelector('[data-own] [data-end]');
                window.beforeSkip = end.dataset.prize;
                end.querySelector('[data-share]').click();
                window.afterSkip = end.dataset.prize;
            }, { once: true });
        }));
        await page.waitForFunction(() => window.copied);
        assert.deepEqual(await page.evaluate(() => [window.beforeSkip, window.afterSkip]), ['square', 'done']);
        assert.equal(await page.textContent('[data-own] [data-total]'), String(practice));
        await page.locator('tr.mine').waitFor();
        assert.equal(await page.locator('.own-medal').count(), 0);
    }
});

test('seven fights from a live link, one guest name, a plain share link and practice', async t => {
    const { page, state } = await open(t, '/round/' + code + marks, 320);
    const save = Promise.withResolvers();
    state.saving = save.promise;
    await page.locator('[data-play]').click();
    await finish(page);
    await page.locator('[data-name] input').fill('Blue');
    await page.locator('[data-name] input').press('Enter');
    await page.locator('[data-name] button:disabled').waitFor();
    assert.equal(state.calls.filter(c => c.do === 'name').length, 0);
    save.resolve();
    await page.locator('tr.mine').waitFor();
    assert.deepEqual(state.calls.filter(c => ['finish', 'name'].includes(c.do)).map(c => c.do), ['finish', 'name']);
    assert.equal(await page.locator('[data-own] tbody tr').count(), 10);
    assert.match(await page.locator('[data-more]').innerText(), /See 2 more/);
    await page.locator('[data-more]').click();
    assert.equal(await page.locator('[data-own] tbody tr').count(), 12);
    assert.match(await page.locator('[data-own] tbody').innerText(), /made it/);
    await page.locator('[data-own] [data-share]').click();
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied.split('\n').at(-1)), origin + '/round/' + code);
    assert.equal(await page.locator('[data-again]').getAttribute('href'), '/make-a-round');
    assert.equal(await page.locator('[data-league-card], [data-reminder], [data-world]').count(), 0);
    for (const width of [320, 375, 390, 768, 1366]) {
        await page.setViewportSize({ width, height: 844 });
        await fits(page);
    }
    await page.locator('[data-practice]').click();
    await finish(page);
    assert.match(await page.locator('[data-rank]').innerText(), /Practice/);
    assert.equal(state.calls.filter(c => c.do === 'name').length, 1);
    assert.equal(state.calls.find(c => c.do === 'finish').picks.length, 7);
    await page.locator('[data-practice]:enabled').waitFor();
    await page.reload();
    await page.locator('[data-scores]').click();
    await page.locator('tr.mine').waitFor();
    assert.match(await page.locator('[data-own] caption').innerText(), /4812 of 5000/);
    assert.match(await page.locator('tr.mine').innerText(), /4812/);
    assert.equal(await page.locator('[data-more]').innerText(), 'See 90 more');
    await page.locator('[data-more]').click();
    assert.equal(await page.locator('[data-own] tbody tr').count(), 101);
    assert.equal(await page.locator('tr.mine').count(), 1);
    await fits(page);
});

test('a button on another page starts the first game by itself, and the stamp stays in one line', async t => {
    for (const width of [320, 1366]) {
        const { page, state } = await open(t, '/round/' + code + '#play', width);
        await page.locator('[data-next]:visible, [data-own] [data-input]:visible').first().waitFor();
        assert.match(await page.locator('[data-ask]').textContent(), /^Who barely beats an? .+\?$/);
        assert.equal(await page.locator('[data-intro]').isVisible(), false);
        await page.locator('[data-own] [data-input]').fill('bear');
        await page.locator('[data-own] [data-list] li:not([aria-disabled])').first().click();
        await page.locator('[data-own] [data-pit]').dispatchEvent('click');
        await page.locator('[data-next]').waitFor();
        assert.equal(await page.locator('[data-own] [data-stamp]').evaluate(node => {
            const words = document.createRange();
            words.selectNodeContents(node);
            return words.getClientRects().length;
        }), 1);
        state.played = true;
        await page.reload();
        await page.locator('[data-play]').waitFor();
        assert.equal(state.calls.filter(c => c.do === 'play').length, 1, 'whoever has played sees the start screen');
    }
});

test('the end of a Roblox game’s own round leads to the ratings of its animals', async t => {
    for (const width of [320, 1366]) {
        const { page } = await open(t, '/round/' + feral.round + '#play', width, 'Gold Team');
        await finish(page);
        await page.locator('tr.mine').waitFor();
        const link = page.locator('[data-again]');
        assert.equal(await link.innerText(), 'Rate FERAL’s animals S to F');
        assert.equal(await link.getAttribute('href'), '/tier-list/' + feral.key);
        assert.deepEqual(await page.locator('[data-own] .btn-gold:visible').allInnerTexts(), ['Play today’s 7']);
        await fits(page);
    }
});

test('account maker needs no name, and an unknown code has both exits', async t => {
    const { page } = await open(t, '/make-a-round', 375, 'Gold Team');
    await page.locator('[data-surprise]').click();
    await page.locator('[data-account]').waitFor();
    assert.equal(await page.locator('[data-make] input').isVisible(), false);
    await page.goto(origin + '/round/missing');
    await page.locator('[data-gone]').waitFor();
    assert.deepEqual(await page.locator('[data-gone] a').evaluateAll(nodes => nodes.map(node => node.pathname)), ['/make-a-round', '/extreme-diff']);
});
