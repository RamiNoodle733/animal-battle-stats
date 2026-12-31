'use strict';

// Real site build and battle engine, isolated local accounts and no outbound requests.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { fightersOf, replayRow } = require('../lib/extreme-replay.mjs');
const { createReview } = require('../astro/src/lib/fight-review.mjs');
const { addUp, rowKey } = require('../lib/extreme-record.mjs');
const { dayStart } = require('../lib/game-day.mjs');
const all = require('../dist/data/animals-lite.json');
const picks = ['hedgehog', 'greyhound', 'anglerfish', 'orangutan', 'pygmy-hippopotamus', 'bull-shark', 'spectacled-bear'];
const models = fightersOf(all);
const sample = replayRow({ d: 6, r: 15362, p: picks }, models);
const played = replayRow({ d: 6, r: 15362, p: picks, animal: 'arctic-fox' }, models);
const photos = process.env.REVIEW_PHOTOS;
let server, origin, browser;

before(async () => {
    server = http.createServer(require('./pages-only'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = process.env.BROWSER === 'webkit' ? await webkit.launch()
        : await chromium.launch({ channel: process.env.CHROME_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
});
after(async () => { await browser?.close(); server?.close(); server?.closeAllConnections(); });

async function visit(t, url, width = 390, access = 'guest', previous = null, daily = null) {
    const mobile = width < 700;
    const page = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : mobile ? 844 : 900 },
        isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile && photos ? 2 : 1,
        reducedMotion: width === 390 ? 'no-preference' : 'reduce', serviceWorkers: 'block', locale: 'en-US' });
    page.setDefaultTimeout(8000);
    const errors = [];
    const calls = [];
    const extreme = { day: 6, played: 1, last: 6, days: [], streak: 1, best: 1, average: 499, top: 499, extra: { left: 5 } };
    const user = access === 'guest' ? null : { id: 'test', username: 'TestEmu', displayName: 'TestEmu',
        createdAt: new Date(dayStart(1)).toISOString(), level: 2, xp: 4, xpToNext: 500, titles: [], mains: [], hasPassword: true,
        collection: { count: 0, best: [] }, extreme, economy: { extreme, ready: 0 }, allowance: { left: 4 }, vip: access === 'vip', vipNumber: 1 };
    page.on('pageerror', e => { if (!/ResizeObserver loop completed|ViewTransition|Transition was/.test(e.message)) errors.push(e.message); });
    t.after(async () => {
        if (t.passed === false) console.error((await page.locator('body').innerText()).slice(0, 650), calls.slice(-10));
        await page.close();
        assert.deepEqual(errors, []);
    });
    await page.clock.setFixedTime(dayStart(daily ? 2 : 6) + 43200000);
    if (daily) await page.addInitScript(({ p, s, stopped }) => {
        localStorage.setItem('abs-extreme-diff-2', JSON.stringify({ picks: p, score: s, startedAt: null }));
        if (stopped) localStorage.setItem('abs-extreme-rounds', JSON.stringify({ starts: { day: 2, starts: ['extra-17-a'] } }));
    }, daily);
    await page.addInitScript(row => {
        if (row && !sessionStorage.getItem('previous')) {
            sessionStorage.setItem('previous', '1');
            localStorage.setItem('abs-rounds', JSON.stringify([row]));
            localStorage.setItem('abs-review-free', row.r === null ? 'D' + row.d : 'E' + row.d + '-' + row.r);
        }
        localStorage.setItem('abs:been', '1');
        localStorage.setItem('abs:in', '1');
        localStorage.setItem('abs:first-fights', JSON.stringify(['arctic-fox']));
    }, previous);
    await page.route('**/*', route => {
        const req = route.request();
        const u = new URL(req.url());
        if (u.origin !== origin) return route.abort();
        if (!u.pathname.startsWith('/api/')) return route.continue();
        const act = u.searchParams.get('action');
        calls.push([act, req.method()]);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (act === 'name') return route.fulfill({ json: { success: true, ideas: ['TestOtter'] } });
        if (act === 'world') return ok({ day: daily ? 2 : 6, finished: 0, best: 0, mine: null, top: [], next: null });
        if (act === 'me' || act === 'profile') return ok({ user });
        if (act === 'user') return ok({ user: { ...user, id: 'other', username: 'OtherEmu', displayName: 'OtherEmu' } });
        if (act === 'record') return ok(addUp([sample]));
        if (act === 'game-record') return ok({});
        if (act === 'extreme-review') return ok({ access, rows: [sample], next: null, freeKey: access === 'free' ? rowKey(sample) : null });
        if (act === 'vip' && u.searchParams.has('seats')) return ok({ seats: [] });
        if (act === 'vip') return ok({ player: null, number: 1, forever: false,
            offers: [{ plan: 'month', price: '$2.99' }, { plan: 'forever', price: '$4.99', left: 51, first: 100, later: '$9.99' },
                { plan: 'friends', price: '$14.99', each: '$3.75' }] });
        return route.fulfill({ status: 400, json: { success: false } });
    });
    await page.goto(origin + url, { waitUntil: 'domcontentloaded' });
    return { page, calls };
}

const dayThree = replayRow({ d: 2, r: null, p: ['snowy-owl', 'proboscis-monkey', 'nautilus', 'hyena', 'bonobo', 'hammerhead-shark', 'komodo-dragon'] }, models);
for (const [width, height] of [[320, 568], [390, 700], [1366, 768]]) for (const stopped of [false, true]) {
    test(`score, review and ${stopped ? 'door' : 'next round'} fit without scrolling at ${width}`, async t => {
        const { page } = await visit(t, '/extreme-diff', width, 'guest', null, { ...dayThree, stopped });
        await page.setViewportSize({ width, height });
        const action = stopped ? '[data-free-round]' : '[data-again]';
        await page.locator(action).waitFor();
        await page.locator('.xd-open-review').waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('[data-total]').textContent(), '397');
        const review = page.getByRole('button', { name: 'You missed 3 extreme diffs Worst pick: Bonobo', exact: true });
        assert.equal(await review.locator('img').count(), 2);
        const { height: size } = await review.boundingBox();
        assert.ok(width === 320 ? size >= 48 && size <= 54 : size >= 60 && size <= 66, 'review height ' + size);
        assert.ok(await review.locator('small').evaluate(node => parseFloat(getComputedStyle(node).fontSize) >= 13));
        assert.equal(await page.locator('[data-sum]').count(), 1);
        for (const selector of ['[data-total]', '.xd-open-review', action]) {
            const box = await page.locator(selector).boundingBox();
            assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height,
                selector + ' ' + JSON.stringify(box));
            if (selector !== '[data-total]') assert.ok(box.height >= 44);
        }
        assert.equal(await page.evaluate(() => scrollY || document.querySelector('.screen')?.scrollTop || 0), 0);
        await shot(page, 'guest-' + width + (stopped ? '-door' : '-again'));
    });
}

