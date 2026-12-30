'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { countedAs } = require('../astro/src/lib/counted.mjs');

const plans = ['month', 'forever', 'friends'];
const link = 'https://buy.stripe.com/fixture?client_reference_id=' + 'a'.repeat(24);
const success = { ok: true, body: { data: { link } } };
const source = ['vip-price', 'vip'].map(name => fs.readFileSync('astro/src/scripts/' + name + '.js', 'utf8')
    .replace(/^import .+$/gm, '').replaceAll('export function', 'function')).join('\n');

// Exercise the real offer, signup return and buy handler. Neither navigation nor the API leaves this VM.
async function page({ url = '/vip', guest, response = success, blocked, refuse } = {}) {
    const events = [], calls = [], destinations = [];
    const nodes = new Map();
    const node = () => ({
        dataset: {}, disabled: false, classList: { toggle() {} }, replaceChildren() {}, append() {}, remove() {}, setAttribute() {},
        querySelectorAll: () => [], querySelector: () => ({ parentElement: { scrollIntoView() {} }, replaceChildren() {} })
    });
    let buy, ready;
    const root = {
        querySelector(selector) {
            if (selector === '[data-checkout]') return buy;
            if (selector === '[data-offers] input:checked') return null;
            if (!nodes.has(selector)) nodes.set(selector, node());
            return nodes.get(selector);
        },
        querySelectorAll: () => [buy]
    };
    root.querySelector('[data-offers]').replaceChildren = (_, button) => { buy = button; };
    const location = new URL(url, 'https://example.test');
    location.assign = value => {
        if (refuse) throw new Error('Navigation blocked');
        destinations.push(value);
    };
    runInNewContext(source, {
        URLSearchParams, location, document: { querySelector: () => root, createElement: node },
        addEventListener() {}, playerName: name => name,
        visitor: { then(fn) { ready = fn(guest ? null : { username: 'Fixture' }); } },
        measure(...args) {
            if (blocked) throw new Error('Analytics unavailable');
            events.push(args);
        },
        async authApi(action) {
            if (action.startsWith('vip&plan=')) { calls.push(action); return response; }
            return { ok: true, body: { data: { offers: plans.map(plan => ({ plan, price: 'test' })) } } };
        }
    });
    await ready;
    return { click: () => buy.onclick(), events, calls, destinations, disabled: () => buy.disabled };
}

for (const plan of plans) test(plan + ' separates signup from the later checkout tap and handoff', async () => {
    const guest = await page({ guest: true, url: '/vip?back=play&plan=' + plan });
    await guest.click();
    assert.deepEqual(guest.calls, []);
    assert.deepEqual(guest.events, [['vip_open'], ['vip_tap_' + plan], ['vip_join_' + plan]]);
    const signup = new URL(guest.destinations[0], 'https://example.test');
    assert.equal(signup.pathname, '/signup');
    const url = signup.searchParams.get('returnTo');
    assert.equal(url, '/vip?back=play&plan=' + plan);
    const member = await page({ url });
    assert.deepEqual(member.events, [['vip_open']]);
    assert.deepEqual(member.calls, []);
    await Promise.all([member.click(), member.click()]);
    assert.deepEqual(member.calls, ['vip&plan=' + plan + '&first=0']);
    assert.deepEqual(member.destinations, [link]);
    assert.deepEqual(member.events, [['vip_open'], ['vip_tap_' + plan], ['vip_handoff_' + plan]]);
});

test('expired login returns to signup, failed or missing links never count as a handoff', async () => {
    const expired = await page({ response: { ok: false, status: 401, body: {} } });
    await expired.click();
    assert.match(expired.destinations[0], /^\/signup\?/);
    assert.deepEqual(expired.events, [['vip_open'], ['vip_tap_forever'], ['vip_reauth_forever']]);
    for (const options of [
        { response: { ok: false, status: 409, body: { error: 'Offer changed' } } },
        { response: { ok: false, status: 0, body: {} } },
        { response: { ok: true, body: {} } },
        { response: { ok: true, body: { data: { link: link.replace('.com/', '.com.invalid/') } } } },
        { refuse: true }
    ]) {
        const failed = await page(options);
        await failed.click();
        assert.deepEqual(failed.events, [['vip_open'], ['vip_tap_forever'], ['vip_failed_forever']]);
        assert.deepEqual(failed.destinations, []);
        assert.equal(failed.disabled(), false);
    }
});

test('more behind the payment link never stops a purchase', async () => {
    for (const longer of [link + '&locale=de', link + '&prefilled_promo_code=A-1', 'https://buy.stripe.com/a-b_c/d']) {
        const buyer = await page({ response: { ok: true, body: { data: { link: longer } } } });
        await buyer.click();
        assert.deepEqual(buyer.destinations, [longer]);
        assert.deepEqual(buyer.events, [['vip_open'], ['vip_tap_forever'], ['vip_handoff_forever']]);
    }
    const elsewhere = await page({ response: { ok: true, body: { data: { link: '//example.test/pay' } } } });
    await elsewhere.click();
    assert.deepEqual(elsewhere.destinations, []);
});

test('a named gift skips signup, and broken analytics cannot block opening, signup or payment', async () => {
    for (const blocked of [false, true]) {
        const gift = await page({ url: '/vip/for/Recipient', guest: true, blocked });
        await gift.click();
        assert.deepEqual(gift.calls, ['vip&plan=forever&first=0&name=Recipient']);
        assert.deepEqual(gift.destinations, [link]);
        assert.deepEqual(gift.events, blocked ? [] : [['vip_open'], ['vip_tap_forever'], ['vip_gift'], ['vip_handoff_forever']]);
    }
    const guest = await page({ guest: true, blocked: true });
    await guest.click();
    assert.match(guest.destinations[0], /^\/signup\?/);
});

test('the browser registers these steps only with VIP enabled', () => {
    const code = fs.readFileSync('astro/src/lib/counted.mjs', 'utf8')
        .replace(/^(?:import |export \{).+$/gm, '').replaceAll('export ', '').replaceAll('import.meta.env', 'env');
    for (const flag of [undefined, 'off', 'on']) {
        const count = runInNewContext(code + '\ncountedAs', { ROBLOX: [], env: { PUBLIC_ABS_VIP: flag } });
        for (const step of ['join', 'reauth', 'failed', 'handoff']) {
            const name = 'vip_' + step + '_friends';
            assert.equal(count(name), flag === 'on' ? name : '');
        }
    }
});

test('the edge counter accepts only named steps and hides them with VIP off', async () => {
    const { tally } = await import('../edge/tally.mjs');
    const names = plans.flatMap(plan => ['tap', 'join', 'reauth', 'failed', 'handoff', 'paid'].map(step => 'vip_' + step + '_' + plan));
    const fetch = () => Response.json({ days: { today: Object.fromEntries(names.map(name => [name, 1])) }, hours: {} });
    const env = { TALLY: { idFromName: () => 0, get: () => ({ fetch }) } };
    const ask = body => tally(new Request('https://example.test/api/tally', body ? { method: 'POST', body } : {}), env);
    for (const name of names) {
        assert.equal(countedAs(name), name);
        assert.equal((await ask(name)).status, 400);
    }
    assert.deepEqual((await (await ask()).json()).days.today, {});
    env.PUBLIC_ABS_VIP = 'on';
    for (const name of names) assert.equal((await ask(name)).status, 204);
    assert.equal((await ask('vip_handoff_month_extra')).status, 400);
});
