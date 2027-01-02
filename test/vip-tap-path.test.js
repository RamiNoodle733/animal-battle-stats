'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runInNewContext } = require('node:vm');
const { countedAs } = require('../astro/src/lib/counted.mjs');

const plans = ['month', 'forever', 'friends'];
const link = 'https://buy.stripe.com/fixture?client_reference_id=' + 'a'.repeat(24);
const success = { ok: true, body: { data: { link } } };
const source = ['lib/vip-tap.mjs', 'scripts/vip-price.js', 'scripts/vip.js'].map(name => fs.readFileSync('astro/src/' + name, 'utf8')
    .replace(/^import .+$/gm, '').replaceAll('export function', 'function')).join('\n');

function tab() {
    const values = new Map();
    return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

// Exercise the real offer, signup return and buy handler. Neither navigation nor the API leaves this VM.
async function page({ url = '/vip', guest, quick, checkout, response = success, blocked, refuse, sessionStorage, vip, price = 'test', listeners = {} } = {}) {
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
        URLSearchParams, location, sessionStorage, document: { querySelector: () => root, createElement: node },
        addEventListener(event, listener) { listeners[event] = listener; }, playerName: name => name,
        visitor: { then(fn) { ready = fn(guest ? null : { username: 'Fixture', needsPassword: quick, vip }); } },
        measure(...args) {
            if (blocked) throw new Error('Analytics unavailable');
            events.push(args);
        },
        async authApi(action) {
            if (action.startsWith('vip&plan=')) {
                calls.push(action);
                return checkout ? checkout(action, events) : response;
            }
            return { ok: true, body: { data: { number: 2, offers: plans.map(plan => ({ plan, price })) } } };
        }
    });
    await ready;
    return { click: () => buy.onclick(), events, calls, destinations, disabled: () => buy.disabled,
        label: () => buy.textContent, note: () => root.querySelector('[data-note]').textContent };
}

test('a quick account goes from one buy tap through checkout and a paid event to its own VIP number', async t => {
    const { connection } = require('mongoose');
    const User = require('../lib/models/User');
    const vip = require('../lib/vip');
    const { handleVip } = require('../lib/vip-api');
    const members = Array.from({ length: 7 }, (_, i) => ({
        _id: String(i + 1).repeat(24), username: 'Player' + i, quickAt: new Date()
    }));
    const sales = [], counts = {};
    const offer = plan => ({ link: 'https://buy.stripe.com/' + plan, price: plan });
    const settings = { first: 0, links: new Map(plans.map(plan => [plan, plan])),
        offers: { month: offer('month'), forever: { later: offer('forever') }, friends: { later: offer('friends') } } };
    // Only the database is replaced. Checkout, assignment, numbering and receipts use production code.
    t.mock.method(User, 'findById', id => {
        const user = members.find(u => u._id === id);
        return { ...user, select() { return this; }, session() { return this; }, lean: () => user };
    });
    t.mock.method(User, 'findOne', () => members[1]);
    t.mock.method(User, 'updateOne', ({ _id }, change) => Object.assign(members.find(u => u._id === _id), change.$set));
    t.mock.method(connection, 'transaction', work => work({}));
    const ledger = connection.collection('vipSales'), sequence = connection.collection('vipSequence');
    t.mock.method(ledger, 'findOne', query => sales.find(s => Object.keys(query).every(k => s[k] === query[k])));
    t.mock.method(ledger, 'replaceOne', (_, sale) => { if (!sales.includes(sale)) sales.push(sale); });
    t.mock.method(ledger, 'find', ({ $or: [{ owner }] }) => ({
        toArray: () => sales.filter(s => s.owner === owner || s.taken.includes(owner))
    }));
    t.mock.method(sequence, 'findOne', ({ _id }) => ({ n: counts[_id] || 0 }));
    t.mock.method(sequence, 'findOneAndUpdate', ({ _id }) => ({ n: counts[_id] = (counts[_id] || 0) + 1 }));
    const api = (query, who, body) => handleVip({ method: body ? 'POST' : 'GET', query, body }, {
        setHeader() {}, status(n) { this.ok = n === 200; return this; }, json(value) { return { ok: this.ok, body: value }; }
    }, who && { id: who._id }, settings);
    for (const [i, plan] of plans.entries()) {
        const recipient = members[i];
        const url = (i === 1 ? '/vip/for/' + recipient.username : '/vip') + '?plan=' + plan;
        const shop = await page({ url, quick: true, guest: i === 1, checkout(action, events) {
            assert.deepEqual(events.filter(([name]) => name.startsWith('vip_tap_')), [['vip_tap_' + plan]]);
            return api(Object.fromEntries(new URLSearchParams(action.slice(4))), i === 1 ? null : recipient);
        } });
        await shop.click();
        const target = new URL(shop.destinations[0]);
        const id = 'cs_test' + i;
        const object = { id, payment_status: 'paid', payment_link: target.pathname.slice(1), payment_intent: 'test' + i,
            client_reference_id: target.searchParams.get('client_reference_id') };
        assert.equal(object.client_reference_id, recipient._id);
        const event = { type: 'checkout.session.completed', data: { object } };
        assert.equal(await vip.applyEvent(event, settings), plan);
        assert.equal(await vip.applyEvent(event, settings), null);
        assert.deepEqual((await api({ paid: id }, recipient)).body.data, { mine: true, number: i + 1 });
        assert.equal(shop.events.filter(([name]) => name === 'vip_tap_' + plan).length, 1);
    }
    const { code } = sales.find(s => s.plan === 'friends');
    for (const i of [3, 4, 5]) {
        const taken = await api({ take: '1' }, members[i], { code });
        assert.equal(taken.body.data.number, i + 1);
        assert.ok(vip.forever(members[i]));
    }
    assert.equal((await api({ take: '1' }, members[6], { code })).ok, false);
    assert.equal(counts.sales, 3);
});