for (const skip of [true, false]) test(skip ? 'the skipped pick shows only the opponent' : 'seven extreme wins show the first closest duel', async t => {
    const daily = replayRow({ d: 2, r: null, p: ['jackal', 'proboscis-monkey', 'nautilus', 'belgian-malinois',
        skip ? null : 'bighorn-sheep', 'hammerhead-shark', 'komodo-dragon'] }, models);
    const { page } = await visit(t, '/extreme-diff', 390, 'guest', null, daily);
    await page.setViewportSize({ width: 390, height: 667 });
    const name = skip ? 'You missed 1 extreme diff Worst pick: nobody' : 'All 7 were extreme diffs See the closest one';
    const button = page.getByRole('button', { name, exact: true });
    await button.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const { height } = await button.boundingBox();
    assert.ok(height >= 48 && height <= 54, 'short phone height ' + height);
    const photos = skip ? ['donkey'] : ['proboscis-monkey', 'beaver'];
    assert.deepEqual(await button.locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('src'))),
        photos.map(slug => all.find(animal => animal.s === slug).i));
    await button.press('Space');
    await page.locator('.rv-lines').waitFor();
    assert.equal(await page.locator('.rv-setup').first().textContent(), skip ? 'Your worst pick' : 'Your closest win');
    assert.equal(await page.locator('.rv-hit small').first().textContent(), skip ? '#5' : '#2');
    assert.equal(await page.locator('.rv-cards').count(), skip ? 1 : 0);
    assert.equal(await page.locator('.rv-choices').count(), skip ? 1 : 0);
    await page.keyboard.press('Escape');
    await page.locator('.rv-dialog').waitFor({ state: 'detached' });
    assert.ok(await button.evaluate(el => document.activeElement === el));
});

