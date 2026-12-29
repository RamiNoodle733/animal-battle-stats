'use strict';

// PUBLIC_ABS_VIP=on build, then node --test scripts/dare.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withBrowser } = require('./dare-browser.cjs');

test('only a free account at the wall can share, receive the grant and play', () => withBrowser(async open => {
    for (const role of ['guest', 'vip', 'bonus']) {
        const { page, row, requests, close } = await open({ role });
        await page.locator(role === 'guest' ? '[data-free-round]' : role === 'vip' ? '[data-again]' : '[data-now-round]').waitFor();
        assert.ok(await row.isHidden());
        assert.equal(requests.some(req => req.action === 'dare'), false);
        await close();
    }
    for (const native of [false, true]) {
        const { page, row, requests, wall, send, reward, close } = await open({ native, width: 375, height: 667 });
        await wall();
        assert.match(await row.textContent(), /Dare a friend to beat your 48/);
        const box = await row.boundingBox(), doors = await page.locator('[data-doors]').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y >= doors.y + doors.height - 1 && box.y + box.height < 667);
        assert.ok(await page.locator('[data-now-round]').isVisible());
        await send();
        const shared = await page.evaluate(() => window.shared || { url: window.copied });
        assert.match(shared.url, /\/score\/48\?d=18&f=abcde12345$/);
        if (native) assert.match(shared.text, /48\/700/);
        else assert.match(await row.textContent(), /Link copied/);
        await reward(native);
        assert.ok(await row.isHidden());
        assert.match(await page.locator('[data-again]').textContent(), /3 left today/);
        assert.ok(requests.filter(x => x.action === 'dare' || x.action === 'allowance').every(x => x.clock === '0' && x.zone === 'UTC'));
        await page.locator('[data-again]').click();
        await page.waitForSelector('[data-phase="pick"]');
        await close();
    }
}));

test('the account slot and friend link open on the same opponent and a friend never spends a slot', () => withBrowser(async open => {
    const first = await open({ url: '/extreme-diff#continue-42', start: 'extra-42-' + 'a'.repeat(24) });
    await first.page.waitForSelector('[data-phase="pick"]');
    assert.match(await first.page.textContent('[data-ask]'), /otter/i);
    await first.close();
    const { page, requests, close } = await open({ role: 'guest', url: '/score/48?s=42-otter&f=abcde12345' });
    await page.locator('[data-play]:enabled').click();
    for (let i = 0; i < 7; i++) {
        await page.waitForSelector('[data-phase="pick"]');
        if (!i) assert.match(await page.textContent('[data-ask]'), /otter/i);
        await page.locator('[data-panic]').dispatchEvent('click');
        await page.clock.runFor(9000);
        await page.locator('[data-next]').click();
    }
    await page.waitForSelector('[data-phase="over"]');
    await page.waitForFunction(() => document.querySelector('[data-total]')?.textContent.length);
    const finishes = requests.filter(x => x.action === 'dare' && x.body.picks);
    assert.equal(finishes.length, 1);
    assert.deepEqual([finishes[0].body.round, finishes[0].body.animal, finishes[0].body.picks.length], [42, 'otter', 7]);
    assert.equal(requests.some(x => x.action === 'allowance' && x.body.round), false);
    await close();
}));

test("a dare with today's own seven is the friend's real round, played once", () => withBrowser(async open => {
    const link = '/score/48?d=18&f=abcde12345';
    const { page, requests, close } = await open({ role: 'guest', url: link, fresh: true });
    await page.locator('[data-play]:enabled').waitFor();
    assert.match(await page.textContent('[data-friend]'), /Beat this score today/);
    await page.locator('[data-play]').click();
    for (let i = 0; i < 7; i++) {
        await page.waitForSelector('[data-phase="pick"]');
        assert.equal(requests.some(x => x.action === 'dare'), false);
        await page.locator('[data-panic]').dispatchEvent('click');
        await page.clock.runFor(9000);
        await page.locator('[data-next]').click();
    }
    await page.waitForSelector('[data-phase="over"]');
    const arrived = async list => { for (let i = 0; i < 100 && !list.some(x => x.action === 'dare'); i++) await new Promise(done => setTimeout(done, 50)); };
    const sent = () => requests.filter(x => x.action === 'dare').map(x => [x.body.code, x.body.day, x.body.round, x.body.picks.length]);
    await arrived(requests);
    assert.deepEqual(sent(), [['abcde12345', 17, undefined, 7]]);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('abs-extreme-diff-17')).picks.length), 7, "it was today's round");
    assert.match(await page.textContent('[data-again]'), /^\s*Play 7 more fights/, 'the same seven are never offered a second time');
    await close();
    // Somebody who had already finished it doesn't have to play it again.
    const before = await open({ role: 'guest', url: link });
    await before.page.waitForSelector('[data-phase="over"]');
    await before.page.waitForFunction(() => !document.querySelector('[data-friend-result]').hidden);
    await arrived(before.requests);
    assert.deepEqual(before.requests.filter(x => x.action === 'dare').map(x => [x.body.day, x.body.picks.length]), [[17, 7]]);
    await before.close();
}));