for (const plan of plans) test(plan + ' without storage still needs a checkout tap after signup', async () => {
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

for (const plan of plans) test(plan + ' continues one guest tap once, with no second tap on return or refresh', async () => {
    const sessionStorage = tab();
    const guest = await page({ guest: true, url: '/vip?back=career&plan=' + plan, sessionStorage });
    await guest.click();
    const url = new URL(guest.destinations[0], 'https://example.test').searchParams.get('returnTo');
    const tap = JSON.parse(sessionStorage.getItem('abs:vip-tap'));
    assert.deepEqual(tap, { plan, price: 'test', number: 2, time: tap.time });
    assert.ok(Number.isSafeInteger(tap.time));
    const member = await page({ url, sessionStorage, checkout() {
        assert.equal(sessionStorage.getItem('abs:vip-tap'), null);
        return success;
    } });
    assert.deepEqual(guest.events, [['vip_open'], ['vip_tap_' + plan], ['vip_join_' + plan]]);
    assert.deepEqual(member.events, [['vip_open'], ['vip_handoff_' + plan]]);
    assert.deepEqual(member.calls, ['vip&plan=' + plan + '&first=0']);
    assert.deepEqual(member.destinations, [link]);
    assert.equal(member.label(), 'One moment...');
    assert.equal(sessionStorage.getItem('abs-next-round'), 'career');
    assert.deepEqual((await page({ url, sessionStorage })).calls, []);
});

test('a changed offer, another recipient, invalid data or a guest consumes the tap without a checkout', async () => {
    const url = '/vip?plan=forever';
    for (const options of [{ price: 'new' }, { url: '/vip?plan=month' }, { guest: true }, { vip: true },
        { url: url + '&gift=Friend' }, { url: '/vip/for/Friend?plan=forever' }, { url: '/vip#take-' + 'a'.repeat(48) },
        { raw: '{' }, { raw: 'null' }, { raw: JSON.stringify({ plan: 'forever', time: 1, price: 'test', number: 1 }) }]) {
        const sessionStorage = tab();
        await (await page({ guest: true, url, sessionStorage })).click();
        if (options.raw) sessionStorage.setItem('abs:vip-tap', options.raw);
        const shop = await page({ url, sessionStorage, ...options });
        assert.deepEqual(shop.calls, []);
        assert.deepEqual(shop.events, [['vip_open']]);
        assert.equal(sessionStorage.getItem('abs:vip-tap'), null);
        if (options.price) assert.equal(shop.label(), 'Get it for new');
    }
});

test('automatic errors including a new 401 leave a working shop without a new signup or automatic retry', async () => {
    for (const status of [0, 401, 409]) {
        const sessionStorage = tab();
        const url = '/vip?plan=month';
        await (await page({ guest: true, sessionStorage, url })).click();
        const shop = await page({ url, sessionStorage, response: { ok: false, status, body: { error: 'Try again.' } } });
        assert.deepEqual(shop.events, [['vip_open'], ['vip_failed_month']]);
        assert.deepEqual(shop.destinations, []);
        assert.equal(shop.note(), 'Try again.');
        assert.equal(shop.label(), 'Get it for test');
        assert.deepEqual((await page({ url, sessionStorage })).calls, []);
    }
});

test('a page left during checkout cannot open a late link when restored', async () => {
    const url = '/vip?plan=forever', sessionStorage = tab(), listeners = {};
    await (await page({ guest: true, url, sessionStorage })).click();
    const shop = await page({ url, sessionStorage, listeners, checkout() {
        listeners.pagehide();
        listeners.pageshow({ persisted: true });
        return success;
    } });
    assert.equal(shop.calls.length, 1);
    assert.deepEqual(shop.destinations, []);
    assert.deepEqual(shop.events, [['vip_open']]);
    assert.equal(shop.disabled(), false);
});

test('a storage error while consuming an offer prevents automatic checkout', async () => {
    const url = '/vip?plan=forever', sessionStorage = tab();
    await (await page({ guest: true, url, sessionStorage })).click();
    sessionStorage.removeItem = () => { throw new Error('Unavailable'); };
    const shop = await page({ url, sessionStorage });
    assert.deepEqual(shop.calls, []);
    assert.equal(shop.label(), 'Get it for test');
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
        const count = runInNewContext(code + '\ncountedAs', { ROBLOX: [], ABROAD: require('../astro/src/lib/rare-editions.mjs').ABROAD, env: { PUBLIC_ABS_VIP: flag } });
        for (const step of ['join', 'reauth', 'failed', 'handoff']) {
            const name = 'vip_' + step + '_friends';
            assert.equal(count(name), flag === 'on' ? name : '');
        }
    }
});

test('the edge counter accepts only named steps and hides them with VIP off', async () => {
    const { tally } = await import('../edge/tally.mjs');
    for (const name of ['ja_mid_start', 'ja_mid_more']) assert.equal(countedAs(name, { tongue: 'ja' }), name);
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
    for (const name of ['came_ja_ton', 'ja_ton_start', 'ja_ton_finish']) assert.equal((await ask(name + '*20')).status, 204);
    assert.equal((await ask('vip_handoff_month_extra')).status, 400);
});