const missed = replayRow({ d: 2, r: null, p: ['leopard', 'proboscis-monkey', 'nautilus', 'bonobo', 'hyena', 'hammerhead-shark', 'komodo-dragon'] }, models);
for (const width of [320, 390]) test('a small swap gives way to the biggest miss at ' + width, async t => {
    assert.equal(createReview(require('../js/battle-engine'), models).exchange(missed).gain, 7);
    const { page } = await visit(t, '/extreme-diff', width, 'guest', null, missed);
    const open = page.locator('.xd-open-review');
    await open.waitFor();
    assert.equal(await open.locator('strong').textContent(), 'You missed 2 extreme diffs');
    assert.equal(await open.locator('small').textContent(), 'Worst pick: Leopard');
    async function fits(selector) {
        const cut = await page.locator(selector).evaluateAll(elements => elements.filter(el => {
            const box = el.getBoundingClientRect();
            return !box.width || !box.height || box.left < -1 || box.right > innerWidth + 1 ||
                box.top < -1 || box.bottom > innerHeight + 1 ||
                el.scrollWidth > el.clientWidth + 1 ||
                getComputedStyle(el).overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1;
        }).map(el => el.className));
        assert.deepEqual(cut, []);
    }
    await shot(page, 'miss-line-' + width);
    await fits('.xd-open-review, .xd-open-review strong, .xd-open-review span, .xd-open-review small');
    await open.press('Enter');
    const card = page.locator('.rv-theatre');
    await card.locator('.rv-found').waitFor();
    assert.match(await card.locator('.rv-score').textContent(), /534\/700/);
    assert.equal(await card.locator('.rv-setup').textContent(), 'Your worst pick');
    assert.equal(await card.locator('.rv-duel').count(), 1);
    assert.deepEqual(await card.locator('.rv-side').allTextContents(), ['Leopard', 'Indian Cobra']);
    assert.equal(await card.locator('.rv-hit small').textContent(), '#1');
    assert.equal(await card.locator('.rv-hit b').textContent(), '+1');
    assert.equal(await card.locator('.rv-found').textContent(), '94 points were possible here.');
    assert.equal(await card.locator('button, [data-switch-picks]').count(), 0);
    assert.equal(await page.locator('.rv-dialog [data-switch-picks]').count(), 0);
    assert.deepEqual(await page.locator('.rv-cards b').allTextContents(), ['6 HP', '9 HP', '9 HP', '15 HP']);
    assert.equal(await page.locator('.rv-fight .rv-choices').count(), 2);
    assert.equal(await page.locator('.rv-fight').first().locator('.rv-choices img').count(), 4);
    assert.equal(await page.locator('.rv-lines + .rv-offer [data-get]').count(), 1);
    assert.equal(await page.locator('.rv-fight').count(), 7);
    await shot(page, 'miss-open-' + width);
    await fits('.rv-theatre, .rv-score, .rv-setup, .rv-duel, .rv-side, .rv-hit, .rv-found');
});

test('one point at the top, in the verdict and on the first fight for screen readers', async t => {
    const { page } = await visit(t, '/extreme-diff', 320, 'guest', null, { p: [] });
    await page.locator('[data-play]:enabled').dispatchEvent('click');
    const field = page.locator('#xd-input');
    await field.fill('Leopard');
    await field.press('Enter');
    await page.waitForSelector('[data-phase="fight"],[data-phase="verdict"]', { state: 'attached' });
    await page.locator('[data-pit]').dispatchEvent('click');
    await page.locator('[data-next]').waitFor();
    assert.equal(await page.locator('[data-score]').textContent(), '1');
    assert.equal(await page.locator('[data-chase]').textContent(), 'point');
    assert.equal(await page.locator('[data-fight-math]').textContent(), '99 HP left · 100 − 99 = 1 pt');
    assert.equal(await page.locator('[data-pips] li').first().getAttribute('aria-label'), 'Fight 1: No diff, 1 point');
});

for (const query of ['d=3', 's=3']) test('score link has no review or private pick before play: ' + query, async t => {
    const { page, calls } = await visit(t, '/score/397?' + query, 390, 'guest', null, { p: [] });
    await page.locator('[data-play]:enabled').waitFor();
    assert.equal(await page.locator('.xd-open-review, .rv-dialog, .ar-hero, .vp-pair, .xd-feat, [data-rows] li').count(), 0);
    assert.equal(calls.some(([action]) => action === 'extreme-review'), false);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('abs-review-preview')), null);
});

test('six saved fights and a score do not unlock a daily review', async t => {
    const { page, calls } = await visit(t, '/extreme-diff', 320, 'guest', null, { ...dayThree, p: dayThree.p.slice(0, 6) });
    await page.locator('[data-play]:enabled').dispatchEvent('click');
    await page.locator('#xd-input').waitFor();
    assert.equal(await page.locator('.xd-open-review, .rv-dialog, .ar-hero, [data-rows] li').count(), 0);
    assert.equal(calls.some(([action]) => action === 'extreme-review'), false);
});

async function shot(page, name, target) {
    await page.evaluate(() => document.fonts.ready);
    if (target) await target.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('.rv-photo')].every(i => i.complete));
    assert.equal(await page.locator('.rv-photo').evaluateAll(imgs => imgs.every(i => i.naturalWidth > 0)), true);
    if (photos) await (target || page).screenshot({ path: path.join(photos, name + '.png'), animations: 'disabled' });
    assert.deepEqual(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.rv-dialog,.ar-career,.rv-theatre')]
        .filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => [el.className, el.clientWidth, el.scrollWidth, ...[...el.querySelectorAll('*')].filter(n => n.clientWidth && n.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).slice(0, 10).map(n => n.className)])), []);
}

for (const w of [390, 320, 1366]) test('the VIP example explains a real swap at ' + w + ' and never spends a review', async t => {
    const { page, calls } = await visit(t, '/vip', w);
    const trigger = page.locator('[data-review-example]');
    await trigger.waitFor();
    await page.locator('[data-offers] button').first().waitFor();
    await shot(page, 'offer-' + w);
    await trigger.click();
    await page.locator('dialog[open] .rv-lines').waitFor();
    const score = page.locator('.rv-score');
    assert.equal(await page.locator('.rv-dialog [data-get]').count(), 0);
    assert.equal(await page.locator('.rv-cards + .rv-swap').count(), 1);
    assert.match(await score.innerText(), /499/);
    assert.equal(await page.locator('.rv-fight').count(), 7);
    const original = await page.locator('.rv-lines').innerText();
    const change = page.locator('[data-switch-picks]');
    await shot(page, 'before-' + w);
    await change.click();
    assert.match(await score.innerText(), /628/);
    assert.match(await score.textContent(), /4\/7/);
    assert.equal(await page.locator('.rv-lines').innerText(), original);
    await shot(page, 'swap-' + w);
    await change.click();
    assert.match(await score.innerText(), /499/);
    await page.locator('.rv-close').click();
    await page.locator('.rv-dialog').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-review-free')), null);
    assert.equal(calls.some(([q]) => q === 'extreme-review'), false);
});

test('a player gets the feat in a real fight and can spend one review, open it again and return to the score', async t => {
    const { page } = await visit(t, '/extreme-diff#continue-15362');
    const next = page.locator('[data-next]');
    for (const [i, s] of picks.entries()) {
        const field = page.locator('#xd-input');
        await field.fill(all.find(a => a.s === s).n);
        await field.press('Enter');
        await page.waitForSelector('[data-phase="fight"],[data-phase="verdict"]', { state: 'attached' });
        await page.locator('[data-pit]').dispatchEvent('click');
        await next.waitFor();
        if (i === 2) {
            await page.locator('.xd-feat').waitFor();
            assert.match(await page.locator('.xd-feat').textContent(), /Only 1 of 110/);
            await shot(page, 'win');
        }
        await next.click();
    }
    const review = page.locator('.xd-open-review');
    await review.waitFor();
    await page.waitForFunction(score => Number(document.querySelector('[data-total]').textContent) === score, played.s);
    await page.waitForFunction(() => !document.querySelector('[data-prize]:not([data-prize=done])'));
    assert.equal(await review.evaluate(e => getComputedStyle(e).display === 'grid' && e.getBoundingClientRect().bottom <= innerHeight), true);
    await shot(page, 'finish');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-review-free')), null);
    await review.click();
    await page.locator('.rv-lines').waitFor();
    assert.equal(await page.locator('.rv-dialog [data-free]').count(), 0);
    assert.equal(await page.locator('.rv-lines + .rv-offer [data-get]').getAttribute('href'), '/vip?back=career');
    await page.waitForFunction(key => localStorage.getItem('abs-review-free') === key, rowKey(played));
    assert.match(await page.locator('.rv-score').innerText(), new RegExp(played.s));
    await shot(page, 'mine');
    await page.locator('.rv-close').click();
    await review.click();
    await page.locator('.rv-lines').waitFor();
    assert.equal(await page.locator('.rv-dialog [data-free]').count(), 0);
    await page.locator('.rv-close').click();
    await review.waitFor();
});

test('closing while a free review loads costs nothing, a visible review is saved once', async t => {
    const { page } = await visit(t, '/extreme-diff', 320, 'free', null, dayThree);
    const release = Promise.withResolvers();
    let checks = 0, claims = 0;
    await page.route('**/api/auth?action=extreme-review*', async route => {
        const req = route.request();
        assert.ok(req.headers()['x-clock']);
        const key = rowKey(dayThree);
        const data = { access: 'free', rows: claims ? [dayThree] : [], freeKey: claims ? key : null, next: null };
        if (req.method() === 'GET') return route.fulfill({ json: { success: true, data } });
        const body = req.postDataJSON();
        assert.equal(body.key, key);
        if (body.check) {
            assert.deepEqual(body.check, dayThree.p);
            if (++checks === 1) await release.promise;
            return route.fulfill({ json: { success: true, ready: true } });
        }
        assert.equal(await page.locator('dialog[open] .rv-fight:visible').count(), 7);
        claims++;
        return route.fulfill({ json: { success: true, claimed: true, data: { ...data, rows: [dayThree], freeKey: key } } });
    });
    const open = page.locator('.xd-open-review');
    let request;
    try {
        [request] = await Promise.all([
            page.waitForRequest(req => req.url().includes('action=extreme-review') && req.method() === 'POST'),
            open.click()
        ]);
        await page.locator('.rv-close').click();
    } finally {
        release.resolve();
    }
    await request.response();
    assert.equal(claims, 0);
    const saved = page.waitForResponse(res => res.url().endsWith('action=extreme-review') &&
        res.request().method() === 'POST' && !res.request().postDataJSON().check);
    await open.click();
    await saved;
    assert.equal(await page.locator('.rv-lines + .rv-offer [data-get]').count(), 1);
    await page.locator('.rv-close').click();
    await open.click();
    await page.locator('.rv-lines').waitFor();
    assert.equal(checks, 2);
    assert.equal(claims, 1);
});

for (const access of ['vip', 'trial', 'free']) test('the player can reopen an earned review in their own ' + access + ' record', async t => {
    const { page, calls } = await visit(t, '/profile?game=extreme&review=1#record', 390, access);
    if (access !== 'free') {
        await page.locator('.ar-hero').waitFor();
        assert.match(await page.locator('[data-mark=extreme]').textContent(), /2/);
        await page.locator('[data-mark=only]').click();
        assert.match(await page.locator('[data-filtered]').innerText(), /Anglerfish/i);
        await page.locator('.ar-career').evaluate(el => el.scrollIntoView({ block: 'start' }));
        await page.evaluate(() => window.scrollBy(0, -65));
        await shot(page, 'best-' + access);
        await page.locator('.ar-hero').click();
    } else {
        assert.equal(await page.locator('.ar-hero').count(), 0);
        await page.getByText('Open my free review').click();
    }
    await page.locator('dialog[open] .rv-lines').waitFor();
    assert.match(await page.locator('.rv-score').innerText(), /499/);
    assert.equal(await page.locator('.rv-dialog [data-get]').count(), access === 'free' ? 1 : 0);
    assert.equal(calls.some(([q, method]) => q === 'extreme-review' && method === 'POST'), false);
});

test('a profile visitor never receives another player’s private picks or a challenge', async t => {
    const { page, calls } = await visit(t, '/profile/OtherEmu?game=extreme&review=1#record', 390, 'vip');
    await page.locator('[data-p-record] .pr-tiles').first().waitFor();
    assert.equal(await page.locator('.ar-career').count(), 0);
    assert.equal(calls.some(([q]) => q === 'extreme-review'), false);
});

test('another guest round stays locked, keeps the score and previews it privately without a checkout', async t => {
    const previous = { ...sample, d: 5 };
    const { page } = await visit(t, '/extreme-diff#continue-15362', 390, 'guest', previous);
    for (const slug of picks) {
        const field = page.locator('#xd-input');
        await field.fill(all.find(a => a.s === slug).n);
        await field.press('Enter');
        await page.waitForSelector('[data-phase="fight"],[data-phase="verdict"]', { state: 'attached' });
        await page.locator('[data-pit]').dispatchEvent('click');
        await page.locator('[data-next]').click();
    }
    await page.locator('.xd-open-review').click();
    const link = page.locator('.rv-dialog [data-get]');
    await link.waitFor();
    assert.equal(await page.locator('.rv-setup').textContent(), await page.locator('.xd-open-review strong').textContent());
    assert.equal('Worst pick: ' + await page.locator('.rv-side').first().textContent(), await page.locator('.xd-open-review small').textContent());
    assert.match(await page.locator('.rv-dialog').textContent(), /You’ve used your free review\./);
    assert.equal(await page.locator('.rv-lines').count(), 0);
    assert.equal(await link.getAttribute('href'), '/vip?back=career');
    assert.equal(await page.evaluate(() => localStorage.getItem('abs-review-free')), rowKey(previous));
    await page.waitForFunction(() => !document.querySelector('[data-prize]:not([data-prize=done])'));
    await link.click();
    await page.locator('.vp-pair').waitFor();
    assert.match(await page.locator('[data-proof]').textContent(), /528/);
    assert.equal(new URL(page.url()).search, '?back=career');
});
